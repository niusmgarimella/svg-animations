import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {characterAnchors, characterViews, createCharacterRig} from './engine/characters/character-rig.js';
import {characterPoseNames, mixCharacterPoses, sampleCharacterPose} from './engine/characters/character-poses.js';
import {characterPresets, getCharacterProportions} from './engine/characters/character-presets.js';
import {createActorEngine} from './engine/core/actor-engine.js';
import {createAnimationEngine, compileAnimationStory} from './engine/core/animation-engine.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generate} from './generate.mjs';

export const characterRigFixture = {
  template: 'scene-engine', title: 'Character Rig Verification', resolution: {width: 960, height: 540},
  camera: {minZoom: 1, maxZoom: 2, bounds: {minX: 0, minY: 0, maxX: 960, maxY: 540}},
  actors: [
    {id: 'rigged', rig: {preset: 'adult-woman', build: 'athletic'}, view: 'right', x: 260, y: 399, scale: 1.65,
      appearance: {clothing: '#54b4a8', trousers: '#879fc7'},
      attachments: [{id: 'bag', asset: 'shopping-bag', anchor: 'right-hand', x: 4, y: 8, scale: .45}]},
    {id: 'classic', asset: 'man', view: 'front', x: 765, y: 280, scale: 3}
  ],
  scenes: [
    {id: 'practice', background: {type: 'linear-gradient', space: 'world', from: [0, 0], to: [0, 1],
      stops: [[0, '#1e4562'], [.735, '#2c5165'], [.735, '#253842'], [1, '#182e3d']]},
    layers: [{zIndex: 0, elements: [{actor: 'rigged', x: 0, y: 0}, {actor: 'classic', x: 0, y: 0}]}]},
    {id: 'end', background: {type: 'solid', color: '#182e3d'}, layers: []}
  ],
  timeline: {duration: 10, actions: [
    {id: 'open', type: 'scene', duration: 0, params: {scene: 'practice'}},
    {id: 'title', type: 'text', duration: 2, params: {text: 'Articulated motion', x: 480, y: 50, size: 34}},
    {id: 'walk', type: 'walk', actor: 'rigged', start: .5, duration: 2, params: {to: [400, 399],
      rig: {strideLength: 40, armSwing: .5}}},
    {id: 'wave', type: 'wave', actor: 'rigged', start: 1, duration: 1.4},
    {id: 'sprint', type: 'run', actor: 'rigged', dependsOn: ['walk'], duration: 1.5,
      params: {to: [500, 399], rig: {variant: 'sprinting', cycleDuration: .5}}},
    {id: 'hop', type: 'jump', actor: 'rigged', dependsOn: ['sprint'], duration: 1.4,
      params: {height: 80, displacement: [130, 0], projection: 'side', landing: {duration: .3}}},
    {id: 'in-place', type: 'run', actor: 'rigged', dependsOn: ['hop'], duration: 1.4,
      params: {rig: {variant: 'running-in-place'}}},
    {id: 'look', type: 'pose', actor: 'rigged', dependsOn: ['hop'], duration: 1.25, params: {to: 'nodding'}},
    {id: 'follow', type: 'camera', start: .5, duration: 6.2, params: {mode: 'follow', target: 'rigged', offset: [0, -80]}},
    {id: 'zoom', type: 'camera', start: .5, duration: 1.5, params: {mode: 'zoom', to: 1.35}},
    {id: 'sit', type: 'sit', actor: 'rigged', dependsOn: ['in-place'], duration: .6},
    {id: 'stand', type: 'stand', actor: 'rigged', dependsOn: ['sit'], duration: .7},
    {id: 'close', type: 'scene', dependsOn: ['stand'], duration: .5, params: {scene: 'end', transition: 'crossfade'}},
    {id: 'end-card', type: 'text', dependsOn: ['close'], duration: 1.4,
      params: {text: 'Motion, joints, and attachments', x: 480, y: 245, size: 42}}
  ]},
  subtitles: [[.5, 2.5, 'Walking and waving'], [2.5, 4, 'Sprinting'], [4, 5.4, 'Jump and land'],
    [5.4, 6.8, 'Running in place']]
};

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

