import {lerp} from './shared/motion-math.js';
import {calculateArm, calculateLeg} from './shared/motion-kinematics.js';
import {createMirroredCycle, sampleCyclicKeyframes} from './shared/motion-keyframes.js';
import {calculateHipY} from './shared/motion-ground.js';

export const SPRINT_CONFIG = Object.freeze({
  cycleDuration: 0.64,
  thighLength: 51,
  shinLength: 51,
  footLength: 17,
  upperArmLength: 30,
  forearmLength: 27,
  headRadius: 15,
  roadSpeed: 290,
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
  {a: [48, 18, -12], b: [-28, 118, 65], arm: 55, lift: 0},
  {a: [18, 35, 0], b: [28, 115, 35], arm: 22, lift: 0},
  {a: [-45, 8, 60], b: [78, 82, 5], arm: -35, lift: 0},
  {a: [-48, 65, 65], b: [68, 25, -18], arm: -55, lift: 22}
];

const poses = createMirroredCycle(base);
const names = ['CONTACT', 'DRIVE', 'PUSH-OFF', 'FLIGHT'];

function sprintingFrame(time, {index: i, nextKeyframeIndex, interpolation: u, a, b}) {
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
      thighLength: SPRINT_CONFIG.thighLength,
      shinLength: SPRINT_CONFIG.shinLength,
      footLength: SPRINT_CONFIG.footLength
    });
  }

  const legs = [leg(angles.b), leg(angles.a)];
  const hx = SPRINT_CONFIG.characterX;
  const hy = calculateHipY({groundY: SPRINT_CONFIG.groundY, legs, lift});

  function arm(sign) {
    const {shoulder, elbow, wrist} = calculateArm({
      shoulderX: hx + 20,
      shoulderY: hy - 45,
      armAngle: angles.arm * sign - 20,
      elbowOffset: 1.5,
      upperArmLength: SPRINT_CONFIG.upperArmLength,
      forearmLength: SPRINT_CONFIG.forearmLength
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
    torso: [[hx, hy], [hx + 25, hy - 56]],
    head: {x: hx + 32, y: hy - 73, radius: SPRINT_CONFIG.headRadius}
  };
}

export class SprintingEngine {
  sample(timeInSeconds) {
    if (!Number.isFinite(timeInSeconds) || timeInSeconds < 0) throw new RangeError('Expected a nonnegative finite timestamp in seconds');
    const keyframe = sampleCyclicKeyframes(poses, timeInSeconds, SPRINT_CONFIG.cycleDuration);
    return sprintingFrame(timeInSeconds, keyframe);
  }

  getPose(index) {
    if (!Number.isInteger(index) || index < 0 || index >= poses.length) throw new RangeError('Expected a pose index from 0 to 7');
    const time = index * SPRINT_CONFIG.cycleDuration / poses.length;
    const keyframe = sampleCyclicKeyframes(poses, time, SPRINT_CONFIG.cycleDuration, {fixedIndex: index});
    return sprintingFrame(time, keyframe);
  }

  getCycleDuration() {
    return SPRINT_CONFIG.cycleDuration;
  }

  getKeyframes() {
    return poses.map(({a, b, arm, lift}) => ({a: [...a], b: [...b], arm, lift}));
  }
}
