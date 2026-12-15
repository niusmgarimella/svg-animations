import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {SPRINT_CONFIG, SprintingEngine} from '../engine/motions/sprinting-engine.js';
import {buildSprintingPreview} from '../previews/build-sprinting-preview.mjs';

const engine = new SprintingEngine();
const keyframes = [
  {a: [48, 18, -12], b: [-28, 118, 65], arm: 55, lift: 0},
  {a: [18, 35, 0], b: [28, 115, 35], arm: 22, lift: 0},
  {a: [-45, 8, 60], b: [78, 82, 5], arm: -35, lift: 0},
  {a: [-48, 65, 65], b: [68, 25, -18], arm: -55, lift: 22},
  {a: [-28, 118, 65], b: [48, 18, -12], arm: -55, lift: 0},
  {a: [28, 115, 35], b: [18, 35, 0], arm: -22, lift: 0},
  {a: [78, 82, 5], b: [-45, 8, 60], arm: 35, lift: 0},
  {a: [68, 25, -18], b: [-48, 65, 65], arm: 55, lift: 22}
];
const near = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
const length = ([x1, y1], [x2, y2]) => Math.hypot(x2 - x1, y2 - y1);

function referenceCoordinates(q) {
  const i = Math.floor(q) % 8;
  let u = q % 1;
  u = u * u * (3 - 2 * u);
  const a = keyframes[i];
  const b = keyframes[(i + 1) % 8];
  const mix = (x, y) => x + (y - x) * u;
  const rad = x => x * Math.PI / 180;
  const legs = ['b', 'a'].map(k => {
    const h = rad(mix(a[k][0], b[k][0]));
    const n = h - rad(mix(a[k][1], b[k][1]));
    const f = rad(mix(a[k][2], b[k][2]));
    const x = 51 * Math.sin(h);
    const y = 51 * Math.cos(h);
    const ax = x + 51 * Math.sin(n);
    const ay = y + 51 * Math.cos(n);
    return [[0, 0], [x, y], [ax, ay], [ax + 17 * Math.cos(f), ay + 17 * Math.sin(f)]];
  });
  const hx = 350;
  const hy = 253 - 4 - Math.max(...legs.flatMap(leg => leg.slice(2).map(point => point[1]))) - mix(a.lift, b.lift);
  const arms = [1, -1].map(sign => {
    const h = rad(mix(a.arm, b.arm) * sign - 20);
    const x = hx + 20;
    const y = hy - 45;
    const ex = x + 30 * Math.sin(h);
    const ey = y + 30 * Math.cos(h);
    const f = h + 1.5;
    return [[x, y], [ex, ey], [ex + 27 * Math.sin(f), ey + 27 * Math.cos(f)]];
  });

  return {
    hip: {x: hx, y: hy},
    legs: legs.map(leg => leg.map(([x, y]) => [hx + x, hy + y])),
    arms,
    torso: [[hx, hy], [hx + 25, hy - 56]],
    head: {x: hx + 32, y: hy - 73, radius: 15}
  };
}

function coordinates({hip, legs, arms, torso, head}) {
  return {hip, legs, arms, torso, head};
}

test('the V01 configuration and all eight mirrored keyframes match the approved values', () => {
  assert.deepEqual(SPRINT_CONFIG, {
    cycleDuration: 0.64, thighLength: 51, shinLength: 51, footLength: 17,
    upperArmLength: 30, forearmLength: 27, headRadius: 15, roadSpeed: 290,
    groundY: 253, characterX: 350, canvasWidth: 700, canvasHeight: 320,
    foregroundColor: '#2563eb', backgroundLimbColor: '#9caaba', skyColor: '#edf5fc', roadColor: '#818892'
  });
  assert.equal(engine.getCycleDuration(), 0.64);
  const actual = engine.getKeyframes();
  assert.deepEqual(actual, keyframes);
  actual[0].a[0] = 0;
  assert.deepEqual(engine.getKeyframes(), keyframes);
});

test('fixed poses sample the specified index with the original angles and coordinates', () => {
  const labels = ['CONTACT', 'DRIVE', 'PUSH-OFF', 'FLIGHT'];
  for (let index = 0; index < 8; index++) {
    const frame = engine.getPose(index);
    const {a, b, arm, lift} = keyframes[index];
    assert.deepEqual(frame.angles, {a, b, arm});
    assert.equal(frame.lift, lift);
    assert.equal(frame.poseLabel, labels[index % 4]);
    assert.equal(frame.keyframeIndex, index);
    assert.equal(frame.nextKeyframeIndex, (index + 1) % 8);
    assert.equal(frame.interpolation, 0);
    assert.deepEqual(coordinates(frame), referenceCoordinates(index));
    const opposite = engine.getPose((index + 4) % 8);
    assert.deepEqual(frame.legs, opposite.legs.toReversed());
    assert.deepEqual(frame.arms, opposite.arms.toReversed());
  }
  assert.throws(() => engine.getPose(8), RangeError);
  assert.throws(() => engine.getPose(3.5), RangeError);
});

