import {getCharacterProportions} from './character-presets.js';

export const characterViews = Object.freeze(['front', 'back', 'left', 'right', 'top',
  'front-left', 'front-right', 'back-left', 'back-right']);
const characterYaw = {front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2,
  'front-right': Math.PI / 4, 'front-left': -Math.PI / 4,
  'back-right': 3 * Math.PI / 4, 'back-left': -3 * Math.PI / 4, top: 0};
export const characterAnchors = Object.freeze({
  head: 'head', neck: 'neck', chest: 'chest', back: 'chest',
  'left-hand': 'leftHand', 'right-hand': 'rightHand', waist: 'pelvis',
  'left-foot': 'leftFoot', 'right-foot': 'rightFoot'
});
const characterAxes = ['pitch', 'yaw', 'roll'];
const characterIdentity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const characterJointLimits = {
  spine: {pitch: [-1.4, 1.4], roll: [-.85, .85]}, neck: {pitch: [-.85, .85]},
  head: {pitch: [-1.1, 1.1], yaw: [-1.55, 1.55], roll: [-.85, .85]},
  elbow: {pitch: [-.15, 2.65]}, knee: {pitch: [-2.6, .12]}, ankle: {pitch: [-1.25, 1.25]}
};

function characterApply(matrix, [x, y, z]) {
  return [matrix[0] * x + matrix[1] * y + matrix[2] * z,
    matrix[3] * x + matrix[4] * y + matrix[5] * z, matrix[6] * x + matrix[7] * y + matrix[8] * z];
}

function characterMultiply(a, b) {
  return a.map((_, index) => {
    const row = Math.floor(index / 3) * 3, col = index % 3;
    return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6];
  });
}

function characterRotation(pitch, yaw, roll) {
  const a = Math.cos(pitch), b = Math.sin(pitch), c = Math.cos(yaw), d = Math.sin(yaw);
  const e = Math.cos(roll), f = Math.sin(roll);
  return characterMultiply([e, -f, 0, f, e, 0, 0, 0, 1], [c, d * b, d * a, 0, a, -b, -d, c * b, c * a]);
}

function characterSkeleton(p) {
  const joints = [
    ['root', null, [0, 0, 0], 'root'], ['pelvis', 'root', [0, 0, 0], 'torso'],
    ['spine', 'pelvis', [0, -p.spine, 0], 'torso'], ['chest', 'spine', [0, -p.chest, 0], 'torso'],
    ['neck', 'chest', [0, -p.neck, 0], 'neck'], ['head', 'neck', [0, -p.head, 0], 'head']
  ];
  for (const [side, sign] of [['left', -1], ['right', 1]]) {
    joints.push(
      [side + 'Shoulder', 'chest', [sign * p.shoulderWidth / 2, 0, 0], 'shoulder'],
      [side + 'Elbow', side + 'Shoulder', [0, p.upperArm, 0], 'upperArm'],
      [side + 'Wrist', side + 'Elbow', [0, p.forearm, 0], 'forearm'],
      [side + 'Hand', side + 'Wrist', [0, p.hand, 0], 'hand'],
      [side + 'Hip', 'pelvis', [sign * p.hipWidth / 2, 0, 0], 'hip'],
      [side + 'Knee', side + 'Hip', [0, p.thigh, 0], 'thigh'],
      [side + 'Ankle', side + 'Knee', [0, p.shin, 0], 'shin'],
      [side + 'Foot', side + 'Ankle', [0, 0, p.foot], 'foot']
    );
  }
  return joints;
}

function characterLimits(definitions, overrides) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw Error('expected joint limits');
  const limits = Object.fromEntries(definitions.map(([id]) => {
    const group = id.replace(/^(left|right)/, '').toLowerCase();
    return [id, {...characterJointLimits[group]}];
  }));
  for (const [id, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(limits, id) || !value || typeof value !== 'object' || Array.isArray(value)) {
      throw Error('unknown or invalid joint limit ' + id);
    }
    for (const [axis, range] of Object.entries(value)) {
      if (!characterAxes.includes(axis) || !Array.isArray(range) || range.length !== 2 ||
        !Number.isFinite(range[0]) || !Number.isFinite(range[1]) || range[0] > range[1]) {
        throw Error('invalid joint limit ' + id + '.' + axis);
      }
      limits[id][axis] = [...range];
    }
  }
  return limits;
}

