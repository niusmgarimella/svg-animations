import {clamp, lerp, smoothstep} from './shared/motion-math.js';

export const motionTransitionPresets = Object.freeze([
  ['stand', 'walk', .30], ['walk', 'run', .40], ['run', 'sprint', .30], ['sprint', 'run', .35],
  ['run', 'walk', .45], ['walk', 'stand', .35], ['run', 'jump', .25], ['jump', 'walk', .35]
].map(([source, target, duration]) => Object.freeze({source, target, duration, easing: 'smoothstep'})));

export const motionTransitionEasings = Object.freeze(['smoothstep', 'linear']);

export function configureMotionTransition(source, target, config, available) {
  const preset = motionTransitionPresets.find(entry => entry.source === source && entry.target === target);
  if (!preset) throw new Error('unsupported transition from ' + source + ' to ' + target);
  const options = config === true ? {} : config;
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
    Object.keys(options).some(key => key !== 'duration' && key !== 'easing')) {
    throw new Error('expected true, false or a transition with duration and easing');
  }
  const {duration = preset.duration, easing = preset.easing} = options;
  if (!Number.isFinite(duration) || duration < 0) throw new Error('transition duration must be finite and nonnegative');
  if (duration > available) throw new Error('transition duration must fit within the destination clip');
  if (!motionTransitionEasings.includes(easing)) throw new Error('transition easing must be linear or smoothstep');
  return {preset, duration, easing};
}

export function motionTransitionWeight(elapsed, duration, easing) {
  if (duration === 0) return 1;
  const progress = clamp(elapsed / duration, 0, 1);
  return easing === 'smoothstep' ? smoothstep(progress) : progress;
}

export function interpolateMotionAngle(source, target, weight) {
  const delta = target - source;
  return source + Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
}

// All independent gaits place the same contact leg in the same half-cycle.
// Keep the source keyframe slot and fractional progress on the target cycle.
export function alignMotionTransitionPhase(pose, sourceCycle, targetCycle, keyframeCount) {
  let cyclePosition = pose.time * keyframeCount / sourceCycle;
  if (!Number.isFinite(cyclePosition)) cyclePosition = (pose.time % sourceCycle) * keyframeCount / sourceCycle;
  return (pose.keyframeIndex + cyclePosition % 1) * targetCycle / keyframeCount;
}

function segment(from, to) {
  const x = to[0] - from[0], y = to[1] - from[1];
  return {length: Math.hypot(x, y), angle: Math.atan2(y, x)};
}

function endpoint(origin, length, angle) {
  return [origin[0] + length * Math.cos(angle), origin[1] + length * Math.sin(angle)];
}

function reconstructMotionPose(source, target, segmentEnd, elevation) {
  const hip = [0, 0];
  function chain(origin, a, b) {
    let from = source.hip, to = target.hip, point = origin;
    return a.map((joint, index) => {
      point = segmentEnd(point, segment(from, joint), segment(to, b[index]));
      from = joint;
      to = b[index];
      return point;
    });
  }
  const [torso, head] = chain(hip, [source.torso, source.head], [target.torso, target.head]);
  const legs = source.legs.map((leg, i) => chain(hip, leg, target.legs[i]));
  const arms = source.arms.map((arm, i) => chain(hip, arm, target.arms[i]));
  const floor = Math.max(...legs.flatMap(leg => [leg[1][1], leg[2][1]]));
  for (const point of [hip, torso, head, ...legs.flat(), ...arms.flat()]) point[1] -= floor + elevation;
  return {...target, hip, torso, head, legs, arms, elevation};
}

export function blendMotionTransition(source, target, elapsed, {duration, easing}) {
  const weight = motionTransitionWeight(elapsed, duration, easing);
  if (weight === 0) return source;
  if (weight === 1) return target;
  const elevation = lerp(source.elevation, target.elevation, weight);
  return reconstructMotionPose(source, target, (origin, a, b) => endpoint(origin,
    lerp(a.length, b.length, weight), interpolateMotionAngle(a.angle, b.angle, weight)), elevation);
}

// Use the neutral rig's orientations and the participating walking provider's
// segment lengths so the opt-in standing clips share the locomotion geometry.
export function createMotionTransitionNeutral(skeleton, reference) {
  const point = id => [skeleton.joints[id].x, skeleton.joints[id].y];
  const chains = names => ['right', 'left'].map(side => names.map(name => point(side + name)));
  const neutral = {hip: point('pelvis'), torso: point('chest'), head: point('head'),
    legs: chains(['Knee', 'Ankle', 'Foot']), arms: chains(['Shoulder', 'Elbow', 'Wrist'])};
  const pose = reconstructMotionPose(neutral, reference, (origin, a, b) => endpoint(origin, b.length, a.angle), 0);
  return {...pose, phase: 'STANDING', time: 0, keyframeIndex: 0, nextKeyframeIndex: 0, interpolation: 0};
}
