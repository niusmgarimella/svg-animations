import assert from 'node:assert/strict';
import test from 'node:test';
import {calculateHipY} from '../engine/motions/shared/motion-ground.js';
import {createMirroredCycle, sampleCyclicKeyframes, sampleTimedKeyframes} from '../engine/motions/shared/motion-keyframes.js';
import {calculateArm, calculateLeg} from '../engine/motions/shared/motion-kinematics.js';
import {clamp, degToRad, lerp, smoothstep} from '../engine/motions/shared/motion-math.js';
import {calculateParabolicTrajectory} from '../engine/motions/shared/motion-trajectory.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `Expected ${actual} to be near ${expected}`);
}

test('motion math uses the original conversion, interpolation, and clamp formulas', () => {
  assert.equal(degToRad(0), 0);
  assert.equal(degToRad(180), Math.PI);
  assert.equal(degToRad(-90), -Math.PI / 2);
  assert.equal(lerp(8, 20, 0), 8);
  assert.equal(lerp(8, 20, .25), 11);
  assert.equal(lerp(8, 20, 1), 20);
  assert.equal(lerp(8, 20, -1), -4);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(.25), .15625);
  assert.equal(smoothstep(.5), .5);
  assert.equal(smoothstep(1), 1);
  assert.equal(smoothstep(2), -4);
  assert.equal(clamp(-6, -5, 7), -5);
  assert.equal(clamp(3, -5, 7), 3);
  assert.equal(clamp(9, -5, 7), 7);
});

test('leg kinematics use absolute foot degrees and relative knee bend', () => {
  assert.deepEqual(calculateLeg({hipAngle: 0, kneeBendAngle: 0, footAngle: 0}), {
    x: 0, y: 51, ax: 0, ay: 102, tx: 17, ty: 102
  });
  const input = Object.freeze({
    hipAngle: 90, kneeBendAngle: 90, footAngle: -90, thighLength: 12, shinLength: 10, footLength: 5
  });
  const leg = calculateLeg(input);
  for (const [key, value] of Object.entries({x: 12, y: 0, ax: 12, ay: 10, tx: 12, ty: 5})) {
    near(leg[key], value);
  }
  near(Math.hypot(leg.x, leg.y), 12);
  near(Math.hypot(leg.ax - leg.x, leg.ay - leg.y), 10);
  near(Math.hypot(leg.tx - leg.ax, leg.ty - leg.ay), 5);
  assert.deepEqual(calculateLeg(input), leg);
});

test('arm kinematics use shoulder degrees and relative elbow radians', () => {
  assert.deepEqual(calculateArm({shoulderX: 2, shoulderY: 3, armAngle: 0, elbowOffset: 0}), {
    shoulder: {x: 2, y: 3}, elbow: {x: 2, y: 33}, wrist: {x: 2, y: 60}
  });
  const input = Object.freeze({
    shoulderX: 5, shoulderY: 4, armAngle: 90, elbowOffset: -Math.PI / 2, upperArmLength: 8, forearmLength: 6
  });
  const arm = calculateArm(input);
  assert.deepEqual(arm.shoulder, {x: 5, y: 4});
  near(arm.elbow.x, 13);
  near(arm.elbow.y, 4);
  near(arm.wrist.x, 13);
  near(arm.wrist.y, 10);
  near(Math.hypot(arm.elbow.x - arm.shoulder.x, arm.elbow.y - arm.shoulder.y), 8);
  near(Math.hypot(arm.wrist.x - arm.elbow.x, arm.wrist.y - arm.elbow.y), 6);
  assert.deepEqual(calculateArm(input), arm);
});

test('mirroring preserves source ownership, swaps legs, negates the arm, and retains lift', () => {
  const pose = Object.freeze({a: Object.freeze([1, 2, 3]), b: Object.freeze([4, 5, 6]), arm: 7, lift: 8});
  const base = Object.freeze([pose]);
  const cycle = createMirroredCycle(base);
  assert.notEqual(cycle, base);
  assert.equal(cycle[0], pose);
  assert.notEqual(cycle[1], pose);
  assert.equal(cycle[1].a, pose.b);
  assert.equal(cycle[1].b, pose.a);
  assert.deepEqual(cycle[1], {a: [4, 5, 6], b: [1, 2, 3], arm: -7, lift: 8});
  assert.deepEqual(createMirroredCycle(base), cycle);
});

