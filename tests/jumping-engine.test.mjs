import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {JUMP_CONFIG, JumpingEngine} from '../engine/motions/jumping-engine.js';
import {buildJumpingPreview} from '../previews/build-jumping-preview.mjs';

const engine = new JumpingEngine();
const keyframes = [
  [0, [0, 0, 0], [-3, 0, 0], 0, .22, 0, 'STANDING'],
  [.3, [38, 78, 0], [35, 72, 0], -48, .25, 20, 'PREPARATION'],
  [.5, [-12, 3, 55], [-16, 5, 55], 135, .25, 12, 'TAKE-OFF'],
  [.7, [40, 65, 20], [30, 55, 30], 150, .4, 10, 'ASCENDING'],
  [.95, [65, 100, 5], [52, 85, 15], 110, .65, 15, 'PEAK'],
  [1.2, [25, 35, -10], [18, 30, 0], 65, .5, 10, 'DESCENDING'],
  [1.4, [35, 65, 0], [30, 60, 0], 50, .45, 18, 'LANDING'],
  [1.65, [12, 25, 0], [10, 22, 0], 15, .25, 5, 'RECOVERY'],
  [1.9, [0, 0, 0], [-3, 0, 0], 0, .22, 0, 'STANDING']
].map(([t, a, b, arm, elbow, lean, name]) => ({t, a, b, arm, elbow, lean, name}));
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
const length = ([x1, y1], [x2, y2]) => Math.hypot(x2 - x1, y2 - y1);

function reference(time) {
  const q = Math.min(time, 2.2);
  let i = 0;
  while (i < keyframes.length - 2 && q >= keyframes[i + 1].t) i++;
  const a = keyframes[i], b = keyframes[i + 1];
  let u = Math.max(0, Math.min(1, (q - a.t) / (b.t - a.t)));
  u = u * u * (3 - 2 * u);
  const mix = (x, y) => x + (y - x) * u;
  const rad = x => x * Math.PI / 180;
  const flight = Math.max(0, Math.min(1, (q - .50) / .90));
  const lift = 4 * 65 * flight * (1 - flight);
  const hx = 350 - 260 / 2 + 260 * flight;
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
  const hy = 278 - 4 - Math.max(...legs.flatMap(leg => leg.slice(2).map(point => point[1]))) - lift;
  const lean = rad(mix(a.lean, b.lean));
  const sx = Math.sin(lean), sy = Math.cos(lean);
  const arms = [-8, 0].map(offset => {
    const h = rad(mix(a.arm, b.arm) + offset);
    const x = hx + 49 * sx;
    const y = hy - 49 * sy;
    const ex = x + 30 * Math.sin(h), ey = y + 30 * Math.cos(h);
    const f = h + mix(a.elbow, b.elbow);
    return [[x, y], [ex, ey], [ex + 27 * Math.sin(f), ey + 27 * Math.cos(f)]];
  });

  return {
    hip: {x: hx, y: hy}, flight, lift, arms,
    legs: legs.map(leg => leg.map(([x, y]) => [hx + x, hy + y])),
    torso: [[hx, hy], [hx + 61 * sx, hy - 61 * sy]],
    head: {x: hx + 79 * sx, y: hy - 79 * sy, radius: 15}
  };
}

test('the V01 defaults and nine nonuniform keyframes match the original values', () => {
  assert.deepEqual(JUMP_CONFIG, {
    duration: 2.2, takeoffTime: .50, landingTime: 1.40, airborneDuration: .90,
    jumpHeight: 65, jumpDistance: 260, thighLength: 51, shinLength: 51, footLength: 17,
    upperArmLength: 30, forearmLength: 27, torsoLength: 61, headRadius: 15,
    groundY: 278, characterX: 350, canvasWidth: 700, canvasHeight: 340,
    foregroundColor: '#2563eb', backgroundLimbColor: '#9caaba', skyColor: '#edf5fc', roadColor: '#818892'
  });
  assert.equal(engine.getDuration(), 2.2);
  const actual = engine.getKeyframes();
  assert.deepEqual(actual, keyframes);
  actual[0].a[0] = 42;
  assert.deepEqual(engine.getKeyframes(), keyframes);
  for (const [index, {t, name, ...angles}] of keyframes.entries()) {
    const frame = engine.getPose(index);
    assert.equal(frame.keyframeIndex, index);
    assert.equal(frame.interpolation, 0);
    assert.equal(frame.poseLabel, name);
    assert.equal(frame.time, t);
    assert.deepEqual(frame.angles, angles);
    assert.deepEqual(frame.angles, engine.sample(t).angles);
    assert.equal(engine.sample(t).poseLabel, name);
  }
  assert.throws(() => engine.getPose(9), RangeError);
});

test('continuous frames match the original trajectory, ground alignment, dynamic lean, and limb formulas', () => {
  for (let index = 0; index <= 235; index++) {
    const time = index / 100;
    const {hip, flight, lift, arms, legs, torso, head} = engine.sample(time);
    assert.deepEqual({hip, flight, lift, arms, legs, torso, head}, reference(time));
    for (const [root, knee, ankle, toe] of legs) {
      near(length(root, knee), 51);
      near(length(knee, ankle), 51);
      near(length(ankle, toe), 17);
    }
    for (const [shoulder, elbow, hand] of arms) {
      near(length(shoulder, elbow), 30);
      near(length(elbow, hand), 27);
    }
    near(length(...torso), 61);
    near(Math.max(...legs.flatMap(leg => leg.slice(2).map(point => point[1]))), 274 - lift);
  }
  const quarter = engine.sample(.075);
  near(quarter.interpolation, .15625);
  near(quarter.angles.arm, -7.5);
  near(quarter.angles.lean, 3.125);
  near(quarter.angles.elbow, .2246875);
});

