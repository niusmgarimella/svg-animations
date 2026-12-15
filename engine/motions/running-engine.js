import {lerp} from './shared/motion-math.js';
import {calculateArm, calculateLeg} from './shared/motion-kinematics.js';
import {createMirroredCycle, sampleCyclicKeyframes} from './shared/motion-keyframes.js';
import {calculateHipY} from './shared/motion-ground.js';

export const RUN_CONFIG = Object.freeze({
  cycleDuration: 0.88,
  thighLength: 51,
  shinLength: 51,
  footLength: 17,
  upperArmLength: 30,
  forearmLength: 27,
  headRadius: 15,
  roadSpeed: 175,
  groundY: 253,
  characterX: 350,
  canvasWidth: 700,
  canvasHeight: 320,
  foregroundColor: '#2563eb',
  backgroundLimbColor: '#9caaba',
  skyColor: '#edf5fc',
  roadColor: '#818892'
});

const base = [
  {a: [43, 12, -12], b: [-24, 100, 55], arm: 42, lift: 0},
  {a: [20, 32, 0], b: [12, 108, 40], arm: 15, lift: 0},
  {a: [-32, 12, 55], b: [65, 70, 10], arm: -24, lift: 0},
  {a: [-38, 55, 55], b: [57, 22, -15], arm: -42, lift: 13}
];

const poses = createMirroredCycle(base);
const names = ['CONTACT', 'COMPRESSION', 'PUSH-OFF', 'FLIGHT'];

function runningFrame(time, {index: i, nextKeyframeIndex, interpolation: u, a, b}) {
  const mix = (x, y) => lerp(x, y, u);
  const angles = {
    a: a.a.map((value, index) => mix(value, b.a[index])),
    b: a.b.map((value, index) => mix(value, b.b[index])),
    arm: mix(a.arm, b.arm)
  };
  const lift = mix(a.lift, b.lift);

  function leg([hipAngle, kneeBendAngle, footAngle]) {
    return calculateLeg({
      hipAngle,
      kneeBendAngle,
      footAngle,
      thighLength: RUN_CONFIG.thighLength,
      shinLength: RUN_CONFIG.shinLength,
      footLength: RUN_CONFIG.footLength
    });
  }

  const legs = [leg(angles.b), leg(angles.a)];
  const hx = RUN_CONFIG.characterX;
  const hy = calculateHipY({groundY: RUN_CONFIG.groundY, legs, lift});

  function arm(sign) {
    const {shoulder, elbow, wrist} = calculateArm({
      shoulderX: hx + 12,
      shoulderY: hy - 48,
      armAngle: angles.arm * sign - 12,
      elbowOffset: 1.38,
      upperArmLength: RUN_CONFIG.upperArmLength,
      forearmLength: RUN_CONFIG.forearmLength
    });
    return [[shoulder.x, shoulder.y], [elbow.x, elbow.y], [wrist.x, wrist.y]];
  }

  return {
    time,
    keyframeIndex: i,
    nextKeyframeIndex,
    interpolation: u,
    poseLabel: names[i % 4],
    angles,
    lift,
    hip: {x: hx, y: hy},
    legs: legs.map(l => [[hx, hy], [hx + l.x, hy + l.y], [hx + l.ax, hy + l.ay], [hx + l.tx, hy + l.ty]]),
    arms: [arm(1), arm(-1)],
    torso: [[hx, hy], [hx + 15, hy - 60]],
    head: {x: hx + 19, y: hy - 77, radius: RUN_CONFIG.headRadius}
  };
}

export class RunningEngine {
  sample(timeInSeconds) {
    if (!Number.isFinite(timeInSeconds) || timeInSeconds < 0) throw new RangeError('Expected a nonnegative finite timestamp in seconds');
    const keyframe = sampleCyclicKeyframes(poses, timeInSeconds, RUN_CONFIG.cycleDuration);
    return runningFrame(timeInSeconds, keyframe);
  }

  getPose(index) {
    if (!Number.isInteger(index) || index < 0 || index >= poses.length) throw new RangeError('Expected a pose index from 0 to 7');
    const time = index * RUN_CONFIG.cycleDuration / poses.length;
    const keyframe = sampleCyclicKeyframes(poses, time, RUN_CONFIG.cycleDuration, {fixedIndex: index});
    return runningFrame(time, keyframe);
  }

  getCycleDuration() {
    return RUN_CONFIG.cycleDuration;
  }

  getKeyframes() {
    return poses.map(({a, b, arm, lift}) => ({a: [...a], b: [...b], arm, lift}));
  }
}