test('cyclic sampling preserves easing, wrapping, overflow handling, and fixed poses', () => {
  const poses = Object.freeze(['contact', 'push']);
  const seam = {index: 0, nextKeyframeIndex: 1, interpolation: 0, a: 'contact', b: 'push'};
  assert.deepEqual(sampleCyclicKeyframes(poses, 0, 2), seam);
  assert.deepEqual(sampleCyclicKeyframes(poses, 4, 2), seam);
  assert.deepEqual(sampleCyclicKeyframes(poses, .25, 2), {...seam, interpolation: .15625});
  const closing = {index: 1, nextKeyframeIndex: 0, interpolation: .5, a: 'push', b: 'contact'};
  assert.deepEqual(sampleCyclicKeyframes(poses, 1.5, 2), closing);
  assert.deepEqual(sampleCyclicKeyframes(poses, -.5, 2, {wrapNegative: true}), closing);
  assert.deepEqual(sampleCyclicKeyframes(poses, 0, 2, {fixedIndex: 1}), {...closing, interpolation: 0});
  assert.deepEqual(sampleCyclicKeyframes(poses, Number.MAX_VALUE, 2), seam);
});

test('timed sampling uses nonuniform segments and holds the last pose', () => {
  const start = Object.freeze({t: 0});
  const peak = Object.freeze({t: .5});
  const finish = Object.freeze({t: 1.5});
  const poses = Object.freeze([start, peak, finish]);
  assert.deepEqual(sampleTimedKeyframes(poses, -.1, 2), {
    time: -.1, index: 0, nextKeyframeIndex: 1, interpolation: 0, a: start, b: peak
  });
  assert.deepEqual(sampleTimedKeyframes(poses, .125, 2), {
    time: .125, index: 0, nextKeyframeIndex: 1, interpolation: .15625, a: start, b: peak
  });
  for (const [time, interpolation] of [[.5, 0], [.75, .15625], [1.5, 1], [2, 1], [3, 1]]) {
    assert.deepEqual(sampleTimedKeyframes(poses, time, 2), {
      time: Math.min(time, 2), index: 1, nextKeyframeIndex: 2, interpolation, a: peak, b: finish
    });
  }
  assert.deepEqual(sampleTimedKeyframes(poses, 1.5, 2, {fixedIndex: 2}), {
    time: 1.5, index: 2, nextKeyframeIndex: 2, interpolation: 0, a: finish, b: finish
  });
});

test('ground alignment uses the lowest ankle or toe and subtracts lift and offset', () => {
  const legs = Object.freeze([Object.freeze({ay: 100, ty: 90}), Object.freeze({ay: 80, ty: 95})]);
  const ground = Object.freeze({groundY: 253, legs});
  assert.equal(calculateHipY(ground), 149);
  const toes = Object.freeze([Object.freeze({ay: 80, ty: 101}), legs[0]]);
  assert.equal(calculateHipY({groundY: 278, legs: toes, lift: 12, groundOffset: 5}), 160);
  assert.equal(calculateHipY(ground), 149);
});

test('parabolic trajectory clamps flight and preserves forward and vertical travel', () => {
  const config = Object.freeze({takeoffTime: .5, airborneDuration: 1, height: 65, distance: 260, centerX: 350});
  for (const [time, flight, lift, x] of [
    [0, 0, 0, 220], [.5, 0, 0, 220], [.75, .25, 48.75, 285],
    [1, .5, 65, 350], [1.25, .75, 48.75, 415], [1.5, 1, 0, 480], [2, 1, 0, 480]
  ]) {
    const input = Object.freeze({...config, time});
    assert.deepEqual(calculateParabolicTrajectory(input), {flight, lift, x});
    assert.deepEqual(calculateParabolicTrajectory(input), {flight, lift, x});
    assert.deepEqual(calculateParabolicTrajectory({...input, distance: 0}), {flight, lift, x: 350});
  }
});
