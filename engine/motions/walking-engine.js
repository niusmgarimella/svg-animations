import {lerp} from './shared/motion-math.js';
import {calculateArm, calculateLeg} from './shared/motion-kinematics.js';
import {createMirroredCycle, sampleCyclicKeyframes} from './shared/motion-keyframes.js';
import {calculateHipY} from './shared/motion-ground.js';

export const WALK_CONFIG = Object.freeze({
  cycleDuration: 1.4,
  thighLength: 51,
  shinLength: 51,
  footLength: 17,
  upperArmLength: 30,
  forearmLength: 27,
  torsoLength: 61,
  headRadius: 15,
  roadSpeed: 76,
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
  {a: [32, 4, -20], b: [-30, 5, 30], arm: 24},
  {a: [24, 25, 0], b: [-35, 72, 65], arm: 18},
  {a: [0, 3, 0], b: [18, 65, 35], arm: 0},
  {a: [-22, 4, 45], b: [38, 48, 15], arm: -18},
  {a: [-30, 5, 30], b: [32, 4, -20], arm: -24}
];

const poses = createMirroredCycle(base.slice(0, 4));
const names = ['CONTACT', 'DOWN', 'PASS', 'UP'];

function walkingFrame(time, {index: i, nextKeyframeIndex, interpolation: u, a, b}) {
  const mix = (x, y) => lerp(x, y, u);
  const angles = {
    a: a.a.map((value, index) => mix(value, b.a[index])),
    b: a.b.map((value, index) => mix(value, b.b[index])),
    arm: mix(a.arm, b.arm)
  };

  function leg([hipAngle, kneeBendAngle, footAngle]) {
    return calculateLeg({
      hipAngle,
      kneeBendAngle,
      footAngle,
      thighLength: WALK_CONFIG.thighLength,
      shinLength: WALK_CONFIG.shinLength,
      footLength: WALK_CONFIG.footLength
    });
  }

  const legs = [leg(angles.b), leg(angles.a)];
  const hx = WALK_CONFIG.characterX;
  const hy = calculateHipY({groundY: WALK_CONFIG.groundY, legs});
  const hip = {x: hx, y: hy};
  const legPoints = legs.map(l => [[hx, hy], [hx + l.x, hy + l.y], [hx + l.ax, hy + l.ay], [hx + l.tx, hy + l.ty]]);

  function arm(sign) {
    const {shoulder, elbow, wrist} = calculateArm({
      shoulderX: hx + 2,
      shoulderY: hy - 49,
      armAngle: angles.arm * sign,
      elbowOffset: 0.22,
      upperArmLength: WALK_CONFIG.upperArmLength,
      forearmLength: WALK_CONFIG.forearmLength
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
    hip,
    legs: legPoints,
    arms: [arm(1), arm(-1)],
    torso: [[hx, hy], [hx + 2, hy - WALK_CONFIG.torsoLength]],
    head: {x: hx + 3, y: hy - 79, radius: WALK_CONFIG.headRadius}
  };
}

export class WalkingEngine {
  sample(timeInSeconds) {
    if (!Number.isFinite(timeInSeconds)) throw new RangeError('Expected a finite timestamp in seconds');
    const keyframe = sampleCyclicKeyframes(poses, timeInSeconds, WALK_CONFIG.cycleDuration, {wrapNegative: true});
    return walkingFrame(timeInSeconds, keyframe);
  }

  getPose(index) {
    if (!Number.isInteger(index) || index < 0 || index >= poses.length) throw new RangeError('Expected a pose index from 0 to 7');
    const time = index * WALK_CONFIG.cycleDuration / poses.length;
    const keyframe = sampleCyclicKeyframes(poses, time, WALK_CONFIG.cycleDuration, {fixedIndex: index});
    return walkingFrame(time, keyframe);
  }

  getCycleDuration() {
    return WALK_CONFIG.cycleDuration;
  }

  getKeyframes() {
    return poses.map(({a, b, arm}) => ({a: [...a], b: [...b], arm}));
  }
}
