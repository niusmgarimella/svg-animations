import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createActorEngine} from './engine/core/actor-engine.js';
import {createMotionEngine, easeMotion, sampleMotionPath, validateMotionConfig} from './engine/core/motion-engine.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generate, validate} from './generate.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
const point = (actual, expected) => { actual.forEach((value, i) => close(value, expected[i])); };
const move = (patch = {}) => ({
  id: 'go', actor: 'person', type: 'move', start: 2, duration: 2, to: [100, 20], ...patch
});

function testEasingAndPaths() {
  for (const name of ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'bounce', 'elastic', 'step']) {
    assert.equal(easeMotion(name, 0), 0);
    assert.equal(easeMotion(name, 1), 1);
    assert.ok(Number.isFinite(easeMotion(name, 0.4)));
  }
  assert.equal(easeMotion('ease-in', 0.5), 0.25);
  assert.equal(easeMotion('ease-out', 0.5), 0.75);
  assert.equal(easeMotion('ease-in-out', 0.25), 0.0625);
  assert.equal(easeMotion('step', 0.999), 0);
  assert.ok(easeMotion('elastic', 0.15) > 1);
  assert.ok(easeMotion('bounce', 0.4) < easeMotion('bounce', 0.35));
  assert.throws(() => easeMotion('spring', 0.1), /easing: unknown/);

  const straight = {type: 'linear', from: [0, 0], to: [10, 20]};
  const bend = {type: 'quadratic', from: [10, 20], control: [10, 0], to: [20, 0]};
  point(sampleMotionPath(straight, 0.5), [5, 10]);
  point(sampleMotionPath(bend, 0.5), [12.5, 5]);
  point(sampleMotionPath({type: 'cubic', from: [0, 0], control1: [0, 12], control2: [12, 12], to: [12, 0]}, 0.5),
    [6, 9]);
  point(sampleMotionPath({type: 'circular', center: [1, 2], radius: 5, startAngle: 0, endAngle: Math.PI}, 0.5),
    [1, 7]);
  point(sampleMotionPath({type: 'waypoints', points: [[0, 0], [1, 0], [1, 3]]}, 0.5), [1, 1]);
  point(sampleMotionPath({type: 'zigzag', from: [0, 0], to: [10, 0], amplitude: 2, teeth: 1}, 0.5), [5, 2]);
  point(sampleMotionPath({type: 'custom', segments: [straight, bend]}, 0.75), [12.5, 5]);
  assert.throws(() => sampleMotionPath({type: 'custom', segments: [bend, straight]}, 0.5), /previous segment end/);
  assert.throws(() => sampleMotionPath({type: 'waypoints', points: [[0, 0], [0, 0]]}, 0.5), /distinct/);
}

