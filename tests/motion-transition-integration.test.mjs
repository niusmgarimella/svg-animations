import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {loadAssetRegistry} from '../engine/asset-registry.mjs';
import {createActorEngine} from '../engine/core/actor-engine.js';
import {compileAnimationStory, createAnimationEngine} from '../engine/core/animation-engine.js';
import {createMotionEngine} from '../engine/core/motion-engine.js';
import {createTimelineEngine} from '../engine/core/timeline-engine.js';
import {independentMotionRegistry} from '../engine/motions/motion-registry.js';
import {motionTransitionPresets} from '../engine/motions/motion-transition-engine.js';
import {generate} from '../generate.mjs';
import {studioParseStory} from '../scripts/showcase/studio-model.js';

const file = new URL('../stories/motion-transition-demo.json', import.meta.url);
const story = () => JSON.parse(readFileSync(file));
const registry = loadAssetRegistry();
const compile = story => compileAnimationStory(story, {registry});
const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) <= tolerance, `Expected ${a} near ${b}`);
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const poseOf = (project, time, id = 'blended') => project.evaluate(time).actors.get(id).rigBody.motionPose;
const points = pose => [pose.hip, pose.torso, pose.head, ...pose.legs.flat(), ...pose.arms.flat()];
const comparePoints = (a, b, tolerance) =>
  points(a).forEach((point, i) => point.forEach((value, j) => near(value, points(b)[i][j], tolerance)));

test('all eight presets join the outgoing pose and continue the target provider phase', () => {
  const project = compile(story());
  const transitions = project.timeline.getMotionTransitions();
  assert.deepEqual(new Set(transitions.map(({sourceType, targetType}) => sourceType + ':' + targetType)),
    new Set(motionTransitionPresets.map(({source, target}) => source + ':' + target)));
  assert.equal(transitions.length, 8);
  for (const {start, duration, targetType, phaseOffset, sourceType} of transitions) {
    const startPose = poseOf(project, start);
    comparePoints(startPose, poseOf(project, start - 1e-7), 1e-4);
    const end = start + duration;
    const endPose = poseOf(project, end);
    comparePoints(endPose, poseOf(project, end - 1e-7), 1e-4);
    for (const elapsed of [0, .1, .25, .5, .75, 1].map(fraction => fraction * duration)) {
      const pose = poseOf(project, start + elapsed);
      for (const side of [0, 1]) {
        const reference = [startPose.hip, ...startPose.legs[side]], leg = [pose.hip, ...pose.legs[side]];
        for (let j = 1; j < 4; j++) near(len(reference[j - 1], reference[j]), len(leg[j - 1], leg[j]));
        for (let j = 1; j < 3; j++) near(len(startPose.arms[side][j - 1], startPose.arms[side][j]),
          len(pose.arms[side][j - 1], pose.arms[side][j]));
      }
    }
    if (independentMotionRegistry.get(targetType)?.cyclic) {
      near(endPose.time, duration + phaseOffset);
      near(poseOf(project, end + .13).time, duration + .13 + phaseOffset);
      if (sourceType === 'run' || sourceType === 'walk' || sourceType === 'sprint') assert.ok(phaseOffset >= 0);
    }
    const first = project.evaluate(end);
    project.evaluate(0);
    assert.deepEqual(project.evaluate(end), first);
  }
});

test('both actors retain authored position and the jump keeps its preparation, flight and recovery', async () => {
  const demo = story();
  const plan = compile(demo);
  for (let i = 0; i <= 240; i++) {
    const time = i * 40 / 240;
    const {actors} = plan.evaluate(time);
    near(actors.get('blended').x ?? 120, actors.get('cuts').x ?? 120);
  }
  const at = native => 33 + native * 3 / 2.2;
  for (const [native, phase] of [[.34, 'PREPARATION'], [.55, 'TAKE-OFF'], [.76, 'ASCENDING'], [.99, 'PEAK'],
    [1.25, 'DESCENDING'], [1.53, 'LANDING'], [1.75, 'RECOVERY'], [2.1, 'STANDING']]) {
    const time = at(native);
    const frame = plan.evaluate(time);
    const a = frame.actors.get('blended'), b = frame.actors.get('cuts');
    assert.equal(a.rigBody.motionPose.phase, phase);
    assert.deepEqual(a.rigBody.motionPose, b.rigBody.motionPose);
    near(a.elevation, b.elevation);
    assert.equal(a.visual.y, 0);
    if (a.elevation > 0) assert.deepEqual(frame.rigs.get('blended').skeleton.groundContact, []);
  }
  assert.equal(poseOf(plan, 36).phase, 'STANDING');
  const engine = createAnimationEngine(demo, {registry, drawAsset() {}});
  await engine.initialize();
  engine.seek(13.12);
  const stable = engine.evaluate();
  engine.seek(34.5);
  engine.seek(13.12);
  assert.deepEqual(engine.evaluate(), stable);
  engine.destroy();
});

