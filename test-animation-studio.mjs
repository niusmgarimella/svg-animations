import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {compileAnimationStory, createAnimationEngine} from './engine/core/animation-engine.js';
import {createCharacterRig} from './engine/characters/character-rig.js';
import {sampleCharacterPose} from './engine/characters/character-poses.js';
import {createSceneEngine} from './engine/core/scene-engine.js';
import {generate} from './generate.mjs';
import {createStudioHistory, studioAddScene, studioDuplicateAction, studioFitDuration, studioParseStory,
  studioCharacterMotion, studioPlace, studioRemoveActions, studioRemoveScene, studioSetJumpMode, studioSetMotionProvider} from './scripts/showcase/studio-model.js';

const readStory = name => JSON.parse(fs.readFileSync('stories/' + name + '.json', 'utf8'));

export async function testAnimationStudio(work) {
  const registry = loadAssetRegistry();
  const compile = story => compileAnimationStory(story, {registry});
  const original = readStory('animation-studio-demo');
  const overflow = structuredClone(original);
  overflow.timeline.actions.push({id: 'after-walk', type: 'sequence', dependsOn: ['walk'], delay: .25, repeat: 1,
    actions: [{id: 'late-caption', type: 'subtitle', duration: 2, params: {text: 'Late caption'}}]});
  assert.throws(() => compile(overflow), {actionId: 'after-walk', requiredDuration: 11.75});
  assert.equal(studioFitDuration(overflow, compile), 11.75);
  assert.equal(overflow.scenes.at(-1).end, 11.75);
  assert.equal(compile(overflow).timeline.getSchedule().findLast(clip => clip.id === 'late-caption').end, 11.75);
  overflow.timeline.actions.push({id: 'last-cut', type: 'camera', duration: 0, start: 11.75, params: {mode: 'cut', zoom: 1}});
  assert.equal(studioFitDuration(overflow, compile), 11.76);
  assert.doesNotThrow(() => compile(overflow));
  const history = createStudioHistory(original);
  const actorId = 'walker';
  history.change(story => { story.actors[0].appearance.bodyColor = '#AA2244'; });
  history.change(story => {
    const id = studioAddScene(story);
    const scene = story.scenes.find(item => item.id === id);
    studioPlace(scene, {asset: 'cone', x: 30, y: 25, scale: 1}, 0, 'screen');
  });
  assert.equal(history.story.timeline.duration, 14);
  assert.equal(compile(history.story).scene.getFrame(12).sceneId, 'scene-1');
  history.undo();
  assert.equal(history.story.scenes.length, 1);
  assert.equal(history.story.actors[0].appearance.bodyColor, '#AA2244');
  history.undo();
  assert.deepEqual(history.story, original);
  history.redo();
  history.redo();
  const authored = studioParseStory(JSON.stringify(history.story), compile);
  assert.deepEqual(authored, history.story);
  assert.throws(() => studioParseStory('{"template":"free-left"}', compile), /scene-engine/);
  assert.throws(() => studioParseStory(JSON.stringify({...authored, actors: [{}]}), compile));

  history.change(story => {
    const copy = studioDuplicateAction(story, 'walk');
    assert.throws(() => compile(story), /overlap/);
    studioRemoveActions(story, action => action.id === copy);
    studioRemoveScene(story, 'scene-1');
  });
  assert.equal(compile(history.story).scene.duration, 14);

  const plan = compile(authored);
  const frame = plan.evaluate(3.9);
  assert.equal(frame.rigs.size, 3);
  assert.equal(frame.rigs.get(actorId).view, 'right');
  assert.ok(frame.rigs.get(actorId).skeleton.joints.leftWrist.y < -55, 'both-hand wave composes with the walk');
  assert.ok(frame.actors.get('walker').x > 145 && frame.actors.get('runner').x > 118);
  assert.ok(plan.evaluate(4.4).actors.get('jumper').elevation > 60);
  assert.equal(plan.evaluate(5.4).actors.get('jumper').elevation, 0);
  assert.notEqual(frame.camera.zoom, plan.evaluate(0).camera.zoom);
  const engine = createAnimationEngine(authored, {registry, drawAsset() {}});
  await engine.initialize();
  engine.seek(3.9);
  engine.seek(7.3);
  engine.replay();
  engine.seek(3.9);
  assert.deepEqual(engine.evaluate(), frame);
  engine.destroy();

  const rig = createCharacterRig();
  const gait = (pose, phase, view) => rig.evaluate(sampleCharacterPose(pose, phase * 1.1), view).joints.leftFoot;
  assert.ok(gait('walking-backward', .1, 'right').x < gait('walking-backward', .4, 'right').x);
  assert.ok(gait('walking-backward', .65, 'left').x < gait('walking-backward', .95, 'left').x);
  assert.notEqual(gait('walking', .2, 'front').depth, gait('walking', .2, 'back').depth);
  const backward = structuredClone(original);
  backward.timeline.actions = [{id: 'reverse-step', type: 'walk', actor: actorId, duration: 3,
    params: {to: [20, 305], rig: {variant: 'walking-backward'}}}];
  const reversed = compile(backward).evaluate(1.5);
  assert.equal(reversed.rigs.get(actorId).view, 'right');
  assert.ok(reversed.actors.get(actorId).x < 145);
  const interaction = studioParseStory(JSON.stringify(readStory('interaction-engine-demo')), compile);
  assert.equal(compile(interaction).evaluate(8).interaction.attachments.get('bag').parent, 'arun');

  let offset = 0;
  const stack = [], draws = [];
  const context = {save() { stack.push(offset); }, restore() { offset = stack.pop(); }, setTransform() {}, fillRect() {}};
  const screenStory = {resolution: {width: 100, height: 100}, assets: {icon: 'cone'}, scenes: [{
    id: 'test', start: 0, end: 2, background: {type: 'solid', color: '#FFFFFF'},
    layers: [{zIndex: 0, elements: [{asset: 'icon', x: 20, y: 0}]},
      {zIndex: 1, space: 'screen', elements: [{asset: 'icon', x: 25, y: 0}]}]
  }]};
  createSceneEngine(screenStory, {cameraTransform() { offset = 90; },
    drawAsset(_ctx, _asset, {x}) { draws.push(x + offset); }}).render(context, 1);
  assert.deepEqual(draws, [110, 25]);

  const input = path.join(work, 'studio-story.json'), output = path.join(work, 'studio-story.html');
  fs.writeFileSync(input, JSON.stringify(authored));
  const html = fs.readFileSync(generate(input, output), 'utf8');
  assert.match(html, /Animation Studio Practice/);
  assert.match(html, /waving-both/);
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=/i);
  assert.doesNotThrow(() => new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]));
  await testStudioMotion(work, registry);
}