function testEvaluation(actors) {
  const options = {duration: 20, actors};
  const list = [
    move({autoFace: 'directional'}),
    move({id: 'opacity', type: 'fade', start: 2, duration: 4, to: 0}),
    move({id: 'heading', type: 'rotate', start: 2, duration: 4, from: 0, to: Math.PI}),
    move({id: 'override', start: 3, duration: 1, to: [200, 20]}),
    move({id: 'same-start', start: 3, duration: 1, to: [300, 20], keyframes: [{at: 0.5, state: {expression: 'happy'}}]}),
    move({id: 'tween', type: 'scale', start: 4, duration: 2, to: 3,
      keyframes: [{at: 0.25, state: {scale: 2, flipY: true}}, {at: 0.75, state: {scale: 4}}]}),
    move({id: 'ping', actor: 'car', start: 6, duration: 2, to: [100, 0], repeat: 1, pingPong: true, autoFace: 'top'}),
    move({id: 'looping', actor: 'car', start: 12, duration: 2, to: [100, 0], loop: true, final: {visible: false}})
  ];
  const engine = createMotionEngine(list, options);
  const state = (time, id = 'person') => engine.evaluate(time).get(id);
  assert.equal(validateMotionConfig(list, options), list);
  assert.deepEqual(state(-1), {});
  assert.equal(state(2).x, 0);
  assert.equal(state(2).view, 'right');
  close(state(2.5).x, 25);
  close(state(2.5).opacity, 0.875);
  close(state(2.5).rotation, Math.PI / 8);
  assert.equal(state(3).x, 50);
  close(state(3.5).x, 175);
  assert.equal(state(3.25).expression, undefined);
  assert.equal(state(3.5).expression, 'happy');
  assert.equal(state(4).x, 300);
  assert.equal(state(4.75).flipY, true);
  close(state(5).scale, 3);
  assert.equal(state(5.5).scale, 4);
  assert.equal(state(6).scale, 3);
  assert.equal(state(6).opacity, 0);
  assert.equal(state(7, 'car').x, 50);
  close(state(7, 'car').rotation, Math.PI / 2);
  assert.equal(state(8, 'car').x, 100);
  assert.equal(state(8, 'car').facingDirection, 'left');
  close(state(9, 'car').rotation, -Math.PI / 2);
  assert.equal(state(10, 'car').x, 0);
  assert.equal(state(13, 'car').x, 50);
  assert.equal(state(14, 'car').x, 0);
  assert.equal(state(99, 'car').visible, undefined);
  assert.deepEqual(state(3.5), state(3.5));
  const expected = state(3.75);
  state(19);
  state(0);
  assert.deepEqual(state(3.75), expected);
  list[0].to[0] = 900;
  assert.equal(state(2.5).x, 25);
  assert.equal(actors.getActor('person').x, 0);
  assert.ok(engine.getAssetRequirements().ids.includes('happy'));
  assert.throws(() => engine.evaluate(NaN), /time: expected a finite/);
  const earlier = move({id: 'earlier', start: 0, duration: 4, to: [80, 20]});
  const later = move({id: 'later', start: 1, duration: 1, to: [90, 20]});
  const reversedOrder = createMotionEngine([later, earlier], options);
  assert.equal(reversedOrder.evaluate(3).get('person').x, 90);

  const animation = createMotionEngine([
    move({type: 'move', start: 0, duration: 1, initial: {x: 20, expression: null}, to: [60, 0],
      final: {x: 80, expression: 'worried'}}),
    move({id: 'jump', type: 'jump', start: 1, duration: 2, height: 25, to: [100, 0]})
  ], options);
  assert.equal(animation.evaluate(0).get('person').expression, null);
  assert.equal(animation.evaluate(0.5).get('person').x, 40);
  assert.deepEqual(animation.evaluate(2).get('person'), {
    x: 90, y: 0, elevation: 25, visual: {x: 0, y: -25, scaleX: 1, scaleY: 1}, expression: 'worried'
  });
}

