import {easeMotion} from '../core/motion-engine.js';

const interactionId = /^[a-z0-9][a-z0-9_-]*$/;
const interactionPhases = ['approaching', 'aligning', 'reaching', 'contact', 'engaged', 'releasing', 'recovering'];
const interactionRoles = ['initiator', 'receiver', 'holder', 'helper', 'driver', 'passenger'];
const interactionParamFields = ['kind', 'target', 'item', 'participants', 'hand', 'sourceAnchor', 'targetAnchor',
  'receiverAnchor', 'childAnchor', 'offset', 'approachOffset', 'attachment', 'phases', 'cancelAt', 'interrupts',
  'distance', 'trajectory', 'part', 'angle', 'state'];
const interactionAttachmentFields = ['offset', 'rotation', 'scaleMode', 'inheritVisibility', 'inheritRotation',
  'inheritMovement', 'depth', 'hideOccupant', 'keepWorld'];

export function interactionError(path, message) {
  throw Error(path + ': ' + message);
}

export function interactionObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) interactionError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (fields && !fields.includes(key)) interactionError(path + '.' + key, 'unknown field');
  }
}

export function interactionNumber(value, path, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) interactionError(path, 'expected a finite number in range');
}

function interactionVector(value, path) {
  if (!Array.isArray(value) || value.length !== 2) interactionError(path, 'expected [x, y]');
  for (const number of value) interactionNumber(number, path);
}

export function interactionName(value, path) {
  if (typeof value !== 'string' || !interactionId.test(value)) interactionError(path, 'expected a lowercase ID');
}

export function interactionQuantize(value) {
  return Number(value.toPrecision(15));
}

export function interactionPhaseTimes(entry, recipe) {
  const authored = entry.params.phases ?? {};
  const path = entry.id + '.params.phases';
  interactionObject(authored, path, interactionPhases);
  for (const [key, value] of Object.entries(authored)) interactionNumber(value, path + '.' + key, 0);
  const occupied = interactionQuantize(Object.values(authored).reduce((sum, value) => sum + value, 0));
  const auto = Object.keys(recipe.phases).filter(key => !Object.hasOwn(authored, key));
  const weight = auto.reduce((sum, key) => sum + recipe.phases[key], 0);
  const remaining = interactionQuantize(entry.duration - occupied);
  if (remaining < 0 || !weight && remaining !== 0) interactionError(path, 'phase seconds must fit the action duration');
  let cursor = entry.start;
  const times = new Map();
  for (const key of interactionPhases) {
    const seconds = authored[key] ?? (auto.includes(key) ? remaining * recipe.phases[key] / weight : 0);
    if (!seconds) continue;
    const end = interactionQuantize(cursor + seconds);
    times.set(key, {start: cursor, end});
    cursor = end;
  }
  return times;
}

