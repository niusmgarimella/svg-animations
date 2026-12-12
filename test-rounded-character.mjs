import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {createActorEngine} from './engine/core/actor-engine.js';
import {compileAnimationStory} from './engine/core/animation-engine.js';
import {characterViews} from './engine/characters/character-rig.js';
import {characterAppearancePresets, getCharacterAppearancePreset, roundedExpressions,
  roundedHairStyles} from './engine/characters/character-appearance-presets.js';
import {drawRoundedCharacter} from './engine/characters/renderers/rounded.js';
import {generate} from './generate.mjs';

function canvas() {
  const calls = [];
  const target = {calls, globalAlpha: 1, measureText: text => ({width: text.length * 8}),
    createLinearGradient: () => ({addColorStop() {}}),
    fill() { calls.push(['fill', this.fillStyle]); },
    stroke() { calls.push(['stroke', this.strokeStyle, this.lineWidth]); }};
  return new Proxy(target, {get: (object, key) => object[key] ?? ((...args) => calls.push([key, ...args]))});
}

function testRenderer(registry) {
  const actor = {id: 'actor', rig: {height: 116, proportions: {shoulderWidth: 30}}, view: 'front',
    expression: 'happy', appearance: {skin: '#cda874', clothing: '#289590', outlineColor: '#284857',
      eyeColor: '#157c9e', trousers: '#9e6870', shoes: '#cab574', outlineWidth: 1.7,
      limbThickness: 1.45, bodyWidth: 1.18, headSize: 1.2, shading: true, hairStyle: 'ponytail', blink: false},
    attachments: [{id: 'sunglasses', asset: 'character-sunglasses', anchor: 'head'},
      {id: 'book', asset: 'character-book', anchor: 'right-hand', y: 6}]};
  const actors = createActorEngine([actor], {
    registry, drawAsset: (ctx, selection, pose) => ctx.calls.push(['asset', selection.id, pose.x, pose.y])
  });
  function rendered(view, expression) {
    const ctx = canvas();
    actors.renderActor(ctx, 'actor', undefined, {view, expression});
    return ctx.calls;
  }
  const packet = actors.evaluateRig('actor');
  const knee = packet.skeleton.joints.rightKnee, hip = packet.skeleton.joints.rightHip;
  const before = rendered('front', 'happy');
  assert.ok(before.some(([op, , , , radius]) => op === 'ellipse' &&
    Math.abs(radius - packet.proportions.head * 1.2) < 1e-9));
  assert.ok(before.some(([op, x, y, rx]) => op === 'ellipse' &&
    x === (hip.x + knee.x) / 2 && y === (hip.y + knee.y) / 2 &&
    rx > Math.hypot(knee.x - hip.x, knee.y - hip.y) / 2), 'extends across the knee joint');
  assert.ok(before.some(([op,color,width]) => op === 'stroke' && color === '#284857' && width === 1.7));
  for (const color of ['#cda874','#289590','#9e6870','#cab574','#157c9e','#ffffff29']) {
    assert.ok(before.some(([op, used]) => op === 'fill' && used === color), color);
  }
  assert.equal(packet.expression, 'happy');
  const book = packet.attachments.find(item => item.selection.id === 'character-book');
  assert.deepEqual(before.find(([op,id]) => op === 'asset' && id === 'character-book'),
    ['asset', 'character-book', book.pose.x, book.pose.y]);
  for (const view of characterViews) {
    const visible = !view.startsWith('back') && view !== 'top';
    const calls = rendered(view, 'neutral');
    assert.equal(calls.some(([op,id]) => op === 'asset' && id === 'character-sunglasses'), visible);
    assert.equal(calls.some(([op,color]) => op === 'fill' && color === '#157c9e'), visible);
  }
  assert.equal(new Set(roundedExpressions.map(expression => JSON.stringify(rendered('front', expression)))).size, 11);
  const hair = style => {
    const previous = actors.getActor('actor').appearance;
    actors.updateActor('actor', {appearance: {...previous, hairStyle: style}});
    return JSON.stringify(rendered('front', 'happy'));
  };
  assert.equal(new Set(roundedHairStyles.map(hair)).size, roundedHairStyles.length);
  assert.throws(() => actors.updateActor('actor', {appearance: {eyeColor: 'red'}}), /invalid Rounded appearance/);
  assert.throws(() => actors.updateActor('actor', {appearance: {limbThickness: 0}}), /invalid Rounded appearance/);

  const payload = {...packet, appearance: {...packet.appearance, blink: true}, blinkPhase: 0};
  const at = time => {
    const ctx = canvas();
    drawRoundedCharacter(ctx, {...payload, time});
    return ctx.calls;
  };
  assert.notDeepEqual(at(3.8), at(4.03));
  assert.deepEqual(at(4.03), at(4.03));
  const original = actors.evaluateRig('actor').skeleton;
  actors.updateActor('actor', {rig: {...actor.rig, renderer: 'stick'}});
  assert.deepEqual(actors.evaluateRig('actor').skeleton, original);
  assert.equal(rendered('front', 'laughing').some(([op]) => op === 'ellipse'), false);
}

