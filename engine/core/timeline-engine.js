import {createMotionEngine, isMotionType} from './motion-engine.js';
import {validateSceneConfig} from './scene-engine.js';

function timelineError(path, message) {
  throw new Error(path + ': ' + message);
}

function timelineSeconds(value, path, min = 0) {
  if (!Number.isFinite(value) || value < min) timelineError(path, 'invalid seconds');
  return value;
}

export function createTimelineClock(duration, {
  speed = 1, loop = false, now = () => performance.now() / 1000, onAdvance
} = {}) {
  timelineSeconds(duration, 'duration');
  if (!duration) timelineError('duration', 'must be positive');
  if (typeof loop !== 'boolean') timelineError('loop', 'expected a boolean');
  let time = 0, playing = false, last, anchorTime = 0, anchorStamp, includeStart = true, revision = 0;
  function checkSpeed(value) {
    if (!Number.isFinite(value) || value <= 0) timelineError('speed', 'expected a positive finite rate');
  }
  checkSpeed(speed);

  function tick(stamp = now()) {
    timelineSeconds(stamp, 'clock');
    if (!playing || stamp <= last) return time;
    let target = anchorTime + (stamp - anchorStamp) * speed;
    if (!Number.isFinite(target)) timelineError('clock', 'playback advance overflow');
    last = stamp;
    const version = revision;
    while (target > time && playing) {
      const previous = time;
      const finished = target >= duration;
      time = finished ? duration : target;
      const atStart = includeStart;
      includeStart = false;
      onAdvance?.(previous, time, atStart, finished);
      if (revision !== version) return time;
      if (!finished) break;
      playing = loop;
      if (loop) {
        if (target - duration === target) timelineError('clock', 'loop advance exceeds numeric precision');
        time = 0;
        includeStart = true;
        target -= duration;
        anchorStamp = stamp;
        anchorTime = target;
      }
    }
    return time;
  }

  function play() {
    if (playing) return time;
    if (time === duration) stop();
    reanchor();
    playing = true;
    return time;
  }
  function pause() {
    // Hold the last frame presented by the host.
    playing = false;
    revision++;
    return time;
  }
  function seek(target) {
    time = Math.max(0, Math.min(duration, timelineSeconds(target, 'time', -Infinity)));
    includeStart = false;
    if (time === duration) playing = false;
    revision++;
    if (playing) reanchor();
    return time;
  }
  function stop() {
    pause();
    time = 0;
    includeStart = true;
    return time;
  }
  function reanchor() {
    anchorTime = time;
    anchorStamp = last = timelineSeconds(now(), 'clock');
    revision++;
  }
  return {
    get time() { return time; },
    get playing() { return playing; },
    get speed() { return speed; },
    get looping() { return loop; },
    play, pause, resume: play, stop, seek, tick,
    restart() { stop(); return play(); },
    setLoop(value) {
      if (typeof value !== 'boolean') timelineError('loop', 'expected a boolean');
      loop = value;
      return loop;
    },
    setSpeed(value) {
      checkSpeed(value);
      if (playing) reanchor();
      speed = value;
      return speed;
    }
  };
}

// The exporter shares the clock above with the existing standalone controls.
const timelineActionLimit = 10000;
const timelineActionId = /^[a-z0-9][a-z0-9_-]*$/;
const timelineDirections = ['forward', 'reverse', 'ping-pong'];
const timelineSoundEffects = ['honk', 'screech', 'thud', 'rewind', 'ding', 'kick', 'hat', 'boom'];
const timelineColor = /^#[0-9a-f]{6}$/i;
const timelineCopy = value => structuredClone(value);
// Normalize decimal arithmetic at schedule boundaries, e.g. 0.1 + 0.2.
const timelineTime = value => Number(value.toPrecision(15));

function timelineObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) timelineError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (fields && !fields.includes(key)) timelineError(path + '.' + key, 'unknown field');
  }
}

function timelineNumber(value, path, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) timelineError(path, 'invalid number');
}

