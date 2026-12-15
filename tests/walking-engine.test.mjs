import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {WALK_CONFIG, WalkingEngine} from '../engine/motions/walking-engine.js';
import {buildWalkingPreview} from '../previews/build-walking-preview.mjs';

const engine = new WalkingEngine();
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
const length = ([x1, y1], [x2, y2]) => Math.hypot(x2 - x1, y2 - y1);
const rad = degrees => degrees * Math.PI / 180;

test('approved configuration and all eight generated keyframes are exact', () => {
  assert.deepEqual(WALK_CONFIG, {
    cycleDuration: 1.4, thighLength: 51, shinLength: 51, footLength: 17,
    upperArmLength: 30, forearmLength: 27, torsoLength: 61, headRadius: 15,
    roadSpeed: 76, groundY: 253, characterX: 350, canvasWidth: 700, canvasHeight: 320,
    foregroundColor: '#2563eb', backgroundLimbColor: '#9caaba', skyColor: '#edf5fc', roadColor: '#818892'
  });
  assert.equal(engine.getCycleDuration(), 1.4);
  const keyframes = engine.getKeyframes();
  assert.deepEqual(keyframes, [
    {a: [32, 4, -20], b: [-30, 5, 30], arm: 24},
    {a: [24, 25, 0], b: [-35, 72, 65], arm: 18},
    {a: [0, 3, 0], b: [18, 65, 35], arm: 0},
    {a: [-22, 4, 45], b: [38, 48, 15], arm: -18},
    {a: [-30, 5, 30], b: [32, 4, -20], arm: -24},
    {a: [-35, 72, 65], b: [24, 25, 0], arm: -18},
    {a: [18, 65, 35], b: [0, 3, 0], arm: -0},
    {a: [38, 48, 15], b: [-22, 4, 45], arm: 18}
  ]);
  keyframes[0].a[0] = 90;
  assert.equal(engine.getKeyframes()[0].a[0], 32);
});

test('pose selection exposes all eight steps and alternates foreground and background', () => {
  const labels = ['CONTACT', 'DOWN', 'PASS', 'UP'];
  for (let index = 0; index < 8; index++) {
    const selected = engine.getPose(index);
    assert.equal(selected.keyframeIndex, index);
    assert.equal(selected.nextKeyframeIndex, (index + 1) % 8);
    assert.equal(selected.interpolation, 0);
    assert.equal(selected.poseLabel, labels[index % 4]);
    near(selected.time, index * 1.4 / 8);
    const opposite = engine.getPose((index + 4) % 8);
    assert.deepEqual(selected.legs[0], opposite.legs[1]);
    assert.deepEqual(selected.legs[1], opposite.legs[0]);
    assert.deepEqual(selected.arms[0], opposite.arms[1]);
  }
  assert.throws(() => engine.getPose(8), RangeError);
});

test('leg and arm axes use the approved angle convention and elbow offset', () => {
  const frame = engine.getPose(0);
  const [hip, knee, ankle, toe] = frame.legs[0];
  near(knee[0] - hip[0], -25.5);
  near(knee[1] - hip[1], 51 * Math.sqrt(3) / 2);
  near(ankle[0] - knee[0], 51 * Math.sin(rad(-35)));
  near(ankle[1] - knee[1], 51 * Math.cos(rad(-35)));
  near(toe[0] - ankle[0], 17 * Math.sqrt(3) / 2);
  near(toe[1] - ankle[1], 8.5);
  const [shoulder, elbow, hand] = frame.arms[0];
  assert.deepEqual(shoulder, [frame.hip.x + 2, frame.hip.y - 49]);
  near(elbow[0] - shoulder[0], 30 * Math.sin(rad(24)));
  near(elbow[1] - shoulder[1], 30 * Math.cos(rad(24)));
  near(hand[0] - elbow[0], 27 * Math.sin(rad(24) + .22));
  near(hand[1] - elbow[1], 27 * Math.cos(rad(24) + .22));
});

test('the approved cubic smoothstep mixes joint angles at quarter segments', () => {
  const between = engine.sample(1.4 / 32);
  assert.equal(between.keyframeIndex, 0);
  assert.equal(between.nextKeyframeIndex, 1);
  near(between.interpolation, .15625);
  assert.deepEqual(between.angles, {
    a: [30.75, 7.28125, -16.875],
    b: [-30.78125, 15.46875, 35.46875],
    arm: 23.0625
  });
});

