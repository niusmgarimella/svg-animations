import {easeMotion} from './motion-engine.js';

const cameraPoseFields = ['x', 'y', 'zoom', 'rotation'];
const cameraConfigFields = [...cameraPoseFields, 'bounds', 'minZoom', 'maxZoom', 'keyframes'];
const cameraModeChannels = {
  pan: ['position'], zoom: ['zoom'], rotate: ['rotation'], shake: ['shake'],
  focus: ['position'], follow: ['position'], frame: ['position', 'zoom'],
  cut: [], reset: ['position', 'zoom', 'rotation', 'shake']
};
const cameraClamp = (value, min, max) => Math.max(min, Math.min(max, value));
const cameraMix = (a, b, t) => a * (1 - t) + b * t;
const cameraInstant = ({mode}) => mode === 'cut' || mode === 'reset';

function cameraError(path, message) {
  throw new Error(path + ': ' + message);
}

function cameraObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) cameraError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) cameraError(path + '.' + key, 'unknown field');
  }
}

function cameraNumber(value, path, min = -Infinity, strict = false) {
  if (!Number.isFinite(value) || (strict ? value <= min : value < min)) {
    cameraError(path, Number.isFinite(min) ? 'expected a finite number ' + (strict ? '> ' : '>= ') + min :
      'expected a finite number');
  }
  return value;
}

function cameraPoint(value, path, min = -Infinity) {
  if (!Array.isArray(value) || value.length !== 2) cameraError(path, 'expected [x, y]');
  return [cameraNumber(value[0], path + '[0]', min), cameraNumber(value[1], path + '[1]', min)];
}

function cameraEasing(name, path) {
  try {
    easeMotion(name, 0);
  } catch (error) {
    cameraError(path, error.message);
  }
  return progress => cameraClamp(easeMotion(name, progress), 0, 1);
}

function cameraPose(value, path) {
  for (const key of cameraPoseFields) {
    if (Object.hasOwn(value, key)) cameraNumber(value[key], path + '.' + key, key === 'zoom' ? 0 : -Infinity, key === 'zoom');
  }
}

function cameraSettings(config, path) {
  cameraObject(config, path, cameraConfigFields);
  cameraPose(config, path);
  for (const key of ['minZoom', 'maxZoom']) {
    if (config[key] !== undefined) cameraNumber(config[key], path + '.' + key, 0, true);
  }
  if (config.bounds !== undefined) {
    const bounds = config.bounds;
    cameraObject(bounds, path + '.bounds', ['minX', 'minY', 'maxX', 'maxY']);
    for (const key of ['minX', 'minY', 'maxX', 'maxY']) cameraNumber(bounds[key], path + '.bounds.' + key);
    if (bounds.minX >= bounds.maxX || bounds.minY >= bounds.maxY ||
      !Number.isFinite(bounds.maxX - bounds.minX) || !Number.isFinite(bounds.maxY - bounds.minY)) {
      cameraError(path + '.bounds', 'expected positive, finite bounds');
    }
  }
  return structuredClone(config);
}

function cameraValidateAction(params, path, actors) {
  if (typeof params.mode !== 'string' || !Object.hasOwn(cameraModeChannels, params.mode)) {
    cameraError(path + '.mode', 'unknown camera action ' + params.mode);
  }
  const {mode} = params;
  const tracking = ['target', 'offset', 'blend', 'deadZone', 'lookAhead', 'smoothing'];
  const fields = {
    pan: ['to'], zoom: ['to'], rotate: ['to'],
    focus: ['target', 'offset'], follow: tracking,
    frame: [...tracking.filter(key => key !== 'target'), 'targets', 'padding'],
    shake: ['amount', 'rotation', 'frequency', 'seed'],
    cut: cameraPoseFields, reset: []
  };
  cameraObject(params, path, ['mode', ...fields[mode], ...(cameraInstant(params) ? [] : ['easing'])]);
  if (params.easing !== undefined) cameraEasing(params.easing, path + '.easing');
  if (mode === 'pan') cameraPoint(params.to, path + '.to');
  if (mode === 'zoom' || mode === 'rotate') cameraNumber(params.to, path + '.to', mode === 'zoom' ? 0 : -Infinity, mode === 'zoom');
  if (mode === 'cut') {
    cameraPose(params, path);
    if (!cameraPoseFields.some(key => Object.hasOwn(params, key))) cameraError(path, 'camera cut requires a pose field');
  }
  const targets = mode === 'frame' ? params.targets : ['focus', 'follow'].includes(mode) ? [params.target] : [];
  if (!Array.isArray(targets) || mode === 'frame' && (targets.length < 2 || new Set(targets).size !== targets.length)) {
    cameraError(path + '.targets', 'expected at least two distinct actor IDs');
  }
  for (const id of targets) {
    if (typeof id !== 'string' || !actors?.getActor(id)) cameraError(path, 'unknown target actor ' + id);
  }
  for (const key of ['offset', 'deadZone', 'amount']) {
    if (params[key] !== undefined) cameraPoint(params[key], path + '.' + key, key === 'offset' ? -Infinity : 0);
  }
  for (const key of ['blend', 'padding', 'lookAhead', 'smoothing', 'rotation', 'frequency', 'seed']) {
    if (params[key] !== undefined && mode !== 'cut') {
      cameraNumber(params[key], path + '.' + key, key === 'seed' ? -Infinity : 0, key === 'frequency');
    }
  }
}

