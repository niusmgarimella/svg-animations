import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createActorEngine} from './engine/core/actor-engine.js';
import {compileAnimationStory} from './engine/core/animation-engine.js';
import {characterViews} from './engine/characters/character-rig.js';
import {getCharacterHeight, characterPresets} from './engine/characters/character-presets.js';
import {drawStickCharacter} from './engine/characters/renderers/stick.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generateCharacterPreview} from './scripts/generate-character-preview.mjs';
import {generate} from './generate.mjs';

function recordingCanvas() {
  const calls = [];
  const methods = ['save', 'restore', 'setTransform', 'transform', 'translate', 'rotate', 'scale', 'fillRect',
    'fillText', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arcTo', 'arc', 'quadraticCurveTo'];
  const ctx = Object.fromEntries(methods.map(method => [method, (...args) => calls.push([method, ...args])]));
  Object.assign(ctx, {
    calls, globalAlpha: 1,
    createLinearGradient() { return {addColorStop() {}}; },
    measureText: value => ({width: value.length * 9}),
    fill() { calls.push(['fill', this.fillStyle]); },
    stroke() { calls.push(['stroke', this.strokeStyle, this.lineWidth, this.lineCap, this.lineJoin]); }
  });
  return ctx;
}

function testRenderer(registry) {
  const appearance = {bodyColor: '#112233', headColor: '#456789', jointColor: '#aa5522', headSize: 1.4,
    showJoints: true, lineWidth: 4.5, face: 'happy', hair: '#211a2a', hairStyle: 'bun',
    clothingStyle: 'jacket', clothing: '#558877'};
  const actor = {id: 'stick', rig: {renderer: 'stick', height: 105}, view: 'front', appearance, attachments: [
    {id: 'glasses', asset: 'character-glasses', anchor: 'head'},
    {id: 'bag', asset: 'shopping-bag', anchor: 'right-hand', x: 4, y: 6}
  ]};
  const actors = createActorEngine([actor], {
    registry, drawAsset: (ctx, asset, pose) => ctx.calls.push(['attachment', asset.id, pose.x, pose.y, pose.rotation])
  });
  function render(view) {
    const ctx = recordingCanvas();
    actors.renderActor(ctx, 'stick', undefined, {view});
    return ctx.calls;
  }
  const packet = actors.evaluateRig('stick');
  assert.ok(Math.abs(getCharacterHeight(packet.proportions) - 105) < 1e-10);
  const {head, leftKnee} = packet.skeleton.joints;
  const front = render('front');
  assert.ok(front.some(([name, x, y, radius]) => name === 'arc' && x === 0 && y === 0 &&
    radius === packet.proportions.head * appearance.headSize));
  assert.ok(front.some(([name, x, y]) => name === 'lineTo' && x === leftKnee.x && y === leftKnee.y));
  assert.ok(front.some(([name, color, width, cap, join]) =>
    name === 'stroke' && color === appearance.bodyColor && width === appearance.lineWidth && cap === 'round' && join === 'round'));
  for (const color of [appearance.headColor, appearance.jointColor, appearance.hair]) {
    assert.ok(front.some(([name, colorUsed]) => name === 'fill' && colorUsed === color));
  }
  assert.ok(front.some(([name, color]) => name === 'stroke' && color === appearance.clothing));
  const bag = packet.attachments.find(item => item.selection.id === 'shopping-bag');
  assert.deepEqual(front.find(call => call[0] === 'attachment' && call[1] === 'shopping-bag'),
    ['attachment', 'shopping-bag', bag.pose.x, bag.pose.y, bag.pose.rotation]);
  assert.equal(packet.attachments[0].pose.y, head.y);
  for (const view of characterViews) {
    const calls = render(view);
    const faceVisible = !view.startsWith('back') && view !== 'top';
    assert.equal(calls.some(([name]) => name === 'quadraticCurveTo'), faceVisible);
    assert.equal(calls.some(([name, id]) => name === 'attachment' && id === 'character-glasses'), faceVisible);
    assert.ok(calls.some(([name, id]) => name === 'attachment' && id === 'shopping-bag'));
  }
  assert.equal(render('back').some(([name, angle]) => name === 'rotate' && Math.abs(angle) > 3), false);
  actors.updateActor('stick', {appearance: {...appearance, showJoints: false, showEyes: false, face: 'surprised'}});
  const quiet = render('front');
  assert.ok(!quiet.some(([name, color]) => name === 'fill' && color === appearance.jointColor));
  assert.ok(!quiet.some(([name, x, y]) => name === 'arc' && y < 0 && y > -3));
  assert.ok(quiet.some(([name, x, y]) => name === 'arc' && y > 3 && y < 6 && Math.abs(x) < 1));
  actors.updateActor('stick', {visible: false});
  assert.deepEqual(render('front'), []);
  assert.throws(() => createActorEngine([{...actor, appearance: {lineWidth: -1}}], {registry}), /invalid Stick appearance/);
  assert.throws(() => createActorEngine([{...actor, rig: {...actor.rig, height: 0}}], {registry}), /invalid character height/);
  assert.throws(() => createActorEngine([{...actor, rig: {...actor.rig, renderer: 'diagnostic'}}], {registry}),
    /invalid rig appearance/);

  for (const preset of characterPresets) {
    const samples = createActorEngine([{id: 'body', rig: {renderer: 'stick', preset}}], {registry});
    const ctx = recordingCanvas();
    drawStickCharacter(ctx, samples.evaluateRig('body'));
    assert.ok(ctx.calls.some(([name]) => name === 'arc'));
  }
}

function testStory(work, registry) {
  const file = 'stories/stick-character-demo.json';
  const story = JSON.parse(fs.readFileSync(file, 'utf8'));
  const plan = compileAnimationStory(story, {registry, createCanvas: () => ({getContext: recordingCanvas}), drawAsset() {}});
  const actor = (id, time) => plan.evaluate(time).actors.get(id);
  const x = (id, time) => actor(id, time)?.x;
  assert.ok(x('maya', 3) > 285 && x('dev', 3) < 1090);
  assert.equal(x('maya', 6), 510);
  assert.ok(actor('maya', 6).rigBody);
  assert.equal(x('maya', 11), 810);
  assert.ok(actor('maya', 12.65).elevation > 40);
  assert.ok(x('maya', 15) > 900 && actor('maya', 15).elevation > 0);
  assert.ok(plan.evaluate(17.7).rigs.get('maya').skeleton.joints.leftHip.rotation.pitch > 1.4);
  for (const [time, view] of [[19.7,'front'], [20.4,'right'], [21.2,'back']]) {
    assert.equal(plan.evaluate(time).rigs.get('maya').view, view);
    assert.ok(actor('maya', time).rigArms);
  }
  assert.equal(plan.evaluate(22.5).scene.transition, 'crossfade');
  const out = fs.readFileSync(generate(file, path.join(work, 'stick.html')), 'utf8');
  assert.equal(out.match(/function drawStickCharacter\(/g).length, 1);
  assert.equal(out.match(/function createCharacterRig\(/g).length, 1);
  assert.match(out, /"objects\/characterAccessory":function characterAccessory/);
  assert.doesNotMatch(out, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  new vm.Script(out.split('<script>').at(-1).split('</script>')[0]);
  const classic = fs.readFileSync(generate('stories/animation-engine-demo.json', path.join(work,'classic.html')), 'utf8');
  assert.doesNotMatch(classic, /function drawStickCharacter\(/);

  const time = 15.13;
  const first = plan.evaluate(time);
  const ctx = recordingCanvas();
  plan.render(ctx, first);
  const forward = [...ctx.calls];
  ctx.calls.length = 0;
  plan.render(ctx, plan.evaluate(3));
  ctx.calls.length = 0;
  const again = plan.evaluate(time);
  plan.render(ctx, again);
  assert.deepEqual(again, first);
  assert.deepEqual(ctx.calls, forward);
}

export function testStickCharacter(work) {
  const registry = loadAssetRegistry();
  testRenderer(registry);
  testStory(work, registry);
  const preview = fs.readFileSync(generateCharacterPreview(path.join(work, 'character-preview.html')), 'utf8');
  assert.equal(preview, fs.readFileSync('assets/character-preview.html', 'utf8'));
  for (const id of ['preset','style','view','color','width','build','face','accessory','pose','speed','skeleton']) {
    assert.ok(preview.includes('id="' + id + '"'));
  }
  assert.match(preview, /function drawStickCharacter\(/);
  assert.doesNotMatch(preview, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  new vm.Script(preview.split('<script>').at(-1).split('</script>')[0]);
}