test('every sampled pose preserves limb lengths, finite coordinates, and exact ground alignment', () => {
  for (let step = 0; step <= 280; step++) {
    const frame = engine.sample(step / 100);
    assert.equal(frame.hip.x, 350);
    for (const points of [...frame.legs, ...frame.arms, frame.torso]) {
      assert.ok(points.flat().every(Number.isFinite));
    }
    for (const [hip, knee, ankle, toe] of frame.legs) {
      near(length(hip, knee), 51);
      near(length(knee, ankle), 51);
      near(length(ankle, toe), 17);
    }
    for (const [shoulder, elbow, hand] of frame.arms) {
      near(length(shoulder, elbow), 30);
      near(length(elbow, hand), 27);
    }
    near(Math.max(...frame.legs.flatMap(leg => leg.slice(2).map(point => point[1]))), 249);
  }
});

test('sampling is deterministic, continuous across a cycle, and valid for signed times', () => {
  const sampleTime = .632;
  const frame = engine.sample(sampleTime);
  engine.sample(28.675);
  assert.deepEqual(engine.sample(sampleTime), frame);
  const looped = engine.sample(sampleTime + 1.4);
  assert.equal(frame.keyframeIndex, looped.keyframeIndex);
  frame.legs.flat(2).forEach((value, index) => near(value, looped.legs.flat(2)[index]));
  assert.deepEqual(engine.sample(0).legs, engine.sample(1.4).legs);
  const before = engine.sample(1.4 - .000001);
  const after = engine.sample(1.4 + .000001);
  before.legs.flat(2).forEach((value, index) => near(value, after.legs.flat(2)[index], 1e-6));
  const negative = engine.sample(-.09);
  assert.equal(negative.keyframeIndex, 7);
  negative.legs.flat(2).forEach((value, index) => near(value, engine.sample(1.31).legs.flat(2)[index]));
  assert.ok(engine.sample(Number.MAX_VALUE).legs.flat(2).every(Number.isFinite));
  assert.throws(() => engine.sample(NaN), RangeError);
});

test('the standalone preview embeds the actual engine, renders V09 in order, and uses the approved clock', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'walking-v09-'));
  try {
    const generated = buildWalkingPreview(pathToFileURL(path.join(folder, 'preview.html')));
    const html = fs.readFileSync(generated, 'utf8');
    assert.equal(html, fs.readFileSync(new URL('../previews/walking-engine-preview.html', import.meta.url), 'utf8'));
    assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+rel=["']stylesheet|\bfetch\(/);
    const drawing = [];
    const context = {
      beginPath() {}, moveTo() {}, lineTo() {},
      arc(...args) { drawing.push(['arc', ...args]); },
      fillRect(...args) { drawing.push(['fillRect', this.fillStyle, ...args]); },
      stroke() { drawing.push(['stroke', this.strokeStyle, this.lineWidth]); },
      fillText(...args) { drawing.push(['text', ...args]); }
    };
    const element = () => ({setAttribute() {}});
    const nodes = {
      stage: {...element(), getContext: () => context},
      play: element(),
      continuous: element(),
      next: element(),
      speed: {value: '1.5'}
    };
    const buttons = Array.from({length: 5}, (_, i) => ({...element(), dataset: {pose: String(i)}}));
    const sandbox = vm.createContext({
      document: {getElementById: id => nodes[id], querySelectorAll: () => buttons},
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {}
    });
    const read = expression => vm.runInContext(expression, sandbox);
    read(html.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.equal(context.lineCap, 'round');
    assert.equal(context.lineJoin, 'round');
    assert.deepEqual(drawing.slice(0, 3), [
      ['fillRect', '#edf5fc', 0, 0, 700, 320],
      ['fillRect', '#818892', 0, 253, 700, 67],
      ['fillRect', '#ffffff', -60, 286, 30, 3]
    ]);
    assert.deepEqual(drawing.filter(([type]) => type === 'stroke'), [
      ['stroke', '#9caaba', 6], ['stroke', '#9caaba', 7], ['stroke', '#2563eb', 8],
      ['stroke', '#2563eb', 5], ['stroke', '#2563eb', 7], ['stroke', '#2563eb', 6]
    ]);
    const head = engine.getPose(0).head;
    assert.deepEqual(drawing.find(([type]) => type === 'arc'), ['arc', head.x, head.y, 15, 0, Math.PI * 2]);
    assert.ok(drawing.some(([type, label]) => type === 'text' && label === 'WALK → CONTACT'));
    read('tick(100); tick(300)');
    near(read('time'), .06);
    buttons[4].onclick();
    assert.equal(nodes.play.textContent, 'Play');
    assert.deepEqual(JSON.parse(read('JSON.stringify(frame)')), engine.getPose(4));
    nodes.next.onclick();
    assert.equal(read('frame.keyframeIndex'), 5);
    nodes.continuous.onclick();
    assert.equal(nodes.play.textContent, 'Pause');
  } finally {
    fs.rmSync(folder, {recursive: true, force: true});
  }
});