test('simultaneous transitions keep independent per-actor phase and pose state', () => {
  const demo = story();
  for (const action of demo.timeline.actions.filter(action => action.actor === 'cuts')) {
    const partner = demo.timeline.actions.find(other => other.id === action.id.replace('cuts', 'blended'));
    if (partner.params.transition) action.params.transition = true;
    if (action.type === 'walk') action.params.rig = {speed: .8};
  }
  const project = compile(demo);
  assert.equal(project.timeline.getMotionTransitions().length, 16);
  const time = 8.17;
  assert.notDeepEqual(poseOf(project, time, 'cuts'), poseOf(project, time));
  const sample = project.evaluate(time);
  project.evaluate(39);
  assert.deepEqual(project.evaluate(time), sample);
});

const actors = createActorEngine([{id: 'hero', x: 50, y: 150, view: 'right', rig: {renderer: 'stick'}}], {registry});
const walk = {id: 'walk', actor: 'hero', type: 'walk', start: 0, duration: 2, params: {to: [150, 150]}};
const run = {id: 'run', actor: 'hero', type: 'run', start: 2, duration: 2, params: {to: [280, 150], transition: true}};
const timeline = (actions, duration = 6) => createTimelineEngine({duration, actions}, {actors});

test('disabled and zero-duration transitions and top-level motion configuration', () => {
  const disabled = {...run, params: {...run.params, transition: false}};
  const omitted = {...run, params: {to: [280, 150]}};
  assert.deepEqual(timeline([walk, disabled]).evaluateActors(2.2), timeline([walk, omitted]).evaluateActors(2.2));
  assert.deepEqual(timeline([walk, disabled]).getMotionTransitions(), []);
  const cut = {...run, params: {...run.params, transition: {duration: 0, easing: 'linear'}}};
  const compiled = timeline([walk, cut]);
  assert.equal(compiled.getMotionTransitions()[0].duration, 0);
  assert.equal(compiled.evaluateActors(2).get('hero').rigBody.motionPose.time, compiled.getMotionTransitions()[0].phaseOffset);
  const topLevel = [walk, run].map(({params, ...motion}) => ({...motion, ...params}));
  const top = createMotionEngine(topLevel, {duration: 6, actors});
  assert.deepEqual(top.evaluate(2.11), timeline([walk, run]).evaluateActors(2.11));

  const faster = timeline([walk, {...run, params: {...run.params, rig: {speed: 1.6},
    transition: {duration: .25, easing: 'linear'}}}]);
  const meta = faster.getMotionTransitions()[0];
  for (const time of [2.25, 2.8]) {
    near(faster.evaluateActors(time).get('hero').rigBody.motionPose.time, meta.phaseOffset + (time - 2) * 1.6);
  }
});

test('invalid transitions reject gaps, legacy providers, facing changes, repeat, reverse and overlapping actions', () => {
  for (const [actions, error] of [
    [[run], /adjacent outgoing/],
    [[walk, {...run, start: 2.1}], /adjacent outgoing/],
    [[walk, {...run, type: 'jump'}], /unsupported transition from walk to jump/],
    [[{...walk, params: {...walk.params, rig: {provider: 'legacy'}}}, run], /compatible independent/],
    [[walk, {...run, params: {...run.params, to: [55, 150]}}], /same side view/],
    [[walk, {...run, params: {...run.params, transition: {duration: 3}}}], /fit within/],
    [[walk, {...run, direction: 'reverse'}], /repeat, reverse and ping-pong/],
    [[walk, {...run, repeat: 1}], /repeat, reverse and ping-pong/],
    [[walk, {...run, repeat: 1, direction: 'ping-pong'}], /repeat, reverse and ping-pong/],
    [[walk, run, {...walk, id: 'overlap', start: 2.1, priority: 1, duration: 1}], /overlaps another pose/],
    [[walk, run, {id: 'flip', type: 'flip', actor: 'hero', start: 2.1, duration: 1}], /overlaps another pose or facing/],
    [[{...walk, type: 'run'}, {...run, type: 'jump', duration: 1, params: {transition: true}}], /end by jump takeoff/]
  ]) assert.throws(() => timeline(actions), error);
});

test('transition demo preserves the Studio JSON contract and bundles a reproducible offline export', () => {
  const demo = story();
  assert.deepEqual(studioParseStory(JSON.stringify(demo), compile), demo);
  const dir = mkdtempSync(join(tmpdir(), 'transition-demo-'));
  try {
    const html = readFileSync(generate(file, join(dir, 'demo.html')), 'utf8');
    assert.equal(html, readFileSync(new URL('../exports/motion-transition-demo.html', import.meta.url), 'utf8'));
    assert.doesNotMatch(html, /<script[^>]+src=|^\s*import\s|\bfetch\(/m);
    assert.equal((html.match(/function blendMotionTransition\(/g) ?? []).length, 1);
    assert.doesNotThrow(() => new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]));
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
