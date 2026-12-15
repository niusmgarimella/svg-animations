import {lerp} from './shared/motion-math.js';

// Use the hip as the horizontal origin and the lowest ankle or toe as the
// support line. The provider's lift is retained only in the local pose.
export function adaptMotionPose(frame, {proportions, legLength}) {
  const scale = (proportions.thigh + proportions.shin) / legLength;
  const lift = frame.lift ?? 0;
  const floor = Math.max(...frame.legs.flatMap(leg => [leg[2][1], leg[3][1]]));
  const point = ([x, y]) => [(x - frame.hip.x) * scale, (y - floor - lift) * scale];

  return {
    hip: point([frame.hip.x, frame.hip.y]),
    torso: point(frame.torso[1]),
    head: point([frame.head.x, frame.head.y]),
    legs: frame.legs.map(leg => leg.slice(1).map(point)),
    arms: frame.arms.map(arm => arm.map(point)),
    elevation: lift * scale,
    keyframeIndex: frame.keyframeIndex,
    nextKeyframeIndex: frame.nextKeyframeIndex,
    interpolation: frame.interpolation,
    phase: frame.poseLabel,
    time: frame.time
  };
}

function motionPairMix(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

function motionAxis(from, to, fallback = [0, 1]) {
  const x = to[0] - from[0], y = to[1] - from[1];
  const length = Math.hypot(x, y);
  return length > 0 ? [x / length, y / length] : fallback;
}

// Reuse the rig packet's joint names, depth, visibility, and appearance
// dimensions. The existing renderers consume these projected joints directly.
export function projectIndependentMotion(skeleton, motion) {
  const {view, proportions} = skeleton;
  if (view !== 'right' && view !== 'left') throw new Error('Independent motion requires the left or right character view');
  const facing = view === 'right' ? 1 : -1;
  const {hip, torso, head} = motion;
  const neck = motionPairMix(torso, head, proportions.neck / (proportions.neck + proportions.head));
  const joints = {};
  const axes = {};
  function set(id, point, direction) {
    const joint = skeleton.joints[id];
    const [dx, dy] = direction;
    const x = facing * point[0], y = point[1];
    axes[id] = {axisX: {x: 0, y: 0, depth: -facing},
      axisY: {x: facing * dx, y: dy, depth: 0}};
    joints[id] = {...joint, x, y, position: [joint.position[0], y, point[0]],
      angle: Math.atan2(-facing * dx, dy)};
  }

  const down = motionAxis(torso, hip);
  set('root', hip, down);
  set('pelvis', hip, down);
  set('spine', motionPairMix(hip, torso, proportions.spine / (proportions.spine + proportions.chest)), down);
  set('chest', torso, down);
  set('neck', neck, down);
  set('head', head, motionAxis(head, neck));
  joints.head.forward = {x: facing, y: 0, depth: 0};

  for (const [index, side] of (facing === 1 ? ['right', 'left'] : ['left', 'right']).entries()) {
    const [knee, ankle, toe] = motion.legs[index];
    const [shoulder, elbow, wrist] = motion.arms[index];
    const direction = motionAxis(elbow, wrist);
    const hand = wrist.map((value, axis) => value + direction[axis] * proportions.hand);
    set(side + 'Hip', hip, motionAxis(hip, knee));
    set(side + 'Knee', knee, motionAxis(knee, ankle));
    set(side + 'Ankle', ankle, motionAxis(ankle, toe));
    set(side + 'Foot', toe, motionAxis(ankle, toe));
    set(side + 'Shoulder', shoulder, motionAxis(shoulder, elbow));
    set(side + 'Elbow', elbow, direction);
    set(side + 'Wrist', wrist, direction);
    set(side + 'Hand', hand, direction);
  }

  const anchors = Object.fromEntries(Object.entries(skeleton.anchors).map(([id, anchor]) => {
    const {x, y, depth, angle} = joints[anchor.joint];
    const {axisX, axisY} = axes[anchor.joint];
    const backOffset = id === 'back' ? proportions.pelvis * .35 * facing : 0;
    return [id, {...anchor, x: x - backOffset, y, depth, angle, axisX, axisY}];
  }));
  const contacts = ['leftFoot', 'rightFoot', 'leftAnkle', 'rightAnkle'];
  return {...skeleton, joints, anchors,
    groundContact: motion.elevation > 0 ? [] : contacts.filter(id => Math.abs(joints[id].y) < 1e-7)};
}
