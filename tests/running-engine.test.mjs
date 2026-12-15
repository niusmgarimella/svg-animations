import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {RUN_CONFIG, RunningEngine} from '../engine/motions/running-engine.js';
import {buildRunningPreview} from '../previews/build-running-preview.mjs';

const engine = new RunningEngine();
const keyframes = [
  {a: [43, 12, -12], b: [-24, 100, 55], arm: 42, lift: 0},
  {a: [20, 32, 0], b: [12, 108, 40], arm: 15, lift: 0},
  {a: [-32, 12, 55], b: [65, 70, 10], arm: -24, lift: 0},
  {a: [-38, 55, 55], b: [57, 22, -15], arm: -42, lift: 13},
  {a: [-24, 100, 55], b: [43, 12, -12], arm: -42, lift: 0},
  {a: [12, 108, 40], b: [20, 32, 0], arm: -15, lift: 0},
  {a: [65, 70, 10], b: [-32, 12, 55], arm: 24, lift: 0},
  {a: [57, 22, -15], b: [-38, 55, 55], arm: 42, lift: 13}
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
    const h = rad(mix(a.arm, b.arm) * sign - 12);
    const x = hx + 12;
    const y = hy - 48;
    const ex = x + 30 * Math.sin(h);
    const ey = y + 30 * Math.cos(h);
    const f = h + 1.38;
    return [[x, y], [ex, ey], [ex + 27 * Math.sin(f), ey + 27 * Math.cos(f)]];
  });

  return {
    hip: {x: hx, y: hy},
    legs: legs.map(leg => leg.map(([x, y]) => [hx + x, hy + y])),
    arms,
    torso: [[hx, hy], [hx + 15, hy - 60]],
    head: {x: hx + 19, y: hy - 77, radius: 15}
  };
}

function coordinates({hip, legs, arms, torso, head}) {
  return {hip, legs, arms, torso, head};
}

test('the V01 configuration and all eight mirrored keyframes match the approved values', () => {
  assert.deepEqual(RUN_CONFIG, {
    cycleDuration: 0.88, thighLength: 51, shinLength: 51, footLength: 17,
    upperArmLength: 30, forearmLength: 27, headRadius: 15, roadSpeed: 175,
    groundY: 253, characterX: 350, canvasWidth: 700, canvasHeight: 320,
    foregroundColor: '#2563eb', backgroundLimbColor: '#9caaba', skyColor: '#edf5fc', roadColor: '#818892'
  });
  assert.equal(engine.getCycleDuration(), 0.88);
  const actual = engine.getKeyframes();
  assert.deepEqual(actual, keyframes);
  actual[0].a[0] = 0;
  assert.deepEqual(engine.getKeyframes(), keyframes);
});

test('fixed poses sample the specified index with the original angles and coordinates', () => {
  const labels = ['CONTACT', 'COMPRESSION', 'PUSH-OFF', 'FLIGHT'];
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
    assert.deepEqual(coordinates(frame), referenceCoordinates(seconds * 8 / .88));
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
    assert.ok(frame.lift >= 0 && frame.lift <= 13);
  }

  const quarter = engine.sample(.88 / 32);
  near(quarter.interpolation, .15625);
  assert.deepEqual(quarter.angles, {
    a: [39.40625, 15.125, -10.125],
    b: [-18.375, 101.25, 52.65625],
    arm: 37.78125
  });
  near(engine.sample(2.25 * .88 / 8).lift, 2.03125);
  near(engine.sample(3.25 * .88 / 8).lift, 10.96875);
  assert.equal(engine.getPose(3).lift, 13);
  assert.equal(engine.getPose(7).lift, 13);
});

test('samples are deterministic, finite, and continuous over the cycle seam', () => {
  for (const time of [0, .25, .88, 12.758, Number.MAX_VALUE]) {
    const frame = engine.sample(time);
    engine.sample(.619);
    assert.deepEqual(engine.sample(time), frame);
    assert.ok([...frame.legs.flat(2), ...frame.arms.flat(2), frame.hip.y, frame.lift].every(Number.isFinite));
  }
  assert.deepEqual(coordinates(engine.sample(0)), coordinates(engine.sample(.88)));
  const before = engine.sample(.88 - .000001).legs.flat(2);
  const after = engine.sample(.88 + .000001).legs.flat(2);
  before.forEach((value, index) => near(value, after[index], 1e-6));
  assert.throws(() => engine.sample(-.01), RangeError);
  assert.throws(() => engine.sample(Infinity), RangeError);
});

test('the independent HTML bundles Running V01 and preserves drawing and playback controls', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'running-v01-'));
  try {
    const generated = buildRunningPreview(pathToFileURL(path.join(folder, 'preview.html')));
    const html = fs.readFileSync(generated, 'utf8');
    assert.equal(html, fs.readFileSync(new URL('../previews/running-engine-preview.html', import.meta.url), 'utf8'));
    assert.doesNotMatch(html, /WalkingEngine|walking-engine\.js|<script[^>]+src=|\bfetch\(/);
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
    assert.deepEqual(drawing.at(-1), ['text', '#334155', 'bold 16px system-ui', 'RUN → CONTACT', 18, 28]);
    read('tick(100)');
    drawing.length = 0;
    read('tick(260)');
    near(read('time'), .08);
    assert.deepEqual(drawing[2], ['rect', '#ffffff', -74, 286, 30, 3]);
    nodes.pose.value = '3';
    nodes.pose.onchange();
    const head = engine.getPose(3).head;
    assert.deepEqual(drawing.filter(([type]) => type === 'arc').at(-1), ['arc', head.x, head.y, 15, 0, Math.PI * 2]);
    assert.deepEqual(drawing.at(-1), ['text', '#334155', 'bold 16px system-ui', 'RUN → FLIGHT', 18, 28]);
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
