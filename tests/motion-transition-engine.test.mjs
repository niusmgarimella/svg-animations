import assert from 'node:assert/strict';
import test from 'node:test';
import {createCharacterRig} from '../engine/characters/character-rig.js';
import {sampleCharacterPose} from '../engine/characters/character-poses.js';
import {adaptMotionPose} from '../engine/motions/motion-adapter.js';
import {independentMotionRegistry} from '../engine/motions/motion-registry.js';
import {alignMotionTransitionPhase, blendMotionTransition, configureMotionTransition, createMotionTransitionNeutral,
  interpolateMotionAngle, motionTransitionPresets, motionTransitionWeight} from '../engine/motions/motion-transition-engine.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `Expected ${a} near ${b}`);
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rig = createCharacterRig({preset: 'adult-woman', height: 110});
const adapt = (type, time) => adaptMotionPose(independentMotionRegistry.create(type).sample(time),
  {proportions: rig.proportions, legLength: independentMotionRegistry.get(type).legLength});

test('transition presets, overrides, and invalid configurations', () => {
  assert.deepEqual(motionTransitionPresets.map(({source, target, duration}) => [source, target, duration]), [
    ['stand', 'walk', .30], ['walk', 'run', .40], ['run', 'sprint', .30], ['sprint', 'run', .35],
    ['run', 'walk', .45], ['walk', 'stand', .35], ['run', 'jump', .25], ['jump', 'walk', .35]
  ]);
  assert.equal(configureMotionTransition('walk', 'run', true, 1).duration, .4);
  assert.equal(configureMotionTransition('walk', 'run', {duration: 0, easing: 'linear'}, 1).easing, 'linear');
  for (const duration of [-1, Infinity, NaN, null]) {
    assert.throws(() => configureMotionTransition('walk', 'run', {duration}, 1), /finite and nonnegative/);
  }
  assert.throws(() => configureMotionTransition('walk', 'run', true, .3), /fit within/);
  assert.throws(() => configureMotionTransition('walk', 'run', {easing: 'bounce'}, 1), /linear or smoothstep/);
  assert.throws(() => configureMotionTransition('walk', 'run', {speed: 3}, 1), /duration and easing/);
  assert.throws(() => configureMotionTransition('walk', 'jump', true, 1), /unsupported transition/);
});

test('clamped progress, exact endpoints, cuts, and shortest signed angle', () => {
  assert.equal(motionTransitionWeight(-.5, 1, 'linear'), 0);
  assert.equal(motionTransitionWeight(.25, 1, 'linear'), .25);
  assert.equal(motionTransitionWeight(.25, 1, 'smoothstep'), .15625);
  assert.equal(motionTransitionWeight(2, 1, 'smoothstep'), 1);
  assert.equal(motionTransitionWeight(0, 0, 'smoothstep'), 1);
  const walk = adapt('walk', .34), run = adapt('run', .12);
  assert.equal(blendMotionTransition(walk, run, 0, {duration: 1, easing: 'linear'}), walk);
  assert.equal(blendMotionTransition(walk, run, 1, {duration: 1, easing: 'smoothstep'}), run);
  assert.equal(blendMotionTransition(walk, run, 0, {duration: 0, easing: 'linear'}), run);
  near(interpolateMotionAngle(170 * Math.PI / 180, -170 * Math.PI / 180, .5), Math.PI);
  near(interpolateMotionAngle(-170 * Math.PI / 180, 170 * Math.PI / 180, .5), -Math.PI);
});

test('orientation reconstruction retains limb length, torso geometry and authored lift', () => {
  const run = adapt('run', .39), sprint = adapt('sprint', .28);
  const neutral = createMotionTransitionNeutral(rig.evaluate(sampleCharacterPose('standing'), 'right'), adapt('walk', 0));
  assert.equal(neutral.phase, 'STANDING');
  assert.equal(neutral.elevation, 0);
  for (const [source, target] of [[run, sprint], [neutral, adapt('walk', .2)],
    [adapt('run', .39), adapt('jump', .27)], [adapt('jump', 1.4), adapt('walk', .38)]]) {
    const before = structuredClone([source, target]);
    for (let offset = 1; offset < 20; offset++) {
      const u = offset / 20;
      const pose = blendMotionTransition(source, target, u, {duration: 1, easing: 'linear'});
      near(pose.elevation, source.elevation + (target.elevation - source.elevation) * u);
      near(Math.max(...pose.legs.flatMap(([, ankle, toe]) => [ankle[1], toe[1]])), -pose.elevation);
      near(length(pose.hip, pose.torso), length(source.hip, source.torso) * (1 - u) + length(target.hip, target.torso) * u);
      for (const i of [0, 1]) {
        const a = [source.hip, ...source.legs[i]], b = [pose.hip, ...pose.legs[i]];
        for (let j = 1; j < 4; j++) near(length(a[j - 1], a[j]), length(b[j - 1], b[j]));
        for (let j = 1; j < 3; j++) near(length(source.arms[i][j - 1], source.arms[i][j]),
          length(pose.arms[i][j - 1], pose.arms[i][j]));
      }
      assert.deepEqual(pose, blendMotionTransition(source, target, u, {duration: 1, easing: 'linear'}));
    }
    assert.deepEqual([source, target], before);
  }
});

test('alignment retains gait slot and mirrored half-cycle across native cycle lengths', () => {
  const walk = independentMotionRegistry.create('walk'), run = independentMotionRegistry.create('run');
  const walkCycle = walk.getCycleDuration(), runCycle = run.getCycleDuration();
  for (const phase of [0, .09, .28, .52, .69, .9]) {
    const source = adapt('walk', walkCycle * (phase + 3));
    const time = alignMotionTransitionPhase(source, walkCycle, runCycle, run.getKeyframes().length);
    const difference = Math.abs(time / runCycle - phase);
    near(Math.min(difference, 1 - difference), 0);
    assert.equal(run.sample(time).keyframeIndex, source.keyframeIndex);
  }
  const large = adapt('walk', Number.MAX_VALUE);
  const aligned = alignMotionTransitionPhase(large, walkCycle, runCycle, run.getKeyframes().length);
  assert.equal(run.sample(aligned).keyframeIndex, large.keyframeIndex);
});