export function interactionValidateOptions(entry, recipe, actors) {
  const {params, actor, id} = entry;
  const path = id + '.params';
  interactionObject(params, path, interactionParamFields);
  const category = name => actors?.getActor(name) && actors.getMotionProfile(name).category;
  const reference = (id, key) => {
    interactionName(id, key);
    if (!category(id)) interactionError(key, 'unknown actor ' + id);
  };
  reference(actor, id + '.actor');
  reference(params.target, path + '.target');
  if (actor === params.target) interactionError(path + '.target', 'source and target must be different actors');
  const matches = (name, kind) => kind === 'item' ? !['characters', 'vehicles'].includes(category(name)) :
    category(name) === {character: 'characters', vehicle: 'vehicles', environment: 'environment'}[kind] ||
    kind === 'environment' && category(name) === 'objects';
  const sourceKind = recipe.source ?? (!recipe.any ? 'character' : undefined);
  if (sourceKind && !matches(actor, sourceKind)) interactionError(id + '.actor', 'expected a ' + sourceKind);
  if (recipe.target && !matches(params.target, recipe.target)) interactionError(path + '.target', 'expected a ' + recipe.target);
  if (recipe.vehicleKind && !actors.getActor(params.target).asset?.startsWith(recipe.vehicleKind)) {
    interactionError(path + '.target', 'requires a compatible ' + recipe.vehicleKind + ' vehicle');
  }
  if (recipe.articulated && !actors.getMotionProfile(actor).rig) {
    interactionError(id, 'unsupported articulated interaction for Classic or sprite actor ' + actor);
  }
  if (recipe.partnerPose && recipe.articulated && !actors.getMotionProfile(params.target).rig) {
    interactionError(id, 'unsupported articulated interaction for Classic or sprite actor ' + params.target);
  }
  if (recipe.item || params.item !== undefined) {
    reference(params.item, path + '.item');
    if (!recipe.item || !matches(params.item, 'item') || [actor, params.target].includes(params.item)) {
      interactionError(path + '.item', 'expected a separate item actor for this interaction');
    }
  }
  const people = params.participants ?? [];
  if (!Array.isArray(people)) interactionError(path + '.participants', 'expected participant roles');
  const used = new Set();
  for (const person of people) {
    interactionObject(person, path + '.participants', ['actor', 'role', 'anchor', 'offset']);
    reference(person.actor, path + '.participants.actor');
    if (!interactionRoles.includes(person.role)) interactionError(path + '.participants.role', 'unknown role ' + person.role);
    if (used.has(person.actor) || !((person.role === 'initiator') === (person.actor === actor)) || person.actor === params.item) {
      interactionError(path + '.participants', 'duplicate or incompatible participant ' + person.actor);
    }
    if (person.role === 'helper' && !['shared', 'group', 'paired'].includes(recipe.mode) ||
      person.role === 'receiver' && !recipe.receiver || person.role === 'holder' && !recipe.holder ||
      ['driver', 'passenger'].includes(person.role) && (recipe.mode !== 'seat' || person.actor === params.target)) {
      interactionError(path + '.participants.role', 'role is incompatible with ' + params.kind);
    }
    if (!(recipe.mode === 'transfer' && recipe.any) && !matches(person.actor, 'character')) {
      interactionError(path + '.participants.actor', 'expected a character');
    }
    if (person.anchor !== undefined) interactionName(person.anchor, path + '.participants.anchor');
    if (person.offset !== undefined) interactionVector(person.offset, path + '.participants.offset');
    used.add(person.actor);
  }
  for (const role of ['receiver', 'holder']) {
    const required = Boolean(recipe[role]);
    if (people.filter(person => person.role === role).length !== Number(required)) {
      interactionError(path + '.participants', 'expected ' + (required ? 'one ' : 'no ') + role);
    }
    if (required && people.find(person => person.role === role).actor === params.target) {
      interactionError(path + '.participants', role + ' cannot be the interaction item');
    }
  }
  if (recipe.mode === 'shared' && !people.some(person => person.role === 'helper')) {
    interactionError(path + '.participants', 'shared carrying needs at least one helper');
  }
  for (const key of ['sourceAnchor', 'targetAnchor', 'childAnchor', 'receiverAnchor']) {
    if (params[key] !== undefined) interactionName(params[key], path + '.' + key);
  }
  if (params.hand !== undefined && !['left', 'right', 'both'].includes(params.hand)) {
    interactionError(path + '.hand', 'expected left, right or both');
  }
  for (const key of ['offset', 'approachOffset', 'distance']) {
    if (params[key] !== undefined) interactionVector(params[key], path + '.' + key);
  }
  if (params.angle !== undefined) interactionNumber(params.angle, path + '.angle');
  if (params.state !== undefined) interactionName(params.state, path + '.state');
  if (params.part !== undefined) {
    reference(params.part, path + '.part');
    if (recipe.mode !== 'state' || [actor, params.target].includes(params.part)) {
      interactionError(path + '.part', 'expected an independent artwork actor for a state action');
    }
  }
  if (params.cancelAt !== undefined) interactionNumber(params.cancelAt, path + '.cancelAt', 0, entry.duration);
  if (params.interrupts !== undefined && (!Array.isArray(params.interrupts) || new Set(params.interrupts).size !== params.interrupts.length)) {
    interactionError(path + '.interrupts', 'expected distinct interaction action IDs');
  }
  for (const name of params.interrupts ?? []) interactionName(name, path + '.interrupts');
  const link = params.attachment ?? {};
  interactionObject(link, path + '.attachment', interactionAttachmentFields);
  if (link.offset !== undefined) interactionVector(link.offset, path + '.attachment.offset');
  for (const key of ['rotation', 'depth']) if (link[key] !== undefined) interactionNumber(link[key], path + '.attachment.' + key);
  if (link.scaleMode !== undefined && !['inherit', 'world', 'animated'].includes(link.scaleMode)) {
    interactionError(path + '.attachment.scaleMode', 'expected inherit, world or animated');
  }
  for (const key of ['inheritVisibility', 'inheritRotation', 'inheritMovement', 'hideOccupant', 'keepWorld']) {
    if (link[key] !== undefined && typeof link[key] !== 'boolean') interactionError(path + '.attachment.' + key, 'expected a boolean');
  }
  if (params.trajectory !== undefined) {
    interactionObject(params.trajectory, path + '.trajectory', ['to', 'height', 'easing']);
    if (recipe.mode !== 'throw') interactionError(path + '.trajectory', 'requires a throw interaction');
    interactionVector(params.trajectory.to, path + '.trajectory.to');
    if (params.trajectory.height !== undefined) interactionNumber(params.trajectory.height, path + '.trajectory.height', 0);
    easeMotion(params.trajectory.easing ?? 'linear', .5);
  }
  if (recipe.mode === 'throw' && params.trajectory === undefined) interactionError(path + '.trajectory', 'throw requires a scripted destination');
}

export function interactionCheckLink(links, child, parent, anchor, seat, path) {
  for (let id = parent; id; id = links.get(id)?.parent) {
    if (id === child) interactionError(path, 'circular attachment relationship');
  }
  if (seat && [...links].some(([id, link]) => id !== child && link.parent === parent && link.seat && link.anchor === anchor)) {
    interactionError(path, 'seat already occupied: ' + parent + '.' + anchor);
  }
}