function timelineText(value, path) {
  if (typeof value !== 'string' || !value.trim() || value.length > 250) {
    timelineError(path, 'expected nonblank text up to 250 characters');
  }
}

function timelineSpace(params, path) {
  if (params.space !== undefined && !['world', 'screen'].includes(params.space)) {
    timelineError(path + '.space', 'expected world or screen');
  }
}

function timelineValidateAction(type, params, path, extensions) {
  timelineObject(params, path);
  if (isMotionType(type)) {
    for (const key of ['id', 'actor', 'type', 'start', 'duration', 'repeat', 'loop', 'pingPong']) {
      if (Object.hasOwn(params, key)) timelineError(path + '.' + key, 'use the timeline action fields');
    }
    return;
  }
  switch (type) {
    case 'sequence':
    case 'parallel':
      timelineObject(params, path, []);
      break;
    case 'scene':
      timelineObject(params, path, ['scene', 'transition', 'direction']);
      timelineText(params.scene, path + '.scene');
      if (params.transition !== undefined && !['cut', 'fade', 'crossfade', 'slide'].includes(params.transition)) {
        timelineError(path + '.transition', 'unknown Scene Engine transition');
      }
      if (params.direction !== undefined && params.transition !== 'slide') {
        timelineError(path + '.direction', 'requires a slide');
      }
      break;
    case 'narration':
    case 'subtitle':
      timelineObject(params, path, ['text']);
      timelineText(params.text, path + '.text');
      break;
    case 'text':
      timelineObject(params, path, ['text', 'x', 'y', 'size', 'color', 'background', 'maxWidth', 'space']);
      timelineSpace(params, path);
      timelineText(params.text, path + '.text');
      for (const key of ['x', 'y']) timelineNumber(params[key], path + '.' + key);
      for (const key of ['maxWidth', 'size']) {
        if (params[key] !== undefined) timelineNumber(params[key], path + '.' + key, 1);
      }
      for (const key of ['color', 'background']) {
        if (params[key] !== undefined && (typeof params[key] !== 'string' || !timelineColor.test(params[key]))) {
          timelineError(path + '.' + key, 'expected #RRGGBB');
        }
      }
      break;
    case 'effect':
      timelineObject(params, path, ['color', 'opacity', 'space', 'rect']);
      timelineSpace(params, path);
      if (params.rect !== undefined) {
        if (!Array.isArray(params.rect) || params.rect.length !== 4 || !Array.from(params.rect).every(Number.isFinite) ||
          params.rect[2] <= 0 || params.rect[3] <= 0) {
          timelineError(path + '.rect', 'expected [x, y, positive width, positive height]');
        }
      }
      if (typeof params.color !== 'string' || !timelineColor.test(params.color)) {
        timelineError(path + '.color', 'expected #RRGGBB');
      }
      if (params.opacity !== undefined) timelineNumber(params.opacity, path + '.opacity', 0, 1);
      break;
    case 'sound':
      timelineObject(params, path, ['effect']);
      if (!timelineSoundEffects.includes(params.effect)) timelineError(path + '.effect', 'unknown sound effect');
      break;
    case 'music':
      timelineObject(params, path, ['notes', 'beat', 'volume']);
      if (!Array.isArray(params.notes) || !params.notes.length || params.notes.length > 128 ||
        params.notes.some(note => note !== null && (!Number.isInteger(note) || note < 24 || note > 96))) {
        timelineError(path + '.notes', 'expected 1–128 MIDI notes (24–96) or null rests');
      }
      timelineNumber(params.beat, path + '.beat', 0.05);
      if (params.volume !== undefined) timelineNumber(params.volume, path + '.volume', 0, 0.15);
      break;
    default:
      if (!Object.hasOwn(extensions, type)) timelineError(path, 'unsupported action ' + type);
      extensions[type].validate?.(params, path);
  }
}