function testMotionTypesAndViews(actors) {
  const options = {duration: 4, actors};
  const character = (type, fields = {}) => createMotionEngine([move({type, start: 0, duration: 2, ...fields})], options);
  for (const [direction, target, view] of [
    ['up', [0, -10], 'back'], ['up-right', [10, -10], 'back-right'], ['right', [10, 0], 'right'],
    ['down-right', [10, 10], 'front-right'], ['down', [0, 10], 'front'], ['down-left', [-10, 10], 'front-left'],
    ['left', [-10, 0], 'left'], ['up-left', [-10, -10], 'back-left']
  ]) {
    const result = character('walk', {to: target, autoFace: 'directional'}).evaluate(0.5).get('person');
    assert.equal(result.view, view);
    assert.equal(result.facingDirection, direction);
    assert.equal(result.rotation, undefined);
  }
  assert.equal(character('walk').evaluate(0.28).get('person').pose, 'stride-left');
  assert.equal(character('run').evaluate(0.28).get('person').pose, 'stride-right');
  assert.equal(character('run').evaluate(2).get('person').pose, 'standing');
  assert.equal(character('move', {autoFace: 'top'}).evaluate(1).get('person').view, 'top');
  assert.equal(character('move', {actor: 'legacy', to: [30, 0], autoFace: 'directional'}).evaluate(1).get('legacy').view, 'top');
  assert.equal(character('wave', {to: undefined}).evaluate(1).get('person').gesture, 'wave');
  assert.equal(character('wave', {to: undefined}).evaluate(2).get('person').gesture, 'none');
  assert.equal(character('sit', {to: undefined}).evaluate(2).get('person').scale, 0.85);
  assert.equal(character('stand', {to: undefined}).evaluate(2).get('person').scale, 1);
  assert.notEqual(character('dance', {to: undefined}).evaluate(0.33).get('person').rotation, 0);
  assert.equal(character('flip', {to: undefined}).evaluate(2).get('person').flipX, true);
  assert.equal(character('appear', {to: undefined}).evaluate(0).get('person').visible, true);
  assert.equal(character('disappear', {to: undefined}).evaluate(2).get('person').visible, false);
  for (const [type, x, angle] of [['drive', 50, Math.PI / 2], ['accelerate', 25, Math.PI / 2],
    ['decelerate', 75, Math.PI / 2], ['brake', 75, Math.PI / 2], ['reverse', 50, 3 * Math.PI / 2],
    ['turn', 50, Math.PI / 2]]) {
    const result = character(type, {actor: 'car', to: [100, 0]}).evaluate(1).get('car');
    close(result.x, x);
    close(result.rotation, angle);
  }
  assert.equal(character('stop', {actor: 'car', to: undefined}).evaluate(1).get('car').x, 0);
  const turn = character('turn', {actor: 'car', to: Math.PI}).evaluate(1).get('car');
  close(turn.rotation, Math.PI / 2);
  const pathMotion = character('path', {to: undefined,
    path: {type: 'quadratic', from: [0, 0], control: [0, 20], to: [20, 20]}});
  point(['x', 'y'].map(key => pathMotion.evaluate(1).get('person')[key]), [5, 15]);
}

function testInvalid(actors) {
  const options = {duration: 10, actors};
  for (const [patch, error] of [
    [{id: '!'}, /\.id/], [{actor: 'missing'}, /\.actor: unknown/], [{type: 'teleport'}, /\.type/],
    [{start: -1}, /\.start/], [{start: 10}, /\.start/], [{duration: 0}, /\.duration/],
    [{duration: Infinity}, /\.duration/], [{easing: 'instant'}, /\.easing/], [{repeat: -1}, /\.repeat/],
    [{repeat: 1.2}, /\.repeat/], [{loop: 1}, /\.loop/], [{pingPong: 'true'}, /\.pingPong/],
    [{autoFace: 'front'}, /\.autoFace/], [{to: [1, Infinity]}, /\.to\[1\]/],
    [{to: undefined, path: {type: 'circular', center: [0, 0], radius: 0, startAngle: 0, endAngle: 1}}, /positive radius/],
    [{to: undefined, path: {type: 'line', from: [0, 0], to: [1, 1]}}, /unknown path/],
    [{to: undefined, path: {type: 'linear', from: [0, 0], to: [1, 1]},
      keyframes: [{at: 0.5, state: {x: 2}}]}, /cannot also use a path/],
    [{keyframes: [{at: 0.5, state: {x: 1}}, {at: 0.5, state: {x: 2}}]}, /strictly increasing/],
    [{keyframes: [{at: 0.5, state: {pose: 'unsupported'}}]}, /does not support pose/],
    [{keyframes: [{at: 0.5, state: {view: 'top'}}], actor: 'object'}, /has no artwork for top/],
    [{final: {expression: 'missing'}}, /unknown asset/],
    [{initial: {opacity: -1}}, /\.initial.opacity/],
    [{mystery: 2}, /mystery: unknown/]
  ]) assert.throws(() => createMotionEngine([move(patch)], options), error);
  assert.throws(() => createMotionEngine([move(), move()], options), /duplicate|unique lowercase/);
  assert.throws(() => createMotionEngine({}, options), /expected an array/);
}