export function createCharacterRig({preset, build, height, proportions: overrides, limits: customLimits = {}} = {}) {
  const proportions = Object.freeze(getCharacterProportions(preset, build, overrides, height));
  const definitions = characterSkeleton(proportions);
  const limits = characterLimits(definitions, customLimits);

  function evaluate(pose = {}, view = 'front') {
    if (!characterViews.includes(view)) throw Error('unknown character view ' + view);
    const {joints: rotations = {}, grounded = true, normalizeGround = grounded, support} = pose;
    for (const [id, axes] of Object.entries(rotations)) {
      if (!Object.hasOwn(limits, id) || !axes || typeof axes !== 'object' ||
        Object.entries(axes).some(([axis, value]) => !characterAxes.includes(axis) || !Number.isFinite(value))) {
        throw Error('invalid rotation for joint ' + id);
      }
    }
    const model = {};
    for (const [id, parent, offset] of definitions) {
      const ancestor = model[parent];
      const angles = characterAxes.map(axis => {
        const value = rotations[id]?.[axis] ?? 0;
        const limit = limits[id][axis];
        return limit ? Math.max(limit[0], Math.min(limit[1], value)) : value;
      });
      const origin = ancestor ? ancestor.origin : [0, 0, 0];
      const vector = characterApply(ancestor?.matrix ?? characterIdentity, offset);
      model[id] = {origin: [origin[0] + vector[0], origin[1] + vector[1], origin[2] + vector[2]],
        matrix: characterMultiply(ancestor?.matrix ?? characterIdentity, characterRotation(...angles)),
        rotation: Object.fromEntries(characterAxes.map((axis, i) => [axis, angles[i]]))};
    }
    let contacts = ['leftFoot', 'rightFoot', 'leftAnkle', 'rightAnkle'];
    if (support === 'knees') contacts.push('leftKnee', 'rightKnee');
    if (support === 'body') contacts = definitions.slice(1).map(([id]) => id);
    const floor = Math.max(...contacts.map(id => model[id].origin[1]));
    const groundY = normalizeGround ? floor : proportions.thigh + proportions.shin;
    const c = Math.cos(characterYaw[view]), s = Math.sin(characterYaw[view]);
    const project = ([x, y, z]) => view === 'top'
      ? {x, y: -z, depth: -y} : {x: c * x + s * z, y, depth: c * z - s * x};
    const joints = {};
    for (const [id, parent, , part] of definitions) {
      const {origin, matrix, rotation} = model[id];
      const position = [origin[0], origin[1] - groundY, origin[2]];
      const down = project(characterApply(matrix, [0, 1, 0]));
      const right = project(characterApply(matrix, [1, 0, 0]));
      const angle = Math.hypot(down.x, down.y) > .00001 ? Math.atan2(-down.x, down.y) :
        Math.atan2(right.y, right.x);
      joints[id] = {...project(position), id, parent, part, position, angle, rotation,
        ...(id === 'head' && {forward: project(characterApply(matrix, [0, 0, 1]))}),
        visible: id !== 'root' && !(view === 'top' && id === 'neck')};
    }
    const anchors = Object.fromEntries(Object.entries(characterAnchors).map(([key, id]) => {
      const joint = joints[id];
      const offset = key === 'back' ? characterApply(model[id].matrix, [0, 0, -proportions.pelvis * .35]) : [0, 0, 0];
      const point = joint.position.map((value, i) => value + offset[i]);
      const axisX = project(characterApply(model[id].matrix, [1, 0, 0]));
      const axisY = project(characterApply(model[id].matrix, [0, 1, 0]));
      return [key, {...project(point), axisX, axisY, angle: joint.angle, joint: id, visible: joint.visible}];
    }));
    const segments = Object.values(joints).filter(joint => joint.visible && joint.parent !== 'root')
      .map(joint => ({id: joint.id, from: joint.parent, to: joint.id, part: joint.part,
        depth: (joint.depth + joints[joint.parent].depth) / 2})).sort((a, b) => a.depth - b.depth);
    return {view, proportions, joints, segments, anchors,
      groundContact: grounded ? contacts.filter(id => Math.abs(model[id].origin[1] - floor) < 1e-7) : []};
  }

  return {proportions, evaluate};
}
