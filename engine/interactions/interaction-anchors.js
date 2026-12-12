import {rotateActorPoint} from '../core/actor-engine.js';
import {interactionError, interactionName, interactionNumber, interactionObject} from './interaction-constraints.js';

const interactionCarAnchors = {
  'driver-seat': [.16, -.14], 'passenger-seat': [-.16, -.14], 'rear-seat': [0, .12],
  door: [.48, -.08], 'door-handle': [.49, .01], 'steering-wheel': [.16, -.25],
  'cargo-area': [0, .33], trunk: [0, .38], 'tow-point': [0, .5], 'front-tow-point': [0, -.5]
};
const interactionCycleAnchors = {
  'rear-seat': [0, .10], handlebar: [0, -.31], pedal: [.18, .10], footrest: [.22, .11],
  'ground-contact': [0, .5]
};
const interactionRegisteredAnchors = {
  bench: {'chair-seat': [0, .08], 'chair-backrest': [0, -.23], 'ground-contact': [0, .42]},
  'mobile-phone': {grip: [0, .13], handle: [0, .13]},
  'shopping-bag': {handle: [0, -.32], grip: [0, -.32]},
  'garbage-bag': {handle: [0, -.33], grip: [0, -.33]},
  'character-briefcase': {handle: [0, -.33], grip: [0, -.33]},
  'character-book': {grip: [-.32, 0]},
  'character-walking-stick': {handle: [0, -.38], grip: [0, -.38]},
  'character-umbrella': {handle: [0, .32], grip: [0, .32]}
};
const interactionEdges = {center: [0, 0], top: [0, -.5], bottom: [0, .5], left: [-.5, 0], right: [.5, 0]};

function interactionLocalPoint(sprite, [x, y]) {
  const {width, height, renderWidth, renderHeight, anchor} = sprite;
  return {x: (x + .5 - anchor.x / width) * renderWidth, y: (y + .5 - anchor.y / height) * renderHeight, angle: 0};
}

function interactionAnchorPoint(value) {
  return {x: value[0], y: value[1], angle: value[2] ?? 0};
}

function interactionStockAnchors(sprite) {
  if (/^(?:car-|police-car$|suv$)/.test(sprite.id)) return interactionCarAnchors;
  if (/^(?:bicycle$|motorcycle-|scooter$)/.test(sprite.id)) return interactionCycleAnchors;
  if (sprite.id === 'truck') return {'cargo-area': [0, .19], 'tow-point': [0, .5], 'front-tow-point': [0, -.5]};
  return interactionRegisteredAnchors[sprite.id] ?? {};
}

export function interactionLocalAnchors(actors, registry, id, state, rig, authored) {
  const {selection, mirrored, anchors} = actors.getArtwork(id, state);
  const points = new Map([['center', {x: 0, y: 0, angle: 0}]]);
  if (selection) {
    const sprite = registry.get(selection.id);
    const declared = {...interactionEdges, ...interactionStockAnchors(sprite)};
    if (sprite.anchor && sprite.renderWidth && sprite.renderHeight) {
      for (const [key, value] of Object.entries(declared)) points.set(key, {...interactionLocalPoint(sprite, value), mirrored});
    }
    for (const [key, value] of Object.entries({...anchors, ...sprite.interactionAnchors})) {
      points.set(key, {...interactionAnchorPoint(value), mirrored});
    }
  }
  for (const [key, value] of Object.entries(rig?.skeleton.anchors ?? {})) points.set(key, value);
  if (points.has('left-hand') && points.has('right-hand')) {
    const a = points.get('left-hand'), b = points.get('right-hand');
    points.set('both-hands', {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: 0});
  }
  for (const [key, value] of Object.entries(authored ?? {})) points.set(key, interactionAnchorPoint(value));
  return points;
}

export function interactionReadAnchors(config, actors) {
  const definitions = config.anchors ?? {};
  interactionObject(definitions, 'interaction.anchors');
  for (const [id, anchors] of Object.entries(definitions)) {
    if (!actors?.getActor(id)) interactionError('interaction.anchors', 'unknown actor ' + id);
    interactionObject(anchors, 'interaction.anchors.' + id);
    for (const [key, point] of Object.entries(anchors)) {
      const path = 'interaction.anchors.' + id + '.' + key;
      interactionName(key, path);
      if (!Array.isArray(point) || ![2, 3].includes(point.length)) interactionError(path, 'expected [x, y, optional rotation]');
      for (const number of point) interactionNumber(number, path);
    }
  }
  return definitions;
}

export function interactionToWorld(world, point) {
  const {x, y, rotation, scale, flipX, flipY, visual} = world;
  const offset = rotateActorPoint([point.x * scale * (flipX !== Boolean(point.mirrored) ? -1 : 1) * (visual?.scaleX ?? 1),
    point.y * scale * (flipY ? -1 : 1) * (visual?.scaleY ?? 1)], rotation);
  const angle = ((flipX !== Boolean(point.mirrored)) !== flipY ? -1 : 1) * point.angle;
  return {x: x + (visual?.x ?? 0) + offset[0], y: y + (visual?.y ?? 0) + offset[1],
    angle: rotation + angle, scale};
}

export function interactionWorldActor(state, placement = {}) {
  const angle = placement.rotation ?? 0, scale = placement.scale ?? 1;
  const [x, y] = rotateActorPoint([state.x * scale, state.y * scale], angle);
  const visual = state.visual && rotateActorPoint([(state.visual.x ?? 0) * scale, (state.visual.y ?? 0) * scale], angle);
  return {...state, x: (placement.x ?? 0) + x, y: (placement.y ?? 0) + y,
    rotation: angle + state.rotation, scale: scale * state.scale, opacity: (placement.opacity ?? 1) * state.opacity,
    visible: Boolean(placement.actor) && state.visible,
    ...(visual && {visual: {...state.visual, x: visual[0], y: visual[1]}})};
}

export function interactionToActor(local, world, placement = {}) {
  const scale = placement.scale ?? 1, angle = placement.rotation ?? 0;
  const [x, y] = rotateActorPoint([world.x - (placement.x ?? 0), world.y - (placement.y ?? 0)], -angle);
  return {...local, x: x / scale, y: y / scale, rotation: world.rotation - angle, scale: world.scale / scale,
    visible: world.visible, opacity: placement.opacity ? world.opacity / placement.opacity : world.opacity};
}