function testJumps() {
  const actors = createActorEngine([
    {id: 'jumper', asset: 'woman', x: 100, y: 200, view: 'right', facingDirection: 'right'},
    {id: 'overhead', asset: 'woman', x: 100, y: 200, view: 'top'}
  ], {registry: loadAssetRegistry()});
  const options = {duration: 8, actors};
  const jump = (fields = {}) => ({id: 'jump', actor: 'jumper', type: 'jump', start: 1, duration: 2, height: 80, ...fields});
  const neutral = {x: 0, y: 0, scaleX: 1, scaleY: 1};
  const vertical = createMotionEngine([jump()], options);
  const renderState = (engine, time, id = 'jumper') => ({...actors.getActor(id), ...engine.evaluate(time).get(id)});
  for (const time of [0, 1, 2, 3, 8]) {
    const state = renderState(vertical, time);
    point([state.x, state.y], [100, 200]);
    assert.equal(state.elevation, time === 0 ? undefined : time === 2 ? 80 : 0);
  }
  assert.deepEqual(renderState(vertical, 2).visual, {...neutral, y: -80});
  assert.deepEqual(renderState(vertical, 3).visual, neutral);

  for (const [delta, midpoint, landing] of [
    [[60, 0], [130, 200], [160, 200]],
    [[-60, 0], [70, 200], [40, 200]],
    [[60, -40], [130, 180], [160, 160]]
  ]) {
    const engine = createMotionEngine([jump({displacement: delta})], options);
    const middle = renderState(engine, 2), end = renderState(engine, 3);
    point([middle.x, middle.y], midpoint);
    point([end.x, end.y], landing);
    assert.equal(middle.view, 'right');
    assert.equal(middle.facingDirection, 'right');
    assert.equal(middle.elevation, 80);
    assert.equal(end.elevation, 0);
  }

  const overhead = createMotionEngine([jump({actor: 'overhead', displacement: [60, -40], easing: 'ease-in'})], options);
  const top = renderState(overhead, 2, 'overhead');
  point([top.x, top.y], [115, 190]);
  close(top.elevation, 80);
  point([top.visual.x, top.visual.y], [0, 0]);
  close(top.visual.scaleX, 1.08);
  close(top.visual.scaleY, 1.08);
  const perspective = createMotionEngine([jump({projection: {axis: [0.25, -0.5], scale: 0.002}})], options);
  const projected = renderState(perspective, 2);
  point([projected.x, projected.y], [100, 200]);
  point([projected.visual.x, projected.visual.y], [20, -40]);
  close(projected.visual.scaleX, 1.16);

  const repeats = createMotionEngine([jump({repeat: 2, takeoffPose: 'stride-left', landingPose: 'stride-right',
    landing: {duration: 0.4, squash: 0.3, stretch: 0.2}})], options);
  for (const start of [1, 3, 5]) {
    assert.equal(renderState(repeats, start + 0.05).pose, 'stride-left');
    close(renderState(repeats, start + 0.8).elevation, 80);
    const contact = renderState(repeats, start + 1.61);
    assert.equal(contact.pose, 'stride-right');
    assert.equal(contact.elevation, 0);
    point([contact.x, contact.y], [100, 200]);
    const compression = renderState(repeats, start + 1.7).visual;
    const rebound = renderState(repeats, start + 1.9).visual;
    assert.ok(compression.scaleY < 1 && compression.scaleX > 1);
    assert.ok(rebound.scaleY > 1 && rebound.scaleX < 1);
    close(compression.scaleX * compression.scaleY, 1);
  }
  assert.deepEqual(renderState(repeats, 7).visual, neutral);
  assert.equal(renderState(repeats, 7).pose, 'stride-right');
  assert.ok(repeats.getAssetRequirements().selections.some(selection => selection.config?.pose === 'stride-left'));
  assert.ok(repeats.getAssetRequirements().selections.some(selection => selection.config?.pose === 'stride-right'));

  const pingPong = createMotionEngine([jump({repeat: 1, pingPong: true, displacement: [60, -40],
    landing: {duration: 0.4}})], options);
  point([renderState(pingPong, 3).x, renderState(pingPong, 3).y], [160, 160]);
  const returnFrame = renderState(pingPong, 3.8);
  point([returnFrame.x, returnFrame.y], [130, 180]);
  close(returnFrame.elevation, 80);
  point([renderState(pingPong, 5).x, renderState(pingPong, 5).y], [100, 200]);
  pingPong.evaluate(8);
  pingPong.evaluate(0);
  assert.deepEqual(renderState(pingPong, 3.8), returnFrame);
  point([actors.getActor('jumper').x, actors.getActor('jumper').y], [100, 200]);

  const simultaneous = createMotionEngine([
    move({actor: 'jumper', start: 0, duration: 4, to: [180, 200]}), jump()
  ], options);
  const airborne = renderState(simultaneous, 2);
  point([airborne.x, airborne.y], [140, 200]);
  assert.equal(airborne.elevation, 80);
  assert.equal(renderState(simultaneous, 3).x, 160);

  for (const [patch, pattern] of [
    [{duration: 0}, /\.duration/], [{height: -1}, /height/],
    [{displacement: [Infinity, 0]}, /\.displacement/],
    [{displacement: [1, 2], to: [12, 18]}, /use displacement/],
    [{displacement: [1, 2], keyframes: [{at: 0.5, state: {y: 300}}]}, /use displacement/],
    [{projection: {axis: [1]}}, /\.projection\.axis/],
    [{projection: {axis: [0, -1], scale: -1}}, /\.projection\.scale/],
    [{takeoffPose: 'unsupported'}, /\.takeoffPose/], [{landingPose: 'unsupported'}, /\.landingPose/],
    [{landing: {duration: 2}}, /\.landing\.duration/],
    [{landing: {squash: 1}}, /\.landing\.squash/],
    [{landing: {stretch: -1}}, /\.landing\.stretch/],
    [{type: 'move', height: undefined, to: [120, 200], landing: {}}, /requires a jump motion/]
  ]) assert.throws(() => createMotionEngine([jump(patch)], options), pattern);
}

