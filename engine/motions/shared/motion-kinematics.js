import {degToRad} from './motion-math.js';

export function calculateLeg({
  hipAngle,
  kneeBendAngle,
  footAngle,
  thighLength = 51,
  shinLength = 51,
  footLength = 17
}) {
  const h = degToRad(hipAngle);
  const n = h - degToRad(kneeBendAngle);
  const f = degToRad(footAngle);
  const x = thighLength * Math.sin(h);
  const y = thighLength * Math.cos(h);
  const ax = x + shinLength * Math.sin(n);
  const ay = y + shinLength * Math.cos(n);

  return {
    x,
    y,
    ax,
    ay,
    tx: ax + footLength * Math.cos(f),
    ty: ay + footLength * Math.sin(f)
  };
}

export function calculateArm({
  shoulderX,
  shoulderY,
  armAngle,
  elbowOffset,
  upperArmLength = 30,
  forearmLength = 27
}) {
  const h = degToRad(armAngle);
  const ex = shoulderX + upperArmLength * Math.sin(h);
  const ey = shoulderY + upperArmLength * Math.cos(h);
  const f = h + elbowOffset;

  return {
    shoulder: {x: shoulderX, y: shoulderY},
    elbow: {x: ex, y: ey},
    wrist: {
      x: ex + forearmLength * Math.sin(f),
      y: ey + forearmLength * Math.cos(f)
    }
  };
}
