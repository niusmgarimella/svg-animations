// Each recipe declares its timeline phases and the shared handler features it uses.
const interactionContact = {approaching: 3, aligning: 2, reaching: 2, contact: 1, engaged: 3, recovering: 2};
const interactionRelease = {reaching: 2, engaged: 1, releasing: 1, recovering: 2};
const interactionSteady = {engaged: 1};
const interactionConnect = {contact: 1, engaged: 1};
const interactionItem = {target: 'item', articulated: true, hand: true, phases: interactionContact};
const interactionPerson = {target: 'character', articulated: true, hand: true, phases: interactionContact};
const interactionVehicle = {target: 'vehicle', phases: interactionContact};
const interactionDoor = {mode: 'state', targetAnchor: 'door-handle', hand: true, classic: true, align: 'actor', phases: interactionContact};
const interactionSeat = {mode: 'seat', sourceAnchor: 'waist', classic: true, align: 'actor', phases: interactionContact};
const interactionUnseat = {mode: 'unseat', classic: true, phases: interactionRelease};
const interactionCargo = {target: 'vehicle', item: true, targetAnchor: 'cargo-area', phases: interactionContact};
const interactionSurface = {item: true, classic: true, align: 'actor', hand: true, phases: interactionContact};

export const interactionHandlers = Object.freeze(Object.fromEntries(Object.entries({
  attach: {mode: 'attach', any: true, phases: interactionConnect, instant: true},
  detach: {mode: 'detach', any: true, phases: interactionRelease, instant: true},
  'change-anchor': {mode: 'reanchor', any: true, phases: interactionConnect, instant: true},
  'transfer-attachment': {mode: 'transfer', any: true, receiver: true, phases: interactionConnect, instant: true},
  reach: {...interactionItem, mode: 'pose', align: 'actor'},
  grab: {...interactionItem, mode: 'take', align: 'actor'},
  'pick-up': {...interactionItem, mode: 'take', align: 'actor', body: 'bending'},
  hold: {...interactionItem, mode: 'hold', phases: interactionSteady},
  carry: {...interactionItem, mode: 'hold', phases: interactionSteady},
  drop: {...interactionItem, mode: 'release', phases: interactionRelease},
  'put-down': {...interactionItem, mode: 'release', phases: interactionRelease, body: 'bending'},
  push: {...interactionItem, mode: 'travel', align: 'actor', body: 'bending'},
  pull: {...interactionItem, mode: 'travel', align: 'actor'},
  'hand-over': {...interactionItem, mode: 'transfer', receiver: true, align: 'receiver'},
  receive: {...interactionItem, mode: 'receive', holder: true, align: 'actor'},
  throw: {...interactionItem, mode: 'throw', phases: {reaching: 2, releasing: 1, engaged: 5, recovering: 2}},
  catch: {...interactionItem, mode: 'take', align: 'actor', phases: {aligning: 2, reaching: 2, contact: 1, recovering: 1}},
  'use-object': {...interactionItem, mode: 'pose', align: 'actor'},
  'place-on-surface': {...interactionSurface, mode: 'place', targetAnchor: 'top', body: 'bending'},
  greet: {mode: 'group', target: 'character', classic: true, gesture: 'waving', phases: interactionContact},
  'wave-toward': {mode: 'pose', target: 'character', classic: true, gesture: 'waving', phases: interactionContact},
  handshake: {...interactionPerson, mode: 'paired', align: 'actor', partnerPose: true},
  'high-five': {...interactionPerson, mode: 'paired', align: 'actor', partnerPose: true, gesture: 'waving'},
  hug: {...interactionPerson, mode: 'paired', align: 'actor', partnerPose: true, hand: false, sourceAnchor: 'chest'},
  'hold-hands': {...interactionPerson, mode: 'paired', align: 'actor', partnerPose: true},
  'walk-together': {...interactionPerson, mode: 'paired', align: 'follower', partnerPose: true, gesture: 'walking'},
  assist: {...interactionPerson, mode: 'paired', align: 'actor', partnerPose: true, partnerBody: 'standing-up'},
  'shared-carry': {...interactionItem, mode: 'shared', phases: interactionSteady},
  'approach-vehicle': {...interactionVehicle, mode: 'pose', align: 'actor', targetAnchor: 'door', classic: true},
  'open-vehicle-door': {...interactionVehicle, ...interactionDoor, state: 'open'},
  'close-vehicle-door': {...interactionVehicle, ...interactionDoor, state: 'closed'},
  'enter-vehicle': {...interactionVehicle, ...interactionSeat, targetAnchor: 'driver-seat', hide: true},
  'exit-vehicle': {...interactionVehicle, ...interactionUnseat},
  'sit-in-driver-seat': {...interactionVehicle, ...interactionSeat, targetAnchor: 'driver-seat', hide: true},
  'sit-in-passenger-seat': {...interactionVehicle, ...interactionSeat, targetAnchor: 'passenger-seat', hide: true},
  'mount-bicycle': {...interactionVehicle, ...interactionSeat, targetAnchor: 'rear-seat', vehicleKind: 'bicycle'},
  'dismount-bicycle': {...interactionVehicle, ...interactionUnseat, vehicleKind: 'bicycle'},
  'mount-motorcycle': {...interactionVehicle, ...interactionSeat, targetAnchor: 'rear-seat', vehicleKind: 'motorcycle'},
  'dismount-motorcycle': {...interactionVehicle, ...interactionUnseat, vehicleKind: 'motorcycle'},
  'hold-steering-wheel': {...interactionVehicle, mode: 'controls', articulated: true, hand: true, targetAnchor: 'steering-wheel', phases: interactionSteady},
  'hold-handlebar': {...interactionVehicle, mode: 'controls', articulated: true, hand: true, targetAnchor: 'handlebar', phases: interactionSteady},
  'load-vehicle': {...interactionCargo, mode: 'load', align: 'actor', sourceAnchor: 'center'},
  'unload-vehicle': {...interactionCargo, mode: 'unload', align: 'actor', hand: true, articulated: true},
  'open-door': {...interactionDoor, target: 'environment', state: 'open'},
  'close-door': {...interactionDoor, target: 'environment', state: 'closed'},
  'sit-on-chair': {...interactionSeat, target: 'environment', targetAnchor: 'chair-seat'},
  'stand-from-chair': {...interactionUnseat, target: 'environment'},
  'sit-on-bench': {...interactionSeat, target: 'environment', targetAnchor: 'chair-seat'},
  'lean-on-wall': {mode: 'paired', target: 'environment', hand: false, sourceAnchor: 'back', targetAnchor: 'wall-contact', align: 'actor',
    articulated: true, body: 'bending', phases: interactionContact},
  'place-on-table': {...interactionSurface, mode: 'place', targetAnchor: 'table-surface', body: 'bending'},
  'pick-from-table': {...interactionSurface, mode: 'take-from', targetAnchor: 'table-surface', articulated: true, body: 'bending'},
  'press-button': {...interactionDoor, target: 'environment', targetAnchor: 'button', state: 'pressed'},
  'climb-step': {mode: 'pose', target: 'environment', classic: true, targetAnchor: 'stair-step', align: 'actor', body: 'walking', phases: interactionContact},
  stack: {mode: 'attach', any: true, targetAnchor: 'top', childAnchor: 'bottom', phases: interactionConnect, instant: true},
  'place-inside': {mode: 'attach', any: true, targetAnchor: 'attachment-point', phases: interactionConnect, instant: true},
  'load-cargo': {...interactionCargo, mode: 'load', any: true},
  'unload-cargo': {...interactionCargo, mode: 'unload', any: true},
  'connect-tow': {mode: 'attach', source: 'vehicle', target: 'vehicle', targetAnchor: 'tow-point',
    childAnchor: 'front-tow-point', phases: interactionConnect, instant: true},
  'disconnect-tow': {mode: 'detach', source: 'vehicle', target: 'vehicle', phases: interactionRelease, instant: true}
}).map(([name, recipe]) => [name, Object.freeze(recipe)])));

export const interactionTypes = Object.freeze(Object.keys(interactionHandlers));

export function usesInteractions(story) {
  function contains(actions) {
    return Array.isArray(actions) && actions.some(action => action?.type === 'interaction' || contains(action?.actions));
  }
  return story.interaction !== undefined || contains(story.timeline?.actions);
}

export function interactionActionTypes() {
  return {interaction: {
    validate(params, path) {
      if (typeof params.kind !== 'string' || !Object.hasOwn(interactionHandlers, params.kind)) {
        throw Error(path + '.kind: unknown interaction ' + params.kind);
      }
    },
    instant: params => interactionHandlers[params.kind]?.instant === true
  }};
}