async function testMotionExport(work) {
  const source = 'stories/motion-engine-demo.json';
  const story = JSON.parse(fs.readFileSync(source, 'utf8'));
  assert.throws(() => validate({...story, actors: undefined, scenes: story.scenes.map(scene => ({...scene, layers: []}))}),
    /expected an Actor Engine/);
  const actors = createActorEngine(story.actors, {registry: loadAssetRegistry()});
  const motion = createMotionEngine(story.motions, {duration: 24, actors});
  const preloaded = new Set(motion.getAssetRequirements().selections.map(selection => JSON.stringify(selection)));
  for (let tick = 0; tick <= 480; tick++) {
    for (const [id, override] of motion.evaluate(tick / 20)) {
      assert.ok(actors.getRenderAssets(id, override).selections.every(selection =>
        preloaded.has(JSON.stringify(selection))));
    }
  }
  const build = (input, name) => fs.readFileSync(generate(input, path.join(work, name)), 'utf8');
  const html = build(source, 'motion-demo.html');
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=/);
  const staticDemo = build('stories/scene-engine-demo.json', 'scene-demo.html');
  assert.doesNotMatch(staticDemo, /function createMotionEngine\(/);
  const legacy = build('stories/wrong-way.json', 'wrong-way-motion-check.html');
  assert.doesNotMatch(legacy, /function create(?:Actor|Scene|Motion)Engine\(/);

  const player = await loadMotionPlayer(html);
  const jumping = player.seek(10.75);
  assert.ok(jumping.some(([kind, x, y]) => kind === 'translate' && x === 532.5 && y === 825));
  assert.ok(jumping.some(([kind, , opacity]) => kind === 'sprite' && opacity > 0.9 && opacity < 0.95));
  const bending = player.seek(18.5);
  assert.ok(bending.some(([kind, angle]) => kind === 'rotate' && angle > 0.5 && angle < 1.25));
  player.seek(23.99);
  assert.deepEqual(player.seek(10.75), jumping);
  player.replay();

  const jumpPlayer = await loadMotionPlayer(build('stories/jump-motion-demo.json', 'jump-demo.html'));
  const translated = (calls, x, y) => calls.some(([kind, dx, dy]) =>
    kind === 'translate' && Math.abs(dx - x) < 1e-8 && Math.abs(dy - y) < 1e-8);
  const vertical = jumpPlayer.seek(2);
  assert.ok(translated(vertical, 540, 845));
  assert.ok(translated(jumpPlayer.seek(3.5), 540, 1060));
  assert.ok(translated(jumpPlayer.seek(6), 540, 875));
  assert.ok(translated(jumpPlayer.seek(10), 518.4, 907));
  const top = jumpPlayer.seek(14);
  assert.ok(translated(top, 540, 975));
  assert.ok(top.some(([kind, x, y]) => kind === 'scale' && Math.abs(x - 13.42) < 1e-8 && Math.abs(y - x) < 1e-8));
  const compressed = jumpPlayer.seek(18.19);
  assert.ok(translated(compressed, 540, 1060));
  assert.ok(compressed.some(([kind, x, y]) => kind === 'scale' && Math.abs(x) > 11 && y < 11));
  jumpPlayer.seek(23.9);
  assert.deepEqual(jumpPlayer.seek(2), vertical);
  jumpPlayer.replay();
}

async function loadMotionPlayer(html) {
  const drawCalls = [];
  let alpha = [1];
  const canvas = new Proxy({
    get globalAlpha() { return alpha.at(-1); },
    set globalAlpha(value) { alpha[alpha.length - 1] = value; },
    save() { alpha.push(this.globalAlpha); },
    restore() { alpha.pop(); },
    translate(x, y) { drawCalls.push(['translate', x, y]); },
    rotate(angle) { drawCalls.push(['rotate', angle]); },
    scale(x, y) { drawCalls.push(['scale', x, y]); },
    drawImage(image) { drawCalls.push(['sprite', image.src.slice(0, 32), this.globalAlpha]); },
    createLinearGradient: () => ({addColorStop() {}}),
    measureText: text => ({width: text.length * 8})
  }, {get: (target, key) => target[key] ?? (() => {})});
  const elements = {pp: {}, rp: {}, snd: {}, seek: {}, tm: {}, hint: {style: {}, setAttribute() {}},
    c: {getContext: () => canvas}};
  let raf;
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document: {getElementById: id => elements[id]}, window: {}, performance: {now: () => 0},
    addEventListener() {}, requestAnimationFrame: fn => { raf = fn; }, cancelAnimationFrame: () => { raf = undefined; },
    Image: class { async decode() {} }
  });
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  const initial = [...drawCalls];
  function seek(seconds) {
    drawCalls.length = 0;
    elements.seek.value = String(Math.round(seconds * 100));
    elements.seek.oninput();
    return [...drawCalls];
  }
  return {seek, replay() {
    drawCalls.length = 0;
    elements.rp.onclick();
    assert.deepEqual(drawCalls, initial);
    assert.equal(typeof raf, 'function');
    assert.equal(alpha.length, 1);
  }};
}

export async function testMotionEngine(work) {
  const actors = createActorEngine([
    {id: 'person', asset: 'man', view: 'front'},
    {id: 'legacy', asset: 'pedestrian'},
    {id: 'car', asset: 'car-blue'},
    {id: 'object', asset: 'shopping-bag'}
  ], {registry: loadAssetRegistry()});
  testEasingAndPaths();
  testEvaluation(actors);
  testMotionTypesAndViews(actors);
  testInvalid(actors);
  testJumps();
  await testMotionExport(work);
}
