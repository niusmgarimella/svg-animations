import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createActorEngine} from './engine/core/actor-engine.js';
import {cameraActionTypes, createCameraEngine, validateCamera} from './engine/core/camera-engine.js';
import {createSceneEngine} from './engine/core/scene-engine.js';
import {createTimelineEngine} from './engine/core/timeline-engine.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generate, validate} from './generate.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const pointNear = (actual, expected) => actual.forEach((value, axis) => near(value, expected[axis]));
const action = (id, mode, duration, params, fields = {}) =>
  ({id, type: 'camera', duration, params: {mode, ...params}, ...fields});
const solid = {type: 'solid', color: '#203040'};
const resolution = {width: 800, height: 400};
const blank = {id: 'wide', start: 0, end: 10, background: solid, layers: []};

function fixture(actions, {camera: config, scenes = [blank], resolution: size = resolution, actors, now} = {}) {
  const timeline = createTimelineEngine({duration: scenes.at(-1).end, actions}, {actors, actionTypes: cameraActionTypes(actors), now});
  const options = {resolution: size, scenes, schedule: timeline.getSchedule(), actors, sampleActors: timeline.evaluateActors};
  const camera = createCameraEngine(config, options);
  return {camera, timeline, options};
}

function testTransform() {
  for (const size of [resolution, {width: 400, height: 800}]) {
    const defaults = createCameraEngine({}, {resolution: size, scenes: [blank]});
    const {x, y, zoom, rotation, viewport} = defaults.getCameraState();
    assert.deepEqual([x, y, zoom, rotation, viewport], [size.width / 2, size.height / 2, 1, 0, size]);
    assert.deepEqual(defaults.getTransform(), [1, -0, 0, 1, 0, 0]);
    const camera = createCameraEngine({x: 250, y: 180, rotation: Math.PI / 2, zoom: 2}, {resolution: size, scenes: [blank]});
    const state = camera.evaluate(3);
    const expected = [size.width / 2, size.height / 2 - 20];
    pointNear(camera.worldToScreen([260, 180], state), expected);
    pointNear(camera.screenToWorld(expected, state), [260, 180]);
    const transform = [];
    camera.applyTransform({transform: (...args) => transform.push(...args)}, state);
    const [a, b, c, d, e, f] = transform;
    pointNear([a * 260 + c * 180 + e, b * 260 + d * 180 + f], expected);
    assert.deepEqual(camera.reset(), state);
  }
  const bounded = createCameraEngine({
    x: -200, y: 900, rotation: Math.PI / 2, zoom: 5, minZoom: 1, maxZoom: 2,
    bounds: {minX: 0, minY: 0, maxX: 800, maxY: 400}
  }, {resolution, scenes: [blank]});
  const {x, y, zoom} = bounded.evaluate();
  pointNear([x, y, zoom], [100, 200, 2]);
  const undersized = createCameraEngine({
    x: 0, y: 0, zoom: .5, bounds: {minX: 100, minY: 100, maxX: 600, maxY: 500}
  }, {resolution, scenes: [blank]});
  pointNear([undersized.evaluate().x, undersized.evaluate().y], [350, 300]);

  const local = {...blank, id: 'local', start: 5, camera: {
    y: 220, zoom: 2, keyframes: [{at: 0, x: 100}, {at: 2, x: 500, easing: 'ease-in'}]
  }};
  const keyed = createCameraEngine({keyframes: [{at: 4, x: 600}, {at: 10, zoom: 2}]},
    {resolution, scenes: [{...blank, end: 5}, local]});
  near(keyed.evaluate(2).x, 500);
  near(keyed.evaluate(6).x, 200);
  near(keyed.evaluate(6).y, 220);
  near(keyed.evaluate(8).zoom, 2);
  near(keyed.reset('local').x, 400);
}