function testSkeleton() {
  const rig = createCharacterRig({preset: 'adult-woman', build: 'slim', proportions: {forearm: 24},
    limits: {rightElbow: {pitch: [0, .6]}}});
  const still = rig.evaluate();
  assert.equal(Object.keys(still.joints).length, 22);
  assert.deepEqual(Object.keys(still.anchors), Object.keys(characterAnchors));
  assert.equal(rig.proportions.forearm, 24);
  assert.equal(still.joints.leftFoot.y, 0);
  const pose = {joints: {rightShoulder: {pitch: .6, roll: -.5}, rightElbow: {pitch: 1.4}}};
  const side = rig.evaluate(pose, 'right');
  assert.equal(side.joints.rightElbow.rotation.pitch, .6);
  near(Math.hypot(...side.joints.rightWrist.position.map((value, i) => value - side.joints.rightElbow.position[i])), 24);
  assert.notDeepEqual(side.joints.rightHand.position, still.joints.rightHand.position);
  const opposite = rig.evaluate(pose, 'left');
  near(side.joints.rightHand.x, -opposite.joints.rightHand.x);
  assert.notEqual(side.joints.rightHand.depth, opposite.joints.rightHand.depth);
  assert.equal(rig.evaluate(pose, 'top').joints.neck.visible, false);
  assert.equal(new Set(characterViews.map(view => JSON.stringify(rig.evaluate(pose, view).joints.rightHand))).size, 9);
  for (const view of characterViews) {
    const frame = rig.evaluate(pose, view);
    assert.ok(frame.segments.every((segment, i, all) => !i || all[i - 1].depth <= segment.depth));
    assert.equal(frame.anchors['right-hand'].joint, 'rightHand');
  }
  assert.equal(characterPresets.length, 11);
  for (const preset of characterPresets) assert.ok(Object.values(getCharacterProportions(preset)).every(value => value > 0));
  assert.notDeepEqual(getCharacterProportions('boy'), getCharacterProportions('adult-man'));
  assert.throws(() => createCharacterRig({proportions: {thigh: -2}}), /invalid proportion thigh/);
  assert.throws(() => createCharacterRig({limits: {rightElbow: {pitch: [1, 0]}}}), /invalid joint limit/);
  assert.throws(() => rig.evaluate({joints: {rightElbow: {pitch: NaN}}}), /invalid rotation/);
  assert.throws(() => rig.evaluate({}, 'side'), /unknown character view/);
  for (const name of characterPoseNames) {
    assert.ok(rig.evaluate(sampleCharacterPose(name, .35, {progress: .5}), 'front-right').segments.length > 0);
  }
  assert.notDeepEqual(sampleCharacterPose('walking', .3), sampleCharacterPose('walking', .6));
  assert.deepEqual(sampleCharacterPose('walking', .3), sampleCharacterPose('walking-in-place', .3));
  assert.notDeepEqual(sampleCharacterPose('jump-forward'), sampleCharacterPose('jump-backward'));
  const clapping = createCharacterRig();
  const gap = seconds => {
    const {leftHand, rightHand} = clapping.evaluate(sampleCharacterPose('clapping', seconds)).joints;
    return Math.abs(leftHand.x - rightHand.x);
  };
  assert.ok(gap(0) < 1 && gap(.425) > 20, 'hands make contact then separate');
  const fallen = rig.evaluate(sampleCharacterPose('falling'));
  assert.ok(Object.values(fallen.joints).every(joint => joint.y <= 1e-7));
  near(mixCharacterPoses({joints: {head: {pitch: 0}}}, {joints: {head: {pitch: 1}}}, .25).joints.head.pitch, .25);
}