export function cameraActionTypes(actors) {
  return {camera: {
    validate: (params, path) => cameraValidateAction(params, path, actors),
    instant: cameraInstant
  }};
}

export function usesCamera(story) {
  function hasAction(actions) {
    return Array.isArray(actions) && actions.some(action => action?.type === 'camera' || hasAction(action?.actions));
  }
  return story.camera !== undefined ||
    Array.isArray(story.scenes) && story.scenes.some(scene => scene?.camera !== undefined) ||
    hasAction(story.timeline?.actions);
}

function cameraKeyframes(frames = [], span, path, pose) {
  if (!Array.isArray(frames)) cameraError(path, 'expected an array');
  const tracks = new Map(cameraPoseFields.map(key => [key, [{at: 0, value: pose[key]}]]));
  const end = Number(span.toPrecision(15));
  let previous = -1;
  for (const [index, frame] of frames.entries()) {
    const at = path + '[' + index + ']';
    cameraObject(frame, at, ['at', 'easing', ...cameraPoseFields]);
    cameraPose(frame, at);
    cameraNumber(frame.at, at + '.at', 0);
    if (frame.at <= previous || frame.at > end) cameraError(at + '.at', 'expected increasing seconds within the shot');
    if (!cameraPoseFields.some(key => Object.hasOwn(frame, key))) cameraError(at, 'expected a camera pose field');
    previous = frame.at;
    const ease = cameraEasing(frame.easing === undefined ? 'linear' : frame.easing, at + '.easing');
    for (const [key, track] of tracks) {
      if (!Object.hasOwn(frame, key)) continue;
      if (frame.at === 0) track.length = 0;
      track.push({at: frame.at, value: frame[key], ease});
    }
  }
  return tracks;
}

function cameraSample(track, time) {
  const next = track.findIndex(key => key.at > time);
  if (next < 0) return track.at(-1).value;
  const a = track[next - 1], b = track[next];
  return cameraMix(a.value, b.value, b.ease((time - a.at) / (b.at - a.at)));
}

function cameraPlacements(scene) {
  const placements = new Map();
  const layers = [...scene.layers].sort((a, b) => a.zIndex - b.zIndex);
  for (const layer of layers) for (const element of layer.elements) {
    if (element.actor !== undefined && element.visible !== false && element.opacity !== 0) {
      placements.set(element.actor, element);
    }
  }
  return placements;
}

function cameraRotate([x, y], angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [cos * x - sin * y, sin * x + cos * y];
}

