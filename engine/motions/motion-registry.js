import {WalkingEngine, WALK_CONFIG} from './walking-engine.js';
import {RunningEngine, RUN_CONFIG} from './running-engine.js';
import {SprintingEngine, SPRINT_CONFIG} from './sprinting-engine.js';
import {JumpingEngine, JUMP_CONFIG} from './jumping-engine.js';

export class MotionRegistry {
  #providers = new Map();

  register(name, factory, metadata = {}) {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name)) throw new Error('Invalid motion provider name');
    if (typeof factory !== 'function') throw new TypeError('Expected a motion provider factory');
    if (this.has(name)) throw new Error('Motion provider already registered: ' + name);
    const entry = Object.fromEntries(Object.entries(metadata).map(([key, value]) =>
      [key, Array.isArray(value) ? Object.freeze([...value]) : value]));
    this.#providers.set(name, Object.freeze({...entry, name, factory}));
    return this;
  }

  has(name) {
    return this.#providers.has(name);
  }

  get(name) {
    return this.#providers.get(name);
  }

  create(name, options = {}) {
    const entry = this.get(name);
    if (!entry) throw new Error('Unknown motion provider: ' + name);
    return entry.factory(options);
  }

  list() {
    return [...this.#providers.values()];
  }
}

export const independentMotionRegistry = new MotionRegistry();
const motionSideViews = ['left', 'right'];
const motionAdapterCapabilities = ['side-view', 'joint-coordinates', 'limb-depth'];

for (const [name, Engine, version, config] of [
  ['walk', WalkingEngine, 'V09', WALK_CONFIG],
  ['run', RunningEngine, 'V01', RUN_CONFIG],
  ['sprint', SprintingEngine, 'V01', SPRINT_CONFIG]
]) {
  independentMotionRegistry.register(name, () => new Engine(), {
    version, category: 'locomotion', cyclic: true, duration: config.cycleDuration,
    configuration: ['speed'], views: motionSideViews, capabilities: motionAdapterCapabilities,
    legLength: config.thighLength + config.shinLength
  });
}

independentMotionRegistry.register('jump', ({mode, height, distance}) =>
  new JumpingEngine({mode, jumpHeight: height, jumpDistance: distance}), {
  version: 'V01', category: 'action', cyclic: false, duration: JUMP_CONFIG.duration,
  configuration: ['mode', 'height', 'distance'], views: motionSideViews,
  capabilities: [...motionAdapterCapabilities, 'flight', 'lift'],
  legLength: JUMP_CONFIG.thighLength + JUMP_CONFIG.shinLength,
  defaultHeight: JUMP_CONFIG.jumpHeight, defaultDistance: JUMP_CONFIG.jumpDistance
});
