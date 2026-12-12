import {sampleCharacterPose} from '../characters/character-poses.js';

export const interactionHandAnchor = hand => hand === 'both' ? 'both-hands' : hand + '-hand';

export function interactionPlan(entry, recipe) {
  const {actor, params} = entry;
  const {target, item, kind, participants = []} = params;
  const hand = params.hand ?? (kind === 'hold-steering-wheel' || kind === 'hold-handlebar' ? 'both' : 'right');
  const handAnchor = interactionHandAnchor(hand);
  const sourceAnchor = params.sourceAnchor ?? recipe.sourceAnchor ?? (recipe.hand ? handAnchor : 'center');
  const targetAnchor = params.targetAnchor ?? recipe.targetAnchor ??
    (recipe.partnerPose ? recipe.sourceAnchor ?? handAnchor : 'center');
  const receiver = participants.find(person => person.role === 'receiver');
  const holder = participants.find(person => person.role === 'holder');
  const receiverAnchor = params.receiverAnchor ?? receiver?.anchor ?? (recipe.any ? 'center' : handAnchor);
  const childAnchor = params.childAnchor ?? recipe.childAnchor ?? 'center';
  const extra = participants.filter(person => person.role === 'helper');
  const occupants = recipe.mode === 'seat' ? [{actor, anchor: targetAnchor}, ...participants.filter(person =>
    ['driver', 'passenger'].includes(person.role)).map(person => ({...person,
    anchor: person.anchor ?? (person.role === 'driver' ? 'driver-seat' : 'passenger-seat')}))] : [];
  const link = (child, parent, anchor, extra = {}) => ({child, parent, anchor, childAnchor, ...extra});
  const take = (parent = actor, anchor = sourceAnchor, extra = {}) => link(target, parent, anchor, extra);
  let acquire = [], release, required, objectState;
  switch (recipe.mode) {
    case 'attach':
    case 'reanchor':
      acquire = [take(actor, params.sourceAnchor ?? targetAnchor, recipe.mode === 'reanchor' ? {previous: actor} : {})];
      break;
    case 'detach':
    case 'release':
    case 'throw':
    case 'unseat':
      release = {child: recipe.mode === 'unseat' ? actor : target, parent: recipe.mode === 'unseat' ? target : actor};
      break;
    case 'take':
    case 'receive':
      acquire = [take(actor, sourceAnchor, {previous: holder?.actor})];
      break;
    case 'transfer':
      acquire = [take(receiver.actor, receiverAnchor, {previous: actor})];
      break;
    case 'seat':
      acquire = occupants.map(person => link(person.actor, target, person.anchor,
        {childAnchor: params.childAnchor ?? 'waist', seat: true, hide: recipe.hide, offset: person.offset}));
      break;
    case 'place':
      acquire = [link(item, target, targetAnchor, {previous: actor, childAnchor: params.childAnchor ?? 'bottom'})];
      break;
    case 'take-from':
      acquire = [link(item, actor, sourceAnchor, {previous: target, allowLoose: true})];
      break;
    case 'load':
      acquire = [link(item, target, targetAnchor, {previous: actor, allowLoose: true})];
      break;
    case 'unload':
      acquire = [link(item, actor, sourceAnchor, {previous: target})];
      break;
    case 'shared':
    case 'hold':
      required = {child: target, parent: actor};
      break;
    case 'controls':
      required = {child: actor, parent: target};
      break;
    case 'state':
      objectState = {target, key: kind.includes('door') ? 'door' : 'button', value: params.state ?? recipe.state};
      break;
    case 'pose':
      if (kind === 'use-object') objectState = {target, key: 'use', value: params.state ?? 'used'};
      break;
  }
  return {hand, sourceAnchor, targetAnchor, receiver, receiverAnchor, extra, occupants, acquire, release, required, objectState};
}

export function interactionPoseLayer(recipe, hand, phase, weight, seconds, partner = false, progress = 0) {
  const gesture = recipe.gesture;
  const bodyName = partner ? recipe.partnerBody : recipe.body;
  if (phase === 'approaching' || phase === 'aligning') return {};
  const body = bodyName && sampleCharacterPose(bodyName, seconds, {progress});
  if (gesture === 'walking') return {rigBody: sampleCharacterPose(gesture, seconds)};
  if (gesture === 'waving') {
    const right = sampleCharacterPose(gesture, seconds).joints;
    const left = Object.fromEntries(Object.entries(right).map(([joint, axes]) => [joint.replace('right', 'left'),
      Object.fromEntries(Object.entries(axes).map(([axis, value]) => [axis, axis === 'pitch' ? value : -value]))]));
    return {rigArms: {joints: hand === 'left' ? left : hand === 'both' ? {...left, ...right} : right, weight}};
  }
  if (!recipe.hand) return body ? {rigBody: body} : {};
  const sides = hand === 'both' ? ['left', 'right'] : [hand];
  const joints = {};
  for (const side of sides) {
    const sign = side === 'left' ? 1 : -1;
    joints[side + 'Shoulder'] = {pitch: .85, roll: sign * (hand === 'both' ? .18 : .68)};
    joints[side + 'Elbow'] = {pitch: phase === 'reaching' ? .45 : .75};
    joints[side + 'Wrist'] = {roll: sign * -.12};
  }
  return {rigBody: body || undefined, rigArms: {joints, weight}};
}

export function interactionProgress(time, start, end) {
  return end <= start ? 1 : Math.max(0, Math.min(1, (time - start) / (end - start)));
}

export function interactionPhaseAt(node, time) {
  const active = [...node.phases].find(([, phase]) => time >= phase.start && time < phase.end);
  return active?.[0] ?? (time < node.start ? 'pending' : 'recovering');
}

// Work in the rendered projection, so the same adjustment uses the rig's
// existing joint limits in front, side and top views.
export function interactionAimArm(initial, side, target, sample) {
  const joints = structuredClone(initial);
  const variables = [[side + 'Shoulder', 'pitch'], [side + 'Shoulder', 'roll'],
    [side + 'Elbow', 'pitch'], [side + 'Elbow', 'roll']];
  for (const [id, axis] of variables) {
    joints[id] ??= {};
    joints[id][axis] ??= 0;
  }
  const step = .035;
  let best = joints, closest = Infinity;
  for (let pass = 0; pass <= 5; pass++) {
    const origin = sample(joints);
    const dx = target[0] - origin.x, dy = target[1] - origin.y;
    const distance = Math.hypot(dx, dy);
    if (distance < closest) {
      best = structuredClone(joints);
      closest = distance;
    }
    if (distance < 1.5 || pass === 5) break;
    const gradient = variables.map(([id, axis]) => {
      joints[id][axis] += step;
      const next = sample(joints);
      joints[id][axis] -= step;
      return [(next.x - origin.x) / step, (next.y - origin.y) / step];
    });
    let xx = 16, yy = 16, xy = 0;
    for (const [x, y] of gradient) {
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    const det = xx * yy - xy * xy;
    for (const [index, [id, axis]] of variables.entries()) {
      const [x, y] = gradient[index];
      const change = (x * (yy * dx - xy * dy) + y * (xx * dy - xy * dx)) / det;
      joints[id][axis] = Math.max(-2.65, Math.min(2.65, joints[id][axis] + Math.max(-.35, Math.min(.35, change))));
    }
  }
  return best;
}