function compileTimeline(config, actors, extensions) {
  timelineObject(config, 'timeline', ['duration', 'speed', 'loop', 'actions']);
  const duration = timelineSeconds(config.duration, 'timeline.duration');
  if (!duration) timelineError('timeline.duration', 'must be positive');
  if (config.loop !== undefined && typeof config.loop !== 'boolean') timelineError('timeline.loop', 'expected a boolean');
  const nodes = new Map();

  function read(actions, parent, path) {
    if (!Array.isArray(actions)) timelineError(path, 'expected an array');
    let previous;
    return actions.map((action, index) => {
      const at = path + '[' + index + ']';
      timelineObject(action, at, ['id', 'actor', 'type', 'start', 'duration', 'delay', 'dependsOn',
        'repeat', 'loop', 'direction', 'priority', 'params', 'actions']);
      const {id, type, actor, params = {}, direction = 'forward', priority = 0, delay = 0,
        dependsOn = [], repeat = action.loop ? 'infinite' : 0} = action;
      if (typeof id !== 'string' || !timelineActionId.test(id)) timelineError(at + '.id', 'invalid action ID');
      if (nodes.has(id)) timelineError(at + '.id', 'duplicate action ID ' + id);
      if (nodes.size >= timelineActionLimit) timelineError(at, 'timeline exceeds 10000 action definitions');
      if (typeof type !== 'string') timelineError(at + '.type', 'expected an action type');
      if (isMotionType(type) || actor !== undefined) {
        if (typeof actor !== 'string' || !actors?.getActor(actor)) timelineError(at + '.actor', 'unknown actor ' + actor);
        if (!isMotionType(type) && !Object.hasOwn(extensions, type)) timelineError(at + '.actor', 'action does not use an actor');
      }
      const group = type === 'sequence' || type === 'parallel';
      if (!group && action.actions !== undefined) timelineError(at + '.actions', 'requires a group');
      if (group && !action.actions?.length) timelineError(at + '.actions', 'expected a nonempty array');
      if (action.start !== undefined) timelineSeconds(action.start, at + '.start');
      if (action.duration !== undefined) timelineSeconds(action.duration, at + '.duration');
      if (!group && action.duration === undefined) timelineError(at + '.duration', 'expected a duration');
      timelineSeconds(delay, at + '.delay');
      if (!Array.isArray(dependsOn) || dependsOn.some(dep => typeof dep !== 'string')) {
        timelineError(at + '.dependsOn', 'expected an array of action IDs');
      }
      if (action.loop !== undefined && typeof action.loop !== 'boolean') timelineError(at + '.loop', 'expected a boolean');
      if (repeat !== 'infinite' && (!Number.isSafeInteger(repeat) || repeat < 0 || repeat >= timelineActionLimit)) {
        timelineError(at + '.repeat', 'expected a repeat count from 0 to 9999 or "infinite"');
      }
      if (repeat === 'infinite' && parent) timelineError(at + '.repeat', 'unbounded loops must be at the root');
      if (!timelineDirections.includes(direction)) timelineError(at + '.direction', 'expected forward, reverse or ping-pong');
      timelineNumber(priority, at + '.priority');
      timelineValidateAction(type, params, at + '.params', extensions);
      if (action.duration === 0 && type !== 'scene' &&
        !(Object.hasOwn(extensions, type) && extensions[type].instant?.(params))) {
        timelineError(at + '.duration', 'expected a positive duration (zero for an instant action)');
      }
      const node = {id, type, actor, params: timelineCopy(params), direction, priority, delay, repeat,
        dependsOn, parent, previous, at, requestedStart: action.start, requestedDuration: action.duration};
      nodes.set(id, node);
      if (group) node.children = read(action.actions, node, at + '.actions');
      previous = node;
      return node;
    });
  }
  const roots = read(config.actions, null, 'timeline.actions');

  const resolving = new Set();
  function resolve(node, field, compute) {
    if (Object.hasOwn(node, field)) return node[field];
    const key = node.id + '.' + field;
    if (resolving.has(key)) timelineError(node.at, 'circular dependency involving ' + node.id);
    resolving.add(key);
    const value = timelineTime(compute());
    resolving.delete(key);
    if (!Number.isFinite(value)) timelineError(node.at, 'schedule time overflow');
    node[field] = value;
    return value;
  }

  function transformedAncestor(node) {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.repeat !== 0 || parent.direction === 'reverse') return true;
    }
    return false;
  }
  function localStart(node) {
    return resolve(node, 'localStart', () => {
      let start = node.requestedStart ??
        (node.parent?.type === 'sequence' && node.previous ? localEnd(node.previous) : 0);
      for (const id of node.dependsOn) {
        const dep = nodes.get(id);
        if (!dep) timelineError(node.at + '.dependsOn', 'missing dependency ' + id);
        if (dep.repeat === 'infinite') timelineError(node.at + '.dependsOn', 'loop ' + id + ' has no completion');
        if (dep.parent === node.parent) start = Math.max(start, localEnd(dep));
        else {
          if (transformedAncestor(node) || transformedAncestor(dep)) {
            timelineError(node.at + '.dependsOn', 'use the group ID for dependencies crossing repeated or reversed groups');
          }
          start = Math.max(start, absoluteStart(dep) + totalSpan(dep) -
            (node.parent ? absoluteStart(node.parent) : 0));
        }
      }
      return start + node.delay;
    });
  }
  const absoluteStart = node => resolve(node, 'absoluteStart', () =>
    localStart(node) + (node.parent ? absoluteStart(node.parent) : 0));
  const localEnd = node => resolve(node, 'localEnd', () => localStart(node) + totalSpan(node));
  const totalSpan = node => resolve(node, 'totalSpan', () => cycleSpan(node) * (node.repeat + 1));

  function cycleSpan(node) {
    return resolve(node, 'cycleSpan', () => {
      if (!node.children) return node.requestedDuration;
      const minimum = Math.max(...node.children.map(localEnd));
      const span = node.requestedDuration ?? minimum;
      if (span < minimum || span === 0) timelineError(node.at + '.duration', 'must be positive and fit all group actions');
      return span;
    });
  }

  const schedule = [];
  function expand(node, start, reversed) {
    const span = cycleSpan(node);
    const count = node.repeat === 'infinite' ? Math.ceil(timelineTime((duration - start) / span)) : node.repeat + 1;
    if (start >= duration || !Number.isFinite(count) || count < 1 || count > timelineActionLimit ||
      (!span && count > 1)) timelineError(node.at, 'action cannot fit within the timeline or repeat limit');
    for (let cycle = 0; cycle < count; cycle++) {
      const from = timelineTime(start + (reversed ? count - cycle - 1 : cycle) * span);
      const naturalEnd = timelineTime(from + span);
      if (span && naturalEnd <= from) timelineError(node.at + '.duration', 'too short to advance playback time');
      const backwards = reversed !== (node.direction === 'reverse' || node.direction === 'ping-pong' && cycle % 2 === 1);
      if (schedule.length >= timelineActionLimit) timelineError(node.at, 'expanded timeline exceeds 10000 action instances');
      const end = Math.min(duration, naturalEnd);
      const entry = {id: node.id, instance: 'action-' + schedule.length, type: node.type, actor: node.actor,
        start: from, end, naturalEnd, duration: span, direction: backwards ? 'reverse' : 'forward',
        priority: node.priority, cycle, params: node.params};
      schedule.push(entry);
      for (const child of node.children ?? []) {
        const offset = backwards ? span - localEnd(child) : localStart(child);
        const childStart = timelineTime(from + offset);
        if (childStart < duration || node.repeat !== 'infinite' && naturalEnd <= duration) {
          expand(child, childStart, backwards);
        }
      }
    }
  }
  let overflow;
  for (const root of roots) {
    const start = absoluteStart(root);
    const end = root.repeat === 'infinite' ? start : timelineTime(start + totalSpan(root));
    const required = start >= duration && end === start ? timelineTime(start + .01) : end;
    if (required > duration && (!overflow || required > overflow.requiredDuration)) {
      const message = end === start ? 'action cannot fit within the timeline or repeat limit' : 'action extends beyond timeline duration';
      overflow = Object.assign(new Error(root.at + ': ' + message), {actionId: root.id, requiredDuration: required});
    }
  }
  if (overflow) throw overflow;
  for (const root of roots) expand(root, absoluteStart(root), false);
  return schedule.sort((a, b) => a.start - b.start);
}

