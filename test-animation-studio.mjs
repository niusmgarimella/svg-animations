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
  studioPlace, studioRemoveActions, studioRemoveScene} from './scripts/showcase/studio-model.js';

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
}