test('continuous sampling uses the approved formulas for kinematics, posture, and lift', () => {
  for (let step = 0; step <= 200; step++) {
    const seconds = step / 100;
    const frame = engine.sample(seconds);
    assert.deepEqual(coordinates(frame), referenceCoordinates(seconds * 8 / .64));
    for (const [hip, knee, ankle, toe] of frame.legs) {
      near(length(hip, knee), 51);
      near(length(knee, ankle), 51);
      near(length(ankle, toe), 17);
    }
    for (const [shoulder, elbow, hand] of frame.arms) {
      near(length(shoulder, elbow), 30);
      near(length(elbow, hand), 27);
    }
    near(Math.max(...frame.legs.flatMap(leg => leg.slice(2).map(point => point[1]))), 249 - frame.lift);
    assert.ok(frame.lift >= 0 && frame.lift <= 22);
  }

  const quarter = engine.sample(.64 / 32);
  near(quarter.interpolation, .15625);
  assert.deepEqual(quarter.angles, {
    a: [43.3125, 20.65625, -10.125],
    b: [-19.25, 117.53125, 60.3125],
    arm: 49.84375
  });
  near(engine.sample(2.25 * .64 / 8).lift, 3.4375);
  near(engine.sample(3.25 * .64 / 8).lift, 18.5625);
  assert.equal(engine.getPose(3).lift, 22);
  assert.equal(engine.getPose(7).lift, 22);
});

test('samples are deterministic, finite, and continuous over the cycle seam', () => {
  for (const time of [0, .25, .64, 12.758, Number.MAX_VALUE]) {
    const frame = engine.sample(time);
    engine.sample(.619);
    assert.deepEqual(engine.sample(time), frame);
    assert.ok([...frame.legs.flat(2), ...frame.arms.flat(2), frame.hip.y, frame.lift].every(Number.isFinite));
  }
  assert.deepEqual(coordinates(engine.sample(0)), coordinates(engine.sample(.64)));
  const before = engine.sample(.64 - .000001).legs.flat(2);
  const after = engine.sample(.64 + .000001).legs.flat(2);
  before.forEach((value, index) => near(value, after[index], 1e-6));
  assert.throws(() => engine.sample(-.01), RangeError);
  assert.throws(() => engine.sample(Infinity), RangeError);
});

test('the independent HTML bundles Sprinting V01 and preserves drawing and playback controls', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sprinting-v01-'));
  try {
    const generated = buildSprintingPreview(pathToFileURL(path.join(folder, 'preview.html')));
    const html = fs.readFileSync(generated, 'utf8');
    assert.equal(html, fs.readFileSync(new URL('../previews/sprinting-engine-preview.html', import.meta.url), 'utf8'));
    assert.doesNotMatch(html, /WalkingEngine|RunningEngine|walking-engine\.js|running-engine\.js|<script[^>]+src=|\bfetch\(/);
    assert.match(html, /<canvas id="stage" width="700" height="320"/);
    assert.match(html, /min="0\.25" max="2" step="0\.25" value="1"/);
    const drawing = [];
    const context = {
      beginPath() {}, moveTo() {}, lineTo() {},
      arc(...args) { drawing.push(['arc', ...args]); },
      fillRect(...args) { drawing.push(['rect', this.fillStyle, ...args]); },
      stroke() { drawing.push(['stroke', this.strokeStyle, this.lineWidth]); },
      fillText(...args) { drawing.push(['text', this.fillStyle, this.font, ...args]); }
    };
    const nodes = {
      stage: {getContext: () => context}, play: {}, restart: {}, next: {}, 'speed-value': {},
      speed: {value: '2'}, pose: {value: '-1', options: Array(6)}
    };
    const sandbox = vm.createContext({
      document: {getElementById: id => nodes[id]},
      requestAnimationFrame: () => 1, cancelAnimationFrame() {}
    });
    const read = expression => vm.runInContext(expression, sandbox);
    read(html.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.deepEqual(JSON.parse(read('JSON.stringify(engine.sample(.713))')), engine.sample(.713));
    assert.equal(context.lineCap, 'round');
    assert.equal(context.lineJoin, 'round');
    assert.deepEqual(drawing.slice(0, 3), [
      ['rect', '#edf5fc', 0, 0, 700, 320],
      ['rect', '#818892', 0, 253, 700, 67],
      ['rect', '#ffffff', -60, 286, 30, 3]
    ]);
    const strokes = [['stroke', '#9caaba', 6], ['stroke', '#9caaba', 7], ['stroke', '#2563eb', 8],
      ['stroke', '#2563eb', 5], ['stroke', '#2563eb', 7], ['stroke', '#2563eb', 6]];
    assert.deepEqual(drawing.filter(([type]) => type === 'stroke'), strokes);
    assert.deepEqual(drawing.at(-1), ['text', '#334155', 'bold 16px system-ui', 'SPRINT → CONTACT', 18, 28]);
    read('tick(100)');
    drawing.length = 0;
    read('tick(260)');
    near(read('time'), .08);
    assert.deepEqual(drawing[2], ['rect', '#ffffff', -83.2, 286, 30, 3]);
    nodes.pose.value = '3';
    nodes.pose.onchange();
    const head = engine.getPose(3).head;
    assert.deepEqual(drawing.filter(([type]) => type === 'arc').at(-1), ['arc', head.x, head.y, 15, 0, Math.PI * 2]);
    assert.deepEqual(drawing.at(-1), ['text', '#334155', 'bold 16px system-ui', 'SPRINT → FLIGHT', 18, 28]);
    assert.equal(nodes.play.textContent, 'Pause');
    nodes.next.onclick();
    assert.equal(nodes.play.textContent, 'Play');
    assert.equal(nodes.pose.value, '4');
    nodes.next.onclick();
    assert.equal(nodes.pose.value, '0');
    near(read('time'), .08);
    nodes.restart.onclick();
    assert.equal(read('time'), 0);
    assert.equal(nodes.pose.value, '-1');
    assert.equal(nodes.play.textContent, 'Pause');
  } finally {
    fs.rmSync(folder, {recursive: true, force: true});
  }
});