function timelineSceneConfig(story, schedule, duration, validateScenes) {
  const sceneActions = schedule.filter(entry => entry.type === 'scene');
  if (!story) {
    if (sceneActions.length) timelineError('scenes', 'scene actions require a scene configuration');
    return;
  }
  let scenes = story.scenes;
  if (sceneActions.length) {
    if (!Array.isArray(scenes)) timelineError('scenes', 'expected scene layouts');
    const layouts = new Map();
    for (const scene of scenes) {
      timelineObject(scene, 'scene layout', ['id', 'background', 'layers', 'camera']);
      if (layouts.has(scene.id)) timelineError('scenes', 'duplicate scene layout ' + scene.id);
      layouts.set(scene.id, scene);
    }
    const used = new Set();
    scenes = sceneActions.map((entry, index) => {
      const {scene, transition = 'cut', direction} = entry.params;
      if (!layouts.has(scene)) timelineError(entry.id, 'unknown scene ' + scene);
      if (entry.direction !== 'forward' || entry.cycle !== 0) {
        timelineError(entry.id, 'scene actions cannot repeat or run in reverse');
      }
      if (used.has(scene)) timelineError(entry.id, 'each scene layout needs one scene action');
      used.add(scene);
      const end = sceneActions[index + 1]?.start ?? duration;
      if (transition === 'cut' ? entry.duration !== 0 : entry.naturalEnd > end) {
        timelineError(entry.id, 'a cut needs zero duration and a transition must fit within its scene');
      }
      const options = transition === 'cut' ? {type: 'cut'} : {
        type: transition, duration: Math.min(entry.duration, end - entry.start)
      };
      if (direction !== undefined) options.direction = direction;
      return {...layouts.get(scene), start: entry.start, end, transition: options};
    });
    for (const id of layouts.keys()) if (!used.has(id)) timelineError('scenes', 'missing scene action for ' + id);
  }
  if (validateScenes) validateSceneConfig({...story, scenes});
  if (Array.isArray(scenes) && scenes.length && scenes.at(-1)?.end !== duration) {
    timelineError('timeline.duration', 'must match the last scene end');
  }
  return scenes;
}