function testActions() {
  let now = 0;
  const {camera, timeline} = fixture([
    {id: 'move-and-zoom', type: 'parallel', start: 1, actions: [
      action('pan', 'pan', 2, {to: [600, 340], easing: 'ease-in'}),
      action('zoom', 'zoom', 2, {to: 2})
    ]},
    action('turn', 'rotate', 1, {to: Math.PI / 4}, {dependsOn: ['move-and-zoom'], repeat: 1, direction: 'ping-pong'}),
    action('shake', 'shake', 1, {amount: [20, 15], frequency: 4.3, seed: .2}, {start: 3}),
    action('cut', 'cut', 0, {x: 170}, {dependsOn: ['turn']}),
    action('wide', 'reset', 0, {}, {dependsOn: ['cut'], delay: 1})
  ], {now: () => now});
  const mid = camera.evaluate(2);
  pointNear([mid.x, mid.y, mid.zoom], [450, 235, 1.5]);
  const shaken = camera.evaluate(3.45);
  assert.notEqual(shaken.x, 600);
  assert.equal(shaken.shake.seed, .2);
  near(camera.evaluate(4).rotation, Math.PI / 4);
  near(camera.evaluate(4.5).rotation, Math.PI / 8);
  assert.equal(camera.evaluate(4).shake, undefined);
  pointNear([camera.evaluate(5).x, camera.evaluate(5).zoom], [170, 2]);
  assert.deepEqual(camera.evaluate(6), camera.reset());
  assert.deepEqual(camera.evaluate(3.45), shaken);

  const {clock} = timeline;
  const events = [];
  timeline.on('action-complete', ({action}) => events.push(action.id));
  clock.play();
  clock.tick(now = 5);
  assert.ok(events.includes('cut'));
  clock.seek(3.45);
  assert.deepEqual(camera.evaluate(clock.time), shaken);
  clock.pause();
  clock.setSpeed(2);
  clock.resume();
  clock.tick(now = 5.275);
  near(clock.time, 4);
  clock.restart();
  clock.seek(3.45);
  assert.deepEqual(camera.evaluate(clock.time), shaken);

  const priority = fixture([
    action('base', 'pan', 4, {to: [600, 200]}),
    action('priority', 'pan', 1, {to: [100, 200]}, {start: 1, priority: 1}),
    action('cut', 'cut', 0, {x: 140}, {start: 2.75})
  ]).camera;
  near(priority.evaluate(1.5).x, 275);
  near(priority.evaluate(2.5).x, 525);
  near(priority.evaluate(3).x, 140);
}

function testTracking(actors) {
  const scenes = [{...blank, layers: [{zIndex: 0, elements: [
    {actor: 'runner', x: 100, y: 50, rotation: Math.PI / 2, scale: 2},
    {actor: 'car', x: 0, y: 0}, {actor: 'prop', x: 0, y: 0}
  ]}]}];
  const {camera, timeline, options} = fixture([
    {id: 'move-runner', type: 'walk', actor: 'runner', duration: 4, params: {from: [0, 0], to: [100, 0]}},
    action('follow', 'follow', 4, {target: 'runner', offset: [10, 0], deadZone: [0, 20], lookAhead: 10, blend: 0}),
    {id: 'hide', type: 'disappear', actor: 'runner', start: 3, duration: .25},
    action('frame', 'frame', 2, {targets: ['runner', 'car', 'prop'], padding: 25, blend: 0}, {start: 4}),
    action('focus-car', 'focus', 1, {target: 'car'}, {dependsOn: ['frame']})
  ], {actors, scenes});
  pointNear([camera.evaluate(2).x, camera.evaluate(2).y], [110, 140]);
  pointNear([camera.evaluate(3.5).x, camera.evaluate(3.5).y], [400, 200]);
  near(camera.evaluate(4).x, 460);
  near(camera.evaluate(4).y, 200);
  near(camera.evaluate(4).zoom, 800 / 330);
  pointNear([camera.evaluate(7).x, camera.evaluate(7).y], [600, 200]);
  assert.equal(timeline.evaluateActors(2).get('runner').x, 50);
  assert.equal(actors.getActor('runner').x, 0);
  const samples = [];
  const sampled = createCameraEngine({}, {...options, sampleActors(time) {
    samples.push(time);
    return timeline.evaluateActors(time);
  }});
  samples.length = 0;
  sampled.evaluate(2, {actorStates: timeline.evaluateActors(2)});
  assert.ok(samples.length > 0, 'look-ahead evaluates nearby timestamps');
  assert.ok(!samples.includes(2), 'rendered actor state is reused');
}

