import {clamp, smoothstep} from './motion-math.js';

export function createMirroredCycle(base) {
  return base.concat(base.map(p => ({
    ...p,
    a: p.b,
    b: p.a,
    arm: -p.arm
  })));
}

export function sampleCyclicKeyframes(poses, time, cycleDuration, {wrapNegative = false, fixedIndex} = {}) {
  const count = poses.length;
  let index = fixedIndex;
  let interpolation = 0;

  if (index === undefined) {
    let q = time * count / cycleDuration;
    if (!Number.isFinite(q)) q = (time % cycleDuration) * count / cycleDuration;
    index = Math.floor(q) % count;
    let u = q % 1;
    if (wrapNegative) {
      index = (index + count) % count;
      if (u < 0) u += 1;
    }
    interpolation = smoothstep(u);
  }

  const nextKeyframeIndex = (index + 1) % count;
  return {index, nextKeyframeIndex, interpolation, a: poses[index], b: poses[nextKeyframeIndex]};
}

export function sampleTimedKeyframes(poses, time, duration, {fixedIndex} = {}) {
  const q = Math.min(time, duration);
  let index = fixedIndex ?? 0;
  if (fixedIndex === undefined) {
    while (index < poses.length - 2 && q >= poses[index + 1].t) index++;
  }

  const nextKeyframeIndex = Math.min(index + 1, poses.length - 1);
  const a = poses[index];
  const b = poses[nextKeyframeIndex];
  const interpolation = fixedIndex === undefined
    ? smoothstep(clamp((q - a.t) / (b.t - a.t), 0, 1))
    : 0;
  return {time: q, index, nextKeyframeIndex, interpolation, a, b};
}