function timelineEventIndex(schedule) {
  return schedule.flatMap((action, order) => {
    const events = [{type: 'action-start', time: action.start, order, phase: 1, action}];
    if (action.end === action.naturalEnd) {
      const instant = action.start === action.end;
      events.push({type: 'action-complete', time: action.end, order: instant ? order : -order,
        phase: instant ? 1 : 0, action});
    }
    return events;
  }).sort((a, b) => a.time - b.time || a.phase - b.phase || a.order - b.order);
}

function timelineFirstEvent(events, time, inclusive) {
  let lower = 0, upper = events.length;
  while (lower < upper) {
    const middle = (lower + upper) >>> 1;
    const at = events[middle].time;
    if (at < time || at === time && !inclusive) lower = middle + 1;
    else upper = middle;
  }
  return lower;
}

export function createTimelineEngine(config, {actors, story, now, onAdvance, actionTypes = {}, validateScenes = true} = {}) {
  const schedule = compileTimeline(config, actors, actionTypes);
  const {duration, speed, loop} = config;
  const scenes = timelineSceneConfig(story, schedule, duration, validateScenes);
  const motionActions = schedule.filter(action => isMotionType(action.type));
  const indexedMotion = new Map(motionActions.map(action => [action.instance, {
    ...action, reverse: action.direction === 'reverse'
  }]));
  const motion = motionActions.length ? createMotionEngine(motionActions.map(({instance, actor, type, start, duration, params}) =>
    ({...params, id: instance, actor, type, start, duration})), {duration, actors, schedule: indexedMotion}) : undefined;
  const evaluateActors = time => motion?.evaluate(time) ?? new Map();

  const tracks = new Map();
  for (const action of schedule) {
    const entries = tracks.get(action.type) ?? [];
    entries.push(action);
    tracks.set(action.type, entries);
  }
  for (const type of ['narration', 'subtitle', 'music']) {
    const ends = new Map();
    for (const action of tracks.get(type) ?? []) {
      const previous = ends.get(action.priority);
      if (previous?.end > action.start) {
        timelineError(action.id, 'overlaps ' + previous.id + ' on ' + type + ' at the same priority');
      }
      ends.set(action.priority, action);
    }
  }
  const overlays = schedule.filter(({type}) => type === 'text' || type === 'effect')
    .sort((a, b) => a.priority - b.priority);
  const extensions = schedule.filter(({type}) => Object.hasOwn(actionTypes, type));
  const events = timelineEventIndex(schedule);
  const listeners = new Map();
  function emit(event, payload) {
    for (const listener of [...listeners.get(event) ?? []]) listener(timelineCopy(payload));
  }
  const clock = createTimelineClock(duration, {
    speed, loop, now,
    onAdvance(from, to, includeStart, finished) {
      const crossed = [];
      for (let i = timelineFirstEvent(events, from, includeStart); i < events.length && events[i].time <= to; i++) {
        const {type, time, action} = events[i];
        const payload = {time, action};
        crossed.push({type, ...payload});
        emit(type, payload);
      }
      if (finished) emit('timeline-complete', {time: to});
      if (onAdvance) onAdvance(from, to, includeStart, finished, timelineCopy(crossed));
    }
  });

  const clampTime = time => Math.max(0, Math.min(duration, timelineSeconds(time, 'time', -Infinity)));
  const active = (action, time) => action.start <= time && (time < action.end ||
    time === duration && action.type === 'text' && action.end === duration);
  function current(type, time) {
    let result;
    for (const action of tracks.get(type) ?? []) {
      if (action.start > time) break;
      if (active(action, time) && (!result || action.priority > result.priority)) result = action;
    }
    return result;
  }
  const audioCues = time => ({narration: current('narration', time), music: current('music', time)});

  function evaluate(time = clock.time) {
    time = clampTime(time);
    const visible = overlays.filter(action => active(action, time)).map(action => ({...action,
      progress: (time - action.start) / action.duration}));
    return {
      time, actors: evaluateActors(time), ...timelineCopy({
        ...audioCues(time), subtitle: current('subtitle', time),
        overlays: visible, extensions: extensions.filter(action => active(action, time)).map(action => ({
          ...action, progress: action.direction === 'reverse' ? 1 - (time - action.start) / action.duration :
            (time - action.start) / action.duration
        }))
      })
    };
  }

  return {
    clock, duration, evaluate,
    evaluateActors,
    get scenes() { return timelineCopy(scenes); },
    getAssetRequirements: ids => motion?.getAssetRequirements(ids) ?? {ids: [], selections: []},
    getMotionProviders: () => motion?.getMotionProviders() ?? [],
    getMotionTransitions: () => motion?.getMotionTransitions() ?? [],
    getAudioCues: (time = clock.time) => timelineCopy(audioCues(clampTime(time))),
    getSchedule: () => timelineCopy(schedule),
    hasActions: type => tracks.has(type),
    on(event, listener) {
      if (!['action-start', 'action-complete', 'timeline-complete'].includes(event)) {
        timelineError('event', 'unsupported event ' + event);
      }
      if (typeof listener !== 'function') timelineError('listener', 'expected a function');
      if (!listeners.has(event)) listeners.set(event, new Set());
      const bucket = listeners.get(event);
      bucket.add(listener);
      return () => bucket.delete(listener);
    }
  };
}
