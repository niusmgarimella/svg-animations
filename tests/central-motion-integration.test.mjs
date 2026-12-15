import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {loadAssetRegistry} from '../engine/asset-registry.mjs';
import {createActorEngine} from '../engine/core/actor-engine.js';
import {compileAnimationStory} from '../engine/core/animation-engine.js';
import {createMotionEngine, isMotionType, sampleMotionPath} from '../engine/core/motion-engine.js';
import {createTimelineEngine} from '../engine/core/timeline-engine.js';
import {adaptMotionPose} from '../engine/motions/motion-adapter.js';
import {independentMotionRegistry} from '../engine/motions/motion-registry.js';
import {createRunningTrackProfile} from '../engine/running-track.js';
import {generate} from '../generate.mjs';

const registry = loadAssetRegistry();
const demo = 'independent-motion-integration-demo';
const defaultDemo = 'default-motion-provider-demo';
const root = new URL('../', import.meta.url);
const readStory = name => JSON.parse(readFileSync(new URL('stories/' + name, root)));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${actual} near ${expected}`);
const person = (id, fields = {}) => ({id, view: 'right', x: 100, y: 200, scale: 2,
  rig: {renderer: 'stick', height: 100}, ...fields});
const actorsFor = (...actors) => createActorEngine(actors, {registry});
const clip = (type, actor, fields = {}) => ({id: type + '-' + actor, type, actor, start: 0, duration: 3,
  rig: {provider: 'independent'}, ...fields});
const jump = (actor, options = {}, fields = {}) => clip('jump', actor, {
  start: 1, duration: 4.4, rig: {provider: 'independent', ...options}, ...fields
});
const evalFor = (engine, time, id) => engine.evaluate(time).get(id);
const local = patch => patch.rigBody.motionPose;
const nativePose = (actors, type, actor, time) => adaptMotionPose(independentMotionRegistry.create(type).sample(time), {
  proportions: actors.getMotionProfile(actor).rig, legLength: independentMotionRegistry.get(type).legLength
});

test('walk, run and sprint use distinct native cycles and deterministic clip-local time', () => {
  assert.equal(isMotionType('sprint'), true);
  const actors = actorsFor(person('walker'), person('runner', {rig: {appearancePreset: 'runner'}}),
    person('sprinter', {view: 'left', x: 300}));
  const clips = [
    clip('walk', 'walker', {start: .5, to: [300, 200]}),
    clip('run', 'runner', {start: .25, to: [450, 200], rig: {provider: 'independent', speed: 1.25}}),
    clip('sprint', 'sprinter', {start: 1, to: [50, 200]})
  ];
  const engine = createMotionEngine(clips, {actors, duration: 5});
  assert.deepEqual(evalFor(engine, .1, 'walker'), {});
  for (const {type, actor, start, duration, rig} of clips) {
    const cycle = independentMotionRegistry.get(type).duration;
    for (const time of [start, start + cycle, start + 1.437, start + duration, 5, start + .25]) {
      const elapsed = Math.min(1, (time - start) / duration) * duration;
      const patch = evalFor(engine, time, actor);
      assert.deepEqual(local(patch), nativePose(actors, type, actor, elapsed * (rig.speed ?? 1)));
      const {skeleton} = actors.evaluateRig(actor, patch);
      assert.equal(skeleton.view, actor === 'sprinter' ? 'left' : 'right');
      assert.equal(skeleton.joints.pelvis.x, actor === 'sprinter' ? -0 : 0);
    }
  }
  const all = engine.evaluate(2.12);
  assert.equal(all.size, 3);
  assert.notDeepEqual(local(all.get('walker')).legs, local(all.get('runner')).legs);
  assert.notDeepEqual(local(all.get('runner')).legs, local(all.get('sprinter')).legs);
  engine.evaluate(4.95);
  assert.deepEqual(engine.evaluate(2.12), all);
});

test('independent locomotion uses authored paths, scales, and view, facing and rotation overrides', () => {
  const actors = actorsFor(person('walker'));
  const path = {type: 'quadratic', from: [100, 200], control: [160, 216], to: [300, 200]};
  const motion = clip('walk', 'walker', {
    path, autoFace: false, easing: 'ease-in', keyframes: [
      {at: .1, state: {view: 'left', scale: 3, facingDirection: 'left', rotation: .125}}
    ],
    final: {rotation: .25, opacity: .8}
  });
  const engine = createMotionEngine([motion], {actors, duration: 4});
  const patch = evalFor(engine, 1.5, 'walker');
  const [x, y] = sampleMotionPath(path, .25);
  near(patch.x, x);
  near(patch.y, y);
  assert.equal(patch.view, 'left');
  assert.equal(patch.facingDirection, 'left');
  assert.equal(patch.rotation, .125);
  assert.equal(patch.scale, 3);
  assert.deepEqual(local(patch), nativePose(actors, 'walk', 'walker', 1.5));
  assert.equal(evalFor(engine, 3, 'walker').rotation, .25);
  assert.equal(evalFor(engine, 4, 'walker').opacity, .8);
});

test('forward and vertical jumping apply horizontal travel and local lift once through landing and recovery', () => {
  const actors = actorsFor(person('forward'), person('vertical'), person('level'));
  const engine = createMotionEngine([
    jump('forward', {mode: 'forward', distance: 260, height: 65}),
    jump('vertical', {mode: 'vertical', distance: 800, height: 65}),
    jump('level', {mode: 'vertical', height: 0})
  ], {actors, duration: 8});

  for (const [nativeTime, phase, x] of [
    [.15, 'STANDING', 100], [.4, 'PREPARATION', 100], [.5, 'TAKE-OFF', 100],
    [.8, 'ASCENDING', 100 + 260 / 3], [.95, 'PEAK', 230], [1.29, 'DESCENDING', 100 + 260 * .79 / .9],
    [1.41, 'LANDING', 360], [1.75, 'RECOVERY', 360], [2.2, 'STANDING', 360], [3, 'STANDING', 360]
  ]) {
    const time = 1 + nativeTime * 2;
    const forward = evalFor(engine, time, 'forward');
    const vertical = evalFor(engine, time, 'vertical');
    const level = evalFor(engine, time, 'level');
    near(forward.x, x);
    assert.equal(vertical.x, undefined);
    assert.equal(vertical.y, undefined);
    assert.equal(local(forward).phase, phase);
    assert.deepEqual(local(forward), local(vertical));
    assert.deepEqual(forward.visual, {x: 0, y: 0, scaleX: 1, scaleY: 1});
    near(forward.elevation, local(forward).elevation * 2);
    const airRig = actors.evaluateRig('forward', forward).skeleton;
    const levelRig = actors.evaluateRig('level', level).skeleton;
    near((levelRig.joints.pelvis.y - airRig.joints.pelvis.y) * 2, forward.elevation);
    if (forward.elevation > 1e-9) assert.deepEqual(airRig.groundContact, []);
  }
  const peak = evalFor(engine, 2.9, 'forward');
  const scale = actors.getMotionProfile('forward').rig;
  near(peak.elevation, 65 * (scale.thigh + scale.shin) / 102 * 2);
  assert.deepEqual(evalFor(engine, 8, 'forward'), evalFor(engine, 5.4, 'forward'));

  const scaled = createTimelineEngine({duration: 8, actions: [
    {id: 'scaled-jump', type: 'jump', actor: 'vertical', start: 1, duration: 4.4,
      params: {rig: {provider: 'independent', mode: 'vertical'}}},
    {id: 'zoom-actor', type: 'scale', actor: 'vertical', start: 2, duration: 1, params: {from: 2, to: 4}}
  ]}, {actors}).evaluate(2.9).actors.get('vertical');
  near(scaled.elevation, local(scaled).elevation * scaled.scale);
  assert.equal(scaled.visual.y, 0);
});

test('authored jump motion owns the ground path and a left-facing default jump uses the configured distance once', () => {
  const actors = actorsFor(person('path'), person('left', {view: 'left', x: 600}));
  const path = {type: 'linear', from: [100, 200], to: [460, 200]};
  const engine = createMotionEngine([
    jump('path', {distance: 300}, {path, easing: 'ease-in', keyframes: [{at: .1, state: {scale: 3}}]}),
    jump('left', {distance: 125})
  ], {actors, duration: 8});
  near(evalFor(engine, 2.9, 'path').x, 190);
  near(evalFor(engine, 5, 'path').x, 460);
  near(evalFor(engine, 2.9, 'left').x, 537.5);
  near(evalFor(engine, 5, 'left').x, 475);
  assert.equal(evalFor(engine, 2.9, 'left').view, 'left');
  assert.equal(evalFor(engine, 2.9, 'path').scale, 3);
});

test('timeline controls repetition, reverse and ping-pong with deterministic out-of-order samples', () => {
  const actors = actorsFor(person('left'), person('right'));
  const timeline = createTimelineEngine({duration: 8, actions: [
    {id: 'repeated', type: 'sprint', actor: 'left', start: 1, duration: 1, repeat: 1, direction: 'ping-pong',
      params: {to: [400, 200], rig: {provider: 'independent'}}},
    {id: 'reverse', type: 'jump', actor: 'right', start: 2, duration: 3, direction: 'reverse',
      params: {rig: {provider: 'independent', mode: 'forward', distance: 150}}}
  ]}, {actors});
  const first = timeline.evaluate(1.25).actors.get('left');
  const reverse = timeline.evaluate(2.75).actors.get('left');
  assert.deepEqual(local(first), local(reverse));
  near(first.x, reverse.x);
  assert.equal(first.view, 'right');
  assert.equal(reverse.view, 'left');
  const atStart = timeline.evaluate(2).actors.get('right');
  const atEnd = timeline.evaluate(5).actors.get('right');
  near(atStart.x, 250);
  near(atEnd.x, 100);
  assert.equal(local(atStart).phase, 'STANDING');
  assert.equal(local(atEnd).phase, 'STANDING');
  assert.deepEqual(timeline.evaluate(8).actors.get('right'), atEnd);
  assert.deepEqual(timeline.evaluate(1.25).actors.get('left'), first);
});

test('explicit requests validate provider, duration, settings, rig, and side view', () => {
  const actors = actorsFor(person('side'), person('front', {view: 'front'}),
    person('custom', {rig: {renderer: 'rounded', joints: {head: {pitch: .2}}}}),
    {id: 'sprite', asset: 'woman', view: 'right'});
  const make = motion => createMotionEngine([motion], {actors, duration: 8});
  for (const [motion, error] of [
    [clip('walk', 'side', {rig: {provider: 'unknown'}}), /rig.provider.*auto, independent or legacy/],
    [clip('sprint', 'side', {rig: {provider: 'legacy'}}), /sprint has no legacy provider/],
    [clip('sprint', 'front', {rig: undefined}), /no compatible provider for sprint.*left or right/],
    [clip('walk', 'side', {rig: {provider: null}}), /rig.provider.*auto, independent or legacy/],
    [clip('drive', 'side'), /no independent provider/],
    [clip('walk', 'front'), /left or right/],
    [clip('walk', 'custom'), /Stick, Rounded or diagnostic rig/],
    [clip('walk', 'sprite'), /Stick, Rounded or diagnostic rig/],
    [clip('walk', 'side', {keyframes: [{at: .5, state: {view: 'top'}}]}), /keyframes.*left or right/],
    [clip('walk', 'side', {to: [200, 500]}), /autoFace.*left or right/],
    [clip('walk', 'side', {autoFace: 'top'}), /autoFace.*left or right/],
    [clip('walk', 'side', {duration: 0}), /duration.*positive/],
    [clip('walk', 'side', {rig: {provider: 'independent', speed: 0}}), /rig.speed.*positive/],
    [clip('walk', 'side', {rig: {provider: 'independent', speed: Infinity}}), /rig.speed.*finite/],
    [jump('side', {mode: 'backward'}), /rig.mode.*forward or vertical/],
    [jump('side', {height: -1}), /rig.height.*nonnegative/],
    [jump('side', {height: null}), /rig.height.*finite/],
    [jump('side', {distance: -1}), /rig.distance.*nonnegative/],
    [jump('side', {distance: Infinity}), /rig.distance.*finite/],
    [jump('side', {mode: 'vertical'}, {to: [150, 200]}), /vertical jump.*stationary/],
    [jump('side', {}, {landing: {squash: .5}}), /own pose and recovery/]
  ]) assert.throws(() => make(motion), error);
  const legacy = clip('walk', 'front', {rig: undefined});
  assert.deepEqual(evalFor(make(legacy), 1, 'front'),
    evalFor(make({...legacy, rig: {provider: 'legacy'}}), 1, 'front'));
  const sprite = clip('walk', 'sprite', {to: [200, 200], rig: undefined});
  assert.deepEqual(evalFor(make(sprite), 1, 'sprite'),
    evalFor(make({...sprite, rig: {provider: 'legacy'}}), 1, 'sprite'));
});

test('explicit legacy playback of the existing Scene Engine stories matches the captured baseline', () => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/legacy-motion-integration-baseline.json', import.meta.url)));
  for (const [file, baseline] of Object.entries(expected)) {
    const story = readStory(file);
    // Exercise the original provider on every pre-correction character clip.
    const selectLegacy = motion => {
      if (['walk', 'run', 'jump'].includes(motion.type)) {
        const settings = story.timeline ? (motion.params ??= {}) : motion;
        settings.rig = {provider: 'legacy', ...settings.rig};
      }
      motion.actions?.forEach(selectLegacy);
    };
    (story.timeline?.actions ?? story.motions ?? []).forEach(selectLegacy);
    const project = compileAnimationStory(story, {registry, profiles: {'running-track': createRunningTrackProfile}});
    const duration = project.scene.duration;
    const times = new Set(Array.from({length: 241}, (_, i) => i * duration / 240));
    for (const {start, end} of story.scenes) times.add(start).add(end);
    for (const action of project.timeline?.getSchedule() ?? story.motions ?? []) {
      const end = action.naturalEnd ?? action.start + action.duration;
      for (const time of [action.start, (action.start + end) / 2, end]) {
        times.add(time);
        if (time > 1e-8) times.add(time - 1e-8);
        if (time < duration - 1e-8) times.add(time + 1e-8);
      }
    }
    const hash = createHash('sha256');
    for (const time of times) {
      const {actors, rigs} = project.evaluate(time);
      hash.update(JSON.stringify([time, [...actors], rigs ? [...rigs] : []],
        (_, value) => Object.is(value, -0) ? {$negativeZero: true} : value));
    }
    assert.deepEqual({samples: times.size, hash: hash.digest('hex')}, baseline, file);
  }
});

test('demo regenerates and its embedded player seeks, draws all providers and replays offline', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'independent-motion-demo-'));
  try {
    const html = readFileSync(generate(new URL('stories/' + demo + '.json', root), path.join(dir, 'demo.html')), 'utf8');
    const archived = readFileSync(new URL('exports/' + demo + '.html', root), 'utf8');
    const generated = readFileSync(generate(new URL('stories/' + defaultDemo + '.json', root),
      path.join(dir, 'default.html')), 'utf8');
    const defaultArchive = readFileSync(new URL('exports/' + defaultDemo + '.html', root), 'utf8');
    const studio = 'studio-motion-integration-demo';
    const studioHtml = readFileSync(generate(new URL('stories/' + studio + '.json', root),
      path.join(dir, 'studio.html')), 'utf8');
    const studioArchive = readFileSync(new URL('exports/' + studio + '.html', root), 'utf8');
    const phase6 = [[2, 'Walking'], [7, 'Running'], [12, 'Sprinting'], [17, 'Forward jump'], [21, 'Vertical jump']];
    const automatic = [[2, 'Walking'], [6, 'Running'], [10, 'Sprinting'], [14, 'Forward jump'], [18, 'Vertical jump'],
      [22, 'Running'], [26, 'Walking'], [30, 'Front view']];
    assert.deepEqual(await verifyEmbeddedMotion(html, 24, phase6), await verifyEmbeddedMotion(archived, 24, phase6));
    assert.deepEqual(await verifyEmbeddedMotion(generated, 32, automatic),
      await verifyEmbeddedMotion(defaultArchive, 32, automatic));
    const studioTimes = [[2, 'Walking, running and sprinting'],
      [8, 'Forward and vertical jumps'], [14, 'Explicit legacy and front-view fallback']];
    assert.deepEqual(await verifyEmbeddedMotion(studioHtml, 18, studioTimes),
      await verifyEmbeddedMotion(studioArchive, 18, studioTimes));
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

async function verifyEmbeddedMotion(html, duration, samples) {
  assert.doesNotMatch(html, /<script[^>]+src=|^\s*import\s|\bfetch\(/m);
  assert.equal((html.match(/function degToRad\(/g) ?? []).length, 1);
  const drawing = [];
  const context = new Proxy({
    measureText: text => ({width: text.length * 8}),
    createLinearGradient: () => ({addColorStop() {}}),
    stroke() { drawing.push(['stroke', this.strokeStyle]); },
    ellipse(...points) { drawing.push(['ellipse', ...points]); },
    fillText(text) { drawing.push(['text', text]); }
  }, {get: (target, name) => target[name] ?? (() => {})});
  const byId = new Map();
  const document = {
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, {getContext: () => context, style: {}, setAttribute() {},
        replaceChildren() {}, append() {}, addEventListener() {}});
      return byId.get(id);
    },
    createElement() { return {getContext: () => context, append() {}}; },
    addEventListener() {}
  };
  const sandbox = {document, structuredClone, window: {}, performance: {now: () => 0}, addEventListener() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, Image: class {async decode() {}}};
  vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1] + '\nglobalThis.player = sceneAnimation;', sandbox);
  await sandbox.player.initialize();
  assert.equal(sandbox.player.getDuration(), duration);
  function seek(time) {
    drawing.length = 0;
    sandbox.player.seek(time);
    assert.ok(drawing.some(([kind]) => kind === 'stroke' || kind === 'ellipse'));
    return [...drawing];
  }
  const frames = [];
  for (const [time, label] of samples) {
    const first = seek(time);
    assert.ok(first.some(([kind, text]) => kind === 'text' && text.startsWith(label)));
    seek(0);
    assert.deepEqual(seek(time), first);
    frames.push(first);
  }
  sandbox.player.replay();
  assert.equal(sandbox.player.getCurrentTime(), 0);
  return frames;
}

test('omitted and explicit auto select each independent provider with exact sample parity', () => {
  const types = ['walk', 'run', 'sprint', 'jump'];
  const actors = actorsFor(person('stick'), person('rounded', {view: 'left', rig: {height: 108}}),
    person('diagnostic', {rig: {renderer: 'diagnostic'}}));
  for (const actor of ['stick', 'rounded', 'diagnostic']) {
    for (const type of types) {
      const native = independentMotionRegistry.get(type);
      const config = clip(type, actor, {start: .5, rig: undefined});
      const build = rig => createMotionEngine([{...config, rig}], {actors, duration: 5});
      const automatic = build(undefined), auto = build({provider: 'auto'});
      const independent = build({provider: 'independent'});
      const [metadata] = automatic.getMotionProviders();
      assert.deepEqual(metadata, {
        id: config.id, actor, type, requestedProvider: 'auto', resolvedProvider: 'independent',
        engineVersion: native.version, nativeDuration: native.duration, category: native.category,
        views: ['left', 'right'], compatibility: 'compatible'
      });
      assert.deepEqual(auto.getMotionProviders(), automatic.getMotionProviders());
      assert.equal(independent.getMotionProviders()[0].requestedProvider, 'independent');
      for (let frame = 250; frame >= 0; frame--) {
        const time = frame / 50;
        const patch = evalFor(automatic, time, actor);
        const expected = evalFor(independent, time, actor);
        assert.deepEqual(patch, expected);
        assert.deepEqual(evalFor(auto, time, actor), expected);
        assert.deepEqual(actors.evaluateRig(actor, patch, time), actors.evaluateRig(actor, expected, time));
      }
    }
  }
});

test('automatic compatibility fallback preserves supported legacy rigs, options and layered poses', () => {
  const actors = actorsFor(person('side'), person('front', {view: 'front'}),
    person('limited', {rig: {renderer: 'stick', limits: {head: {pitch: [-.7, .7]}}}}),
    person('authored', {rig: {renderer: 'rounded', joints: {head: {pitch: .18}}}}),
    {id: 'sprite', asset: 'woman', view: 'right'});
  for (const [actor, settings, fields, reason] of [
    ['front', {}, {}, /left or right character view/],
    ['limited', {}, {}, /custom joint rotations or limits/],
    ['authored', {}, {}, /custom joint rotations or limits/],
    ['sprite', {}, {to: [240, 200]}, /requires a Stick/],
    ['side', {strideLength: 38}, {}, /unsupported by the independent provider/],
    ['side', {}, {to: [100, 300]}, /left or right facing/],
    ['side', {}, {rate: 3}, /rig.speed/],
    ['side', {}, {autoFace: 'top', to: [240, 200]}, /left or right facing/]
  ]) {
    const build = provider => createMotionEngine([clip('walk', actor, {...fields, rig: {provider, ...settings}})],
      {actors, duration: 5});
    const auto = build('auto');
    const [metadata] = auto.getMotionProviders();
    assert.equal(metadata.resolvedProvider, 'legacy');
    assert.equal(metadata.compatibility, 'fallback');
    assert.match(metadata.fallbackReason, reason);
    assert.equal(metadata.engineVersion, null);
    assert.equal(metadata.nativeDuration, null);
    assert.equal(build('legacy').getMotionProviders()[0].compatibility, 'compatible');
    assert.deepEqual(auto.evaluate(1.15), build('legacy').evaluate(1.15));
  }

  const layer = {id: 'wave', type: 'wave', actor: 'side', start: .5, duration: 1};
  const timeline = provider => createTimelineEngine({duration: 5, actions: [
    {id: 'body', type: 'walk', actor: 'side', start: 0, duration: 3, params: {rig: {provider}}},
    layer
  ]}, {actors});
  const automatic = timeline('auto');
  assert.equal(automatic.getMotionProviders()[0].actionId, 'body');
  assert.match(automatic.getMotionProviders()[0].fallbackReason, /legacy arm or head action wave/);
  assert.deepEqual(automatic.evaluateActors(.75), timeline('legacy').evaluateActors(.75));
  assert.throws(() => timeline('independent'), /cannot layer the legacy arm or head action/);
  assert.throws(() => createMotionEngine([clip('walk', 'front', {rig: {unrecognised: 12}})],
    {actors, duration: 5}), /unknown motion option/);
  assert.throws(() => createMotionEngine([clip('walk', 'side', {rig: {speed: -1, strideLength: 38}})],
    {actors, duration: 5}), /invalid rig motion option speed/);
  assert.throws(() => createMotionEngine([jump('front', {provider: 'auto', mode: 'vertical'})],
    {actors, duration: 8}), /rig.mode.*unsupported by the legacy provider/);
});

test('automatic timeline jumps retain explicit independent displacement and deterministic seeking', () => {
  const actors = actorsFor(person('forward'), person('vertical', {view: 'left'}));
  const session = provider => createTimelineEngine({duration: 10, actions: [
    {id: 'forward', type: 'jump', actor: 'forward', start: 1, duration: 4.4,
      params: {rig: {provider, height: 65, distance: 260}}},
    {id: 'vertical', type: 'jump', actor: 'vertical', start: 1, duration: 4.4,
      params: {rig: {provider, mode: 'vertical'}}}
  ]}, {actors});
  const automatic = session('auto'), explicit = session('independent');
  for (const time of [1, 2, 2.9, 3.8, 5.4, 10, 2.9, 1.6, 5.4]) {
    assert.deepEqual(automatic.evaluateActors(time), explicit.evaluateActors(time));
  }
  const peak = automatic.evaluateActors(2.9);
  near(peak.get('forward').x, 230);
  assert.equal(peak.get('vertical').x, undefined);
  assert.ok(peak.get('forward').elevation > 0);
  assert.equal(peak.get('forward').visual.y, 0);
  assert.equal(peak.get('vertical').visual.y, 0);
});