export function createCameraEngine(config = {}, {
  resolution, scenes, schedule = [], actors, sampleActors = () => undefined
} = {}) {
  const viewport = {
    width: cameraNumber(resolution?.width, 'resolution.width', 0, true),
    height: cameraNumber(resolution?.height, 'resolution.height', 0, true)
  };
  if (!Array.isArray(scenes) || !scenes.length) cameraError('scenes', 'expected resolved Scene Engine scenes');
  const {keyframes: defaultKeys, ...global} = cameraSettings(config, 'camera');
  const defaults = {x: viewport.width / 2, y: viewport.height / 2, zoom: 1, rotation: 0,
    minZoom: .05, maxZoom: 20, ...global};
  if (defaults.minZoom > defaults.maxZoom) cameraError('camera', 'minZoom cannot exceed maxZoom');
  const duration = scenes.at(-1).end;
  const globalTracks = cameraKeyframes(defaultKeys, duration, 'camera.keyframes', defaults);
  const shots = scenes.map(scene => {
    const path = 'scene ' + scene.id + '.camera';
    const {keyframes, ...local} = cameraSettings(scene.camera === undefined ? {} : scene.camera, path);
    const settings = {...defaults, ...local};
    if (settings.minZoom > settings.maxZoom) cameraError(path, 'minZoom cannot exceed maxZoom');
    const tracks = keyframes === undefined ? undefined :
      cameraKeyframes(keyframes, scene.end - scene.start, path + '.keyframes', settings);
    return {id: scene.id, start: scene.start, end: scene.end, local, settings, tracks,
      placements: cameraPlacements(scene), channels: new Map(), seeds: new Map()};
  });
  const byId = new Map(shots.map(shot => [shot.id, shot]));
  const shotAt = time => shots.find(shot => time < shot.end) ?? shots.at(-1);

  function basePose(shot, time) {
    const pose = {};
    for (const key of cameraPoseFields) {
      pose[key] = shot.tracks ? cameraSample(shot.tracks.get(key), time - shot.start) :
        shot.local[key] ?? cameraSample(globalTracks.get(key), time);
    }
    return pose;
  }

  function positions(shot, ids, time, samples) {
    if (!samples.has(time)) samples.set(time, sampleActors(time, shot.id));
    const states = samples.get(time);
    return ids.flatMap(id => {
      const position = actors?.getWorldPosition(id, shot.placements.get(id), states?.get(id));
      return position ? [{id, position}] : [];
    });
  }

  function trackPoints(shot, clip, time, samples) {
    const {params} = clip;
    const {targets = [params.target], smoothing = 0, lookAhead = 0} = params;
    const points = positions(shot, targets, time, samples);
    if (!points.length) return points;
    const center = entries => entries.reduce(([x, y], {position}) =>
      [x + position[0] / entries.length, y + position[1] / entries.length], [0, 0]);
    const sameTargets = entries => entries.length === points.length &&
      entries.every(({id}, i) => id === points[i].id);
    const now = center(points);
    const shift = [0, 0];
    if (smoothing > 0) {
      const prior = positions(shot, targets, Math.max(shot.start, time - smoothing), samples);
      if (sameTargets(prior)) {
        const earlier = center(prior);
        for (const axis of [0, 1]) shift[axis] += (earlier[axis] - now[axis]) / 2;
      }
    }
    if (lookAhead > 0) {
      const prior = positions(shot, targets, Math.max(shot.start, time - .12), samples);
      const next = positions(shot, targets, Math.min(shot.end, time + .12), samples);
      if (sameTargets(prior) && sameTargets(next)) {
        const a = center(prior), b = center(next);
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const distance = Math.hypot(dx, dy);
        if (distance > 0) {
          shift[0] += dx / distance * lookAhead;
          shift[1] += dy / distance * lookAhead;
        }
      }
    }
    return points.map(({position: [x, y]}) => [x + shift[0], y + shift[1]]);
  }

  function trackingPose(shot, clip, time, rotation, samples) {
    const {mode, offset = [0, 0], deadZone = [0, 0], padding = 48} = clip.params;
    const sampleTime = mode === 'focus' ? clip.focusTime : time;
    const points = trackPoints(shot, clip, sampleTime, samples);
    if (!points.length) return clip.source;
    const projected = points.map(point => cameraRotate(point, -rotation));
    const xs = projected.map(point => point[0]), ys = projected.map(point => point[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const center = cameraRotate([cameraMix(minX, maxX, .5), cameraMix(minY, maxY, .5)], rotation);
    const neutral = clip.neutral ?? center;
    const position = center.map((value, i) => {
      const delta = value - neutral[i];
      return neutral[i] + Math.sign(delta) * Math.max(0, Math.abs(delta) - deadZone[i]) + offset[i];
    });
    const target = {x: position[0], y: position[1]};
    if (mode === 'frame') {
      const [x, y] = cameraRotate(position, -rotation);
      const halfWidth = Math.max(x - minX, maxX - x) + padding;
      const halfHeight = Math.max(y - minY, maxY - y) + padding;
      target.zoom = Math.min(viewport.width / (2 * halfWidth), viewport.height / (2 * halfHeight), shot.settings.maxZoom);
    }
    return target;
  }

  function selected(shot, channel, time) {
    let active, held;
    for (const clip of shot.channels.get(channel) ?? []) {
      if (clip.start > time) break;
      if (clip.instant) {
        active = undefined;
        held = clip;
      } else if (time < clip.end) {
        if (!active || clip.priority >= active.priority) active = clip;
      } else if (!held || clip.end > held.end || clip.end === held.end && !held.instant && clip.priority >= held.priority) {
        held = clip;
      }
    }
    return active ?? held;
  }

  function rotationAt(shot, time, clip = selected(shot, 'rotation', time)) {
    if (!clip) return basePose(shot, time).rotation;
    if (clip.params.mode === 'reset') return shot.settings.rotation;
    if (clip.params.mode === 'cut') return clip.params.rotation;
    const elapsed = Math.min(time, clip.end) - clip.start;
    const phase = clip.direction === 'reverse' ? 1 - elapsed / clip.duration : elapsed / clip.duration;
    return cameraMix(clip.source.rotation, clip.params.to, clip.ease(phase));
  }

  function resolvePose(shot, time, samples, includeShake = true) {
    const base = basePose(shot, time);
    const pose = {...base};
    const winners = Object.fromEntries(['position', 'zoom', 'rotation', 'shake'].map(channel =>
      [channel, selected(shot, channel, time)]));
    const tracked = new Map();
    pose.rotation = rotationAt(shot, time, winners.rotation);
    for (const channel of ['position', 'zoom']) {
      const clip = winners[channel];
      if (!clip) continue;
      const {params, source, start, end, duration, direction} = clip;
      const {mode} = params;
      const fields = channel === 'position' ? ['x', 'y'] : [channel];
      const at = Math.min(time, end);
      const elapsed = at - start;
      const phase = direction === 'reverse' ? duration - elapsed : elapsed;
      if (mode === 'reset') {
        for (const key of fields) pose[key] = shot.settings[key];
      } else if (mode === 'cut') {
        for (const key of fields) pose[key] = params[key] ?? source[key];
      } else if (mode === 'pan') {
        for (const [index, key] of fields.entries()) pose[key] = cameraMix(source[key], params.to[index], clip.ease(phase / duration));
      } else if (mode === 'zoom') {
        pose[channel] = cameraMix(source[channel], params.to, clip.ease(phase / duration));
      } else {
        if (!tracked.has(clip)) {
          const rotation = at === time ? pose.rotation : rotationAt(shot, at);
          tracked.set(clip, trackingPose(shot, clip, at, rotation, samples));
        }
        const target = tracked.get(clip);
        const blend = mode === 'focus' ? duration : params.blend ?? Math.min(.4, duration);
        const weight = blend === 0 ? Number(direction !== 'reverse' || phase > 0) :
          clip.ease(Math.min(1, phase / blend));
        for (const key of fields) pose[key] = cameraMix(source[key], target[key], weight);
      }
    }
    const clip = winners.shake;
    const shaking = includeShake && clip?.params.mode === 'shake' && time < clip.end;
    const shake = shaking ? clip.params : undefined;
    if (shaking) {
      const {frequency = 12, seed = 0, amount = [8, 5], rotation = 0} = shake;
      const phase = (time - clip.start) / clip.duration;
      const local = (clip.direction === 'reverse' ? 1 - phase : phase) * clip.duration;
      const wave = 2 * Math.PI * (frequency * local + (seed * .61803398875) % 1);
      const intensity = clip.ease(Math.sin(Math.PI * phase) ** 2);
      pose.x += Math.sin(wave) * amount[0] * intensity;
      pose.y += Math.sin(wave * 1.37 + 1.2) * amount[1] * intensity;
      pose.rotation += Math.sin(wave * .73 + .7) * rotation * intensity;
    }
    const tracking = [...new Set([winners.position, winners.zoom].filter(clip =>
      clip && (clip.params.target !== undefined || clip.params.targets !== undefined)))].map(({params}) => ({
      mode: params.mode, targets: params.targets ?? [params.target], offset: params.offset ?? [0, 0],
      deadZone: params.deadZone ?? [0, 0], lookAhead: params.lookAhead ?? 0, smoothing: params.smoothing ?? 0
    }));
    return {pose, tracking, shake};
  }

  function constrain(shot, pose) {
    const {minZoom, maxZoom, bounds} = shot.settings;
    const zoom = cameraClamp(pose.zoom, minZoom, maxZoom);
    let {x, y} = pose;
    if (bounds) {
      const c = Math.abs(Math.cos(pose.rotation)), s = Math.abs(Math.sin(pose.rotation));
      const halfX = (c * viewport.width + s * viewport.height) / (2 * zoom);
      const halfY = (s * viewport.width + c * viewport.height) / (2 * zoom);
      const bound = (value, min, max, half) => half >= (max - min) / 2 ?
        cameraMix(min, max, .5) : cameraClamp(value, min + half, max - half);
      x = bound(x, bounds.minX, bounds.maxX, halfX);
      y = bound(y, bounds.minY, bounds.maxY, halfY);
    }
    return {...pose, x, y, zoom};
  }

  for (const action of schedule.filter(action => action.type === 'camera').sort((a, b) => a.start - b.start)) {
    const {id, start, end, naturalEnd, duration, params} = action;
    const path = 'camera action ' + id;
    cameraValidateAction(params, path + '.params', actors);
    cameraNumber(start, path + '.start', 0);
    cameraNumber(duration, path + '.duration', 0);
    const instant = cameraInstant(params);
    if ((duration === 0) !== instant) cameraError(path + '.duration', instant ? 'expected zero' : 'expected positive seconds');
    const shot = shotAt(start);
    if (!Number.isFinite(end) || !Number.isFinite(naturalEnd) || start >= shot.end || end > shot.end ||
      end !== Math.min(naturalEnd, shot.end) || (instant ? end !== start : end <= start)) {
      cameraError(path, 'camera actions must fit within one scene');
    }
    const channels = params.mode === 'cut' ? [
      ...(params.x !== undefined || params.y !== undefined ? ['position'] : []),
      ...['zoom', 'rotation'].filter(key => params[key] !== undefined)
    ] : cameraModeChannels[params.mode];
    for (const channel of channels) {
      const entries = shot.channels.get(channel) ?? [];
      for (let i = entries.length - 1; i >= 0; i--) {
        const existing = entries[i];
        if (existing.instant) {
          if (instant && existing.start === start) cameraError(path, 'conflicting camera cuts on ' + channel);
          break;
        }
        if (!instant && existing.end > start && existing.priority === action.priority) {
          cameraError(path, 'overlaps ' + existing.id + ' on ' + channel + ' at the same priority');
        }
      }
    }
    const samples = new Map();
    const source = shot.seeds.get(id) ?? constrain(shot, resolvePose(shot, start, samples, false).pose);
    shot.seeds.set(id, source);
    const clip = {...structuredClone(action), instant, source, focusTime: action.direction === 'reverse' ? end : start,
      ease: cameraEasing(params.easing ?? 'linear', path + '.params.easing')};
    if (params.deadZone?.some(Boolean)) {
      const targets = params.targets ?? [params.target];
      const points = positions(shot, targets, start, samples).map(({position}) => position);
      if (points.length) {
        clip.neutral = [0, 1].map(axis => cameraMix(Math.min(...points.map(point => point[axis])),
          Math.max(...points.map(point => point[axis])), .5));
      } else clip.neutral = [source.x, source.y];
    }
    for (const channel of channels) {
      if (!shot.channels.has(channel)) shot.channels.set(channel, []);
      shot.channels.get(channel).push(clip);
    }
  }

  function getShot(time, sceneId) {
    const shot = sceneId === undefined ? shotAt(time) : byId.get(sceneId);
    if (!shot) cameraError('sceneId', 'unknown scene ' + sceneId);
    return shot;
  }

  function state(shot, pose, tracking = [], shake) {
    const {minZoom, maxZoom, bounds} = shot.settings;
    return {...constrain(shot, pose), viewport: {...viewport}, bounds: structuredClone(bounds),
      constraints: {minZoom, maxZoom}, tracking: structuredClone(tracking), shake: structuredClone(shake)};
  }

  function evaluate(time = 0, {sceneId, actorStates} = {}) {
    cameraNumber(time, 'time');
    const shot = getShot(time, sceneId);
    const at = cameraClamp(time, shot.start, shot.end);
    const samples = at === time && actorStates !== undefined ? new Map([[time, actorStates]]) : new Map();
    const {pose, tracking, shake} = resolvePose(shot, at, samples);
    return state(shot, pose, tracking, shake);
  }

  function getTransform(state = evaluate()) {
    const {x, y, zoom, rotation, viewport: {width, height}} = state;
    const a = zoom * Math.cos(rotation), b = -zoom * Math.sin(rotation);
    return [a, b, -b, a, width / 2 - a * x + b * y, height / 2 - b * x - a * y];
  }

  return {
    evaluate, getCameraState: evaluate, getTransform,
    worldToScreen(point, state = evaluate()) {
      const [x, y] = cameraRotate([point[0] - state.x, point[1] - state.y], -state.rotation);
      return [x * state.zoom + state.viewport.width / 2, y * state.zoom + state.viewport.height / 2];
    },
    screenToWorld(point, state = evaluate()) {
      const [x, y] = cameraRotate([(point[0] - state.viewport.width / 2) / state.zoom,
        (point[1] - state.viewport.height / 2) / state.zoom], state.rotation);
      return [x + state.x, y + state.y];
    },
    applyTransform(ctx, state) { ctx.transform(...getTransform(state)); },
    reset(sceneId) {
      const shot = getShot(0, sceneId);
      const {x, y, zoom, rotation} = shot.settings;
      return state(shot, {x, y, zoom, rotation});
    }
  };
}

export function validateCamera(config, options) {
  createCameraEngine(config, options);
  return config;
}