function testPresets(registry) {
  assert.equal(characterAppearancePresets.length, 24);
  for (const name of characterAppearancePresets) {
    const preset = getCharacterAppearancePreset(name);
    const engine = createActorEngine([{id: 'sample', rig: {appearancePreset: name}}], {registry});
    const packet = engine.evaluateRig('sample');
    assert.deepEqual(packet.appearance, preset.appearance);
    assert.equal(packet.attachments.length, preset.attachments.length);
    if (name === 'wheelchair-user') {
      assert.equal(engine.getActor('sample').pose, 'sitting');
      assert.equal(packet.attachments[0].selection.id, 'character-wheelchair');
    }
  }
  assert.throws(() => createActorEngine([{id:'sample', rig:{appearancePreset:'pilot'}}], {registry}), /unknown character appearance preset/);
}

function testExport(work, registry) {
  const file = 'stories/rounded-character-demo.json';
  const story = JSON.parse(fs.readFileSync(file, 'utf8'));
  const plan = compileAnimationStory(story, {registry, drawAsset() {}, createCanvas: () => ({getContext: canvas})});
  for (const time of [0, 1.75, 3.85, 5.52, 7.25, 8.44, 10.11, 11.99, 14.1, 15.75, 17.62]) {
    const frame = plan.evaluate(time);
    assert.deepEqual(frame.rigs.get('round-runner').skeleton, frame.rigs.get('stick-runner').skeleton);
  }
  const jump = plan.evaluate(12).actors.get('round-runner');
  assert.ok(jump.elevation > 0 && jump.x > 590);
  const gait = plan.evaluate(8.7).rigs.get('round-runner').skeleton.joints;
  assert.notEqual(gait.leftKnee.rotation.pitch, gait.rightKnee.rotation.pitch);
  assert.notEqual(gait.leftElbow.rotation.pitch, gait.rightElbow.rotation.pitch);
  const at = time => plan.evaluate(time).rigs.get('teacher');
  assert.equal(at(19.8).expression, 'happy');
  assert.equal(at(21.4).expression, 'confused');
  assert.equal(at(28.4).expression, 'laughing');
  assert.equal(at(33.4).expression, 'sleeping');
  assert.ok(plan.evaluate(23).camera.zoom > 1);
  assert.deepEqual(at(22), at(22));
  const ctx = canvas();
  const captured = time => {
    ctx.calls.length = 0;
    plan.render(ctx, plan.evaluate(time));
    return [...ctx.calls];
  };
  const expected = captured(12);
  captured(25);
  assert.deepEqual(captured(12), expected);
  const html = fs.readFileSync(generate(file, path.join(work, 'rounded.html')), 'utf8');
  assert.equal(html.match(/function drawRoundedCharacter\(/g).length, 1);
  assert.equal(html.match(/function drawStickCharacter\(/g).length, 1);
  assert.equal(html.match(/function createCharacterRig\(/g).length, 1);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  new vm.Script(html.split('<script>').at(-1).split('</script>')[0]);
  const preview = fs.readFileSync('assets/character-preview.html','utf8');
  for (const hint of ['Rounded + Stick', 'Classic SVG', 'id="skin"', 'id="hair"', 'id="hair-style"', 'id="limb"']) {
    assert.ok(preview.includes(hint), hint);
  }
}

export function testRoundedCharacter(work) {
  const registry = loadAssetRegistry();
  testRenderer(registry);
  testPresets(registry);
  testExport(work, registry);
}