function testValidation(actors) {
  const {options} = fixture([]);
  assert.deepEqual(validateCamera({zoom: 2}, options), {zoom: 2});
  for (const [camera, pattern] of [
    [{x: Infinity}, /camera.x/], [{rotation: NaN}, /camera.rotation/], [{zoom: 0}, /camera.zoom/],
    [{minZoom: 2, maxZoom: 1}, /minZoom cannot exceed/],
    [{bounds: {minX: 1, maxX: 0, minY: 0, maxY: 1}}, /positive, finite bounds/],
    [{keyframes: [{at: 11, x: 20}]}, /increasing seconds/],
    [{keyframes: [{at: 1, x: 20}, {at: 1, y: 20}]}, /increasing seconds/],
    [{keyframes: [{at: 1, x: 20, easing: 'fancy'}]}, /unknown easing/]
  ]) assert.throws(() => validateCamera(camera, options), pattern);
  for (const [actions, pattern] of [
    [[action('bad', 'unknown', 1, {})], /unknown camera action/],
    [[action('bad', 'follow', 1, {target: 'missing'})], /unknown target actor missing/],
    [[action('bad', 'frame', 1, {targets: ['runner', 'runner']})], /distinct actor IDs/],
    [[action('bad', 'zoom', 1, {to: 0})], /expected a finite number > 0/],
    [[action('bad', 'rotate', 1, {to: 'quarter turn'})], /finite number/],
    [[action('bad', 'pan', -1, {to: [0, 0]})], /invalid seconds/],
    [[action('bad', 'cut', 1, {zoom: 2})], /expected zero/],
    [[action('bad', 'zoom', 0, {to: 2})], /positive duration/],
    [[action('left', 'pan', 2, {to: [0, 0]}), action('right', 'pan', 2, {to: [300, 300]}, {start: 1})],
      /overlaps left on position/],
    [[action('cut', 'cut', 0, {zoom: 2}), action('reset', 'reset', 0, {})], /conflicting camera cuts/]
  ]) assert.throws(() => fixture(actions, {actors}), pattern);
  assert.throws(() => fixture([action('crosses', 'zoom', 2, {to: 2}, {start: 4})], {
    scenes: [{...blank, end: 5}, {...blank, id: 'end', start: 5}]
  }), /fit within one scene/);
}