function testGait(registry) {
  const rig = createCharacterRig();
  for (const [name, cycle, stance] of [['walking', 1.1, .60], ['running', .69, .44], ['sprinting', .53, .38]]) {
    const sample = (phase, view) => rig.evaluate(sampleCharacterPose(name, phase * cycle), view).joints;
    const contact = sample(0, 'right');
    const plant = sample(stance / 2, 'right');
    const push = sample(stance, 'right');
    assert.ok(contact.leftFoot.x > plant.leftFoot.x && plant.leftFoot.x > push.leftFoot.x, name + ' stance');
    const swing = sample(stance + (1 - stance) * .34, 'right');
    const reach = sample(.98, 'right');
    assert.ok(push.leftFoot.x < swing.leftFoot.x && swing.leftFoot.x < reach.leftFoot.x, name + ' swing');
    assert.ok(swing.leftFoot.y < plant.leftFoot.y - 2, name + ' foot clears the ground');
    assert.ok(swing.leftKnee.rotation.pitch < -.5 && reach.leftKnee.rotation.pitch > -.2, name + ' flex and extension');
    assert.ok(contact.leftShoulder.rotation.pitch < 0 && push.leftShoulder.rotation.pitch > 0, name + ' arm opposition');
    for (const phase of [.15, .7, .94]) {
      const right = sample(phase, 'right'), left = sample(phase, 'left');
      near(right.leftFoot.x, -left.leftFoot.x);
      near(right.leftFoot.y, left.leftFoot.y);
      near(sample(phase, 'front').leftFoot.depth, -sample(phase, 'back').leftFoot.depth);
      near(sample(phase, 'front-right').leftFoot.x - sample(phase, 'front').leftFoot.x * Math.SQRT1_2,
        right.leftFoot.x * Math.SQRT1_2);
    }
  }

  const styles = ['stick', 'rounded'];
  function exercise(type, to, params = {}, schedule = {}) {
    return compileAnimationStory({template: 'scene-engine', title: 'Gait regression', resolution: {width: 960, height: 540},
      actors: styles.map(renderer => ({id: renderer, x: 400, y: 270, scale: 1.5, rig: {renderer}})),
      scenes: [{id: 'track', start: 0, end: 6, background: {type: 'solid', color: '#FFFFFF'}, layers: []}],
      timeline: {duration: 6, actions: styles.map(actor => ({id: actor + '-gait', actor, type, duration: 3,
        ...schedule, params: {to, ...params}}))}
    }, {registry});
  }
  const footX = (frame, actor) => frame.actors.get(actor).x + frame.rigs.get(actor).skeleton.joints.leftFoot.x * 1.5;
  for (const [to, view] of [[[625, 270], 'right'], [[175, 270], 'left'], [[400, 495], 'front'],
    [[400, 45], 'back'], [[550, 420], 'front-right'], [[250, 120], 'back-left']]) {
    const plan = exercise('walk', to);
    const first = plan.evaluate(1.25), second = plan.evaluate(1.45);
    for (const actor of styles) {
      assert.equal(first.rigs.get(actor).view, view);
      const before = first.rigs.get(actor).skeleton.joints.leftFoot;
      const after = second.rigs.get(actor).skeleton.joints.leftFoot;
      assert.ok(after.position[2] < before.position[2], view + ' stance moves backward in model space');
      if (view === 'right' || view === 'left') near(footX(first, actor), footX(second, actor));
    }
    assert.deepEqual(first.rigs.get('stick').skeleton, first.rigs.get('rounded').skeleton);
    assert.deepEqual(plan.evaluate(1.25), first);
  }

  for (const [params, cycle] of [[{}, .69], [{rig: {variant: 'sprinting'}}, .53]]) {
    for (const x of [175, 625]) {
      const run = exercise('run', [x, 270], params);
      const first = run.evaluate(cycle * 1.15), second = run.evaluate(cycle * 1.3);
      for (const actor of styles) near(footX(first, actor), footX(second, actor));
    }
  }
  for (const [type, variant] of [['walk', 'walking-in-place'], ['run', 'running-in-place']]) {
    const plan = exercise(type, undefined, {rig: {variant}});
    const first = plan.evaluate(.28), second = plan.evaluate(.49);
    for (const actor of styles) {
      assert.equal(first.actors.get(actor).x ?? 400, second.actors.get(actor).x ?? 400);
      assert.notDeepEqual(first.rigs.get(actor).skeleton.joints.leftFoot, second.rigs.get(actor).skeleton.joints.leftFoot);
    }
  }

  const eased = exercise('walk', [625, 270], {easing: 'ease-in'});
  near(footX(eased.evaluate(.6), 'stick'), footX(eased.evaluate(.8), 'stick'));
  const returning = exercise('walk', [625, 270], {}, {repeat: 1, direction: 'ping-pong'});
  const first = returning.evaluate(4.25), second = returning.evaluate(4.45);
  assert.equal(first.rigs.get('stick').view, 'left');
  near(footX(first, 'stick'), footX(second, 'stick'));
}

