import {degToRad, lerp} from './shared/motion-math.js';
import {calculateArm, calculateLeg} from './shared/motion-kinematics.js';
import {sampleTimedKeyframes} from './shared/motion-keyframes.js';
import {calculateHipY} from './shared/motion-ground.js';
import {calculateParabolicTrajectory} from './shared/motion-trajectory.js';

export const JUMP_CONFIG = Object.freeze({
  duration: 2.2,
  takeoffTime: 0.50,
  landingTime: 1.40,
  airborneDuration: 0.90,
  jumpHeight: 65,
  jumpDistance: 260,
  thighLength: 51,
  shinLength: 51,
  footLength: 17,
  upperArmLength: 30,
  forearmLength: 27,
  torsoLength: 61,
  headRadius: 15,
  groundY: 278,
  characterX: 350,
  canvasWidth: 700,
  canvasHeight: 340,
  foregroundColor: '#2563eb',
  backgroundLimbColor: '#9caaba',
  skyColor: '#edf5fc',
  roadColor: '#818892'
});

const poses = [
  {t: 0, a: [0, 0, 0], b: [-3, 0, 0], arm: 0, elbow: 0.22, lean: 0, name: 'STANDING'},
  {t: 0.30, a: [38, 78, 0], b: [35, 72, 0], arm: -48, elbow: 0.25, lean: 20, name: 'PREPARATION'},
  {t: 0.50, a: [-12, 3, 55], b: [-16, 5, 55], arm: 135, elbow: 0.25, lean: 12, name: 'TAKE-OFF'},
  {t: 0.70, a: [40, 65, 20], b: [30, 55, 30], arm: 150, elbow: 0.4, lean: 10, name: 'ASCENDING'},
  {t: 0.95, a: [65, 100, 5], b: [52, 85, 15], arm: 110, elbow: 0.65, lean: 15, name: 'PEAK'},
  {t: 1.20, a: [25, 35, -10], b: [18, 30, 0], arm: 65, elbow: 0.5, lean: 10, name: 'DESCENDING'},
  {t: 1.40, a: [35, 65, 0], b: [30, 60, 0], arm: 50, elbow: 0.45, lean: 18, name: 'LANDING'},
  {t: 1.65, a: [12, 25, 0], b: [10, 22, 0], arm: 15, elbow: 0.25, lean: 5, name: 'RECOVERY'},
  {t: 1.90, a: [0, 0, 0], b: [-3, 0, 0], arm: 0, elbow: 0.22, lean: 0, name: 'STANDING'}
];

function jumpingFrame({time: q, index: i, nextKeyframeIndex, interpolation: u, a, b}, height, distance) {
  const mix = (x, y) => lerp(x, y, u);
  const angles = {
    a: a.a.map((value, index) => mix(value, b.a[index])),
    b: a.b.map((value, index) => mix(value, b.b[index])),
    arm: mix(a.arm, b.arm),
    elbow: mix(a.elbow, b.elbow),
    lean: mix(a.lean, b.lean)
  };
  const {flight, lift, x: hx} = calculateParabolicTrajectory({
    time: q,
    takeoffTime: JUMP_CONFIG.takeoffTime,
    airborneDuration: JUMP_CONFIG.airborneDuration,
    height,
    distance,
    centerX: JUMP_CONFIG.characterX
  });
  const startX = JUMP_CONFIG.characterX - distance / 2;

  function leg([hipAngle, kneeBendAngle, footAngle]) {
    return calculateLeg({
      hipAngle,
      kneeBendAngle,
      footAngle,
      thighLength: JUMP_CONFIG.thighLength,
      shinLength: JUMP_CONFIG.shinLength,
      footLength: JUMP_CONFIG.footLength
    });
  }

  const legs = [leg(angles.b), leg(angles.a)];
  const hy = calculateHipY({groundY: JUMP_CONFIG.groundY, legs, lift});
  const lean = degToRad(angles.lean);
  const sx = Math.sin(lean);
  const sy = Math.cos(lean);

  function arm(offset) {
    const {shoulder, elbow, wrist} = calculateArm({
      shoulderX: hx + 49 * sx,
      shoulderY: hy - 49 * sy,
      armAngle: angles.arm + offset,
      elbowOffset: angles.elbow,
      upperArmLength: JUMP_CONFIG.upperArmLength,
      forearmLength: JUMP_CONFIG.forearmLength
    });
    return [[shoulder.x, shoulder.y], [elbow.x, elbow.y], [wrist.x, wrist.y]];
  }

  return {
    time: q,
    keyframeIndex: i,
    nextKeyframeIndex,
    interpolation: u,
    poseLabel: q >= poses.at(-1).t ? poses.at(-1).name : a.name,
    angles,
    flight,
    lift,
    distance,
    startX,
    endX: JUMP_CONFIG.characterX + distance / 2,
    hip: {x: hx, y: hy},
    legs: legs.map(l => [[hx, hy], [hx + l.x, hy + l.y], [hx + l.ax, hy + l.ay], [hx + l.tx, hy + l.ty]]),
    arms: [arm(-8), arm(0)],
    torso: [[hx, hy], [hx + JUMP_CONFIG.torsoLength * sx, hy - JUMP_CONFIG.torsoLength * sy]],
    head: {x: hx + 79 * sx, y: hy - 79 * sy, radius: JUMP_CONFIG.headRadius}
  };
}

export class JumpingEngine {
  #height;
  #distance;

  constructor({mode = 'forward', jumpHeight = JUMP_CONFIG.jumpHeight, jumpDistance = JUMP_CONFIG.jumpDistance} = {}) {
    if (mode !== 'forward' && mode !== 'vertical') throw new RangeError('Expected forward or vertical jump mode');
    if (!Number.isFinite(4 * jumpHeight) || !Number.isFinite(jumpHeight) || jumpHeight < 0) {
      throw new RangeError('Expected a nonnegative jump height with finite trajectory lift');
    }
    if (!Number.isFinite(jumpDistance) || jumpDistance < 0) throw new RangeError('Expected a nonnegative finite jump distance');
    this.#height = jumpHeight;
    this.#distance = mode === 'vertical' ? 0 : jumpDistance;
  }

  sample(timeInSeconds) {
    if (!Number.isFinite(timeInSeconds) || timeInSeconds < 0) throw new RangeError('Expected a nonnegative finite timestamp in seconds');
    const keyframe = sampleTimedKeyframes(poses, timeInSeconds, JUMP_CONFIG.duration);
    return jumpingFrame(keyframe, this.#height, this.#distance);
  }

  getPose(index) {
    if (!Number.isInteger(index) || index < 0 || index >= poses.length) throw new RangeError('Expected a pose index from 0 to 8');
    const keyframe = sampleTimedKeyframes(poses, poses[index].t, JUMP_CONFIG.duration, {fixedIndex: index});
    return jumpingFrame(keyframe, this.#height, this.#distance);
  }

  getDuration() {
    return JUMP_CONFIG.duration;
  }

  getKeyframes() {
    return poses.map(({a, b, ...pose}) => ({...pose, a: [...a], b: [...b]}));
  }
}