async function testStandalone(work) {
  const file = 'stories/camera-engine-demo.json';
  const story = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(validate(story), story);
  const registry = loadAssetRegistry();
  const actors = createActorEngine(story.actors, {registry});
  const timeline = createTimelineEngine(story.timeline, {story, actors, actionTypes: cameraActionTypes(actors)});
  const camera = createCameraEngine(story.camera, {
    resolution: story.resolution, scenes: timeline.scenes, schedule: timeline.getSchedule(), actors,
    sampleActors: timeline.evaluateActors
  });
  const reset = timeline.getSchedule().find(({id}) => id === 'reset-wide');
  assert.equal(reset.start, 22);
  assert.deepEqual(camera.evaluate(22), camera.reset());
  assert.ok(camera.evaluate(5).zoom > camera.evaluate(0).zoom);
  assert.ok(camera.evaluate(5.5).x < camera.evaluate(8).x);
  assert.ok(camera.evaluate(9).x < camera.evaluate(11).x);
  assert.ok(camera.evaluate(12.7).x > camera.evaluate(15).x);
  assert.ok(camera.evaluate(16).x < camera.evaluate(18).x);
  assert.ok(camera.evaluate(19.5).rotation < 0);
  assert.ok(camera.evaluate(13.65).shake);
  assert.notEqual(camera.evaluate(15.399).x, camera.evaluate(15.4).x);
  const scene = createSceneEngine({...story, scenes: timeline.scenes}, {drawActor() {}, drawAsset() {}});
  assert.equal(scene.getFrame(23.8).transition, 'crossfade');
  assert.equal(scene.getFrame(28).sceneId, 'closing');

  const html = fs.readFileSync(generate(file, path.join(work, 'camera-demo.html')), 'utf8');
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.match(html, /max="2800"/);
  const log = [];
  const identity = [1, 0, 0, 1, 0, 0];
  function canvas() {
    let matrix = identity;
    const stack = [];
    const apply = (x, y) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
    const context = {
      globalAlpha: 1,
      save() { stack.push([matrix, this.globalAlpha, this.fillStyle]); },
      restore() { [matrix, this.globalAlpha, this.fillStyle] = stack.pop(); },
      setTransform(...args) { matrix = args; },
      transform(a, b, c, d, e, f) {
        const [x, y] = apply(e, f);
        const [A, B, C, D] = matrix;
        matrix = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, x, y];
      },
      translate(x, y) { this.transform(1, 0, 0, 1, x, y); },
      scale(x, y) { this.transform(x, 0, 0, y, 0, 0); },
      rotate(angle) { this.transform(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0); },
      createLinearGradient() { return {addColorStop() {}}; },
      measureText: text => ({width: text.length * 8}),
      fillText(text, x, y) { log.push(['text', text, apply(x, y)]); },
      fillRect(x, y, width, height) {
        const fill = typeof this.fillStyle === 'string' ? this.fillStyle : 'gradient';
        log.push(['rect', fill, apply(x, y), apply(x + width, y + height)]);
      },
      drawImage(image) { log.push(['image', image.src?.slice(0, 30) ?? 'buffer', matrix]); }
    };
    return new Proxy(context, {get: (target, key) => target[key] ?? (() => {})});
  }
  const main = canvas();
  const elements = {
    c: {getContext: () => main}, pp: {}, rp: {}, snd: {}, tm: {}, seek: {}, hint: {style: {}, setAttribute() {}},
    speed: {append() {}}
  };
  const runtime = {
    structuredClone, window: {}, Image: class {async decode() {}}, addEventListener() {},
    document: {getElementById: id => elements[id], createElement: () => ({getContext: canvas})},
    performance: {now: () => 0}, requestAnimationFrame() {}, cancelAnimationFrame() {}
  };
  const script = html.split('<script>').at(-1).split('</script>')[0];
  vm.runInNewContext(script, runtime);
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  function at(time) {
    log.length = 0;
    elements.seek.value = time * 100;
    elements.seek.oninput();
    return structuredClone(log);
  }
  const wide = at(1);
  const focus = at(3.5);
  assert.ok(wide.some(([kind, src]) => kind === 'image' && src.startsWith('data:image/png')));
  assert.ok(wide.some(([kind, src]) => kind === 'image' && src.startsWith('data:image/svg')));
  const label = log => log.find(row => row[1] === 'MARKET WALKWAY');
  assert.notDeepEqual(label(wide)[2], label(focus)[2]);
  const title = log => log.find(row => row[1] === 'Around the neighbourhood');
  assert.deepEqual(title(wide)[2], [720, 103]);
  assert.deepEqual(title(at(2))[2], title(wide)[2]);
  const first = at(6);
  const second = at(7);
  assert.notDeepEqual(label(first)[2], label(second)[2]);
  const caption = log => log.find(row => row[1] === 'Maya walks past the shops.');
  assert.deepEqual(caption(first)[2], caption(second)[2]);
  assert.deepEqual(at(6), first);
  const flash = at(13.6).find(row => row[1] === '#f7d676');
  assert.ok(flash);
  assert.notDeepEqual(flash[2], [620, 625]);
  assert.ok(at(23.8).some(row => row[1] === 'buffer'));
  assert.deepEqual(at(28).find(row => row[1] === 'Stay on the walkway')[2], [720, 429]);

  const portraitStory = {
    template: 'scene-engine', title: 'Portrait', resolution: {width: 1080, height: 1920},
    scenes: [{...blank, end: 3}], camera: {zoom: 2}
  };
  const portraitJson = path.join(work, 'portrait-camera.json');
  fs.writeFileSync(portraitJson, JSON.stringify(portraitStory));
  const portrait = fs.readFileSync(generate(portraitJson, path.join(work, 'portrait-camera.html')), 'utf8');
  assert.match(portrait, /width="1080" height="1920"/);
  vm.runInNewContext(portrait.split('<script>').at(-1).split('</script>')[0], {...runtime});
}

export async function testCameraEngine(work) {
  const registry = loadAssetRegistry();
  const actors = createActorEngine([
    {id: 'runner', asset: 'woman', view: 'right'},
    {id: 'car', asset: 'car-blue', x: 600, y: 200},
    {id: 'prop', asset: 'bench', x: 320, y: 200}
  ], {registry});
  testTransform();
  testActions();
  testTracking(actors);
  testValidation(actors);
  await testStandalone(work);
}