function testIntegration(registry) {
  const story = characterRigFixture;
  const plan = compileAnimationStory(story, {registry});
  const frame = plan.evaluate(1.65), packet = frame.rigs.get('rigged');
  assert.ok(frame.actors.get('rigged').x > 260);
  assert.ok(frame.actors.get('rigged').rigBody);
  assert.ok(frame.actors.get('rigged').rigArms);
  assert.equal(frame.rigs.has('classic'), false);
  const anchor = packet.skeleton.anchors['right-hand'];
  const bag = packet.attachments[0].pose;
  near(bag.x, anchor.x + anchor.axisX.x * 4 + anchor.axisY.x * 8);
  near(bag.y, anchor.y + anchor.axisX.y * 4 + anchor.axisY.y * 8);
  near(bag.rotation, anchor.angle);
  assert.equal(frame.camera.zoom > 1, true);
  assert.ok(plan.evaluate(4.5).actors.get('rigged').elevation > 0);
  assert.deepEqual(plan.evaluate(4.5).rigs.get('rigged').skeleton.groundContact, []);
  assert.equal(plan.evaluate(5.7).actors.get('rigged').x, 630);
  assert.ok(plan.evaluate(5.7).actors.get('rigged').rigHead);
  assert.ok(plan.evaluate(7.4).rigs.get('rigged').skeleton.joints.leftHip.rotation.pitch > 1.4);
  near(plan.evaluate(8.1).rigs.get('rigged').skeleton.joints.leftHip.rotation.pitch, 0);
  assert.equal(plan.evaluate(8.2).scene.transition, 'crossfade');
  assert.deepEqual(plan.evaluate(1.65), frame);
  const assetIds = Object.values(plan.requirements.slots).map(selection => selection.id);
  assert.ok(assetIds.includes('shopping-bag') && assetIds.includes('man'));
  assert.throws(() => compileAnimationStory({...story, actors: [{...story.actors[0], asset: 'man'}, story.actors[1]]},
    {registry}), /choose one of rig or asset/);

  const custom = createActorEngine([{id: 'custom', rig: {renderer: 'alternate'}}], {
    registry, characterRenderers: {alternate(ctx, value) { assert.equal(value.view, 'front'); ctx.rendered = value; }}
  });
  const ctx = {save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, globalAlpha: 1};
  custom.renderActor(ctx, 'custom');
  assert.ok(ctx.rendered.skeleton.joints.leftHand);
  assert.throws(() => createActorEngine([{id: 'custom', rig: {renderer: 'alternate'}}], {registry}), /unknown character renderer/);
  assert.throws(() => createActorEngine([{id: 'custom', rig: {joints: {missing: {yaw: 0}}}}], {registry}), /invalid rotation/);
  const malformed = structuredClone(story);
  malformed.timeline.actions.find(action => action.id === 'sprint').params.rig.variant = 'waving';
  assert.throws(() => compileAnimationStory(malformed, {registry}), /variant waving is unavailable for run/);
  malformed.timeline.actions.find(action => action.id === 'sprint').params.rig.variant = 'sprinting';
  malformed.timeline.actions.find(action => action.id === 'wave').actor = 'classic';
  assert.doesNotThrow(() => compileAnimationStory(malformed, {registry}));
  malformed.timeline.actions.push({id: 'overlap', type: 'pose', actor: 'rigged', start: 1, duration: .5,
    params: {to: 'crouching'}});
  assert.throws(() => compileAnimationStory(malformed, {registry}), /overlap: overlaps walk on rigged.rigBody/);
}

async function testStandalone(work, registry) {
  const source = path.join(work, 'character-rig.json');
  fs.writeFileSync(source, JSON.stringify(characterRigFixture));
  const html = fs.readFileSync(generate(source, path.join(work, 'character-rig.html')), 'utf8');
  assert.equal(html.match(/function createCharacterRig\(/g).length, 1);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  const artwork = [];
  const context = new Proxy({
    globalAlpha: 1, drawImage(image) { artwork.push(image.src); },
    createLinearGradient: () => ({addColorStop() {}}), measureText: text => ({width: text.length * 8})
  }, {get: (target, key) => target[key] ?? (() => {})});
  const elements = {c: {getContext: () => context}, speed: {append() {}},
    pp: {}, rp: {}, snd: {}, tm: {}, seek: {}, hint: {style: {}, setAttribute() {}}};
  const runtime = {structuredClone, window: {}, addEventListener() {},
    document: {getElementById: id => elements[id], createElement: () => ({getContext: () => context})},
    Image: class {async decode() {}}, performance: {now: () => 0}};
  const browser = vm.createContext({...runtime});
  vm.runInContext(html.split('<script>').at(-1).split('</script>')[0], browser);
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  assert.ok(artwork.some(src => src?.startsWith('data:image/svg+xml')));

  const pure = structuredClone(characterRigFixture);
  pure.actors.pop();
  delete pure.actors[0].attachments;
  pure.scenes[0].layers[0].elements.pop();
  fs.writeFileSync(source, JSON.stringify(pure));
  const pureHtml = fs.readFileSync(generate(source, path.join(work, 'rig-without-artwork.html')), 'utf8');
  assert.doesNotMatch(pureHtml, /function svgMarkup|data:image\//);
  vm.runInNewContext(pureHtml.split('<script>').at(-1).split('</script>')[0], {...runtime});
  assert.equal(elements.pp.disabled, false);
  const engine = createAnimationEngine(characterRigFixture, {registry, drawAsset() {}});
  await engine.initialize();
  const first = engine.evaluate(4.5);
  engine.seek(4.5);
  engine.seek(1);
  engine.replay();
  engine.seek(4.5);
  assert.deepEqual(engine.evaluate(), first);
  engine.destroy();
}

export async function testCharacterRig(work) {
  const registry = loadAssetRegistry();
  testSkeleton();
  testGait(registry);
  testIntegration(registry);
  await testStandalone(work, registry);
}