async function testStudioMotion(work, registry) {
  const compile = story => compileAnimationStory(story, {registry});
  const demo = readStory('studio-motion-integration-demo');
  const actor = demo.actors.find(({id}) => id === 'walker');
  const left = demo.actors.find(({id}) => id === 'runner');
  for (const type of ['walk', 'run', 'sprint']) {
    assert.deepEqual(studioCharacterMotion(type, actor), {
      type, duration: 2, params: {to: [actor.x + 160, actor.y]}
    });
    assert.deepEqual(studioCharacterMotion(type, left).params.to, [left.x - 160, left.y]);
  }
  assert.deepEqual(studioCharacterMotion('jump', actor), {type: 'jump', duration: 2.2, params: {}});
  assert.deepEqual(studioCharacterMotion('backward', left), {
    type: 'walk', duration: 2, params: {to: [left.x + 130, left.y], autoFace: false,
      initial: {view: 'left'}, rig: {provider: 'legacy', variant: 'walking-backward'}}
  });

  const plan = compile(demo);
  const getProviders = compiled => Object.fromEntries(compiled.timeline.getMotionProviders().map(record => [record.actor, record]));
  const providers = getProviders(plan);
  for (const [id, version, timing] of [
    ['walker', 'V09', 1.4], ['runner', 'V01', .88], ['sprinter', 'V01', .64],
    ['forward-jumper', 'V01', 2.2], ['vertical-jumper', 'V01', 2.2]
  ]) {
    assert.equal(providers[id].requestedProvider, 'auto');
    assert.equal(providers[id].resolvedProvider, 'independent');
    assert.equal(providers[id].engineVersion, version);
    assert.equal(providers[id].nativeDuration, timing);
  }
  assert.equal(providers['legacy-walker'].requestedProvider, 'legacy');
  assert.equal(providers['front-walker'].compatibility, 'fallback');
  assert.match(providers['front-walker'].fallbackReason, /left or right/);
  assert.equal(plan.evaluate(2).rigs.get('runner').view, 'left');
  assert.equal(plan.evaluate(2).rigs.get('sprinter').view, 'right');
  const peakTime = 6.55 + 4.35 * .95 / 2.2;
  const peak = plan.evaluate(peakTime).actors.get('forward-jumper');
  assert.ok(Math.abs(peak.x - (225 + 260 / 2)) < 1e-9);
  assert.ok(peak.elevation > 0);
  assert.equal(peak.visual.y, 0, 'lift is already represented in the local pose');
  assert.equal(plan.evaluate(peakTime).actors.get('vertical-jumper').x, undefined);
  assert.equal(plan.evaluate(11.5).actors.get('forward-jumper').x, 225 + 260);

  const select = (story, id) => story.timeline.actions.find(action => action.id === id + '-motion');
  const history = createStudioHistory(demo);
  history.change(story => {
    const run = select(story, 'runner');
    studioSetMotionProvider(run, 'independent', true);
    run.params.rig.speed = 1.5;
  });
  assert.equal(getProviders(compile(history.story)).runner.requestedProvider, 'independent');
  assert.deepEqual(compile(history.story).evaluate(2.5).actors.get('walker'), plan.evaluate(2.5).actors.get('walker'));
  assert.notDeepEqual(compile(history.story).evaluate(2.5).rigs.get('runner'), plan.evaluate(2.5).rigs.get('runner'));
  history.undo();
  assert.deepEqual(history.story, demo);
  history.redo();
  const authored = studioParseStory(JSON.stringify(history.story), compile);
  assert.deepEqual(authored, history.story);

  const prior = readStory('animation-studio-demo');
  assert.deepEqual(studioParseStory(JSON.stringify(prior), compile), prior);
  const legacy = {type: 'jump', params: {from: [20, 300], to: [250, 300], rate: 1, landing: {duration: .2},
    landingPose: 'crouching', projection: 'top', rig: {variant: 'jump-forward', speed: 1}}};
  studioSetMotionProvider(legacy, 'independent', true);
  assert.deepEqual(legacy.params, {from: [20, 300], to: [250, 300], rig: {provider: 'independent'}});
  legacy.params.keyframes = [{at: .4, state: {x: 180, y: 300, opacity: .8}}];
  legacy.params.final = {x: 250, y: 300, scale: 1.1};
  legacy.params.rig.distance = 120;
  studioSetJumpMode(legacy, 'vertical');
  assert.deepEqual(legacy.params, {from: [20, 300], keyframes: [{at: .4, state: {opacity: .8}}],
    final: {scale: 1.1}, rig: {provider: 'independent', distance: 120, mode: 'vertical'}});
  studioSetMotionProvider(legacy, 'legacy', true);
  assert.deepEqual(legacy.params.rig, {provider: 'legacy'});

  for (const [id, rig, message] of [
    ['sprinter', {provider: 'legacy'}, /sprint has no legacy provider/],
    ['sprinter', {speed: 0}, /rig.speed/],
    ['sprinter', {provider: 'automatic'}, /expected auto/],
    ['forward-jumper', {height: -1}, /rig.height/],
    ['forward-jumper', {distance: -1}, /rig.distance/],
    ['front-walker', {provider: 'independent'}, /left or right/]
  ]) {
    const invalid = structuredClone(demo);
    select(invalid, id).params.rig = rig;
    assert.throws(() => studioParseStory(JSON.stringify(invalid), compile), message);
  }

  let nextFrame = 0;
  const pending = new Set();
  const engine = createAnimationEngine(demo, {registry, drawAsset() {},
    requestFrame() { const id = ++nextFrame; pending.add(id); return id; },
    cancelFrame(id) { pending.delete(id); }});
  await engine.initialize();
  engine.seek(peakTime);
  assert.deepEqual(engine.evaluate(), plan.evaluate(peakTime));
  engine.play();
  engine.play();
  assert.equal(pending.size, 1);
  engine.pause();
  assert.equal(pending.size, 0);
  engine.replay();
  assert.equal(engine.getCurrentTime(), 0);
  assert.equal(pending.size, 1);
  await engine.loadStory(authored);
  assert.equal(pending.size, 0);
  engine.seek(peakTime);
  assert.deepEqual(engine.evaluate(), compile(authored).evaluate(peakTime));
  engine.destroy();

  const input = path.join(work, 'studio-motion-authored.json');
  fs.writeFileSync(input, JSON.stringify(authored));
  const html = fs.readFileSync(generate(input, path.join(work, 'studio-motion-authored.html')), 'utf8');
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=/i);
  assert.doesNotThrow(() => new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]));
}