test('forward and vertical jumps share poses and hold the landing position through recovery', () => {
  const vertical = new JumpingEngine({mode: 'vertical'});
  const custom = new JumpingEngine({jumpHeight: 90, jumpDistance: 120});
  for (const t of [0, .3, .5, .7, .95, 1.2, 1.4, 1.65, 1.9, 2.2]) {
    const forward = engine.sample(t);
    const up = vertical.sample(t);
    assert.deepEqual(up.angles, forward.angles);
    near(up.hip.x, 350);
    near(up.lift, forward.lift);
    assert.equal(up.distance, 0);
    if (t <= .5) near(forward.hip.x, 220);
    if (t >= 1.4) {
      near(forward.hip.x, 480);
      near(forward.lift, 0);
    }
  }
  const peak = engine.sample(.95);
  near(peak.hip.x, 350);
  near(peak.lift, 65);
  near(custom.sample(.95).lift, 90);
  near(custom.sample(0).hip.x, 290);
  near(custom.sample(2.2).hip.x, 410);
  assert.notDeepEqual(engine.sample(1.4).angles, engine.sample(1.65).angles);
  assert.deepEqual(engine.sample(1.9).angles, engine.sample(2.2).angles);
  assert.deepEqual(engine.sample(Number.MAX_VALUE), engine.sample(2.2));
  engine.sample(2.2);
  assert.deepEqual(engine.sample(.95), peak);
  for (const input of [-1, NaN, Infinity]) assert.throws(() => engine.sample(input), RangeError);
  assert.throws(() => new JumpingEngine({mode: 'backwards'}), RangeError);
  assert.throws(() => new JumpingEngine({jumpHeight: -1}), RangeError);
});

test('the reproducible offline HTML draws the specified ground, shadow, markers, character, and labels', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'jumping-v01-'));
  try {
    const output = buildJumpingPreview(pathToFileURL(path.join(folder, 'preview.html')));
    const html = fs.readFileSync(output, 'utf8');
    assert.equal(html, fs.readFileSync(new URL('../previews/jumping-engine-preview.html', import.meta.url), 'utf8'));
    assert.doesNotMatch(html, /WalkingEngine|RunningEngine|SprintingEngine|<script[^>]+src=|\bfetch\(/);
    assert.match(html, /<canvas id="stage" width="700" height="340"/);
    const drawing = [];
    const ctx = {
      beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
      arc(...args) { drawing.push(['arc', ...args]); },
      fillRect(...args) { drawing.push(['rect', this.fillStyle, ...args]); },
      ellipse(...args) { drawing.push(['ellipse', this.fillStyle, ...args]); },
      fillText(...args) { drawing.push(['text', this.fillStyle, this.font, ...args]); },
      stroke() { drawing.push(['stroke', this.strokeStyle, this.lineWidth]); },
      setLineDash(value) { drawing.push(['dash', ...value]); }
    };
    const nodes = {
      stage: {getContext: () => ctx}, play: {}, restart: {}, next: {}, 'speed-value': {},
      speed: {value: '2'}, pose: {value: '-1', add() {}},
      mode: {value: 'forward'}, height: {valueAsNumber: 65, checkValidity: () => true},
      distance: {valueAsNumber: 260, checkValidity: () => true}
    };
    const sandbox = vm.createContext({
      document: {getElementById: id => nodes[id]}, Option: class {},
      requestAnimationFrame: () => 1, cancelAnimationFrame() {}
    });
    const read = expression => vm.runInContext(expression, sandbox);
    read(html.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.deepEqual(drawing.slice(0, 3), [
      ['rect', '#edf5fc', 0, 0, 700, 340],
      ['rect', '#818892', 0, 278, 700, 62],
      ['ellipse', 'rgba(0,0,0,.15)', 220, 280, 32, 5, 0, 0, Math.PI * 2]
    ]);
    assert.deepEqual(drawing.filter(([type]) => type === 'dash'), [['dash', 4, 4], ['dash']]);
    assert.deepEqual(drawing.filter(([type]) => type === 'stroke').slice(-6), [
      ['stroke', '#9caaba', 6], ['stroke', '#9caaba', 7], ['stroke', '#2563eb', 8],
      ['stroke', '#2563eb', 5], ['stroke', '#2563eb', 7], ['stroke', '#2563eb', 6]
    ]);
    drawing.length = 0;
    nodes.pose.value = '4';
    nodes.pose.onchange();
    near(read('time'), .95);
    assert.ok(drawing.some(record => record[0] === 'text' && record[3] === 'Height: 65 units'));
    near(drawing[2][2], 350);
    near(drawing[2][4], 21.6);
    drawing.length = 0;
    nodes.mode.value = 'vertical';
    nodes.mode.onchange();
    assert.equal(nodes.distance.disabled, true);
    assert.ok(drawing.every(([type]) => type !== 'dash'));
    nodes.restart.onclick();
    assert.equal(nodes.play.textContent, 'Pause');
    assert.equal(nodes.pose.value, '-1');
    read('tick(0); tick(100)');
    near(read('time'), .08);
    read('time = 2.19; tick(200)');
    near(read('time'), 2.2);
    assert.equal(nodes.play.textContent, 'Play');
    assert.ok(drawing.some(record => record[0] === 'text' && record[3] === 'JUMP → STANDING'));
  } finally {
    fs.rmSync(folder, {recursive: true, force: true});
  }
});
