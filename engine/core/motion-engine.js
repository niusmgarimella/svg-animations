import {brakingTravel} from '../shared/braking.js';
import {characterMotionChannel, createCharacterMotion, isCharacterTuningOption, sampleCharacterPose, validateCharacterTuning} from '../characters/character-poses.js';
import {adaptMotionPose} from '../motions/motion-adapter.js';
import {independentMotionRegistry} from '../motions/motion-registry.js';
import {configureMotionTransition, alignMotionTransitionPhase, blendMotionTransition, createMotionTransitionNeutral} from '../motions/motion-transition-engine.js';

const motionPositionTypes = ['move', 'walk', 'run', 'sprint', 'jump', 'drive', 'accelerate',
  'decelerate', 'brake', 'reverse', 'turn', 'stop', 'path'];
export const motionTypes = Object.freeze([...motionPositionTypes, 'rotate', 'scale', 'flip', 'fade', 'appear',
  'disappear', 'sit', 'stand', 'wave', 'dance', 'pose']);
export const isMotionType = type => motionTypes.includes(type);
const motionNumeric = ['x', 'y', 'rotation', 'scale', 'opacity'];
const motionArtwork = ['view', 'pose', 'expression', 'gesture'];
const motionStateFields = [...motionNumeric, ...motionArtwork, 'visible', 'flipX', 'flipY', 'facingDirection'];
const compass = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const directionalArtwork = ['back', 'back-right', 'right', 'front-right', 'front', 'front-left', 'left', 'back-left'];
const motionStepAngle = Math.PI / 4;
const motionUnit = value => Math.max(0, Math.min(1, value));
const motionMix = (a, b, t) => a * (1 - t) + b * t;
const independentJumpVisual = Object.freeze({x: 0, y: 0, scaleX: 1, scaleY: 1});
const copyMotionValue = value => value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
const motionPointMix = (a, b, t) => [motionMix(a[0], b[0], t), motionMix(a[1], b[1], t)];
const motionDelta = (a, b) => [b[0] - a[0], b[1] - a[1]];
const motionHeading = ([dx, dy]) => (Math.floor(Math.atan2(dx, -dy) / motionStepAngle + 0.5000000001) + 8) % 8;

function motionError(path, message) {
  throw new Error(path + ': ' + message);
}

function motionObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) motionError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (fields && !fields.includes(key)) motionError(path + '.' + key, 'unknown field');
  }
}

function motionNumber(value, path) {
  if (!Number.isFinite(value)) motionError(path, 'expected a finite number');
  return value;
}

function motionPoint(value, path) {
  if (!Array.isArray(value) || value.length !== 2) motionError(path, 'expected [x, y]');
  return value.map((n, i) => motionNumber(n, path + '[' + i + ']'));
}

const motionEasings = {
  linear: t => t,
  'ease-in': t => t * t,
  'ease-out': t => 2 * brakingTravel(0, t, 1),
  'ease-in-out': t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
  bounce: t => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
    return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
  },
  elastic: t => 2 ** (-10 * t) * Math.sin((10 * t - 0.75) * 2 * Math.PI / 3) + 1,
  step: () => 0
};

function motionEase(name, path) {
  if (typeof name !== 'string' || !Object.hasOwn(motionEasings, name)) motionError(path, 'unknown easing ' + name);
  return t => t === 0 || t === 1 ? t : motionEasings[name](t);
}

export function easeMotion(name, progress) {
  return motionEase(name, 'easing')(motionUnit(motionNumber(progress, 'progress')));
}

function motionPolyline(points, path) {
  const lengths = points.slice(1).map((point, i) => Math.hypot(...motionDelta(points[i], point)));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (!Number.isFinite(total) || lengths.includes(0)) motionError(path, 'expected distinct consecutive points of finite distance');
  const segments = points.slice(1).map((point, i) => motionBezier([points[i], point]));
  return motionSegments(segments, lengths.map(length => length / total));
}

function motionBezier(points) {
  const edges = points.slice(1).map((point, i) => motionDelta(points[i], point));
  const directions = edges.filter(vector => vector.some(Boolean)).map(motionHeading);
  // For Béziers the tangent is a positive-weighted blend of the control edges.
  const headings = new Set(directions).size <= 1 ? directions.slice(0, 1) : compass.map((_, i) => i);
  function blend(values, t) {
    let level = values;
    while (level.length > 1) level = level.slice(1).map((point, i) => motionPointMix(level[i], point, t));
    return level[0];
  }
  return {
    point: t => blend(points, t),
    tangent: (t, sign) => {
      const vector = blend(edges, t);
      if (vector.some(Boolean)) return vector.map(value => value * sign);
      return blend(edges, motionUnit(t + (t < 0.5 ? 1 : -1) * 0.00001)).map(value => value * sign);
    },
    headings
  };
}

function motionSegments(segments, weights) {
  const ends = [];
  for (const weight of weights) ends.push((ends.at(-1) ?? 0) + weight);
  ends[ends.length - 1] = 1;
  function segment(t, sign) {
    const found = ends.findIndex(end => t < end || (sign < 0 && t === end));
    const index = found < 0 ? ends.length - 1 : found;
    const start = ends[index - 1] ?? 0;
    return [segments[index], motionUnit((t - start) / (ends[index] - start))];
  }
  return {
    point(t) { const [item, local] = segment(t, 1); return item.point(local); },
    tangent(t, sign) { const [item, local] = segment(t, sign); return item.tangent(local, sign); },
    headings: [...new Set(segments.flatMap(item => item.headings))]
  };
}

function compileMotionPath(spec, path, customAllowed = true) {
  motionObject(spec, path);
  const point = key => motionPoint(spec[key], path + '.' + key);
  const number = key => motionNumber(spec[key], path + '.' + key);
  switch (spec.type) {
    case 'linear':
    case 'quadratic':
    case 'cubic': {
      const controls = {linear: [], quadratic: ['control'], cubic: ['control1', 'control2']}[spec.type];
      motionObject(spec, path, ['type', 'from', 'to', ...controls]);
      const points = ['from', ...controls, 'to'].map(point);
      if (points.every(value => value[0] === points[0][0] && value[1] === points[0][1])) {
        motionError(path, 'expected a path with nonzero length');
      }
      return motionBezier(points);
    }
    case 'circular': {
      motionObject(spec, path, ['type', 'center', 'radius', 'startAngle', 'endAngle']);
      const [x, y] = point('center');
      const r = number('radius'), start = number('startAngle'), delta = number('endAngle') - start;
      if (r <= 0 || !Number.isFinite(delta) || delta === 0) motionError(path, 'expected a positive radius and a nonzero sweep');
      return {
        point: t => [x + r * Math.cos(start + delta * t), y + r * Math.sin(start + delta * t)],
        tangent: (t, sign) => {
          const a = start + delta * t, direction = Math.sign(delta) * sign;
          return [-Math.sin(a) * direction, Math.cos(a) * direction];
        },
        headings: compass.map((_, i) => i)
      };
    }
    case 'waypoints':
      motionObject(spec, path, ['type', 'points']);
      if (!Array.isArray(spec.points) || spec.points.length < 2) motionError(path + '.points', 'expected at least two points');
      return motionPolyline(spec.points.map((value, i) => motionPoint(value, path + '.points[' + i + ']')), path + '.points');
    case 'zigzag': {
      motionObject(spec, path, ['type', 'from', 'to', 'amplitude', 'teeth']);
      const from = point('from'), to = point('to'), amplitude = number('amplitude'), teeth = number('teeth');
      const [dx, dy] = motionDelta(from, to), length = Math.hypot(dx, dy);
      if (!length || !Number.isFinite(length) || amplitude <= 0 || !Number.isSafeInteger(teeth) || teeth < 1 || teeth > 1000) {
        motionError(path, 'expected distinct endpoints, positive amplitude and 1–1000 teeth');
      }
      const points = [from];
      for (let i = 0; i < teeth; i++) {
        const [x, y] = motionPointMix(from, to, (i + 1) / (teeth + 1));
        const offset = (i % 2 ? -1 : 1) * amplitude;
        points.push([x - dy / length * offset, y + dx / length * offset]);
      }
      return motionPolyline([...points, to], path);
    }
    case 'custom': {
      if (!customAllowed) motionError(path + '.type', 'nested custom paths are unsupported');
      motionObject(spec, path, ['type', 'segments']);
      if (!Array.isArray(spec.segments) || !spec.segments.length) motionError(path + '.segments', 'expected a nonempty array');
      const segments = spec.segments.map((value, i) => compileMotionPath(value, path + '.segments[' + i + ']', false));
      for (let i = 1; i < segments.length; i++) {
        if (Math.hypot(...motionDelta(segments[i - 1].point(1), segments[i].point(0))) > 1e-7) {
          motionError(path + '.segments[' + i + ']', 'must begin at the previous segment end');
        }
      }
      return motionSegments(segments, segments.map(() => 1 / segments.length));
    }
    default:
      motionError(path + '.type', 'unknown path type ' + spec.type);
  }
}

export function sampleMotionPath(path, progress) {
  return compileMotionPath(path, 'path').point(motionUnit(motionNumber(progress, 'progress')));
}

function validateMotionState(state, path, profile, allowPosition = true) {
  motionObject(state, path, motionStateFields);
  for (const [key, value] of Object.entries(state)) {
    const at = path + '.' + key;
    if (motionNumeric.includes(key)) {
      motionNumber(value, at);
      if (!allowPosition && (key === 'x' || key === 'y')) motionError(at, 'position keyframes cannot also use a path');
      if (key === 'scale' && value <= 0) motionError(at, 'must be positive');
      if (key === 'opacity' && (value < 0 || value > 1)) motionError(at, 'must be in [0, 1]');
    } else if (key === 'view' && !profile.views.includes(value)) {
      motionError(at, 'actor has no artwork for ' + value);
    } else if (key === 'pose' && !profile.poses.includes(value)) {
      motionError(at, 'actor does not support pose ' + value);
    } else if (key === 'gesture' && !profile.gestures.includes(value)) {
      motionError(at, 'actor does not support gesture ' + value);
    } else if (key === 'facingDirection' && !compass.includes(value)) {
      motionError(at, 'unknown facing direction ' + value);
    } else if (['visible', 'flipX', 'flipY'].includes(key) && typeof value !== 'boolean') {
      motionError(at, 'expected a boolean');
    } else if (key === 'expression' && value !== null && typeof value !== 'string') {
      motionObject(value, at, ['asset', 'config', 'anchor', 'x', 'y', 'scale', 'rotation', 'opacity', 'visible', 'flipX', 'flipY']);
    }
  }
  return state;
}

function motionCycle(clip, time) {
  const elapsed = time - clip.start;
  const position = elapsed / clip.duration;
  if (clip.timeline) {
    const complete = time >= clip.timeline.naturalEnd;
    const local = complete ? 1 : motionUnit(position);
    const sign = clip.timeline.reverse ? -1 : 1;
    return {progress: sign < 0 ? 1 - local : local, local, complete, sign};
  }
  const rounded = Math.round(position);
  const phase = Math.abs(position - rounded) < 1e-10 ? rounded : position;
  const complete = phase >= clip.cycles;
  const cycle = complete ? clip.cycles - 1 : Math.floor(phase);
  const local = complete ? 1 : phase - cycle;
  const backwards = clip.pingPong && cycle % 2 === 1;
  return {progress: backwards ? 1 - local : local, local, complete, sign: backwards ? -1 : 1};
}

function motionTrack(frames, progress, numeric) {
  const next = frames.findIndex(frame => frame.at > progress);
  if (next < 0) return frames.at(-1).value;
  const left = frames[next - 1], right = frames[next];
  return numeric ? motionMix(left.value, right.value, (progress - left.at) / (right.at - left.at)) : left.value;
}

function applyJump(patch, jump, flight, local, spritePose) {
  const elevation = jump.height * (4 * flight * (1 - flight));
  const aerialScale = 1 + jump.projection.scale * elevation;
  const recovery = jump.flightFraction === 1 ? 0 :
    motionUnit((local - jump.flightFraction) / (1 - jump.flightFraction));
  const impact = recovery === 0 || recovery === 1 ? 0 : Math.sin(2 * Math.PI * recovery) * (1 - recovery);
  const verticalScale = 1 - impact * (impact >= 0 ? jump.squash : jump.stretch);
  patch.elevation = elevation;
  patch.visual = {
    x: elevation ? elevation * jump.projection.axis[0] : 0,
    y: elevation ? elevation * jump.projection.axis[1] : 0,
    scaleX: aerialScale / verticalScale, scaleY: aerialScale * verticalScale
  };
  if (spritePose) {
    if (local >= jump.flightFraction && jump.landingPose !== undefined) patch.pose = jump.landingPose;
    else if (flight < 0.15 && jump.takeoffPose !== undefined) patch.pose = jump.takeoffPose;
  }
}

function motionPatch(clip, time) {
  const cycle = motionCycle(clip, time);
  const {local, complete, sign} = cycle;
  const independent = clip.character?.independent;
  const native = independent ? clip.character.sample(cycle.progress, clip.duration, clip.phaseOffset) : undefined;
  const flight = clip.jump ? motionUnit(local / clip.jump.flightFraction) : local;
  const progress = native?.flight ?? (clip.jump ? (sign < 0 ? 1 - flight : flight) : cycle.progress);
  const eased = clip.ease(progress);
  const t = motionUnit(eased);
  const stateProgress = native?.flight === undefined ? t : motionUnit(clip.ease(cycle.progress));
  const patch = {...clip.initial};
  if (clip.path) [patch.x, patch.y] = clip.path.point(t);
  for (const [key, frames] of clip.tracks) {
    patch[key] = motionTrack(frames, key === 'x' || key === 'y' ? t : stateProgress, motionNumeric.includes(key));
  }
  if (clip.overshoot) {
    const frames = clip.tracks.get(clip.overshoot);
    patch[clip.overshoot] = motionMix(frames[0].value, frames[1].value, eased);
  }
  if (clip.jump) applyJump(patch, clip.jump, flight, local, !clip.profile.rig);
  const localPose = independent ?
    adaptMotionPose(native, {proportions: clip.profile.rig, legLength: independent.legLength}) : clip.neutralPose;
  if (localPose) {
    const incoming = clip.incoming;
    const motionPose = incoming && time < clip.start + incoming.duration ?
      blendMotionTransition(incoming.sourcePose, localPose, time - clip.start, incoming) : localPose;
    patch.rigBody = {joints: {}, grounded: motionPose.elevation === 0, motionPose};
    if (independent && !independent.cyclic) {
      patch.elevation = motionPose.elevation;
      patch.visual = independentJumpVisual;
    }
  } else if (clip.character) {
    const elapsed = local * clip.duration;
    const recovery = clip.jump && clip.jump.flightFraction < 1 ?
      Math.max(0, (local - clip.jump.flightFraction) / (1 - clip.jump.flightFraction)) : 0;
    patch[clip.character.channel] = clip.character.sample({
      seconds: cycle.progress * clip.duration, progress: t, elapsed, remaining: clip.duration - elapsed,
      complete, flight, recovery, duration: clip.duration, forwardGait: clip.autoFace === 'directional',
      travelProgress: sign < 0 && clip.autoFace === 'directional' ? 1 - t : t
    });
  }
  if (clip.type === 'dance') patch.rotation = (patch.rotation ?? clip.seed.rotation) +
    0.16 * Math.sin(t * clip.duration * clip.rate * Math.PI * 2) * Math.sin(t * Math.PI);
  if (clip.autoFace) {
    const slope = clip.ease(Math.min(1, progress + 0.00001)) - clip.ease(Math.max(0, progress - 0.00001));
    const direction = sign * (slope < 0 ? -1 : 1);
    const vector = clip.path ? clip.path.tangent(t, direction) : clip.positionTangent(t, direction);
    if (vector.some(Boolean)) {
      const index = motionHeading(vector);
      patch.facingDirection = compass[index];
      const wanted = clip.autoFace === 'top' ? 'top' : directionalArtwork[index];
      if (clip.profile.views.includes(wanted)) patch.view = wanted;
      else patch.view = clip.seed.view;
      if (patch.view === 'top' && clip.headingOffset !== undefined && clip.autoFace === 'top') {
        patch.rotation = (Math.atan2(vector[0], -vector[1]) + (clip.type === 'reverse' ? Math.PI : 0)) - clip.headingOffset;
      }
    }
  }
  if (clip.strides.length && !clip.tracks.has('pose')) {
    patch.pose = complete ? clip.restPose :
      clip.strides[Math.floor(t * clip.duration * clip.rate) % clip.strides.length];
    if (patch.pose === undefined) delete patch.pose;
  }
  if (clip.wave && !clip.tracks.has('gesture')) patch.gesture = complete ? clip.restGesture : 'wave';
  // Authored keyframe channels can override derived facing or gesture channels.
  for (const key of ['view', 'facingDirection', 'rotation']) {
    if (clip.autoFace && clip.tracks.has(key)) {
      patch[key] = motionTrack(clip.tracks.get(key), stateProgress, motionNumeric.includes(key));
    }
  }
  if (complete) Object.assign(patch, clip.final);
  if (time === clip.start && !clip.timeline?.reverse) Object.assign(patch, clip.initial);
  if (patch.scale !== undefined) patch.scale = Math.max(Number.MIN_VALUE, patch.scale);
  if (patch.opacity !== undefined) patch.opacity = motionUnit(patch.opacity);
  return patch;
}

function compileJump(spec, at, profile, view, height) {
  const {takeoffPose, landingPose} = spec;
  for (const [key, pose] of [['takeoffPose', takeoffPose], ['landingPose', landingPose]]) {
    if (pose !== undefined && !profile.poses.includes(pose)) {
      motionError(at + '.' + key, 'actor does not support pose ' + pose);
    }
  }
  const setting = spec.projection === undefined ? (view === 'top' ? 'top' : 'side') : spec.projection;
  let projection;
  if (setting === 'top' || setting === 'side') {
    projection = setting === 'top' ? {axis: [0, 0], scale: 0.001} : {axis: [0, -1], scale: 0};
  } else {
    const path = at + '.projection';
    motionObject(setting, path, ['axis', 'scale']);
    projection = {axis: motionPoint(setting.axis, path + '.axis'),
      scale: setting.scale === undefined ? 0 : motionNumber(setting.scale, path + '.scale')};
    if (projection.scale < 0) motionError(path + '.scale', 'must be nonnegative');
  }
  if (![...projection.axis, projection.scale].every(value => Number.isFinite(value * height))) {
    motionError(at + '.projection', 'elevation projection must remain finite at the jump height');
  }
  const landing = spec.landing;
  const defaultDuration = Math.min(0.24, spec.duration * 0.2);
  let recovery = landingPose === undefined ? 0 : defaultDuration, squash = 0, stretch = 0;
  if (landing !== undefined) {
    const path = at + '.landing';
    motionObject(landing, path, ['duration', 'squash', 'stretch']);
    recovery = landing.duration === undefined ? defaultDuration : motionNumber(landing.duration, path + '.duration');
    if (recovery <= 0 || recovery >= spec.duration) motionError(path + '.duration', 'must be positive and shorter than the jump');
    squash = landing.squash === undefined ? 0.22 : motionNumber(landing.squash, path + '.squash');
    stretch = landing.stretch === undefined ? 0.12 : motionNumber(landing.stretch, path + '.stretch');
    if (squash < 0 || squash >= 1) motionError(path + '.squash', 'must be in [0, 1)');
    if (stretch < 0) motionError(path + '.stretch', 'must be nonnegative');
  }
  return {height, takeoffPose, landingPose, projection,
    flightFraction: (spec.duration - recovery) / spec.duration, squash, stretch};
}

function resolveMotionProvider(spec, options, at, profile, view, headings, layeredPose) {
  const {type} = spec;
  const requestedProvider = spec.rig?.provider ?? 'auto';
  const provider = independentMotionRegistry.get(type);
  if (!provider) {
    if (requestedProvider === 'independent') motionError(at + '.rig.provider', 'no independent provider for ' + type);
    return;
  }

  const incompatibleOption = Object.keys(options).find(key => !provider.configuration.includes(key));
  if (requestedProvider === 'auto' && incompatibleOption && !isCharacterTuningOption(incompatibleOption)) {
    motionError(at + '.rig.' + incompatibleOption, 'unknown motion option');
  }

  let limitation;
  if (requestedProvider !== 'legacy') {
    const views = [['initial.view', view], ['final.view', spec.final?.view],
      ...(spec.keyframes ?? []).map(({state}, i) => ['keyframes[' + i + '].state.view', state.view])];
    const unsupportedView = views.find(([, selected]) => selected !== undefined && !provider.views.includes(selected));
    const directional = spec.autoFace ?? (provider.cyclic || options.mode !== 'vertical');
    const legacyJumpOption = ['takeoffPose', 'landingPose', 'landing'].find(key => spec[key] !== undefined);

    if (!profile.supportsIndependentPose) {
      limitation = ['rig.provider', 'independent motion requires a Stick, Rounded or diagnostic rig without custom joint rotations or limits'];
    } else if (unsupportedView) {
      limitation = [unsupportedView[0], 'independent motion requires the left or right character view'];
    } else if (directional === 'top' || directional && headings.some(index => !provider.views.includes(directionalArtwork[index]))) {
      limitation = ['autoFace', 'independent motion requires left or right facing; select a side view for this path'];
    } else if (layeredPose) {
      limitation = ['rig.provider', 'independent motion cannot layer the legacy arm or head action ' + layeredPose];
    } else if (incompatibleOption) {
      limitation = ['rig.' + incompatibleOption, 'option is unsupported by the independent provider'];
    } else if (spec.rate !== undefined) {
      limitation = ['rate', 'use rig.speed with an independent locomotion provider'];
    } else if (!provider.cyclic && legacyJumpOption) {
      limitation = [legacyJumpOption, 'the independent jump supplies its own pose and recovery'];
    } else if (!provider.cyclic && spec.projection !== undefined && spec.projection !== 'side') {
      limitation = ['projection', 'independent jumping requires side projection'];
    }

    if (!limitation) {
      return {provider, metadata: {type, requestedProvider, resolvedProvider: 'independent',
        engineVersion: provider.version, nativeDuration: provider.duration, category: provider.category,
        views: provider.views, compatibility: 'compatible'}};
    }
    if (requestedProvider === 'independent') motionError(at + '.' + limitation[0], limitation[1]);
  }

  if (type === 'sprint') {
    motionError(at + '.rig.provider', limitation ? 'no compatible provider for sprint: ' + limitation[1] :
      'sprint has no legacy provider');
  }
  const unsupportedLegacyOption = Object.keys(options).find(key => !profile.rig || !isCharacterTuningOption(key));
  if (unsupportedLegacyOption) {
    motionError(at + '.rig.' + unsupportedLegacyOption, 'option is unsupported by the legacy provider' +
      (limitation ? '; ' + limitation[1] : ''));
  }
  return {metadata: {type, requestedProvider, resolvedProvider: 'legacy', engineVersion: null, nativeDuration: null,
    compatibility: limitation ? 'fallback' : 'compatible', ...(limitation && {fallbackReason: limitation[1]})}};
}

function compileIndependentSettings(spec, rig, at, profile, provider) {
  if (provider.cyclic) {
    const speed = rig.speed === undefined ? 1 : motionNumber(rig.speed, at + '.rig.speed');
    if (speed <= 0 || !Number.isFinite(speed * spec.duration)) {
      motionError(at + '.rig.speed', 'must be positive and keep the sample time finite');
    }
    return {provider, speed};
  }
  const mode = rig.mode === undefined ? 'forward' : rig.mode;
  if (mode !== 'forward' && mode !== 'vertical') motionError(at + '.rig.mode', 'expected forward or vertical');
  if (rig.height !== undefined && spec.height !== undefined) motionError(at + '.rig.height', 'choose one height field');
  const height = motionNumber(rig.height === undefined ?
    (spec.height === undefined ? provider.defaultHeight : spec.height) : rig.height, at + '.rig.height');
  const distance = motionNumber(rig.distance === undefined ? provider.defaultDistance : rig.distance, at + '.rig.distance');
  if (height < 0 || !Number.isFinite(4 * height) ||
    !Number.isFinite(height * ((profile.rig.thigh + profile.rig.shin) / provider.legLength))) {
    motionError(at + '.rig.height', 'must be nonnegative with finite trajectory lift');
  }
  if (distance < 0) motionError(at + '.rig.distance', 'must be nonnegative');
  return {provider, mode, height, distance};
}

function compileMotion(spec, at, duration, profile, seed, base, layeredPose) {
  const jumpFields = ['displacement', 'projection', 'takeoffPose', 'landingPose', 'landing'];
  motionObject(spec, at, ['id', 'actor', 'type', 'start', 'duration', 'from', 'to', 'initial', 'final',
    'keyframes', 'path', 'easing', 'repeat', 'loop', 'pingPong', 'autoFace', 'axis', 'height', 'rate', 'rig', 'transition', ...jumpFields]);
  const {type, start, path, initial = {}, final = {}, keyframes = []} = spec;
  if (!motionTypes.includes(type)) motionError(at + '.type', 'unknown motion type ' + type);
  if (spec.rig !== undefined) motionObject(spec.rig, at + '.rig');
  if (spec.rig?.provider !== undefined && !['auto', 'independent', 'legacy'].includes(spec.rig.provider)) {
    motionError(at + '.rig.provider', 'expected auto, independent or legacy');
  }
  const {provider: _provider, ...rigOptions} = spec.rig ?? {};
  if (!profile.rig && type === 'pose') motionError(at + '.rig', 'requires a rig actor');
  if (!Number.isFinite(start) || start < 0 || start >= duration) motionError(at + '.start', 'must be within the story');
  if (!Number.isFinite(spec.duration) || spec.duration <= 0 || start + spec.duration <= start) {
    motionError(at + '.duration', 'must be positive and advance playback time');
  }
  if (type === 'pose' && typeof spec.to !== 'string') {
    const name = at + '.to';
    motionObject(spec.to, name, ['joints', 'support']);
    motionObject(spec.to.joints, name + '.joints');
    for (const [joint, angles] of Object.entries(spec.to.joints)) motionObject(angles, name + '.joints.' + joint);
    if (spec.to.support !== undefined && !['knees', 'body'].includes(spec.to.support)) {
      motionError(name + '.support', 'expected knees or body');
    }
    try { profile.evaluatePose(spec.to); } catch (error) { motionError(name, error.message); }
  }
  for (const key of ['loop', 'pingPong']) {
    if (spec[key] !== undefined && typeof spec[key] !== 'boolean') motionError(at + '.' + key, 'expected a boolean');
  }
  const repeat = spec.repeat === undefined ? (spec.loop ? 'infinite' : 0) : spec.repeat;
  if (repeat !== 'infinite' && (!Number.isSafeInteger(repeat) || repeat < 0 || repeat === Number.MAX_SAFE_INTEGER)) {
    motionError(at + '.repeat', 'expected a nonnegative repeat count or "infinite"');
  }
  if ((repeat === 'infinite' || repeat > 0) && (duration - start) / spec.duration > Number.MAX_SAFE_INTEGER) {
    motionError(at + '.duration', 'too short to address repeat cycles within the story');
  }
  if (spec.axis !== undefined && (type !== 'flip' || !['x', 'y'].includes(spec.axis))) {
    motionError(at + '.axis', 'expected x or y for flip');
  }
  if (spec.autoFace !== undefined && ![true, false, 'directional', 'top'].includes(spec.autoFace)) {
    motionError(at + '.autoFace', 'expected a boolean, directional or top');
  }
  if (spec.height !== undefined && !['jump', 'sit', 'stand'].includes(type)) motionError(at + '.height', 'requires a jump, sit or stand motion');
  for (const key of jumpFields) {
    if (spec[key] !== undefined && type !== 'jump') motionError(at + '.' + key, 'requires a jump motion');
  }
  if (spec.rate !== undefined && !['walk', 'run', 'dance'].includes(type)) motionError(at + '.rate', 'requires a walk, run or dance motion');
  const height = spec.height === undefined ? (type === 'jump' ? 40 : 12) : motionNumber(spec.height, at + '.height');
  const rate = spec.rate === undefined ? (type === 'run' ? 4 : 2) : motionNumber(spec.rate, at + '.rate');
  if (height < 0 || rate <= 0) motionError(at, 'height must be nonnegative and rate must be positive');
  validateMotionState(initial, at + '.initial', profile);
  validateMotionState(final, at + '.final', profile);
  if (!Array.isArray(keyframes)) motionError(at + '.keyframes', 'expected an array');
  let previous = -1;
  for (const [i, frame] of keyframes.entries()) {
    const name = at + '.keyframes[' + i + ']';
    motionObject(frame, name, ['at', 'state']);
    if (!Number.isFinite(frame.at) || frame.at < 0 || frame.at > 1 || frame.at <= previous) {
      motionError(name + '.at', 'expected strictly increasing progress in [0, 1]');
    }
    previous = frame.at;
    validateMotionState(frame.state, name + '.state', profile, path === undefined);
  }
  const positionType = motionPositionTypes.includes(type);
  const turningInPlace = type === 'turn' && path === undefined && !Array.isArray(spec.from) &&
    !Array.isArray(spec.to) && !keyframes.some(({state}) => 'x' in state || 'y' in state);
  if (path !== undefined && (!positionType || spec.from !== undefined || spec.to !== undefined)) {
    motionError(at + '.path', 'use a position motion with either path or from/to points');
  }
  const scalar = {rotate: 'rotation', scale: 'scale', fade: 'opacity', flip: spec.axis === 'y' ? 'flipY' : 'flipX',
    appear: 'visible', disappear: 'visible'}[type] ?? (turningInPlace ? 'rotation' : undefined);
  const first = {}, last = {};
  for (const [label, target] of [['from', first], ['to', last]]) {
    if (spec[label] === undefined) continue;
    if (type === 'pose' && label === 'to') continue;
    if (scalar) target[scalar] = spec[label];
    else if (positionType) [target.x, target.y] = motionPoint(spec[label], at + '.' + label);
    else motionError(at + '.' + label, 'use keyframes for this motion type');
    validateMotionState(target, at + '.' + label, profile);
  }
  if (['appear', 'disappear'].includes(type)) {
    first.visible ??= type === 'appear' ? true : seed.visible;
    last.visible ??= type === 'appear';
  }
  if (type === 'flip') last[scalar] ??= !(first[scalar] ?? initial[scalar] ?? seed[scalar]);
  const keyChannels = keyframes.flatMap(frame => Object.keys(frame.state));
  const view = initial.view ?? seed.view;
  if (spec.displacement !== undefined) {
    const name = at + '.displacement';
    const [dx, dy] = motionPoint(spec.displacement, name);
    if (path !== undefined || spec.to !== undefined || keyChannels.some(key => key === 'x' || key === 'y')) {
      motionError(name, 'use displacement, a destination, a path or position keyframes');
    }
    last.x = motionNumber((first.x ?? initial.x ?? seed.x) + dx, name + '[0]');
    last.y = motionNumber((first.y ?? initial.y ?? seed.y) + dy, name + '[1]');
  }
  const authoredPosition = path !== undefined || spec.to !== undefined || spec.displacement !== undefined ||
    keyChannels.some(key => key === 'x' || key === 'y');
  if (type === 'stop' && path === undefined) {
    last.x ??= first.x ?? seed.x;
    last.y ??= first.y ?? seed.y;
  }
  if (['sit', 'stand'].includes(type) && !profile.rig) {
    const stool = profile.poses.find(pose => pose === 'sitting' || pose === 'sit');
    if (stool) {
      const pose = type === 'sit' ? stool : profile.poses.find(value => value === 'standing');
      if (pose) last.pose = pose;
    } else {
      const sit = type === 'sit';
      last.y = sit ? seed.y + height : seed.y - (seed.scale < base.scale ? height : 0);
      last.scale = sit ? seed.scale * 0.85 : Math.max(seed.scale, base.scale);
    }
  }
  if (['rotate', 'scale', 'fade', 'turn'].includes(type) && scalar &&
    !Object.hasOwn(last, scalar) && !keyChannels.includes(scalar)) motionError(at + '.to', 'expected a target or keyframe');
  const tracks = new Map();
  for (const key of new Set([...Object.keys(first), ...Object.keys(last), ...keyChannels])) {
    const startValue = Object.hasOwn(first, key) ? first[key] : Object.hasOwn(initial, key) ? initial[key] : seed[key];
    const frames = [{at: 0, value: startValue}];
    if (Object.hasOwn(last, key)) frames.push({at: 1, value: last[key]});
    for (const frame of keyframes) {
      if (!Object.hasOwn(frame.state, key)) continue;
      const value = {at: frame.at, value: copyMotionValue(frame.state[key])};
      const match = frames.findIndex(existing => existing.at === frame.at);
      if (match < 0) frames.push(value);
      else frames[match] = value;
    }
    tracks.set(key, frames.sort((a, b) => a.at - b.at));
  }
  const compiledPath = path === undefined ? undefined : compileMotionPath(path, at + '.path');
  const times = [...new Set([0, 1, ...['x', 'y'].flatMap(key => (tracks.get(key) ?? []).map(frame => frame.at))])].sort((a, b) => a - b);
  const positionAt = t => ['x', 'y'].map(key => tracks.has(key) ? motionTrack(tracks.get(key), t, true) : initial[key] ?? seed[key]);
  const vectors = times.slice(1).map((time, i) => motionDelta(positionAt(times[i]), positionAt(time)));
  function positionTangent(t, sign) {
    const next = times.slice(1).findIndex(end => t < end || (t === end && sign < 0));
    return vectors[next < 0 ? vectors.length - 1 : next].map(value => value * sign);
  }
  const headings = compiledPath?.headings ?? vectors.filter(vector => vector.some(Boolean)).map(motionHeading);
  const resolution = resolveMotionProvider(spec, rigOptions, at, profile, view, headings, layeredPose);
  if (!profile.rig && !resolution && spec.rig !== undefined) motionError(at + '.rig', 'requires a rig actor');
  if (positionType && !scalar && !['jump', 'stop'].includes(type) && path === undefined &&
    !(profile.rig && ['walk', 'run', 'sprint'].includes(type)) &&
    !['x', 'y'].some(key => Object.hasOwn(last, key) || keyChannels.includes(key))) {
    motionError(at + '.to', 'expected a position target, path or position keyframe');
  }
  const independent = resolution?.provider && compileIndependentSettings(spec, rigOptions, at, profile, resolution.provider);
  if (independent?.mode === 'forward' && !authoredPosition && independent.distance > 0) {
    const origin = positionAt(0)[0];
    const signedDistance = view === 'left' ? -independent.distance : independent.distance;
    const target = motionNumber(origin + signedDistance, at + '.rig.distance');
    tracks.set('x', [{at: 0, value: origin}, {at: 1, value: target}]);
    vectors[0] = [target - origin, 0];
    if (target !== origin) headings.push(motionHeading(vectors[0]));
  }
  const hasTravel = compiledPath || vectors.some(vector => vector.some(Boolean));
  if (independent?.mode === 'vertical' && hasTravel) {
    motionError(at + '.rig.mode', 'a vertical jump requires stationary position tracks');
  }
  const defaultFacing = ['walk', 'run', 'sprint', 'drive', 'accelerate', 'decelerate', 'brake', 'reverse', 'turn', 'stop'].includes(type) ||
    independent?.mode === 'forward';
  const face = spec.autoFace ?? (defaultFacing && spec.rig?.variant !== 'walking-backward');
  const facingView = independent ? view : seed.view;
  const autoFace = face && hasTravel ? (face === true ? (facingView === 'top' ? 'top' : 'directional') : face) : false;
  const headingOffset = compass.indexOf(profile.topOrientation);
  const easing = spec.easing === undefined ? ({accelerate: 'ease-in', decelerate: 'ease-out', brake: 'ease-out',
    stop: 'ease-out'}[type] ?? 'linear') : spec.easing;
  const cycles = repeat === 'infinite' ? Infinity : repeat + 1;
  const poseCycle = !profile.rig && ['walk', 'run', 'dance'].includes(type);
  const jump = type === 'jump' && !independent ? compileJump(spec, at, profile, autoFace === 'top' && profile.views.includes('top') ?
    'top' : initial.view ?? seed.view, height) : undefined;
  let character;
  if (independent) {
    const {provider, speed, mode, height} = independent;
    // World ground travel is sampled by the existing tracks using flight
    // progress. The provider's preview-space x never leaves the adapter.
    const instance = independentMotionRegistry.create(type, {mode, height, distance: 0});
    character = {channel: 'rigBody', independent: provider, getKeyframes: () => instance.getKeyframes(),
      sample(progress, duration, phaseOffset = 0) {
        const time = provider.cyclic ? progress * duration * speed : progress * provider.duration;
        return instance.sample(phaseOffset ? time + phaseOffset : time);
      }};
  } else if (profile.rig) {
    try {
      const tuning = validateCharacterTuning(rigOptions);
      const facing = directionalArtwork.includes(view) ? directionalArtwork.indexOf(view) : compass.indexOf(seed.facingDirection);
      const angle = facing * motionStepAngle;
      const [dx, dy] = compiledPath ? motionDelta(compiledPath.point(0), compiledPath.point(1)) :
        motionDelta(positionAt(0), positionAt(1));
      const back = dx * Math.sin(angle) - dy * Math.cos(angle) < 0;
      const variant = tuning.variant ?? (jump && hasTravel ? (back ? 'jump-backward' : 'jump-forward') : undefined);
      const cycleDuration = tuning.cycleDuration ?? (spec.rate && ['walk', 'run'].includes(type) ? 2 / spec.rate : undefined);
      const straight = compiledPath ? path.type === 'linear' : vectors.length === 1;
      const matchTravel = ['walk', 'run'].includes(type) && straight && hasTravel &&
        ['linear', 'ease-in', 'ease-out', 'ease-in-out'].includes(easing);
      character = createCharacterMotion(type, {...tuning, variant, cycleDuration, to: spec.to,
        seed: {...seed, ...initial}, takeoffPose: jump?.takeoffPose, landingPose: jump?.landingPose,
        proportions: profile.rig, travel: matchTravel ? {distance: Math.hypot(dx, dy), duration: spec.duration} : undefined});
      if (spec.rig !== undefined && !character) throw Error('this action has no skeletal channel');
    } catch (error) { motionError(at + '.rig', error.message); }
  }
  return {
    start, duration: spec.duration, type, seed, profile, tracks, initial: copyMotionValue(initial),
    neutral: type === 'stand' || type === 'pose' && spec.to === 'standing',
    final: copyMotionValue(final), path: compiledPath, positionTangent,
    cycles, pingPong: spec.pingPong ?? false, autoFace, headings,
    headingOffset: headingOffset >= 0 && profile.category !== 'characters' ? headingOffset * motionStepAngle : undefined,
    ease: motionEase(easing, at + '.easing'), easing, rate,
    jump, character, providerMetadata: resolution?.metadata,
    overshoot: ['rotate', 'scale', 'fade'].includes(type) && tracks.get(scalar)?.length === 2 &&
      tracks.get(scalar)[1].at === 1 ? scalar : undefined,
    strides: poseCycle ? ['stride-left', 'stride-right'].filter(pose => profile.poses.includes(pose)) : [],
    restPose: profile.poses.includes('standing') ? 'standing' : seed.pose,
    wave: !profile.rig && type === 'wave' && profile.gestures.includes('wave'),
    restGesture: seed.gesture ?? (profile.gestures.includes('none') ? 'none' : undefined)
  };
}

function applyMotionClips(clips, time, scheduled, baseScale) {
  const patch = {};
  const winners = scheduled ? new Map() : undefined;
  for (const clip of clips) {
    if (clip.start > time) break;
    const sample = motionPatch(clip, time);
    if (!scheduled) {
      Object.assign(patch, sample);
      continue;
    }
    const active = time < clip.timeline.naturalEnd;
    for (const [key, value] of Object.entries(sample)) {
      const prior = winners.get(key);
      if (prior?.active && !active) continue;
      if (prior && active === prior.active) {
        const priority = clip.timeline.priority - prior.clip.timeline.priority;
        const completion = clip.timeline.naturalEnd - prior.clip.timeline.naturalEnd;
        const order = active ? priority : completion || priority;
        if (order < 0) continue;
      }
      winners.set(key, {clip, active});
      patch[key] = value;
    }
  }
  if (patch.visual === independentJumpVisual) {
    // Elevation describes the rendered lift after composing actor scale tracks.
    patch.elevation *= patch.scale ?? baseScale;
    patch.visual = {...patch.visual};
  }
  return patch;
}

function scheduledMotionChannels(clip) {
  const keys = new Set([...clip.tracks.keys(), ...Object.keys(clip.initial), ...Object.keys(clip.final)]);
  if (clip.path) keys.add('x').add('y');
  if (clip.jump) {
    keys.add('visual').add('elevation');
    if (!clip.profile.rig && (clip.jump.takeoffPose !== undefined || clip.jump.landingPose !== undefined)) keys.add('pose');
  }
  if (clip.character) keys.add(clip.character.channel);
  if (clip.character?.independent) {
    keys.add('rigArms').add('rigHead');
    if (!clip.character.independent.cyclic) keys.add('visual').add('elevation');
  }
  if (clip.strides.length) keys.add('pose');
  if (clip.wave) keys.add('gesture');
  if (clip.type === 'dance') keys.add('rotation');
  if (clip.autoFace) {
    keys.add('view').add('facingDirection');
    if (clip.autoFace === 'top' && clip.headingOffset !== undefined) keys.add('rotation');
  }
  return keys;
}

function motionActiveEnd(spec, duration, timing) {
  if (timing) return timing.end;
  const repeat = spec.repeat ?? (spec.loop ? 'infinite' : 0);
  return repeat === 'infinite' ? duration : Math.min(duration, spec.start + spec.duration * (repeat + 1));
}

function transitionBodyAction(spec) {
  return ['walk', 'run', 'sprint', 'jump', 'stand', 'sit', 'wave'].includes(spec.type) || spec.type === 'pose';
}

function freezeTransitionPose(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const part of Object.values(value)) freezeTransitionPose(part);
    Object.freeze(value);
  }
  return value;
}

function compileIncomingTransition(clip, config, group, context) {
  const {at, records, instanceCounts} = context;
  const path = at + '.transition';
  const source = group.clips.findLast(candidate =>
    candidate.neutral || candidate.character?.channel === 'rigBody' || transitionBodyAction(candidate.spec) &&
    ['walk', 'run', 'sprint', 'jump', 'sit'].includes(candidate.type));
  if (!source || Math.abs(source.end - clip.start) > 1e-9) {
    motionError(path, 'requires an adjacent outgoing body motion for the same actor');
  }
  const sourceType = source.neutral ? 'stand' : source.type;
  const targetType = clip.neutral ? 'stand' : clip.type;
  let settings;
  try {
    settings = configureMotionTransition(sourceType, targetType, config, Math.min(clip.duration, clip.end - clip.start + 1e-12));
  } catch (error) {
    motionError(path, error.message);
  }

  for (const participant of [source, clip]) {
    if (!participant.profile.supportsIndependentPose || !participant.neutral && !participant.character?.independent) {
      motionError(path, 'requires compatible independent providers or a neutral standing rig');
    }
    if (participant.pingPong || participant.timeline?.reverse || participant.cycles !== 1 ||
      (participant.timeline && instanceCounts.get(participant.timeline.id) !== 1)) {
      motionError(path, 'repeat, reverse and ping-pong are unsupported on transitioning clips');
    }
  }

  const conflicting = records.find(other => other.spec !== source.spec && other.spec !== clip.spec &&
    other.spec.start < clip.start + settings.duration && other.end >= clip.start &&
    (transitionBodyAction(other.spec) || other.spec.type === 'flip' || other.spec.autoFace ||
      [other.spec.initial, other.spec.final, ...(Array.isArray(other.spec.keyframes) ?
        other.spec.keyframes.map(frame => frame?.state) : [])].some(state =>
        state && ['view', 'flipX', 'flipY'].some(key => Object.hasOwn(state, key)))));
  if (conflicting) motionError(path, 'overlaps another pose or facing action ' + conflicting.spec.id);

  const sourcePatch = motionPatch(source, clip.start);
  const targetPatch = motionPatch(clip, clip.start);
  const view = sourcePatch.view ?? source.seed.view;
  if (!['left', 'right'].includes(view) || (targetPatch.view ?? clip.seed.view) !== view ||
    ['flipX', 'flipY'].some(key => (sourcePatch[key] ?? source.seed[key]) !== (targetPatch[key] ?? clip.seed[key]))) {
    motionError(path, 'requires the same side view and mirroring on both clips');
  }
  for (const participant of [source, clip]) {
    const authored = [participant.initial, participant.final, ...(participant.spec.keyframes ?? []).map(frame => frame.state)];
    const changingView = authored.some(state => state.view !== undefined && state.view !== view);
    const flips = authored.some(state => ['flipX', 'flipY'].some(key =>
      state[key] !== undefined && state[key] !== (sourcePatch[key] ?? source.seed[key])));
    const changingHeading = participant.autoFace === 'top' || participant.autoFace === 'directional' &&
      (participant.headings.some(index => directionalArtwork[index] !== view) ||
      ['bounce', 'elastic'].includes(participant.easing));
    if (changingView || changingHeading || flips) motionError(path, 'transitioning clips must keep their side view and mirroring');
  }

  if (targetType === 'jump') {
    const takeoff = clip.character.getKeyframes().find(frame => frame.name === 'TAKE-OFF');
    const preparation = takeoff.t * clip.duration / clip.character.independent.duration;
    if (settings.duration > preparation) motionError(path, 'transition must end by jump takeoff (' + preparation.toFixed(3) + ' s)');
  }
  let sourcePose = sourcePatch.rigBody?.motionPose;
  if (sourceType === 'jump' && (!sourcePose || sourcePose.elevation > 1e-9 ||
    !['LANDING', 'RECOVERY', 'STANDING'].includes(sourcePose.phase))) {
    motionError(path, 'walking can blend only from a grounded jump landing or recovery');
  }

  if (source.neutral || clip.neutral) {
    const referenceClip = source.neutral ? clip : source;
    const neutralRig = clip.profile.evaluatePose(sampleCharacterPose('standing'), 'right');
    const reference = adaptMotionPose(referenceClip.character.sample(0, referenceClip.duration),
      {proportions: clip.profile.rig, legLength: referenceClip.character.independent.legLength});
    const pose = freezeTransitionPose(createMotionTransitionNeutral(neutralRig, reference));
    if (source.neutral) {
      source.neutralPose = pose;
      sourcePose = pose;
    } else {
      clip.neutralPose = pose;
    }
  }

  const cycle = clip.character?.independent;
  const sourceCycle = source.character?.independent;
  if (cycle?.cyclic && sourceCycle?.cyclic) {
    clip.phaseOffset = alignMotionTransitionPhase(sourcePose, sourceCycle.duration, cycle.duration,
      clip.character.getKeyframes().length);
  }
  clip.incoming = {...settings, sourcePose: freezeTransitionPose(sourcePose)};
  return Object.freeze({...settings, sourceType, targetType, actor: clip.spec.actor, start: clip.start,
    sourceId: source.timeline?.id ?? source.spec.id, targetId: clip.timeline?.id ?? clip.spec.id,
    instance: clip.spec.id, phaseOffset: clip.phaseOffset ?? 0, compatibility: 'compatible'});
}

export function createMotionEngine(configs, {duration, actors, schedule} = {}) {
  if (!Array.isArray(configs)) motionError('motions', 'expected an array');
  if (!Number.isFinite(duration) || duration <= 0) motionError('duration', 'expected positive story duration');
  if (configs.length && !actors) motionError('motions', 'expected an Actor Engine');
  const records = configs.map((spec, index) => ({spec, index}));
  const ids = new Set();
  const groups = new Map();
  const motionProviders = [];
  const motionTransitions = [];
  const hasTransitions = records.some(({spec}) => spec?.transition !== undefined && spec.transition !== false);
  const actorRecords = new Map();
  const instanceCounts = new Map();
  const poseLayers = new Map();
  for (const {spec, index} of records) {
    const at = 'motions[' + index + ']';
    motionObject(spec, at);
    if (typeof spec.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(spec.id) || ids.has(spec.id)) {
      motionError(at + '.id', 'expected a unique lowercase motion ID');
    }
    ids.add(spec.id);
    const actor = typeof spec.actor === 'string' && actors.getActor(spec.actor);
    if (!actor) motionError(at + '.actor', 'unknown actor ' + spec.actor);
    if (!Number.isFinite(spec.start)) motionError(at + '.start', 'expected finite seconds');
    if (hasTransitions) {
      const timing = schedule?.get(spec.id);
      if (timing) instanceCounts.set(timing.id, (instanceCounts.get(timing.id) ?? 0) + 1);
      if (!actorRecords.has(spec.actor)) actorRecords.set(spec.actor, []);
      actorRecords.get(spec.actor).push({spec, end: motionActiveEnd(spec, duration, timing)});
    }
    const pose = spec.type === 'wave' ? 'waving' : spec.type === 'pose' ? spec.to : undefined;
    if (actor.rig && typeof pose === 'string' && characterMotionChannel(pose) !== 'rigBody') {
      if (!poseLayers.has(spec.actor)) poseLayers.set(spec.actor, []);
      const timing = schedule?.get(spec.id);
      poseLayers.get(spec.actor).push({id: timing?.id ?? spec.id, start: spec.start,
        end: motionActiveEnd(spec, duration, timing)});
    }
  }
  for (const {spec, index} of records.sort((a, b) => a.spec.start - b.spec.start || a.index - b.index)) {
    let group = groups.get(spec.actor);
    if (!group) {
      const base = actors.getActor(spec.actor);
      group = {clips: [], seeds: new Map(), active: [], base: {...base, gesture: base.appearance.gesture},
        profile: actors.getMotionProfile(spec.actor)};
      groups.set(spec.actor, group);
    }
    const timing = schedule?.get(spec.id);
    const seed = group.seeds.get(timing?.id) ??
      {...group.base, ...applyMotionClips(group.clips, spec.start, Boolean(schedule), group.base.scale)};
    const end = motionActiveEnd(spec, duration, timing);
    const layer = poseLayers.get(spec.actor)?.find(entry => entry.start < end && entry.end > spec.start);
    const at = timing ? 'action ' + timing.id + '.params' : 'motions[' + index + ']';
    const clip = compileMotion(spec, at, duration, group.profile, seed, group.base, layer?.id);
    clip.spec = spec;
    clip.end = end;
    clip.timeline = timing;
    if (spec.transition !== undefined && spec.transition !== false) {
      motionTransitions.push(compileIncomingTransition(clip, spec.transition, group,
        {at, records: actorRecords.get(spec.actor), instanceCounts}));
    }
    if (clip.providerMetadata) {
      motionProviders.push(Object.freeze({id: spec.id, actor: spec.actor,
        ...(timing && {actionId: timing.id}), ...clip.providerMetadata}));
    }
    if (timing) {
      if (spec.type === 'wave' && !clip.wave && !clip.character) motionError(timing.id, 'actor artwork has no wave gesture');
      if (!group.profile.rig && ['walk', 'run'].includes(spec.type) && clip.strides.length < 2) {
        motionError(timing.id, 'actor artwork needs both stride poses');
      }
      group.seeds.set(timing.id, seed);
      clip.channels = scheduledMotionChannels(clip);
      group.active = group.active.filter(prior => prior.timeline.naturalEnd > clip.start);
      for (const prior of group.active) {
        if (prior.timeline.priority !== timing.priority) continue;
        const conflict = [...clip.channels].find(key => prior.channels.has(key));
        if (conflict) motionError(timing.id, 'overlaps ' + prior.timeline.id +
          ' on ' + spec.actor + '.' + conflict + ' at the same priority');
      }
      group.active.push(clip);
    }
    group.clips.push(clip);
  }

  const actorAssets = new Map();
  for (const [id, {clips, base, profile}] of groups) {
    const assetIds = new Set();
    const selections = new Map();
    const values = new Map(motionArtwork.map(key => [key, new Map([[JSON.stringify(base[key]), base[key]]])]));
    function add(key, value) { values.get(key).set(JSON.stringify(value), value); }
    for (const clip of clips) {
      for (const key of motionArtwork) {
        for (const patch of [clip.initial, clip.final]) if (Object.hasOwn(patch, key)) add(key, patch[key]);
        for (const frame of clip.tracks.get(key) ?? []) add(key, frame.value);
      }
      for (const pose of clip.strides) add('pose', pose);
      if (clip.jump?.takeoffPose !== undefined) add('pose', clip.jump.takeoffPose);
      if (clip.jump?.landingPose !== undefined) add('pose', clip.jump.landingPose);
      if (clip.strides.length) add('pose', clip.restPose);
      if (clip.wave) {
        add('gesture', 'wave');
        add('gesture', clip.restGesture);
      }
      if (clip.autoFace === 'top' && profile.views.includes('top')) add('view', 'top');
      if (clip.autoFace === 'directional') {
        const reversing = clip.pingPong || clip.timeline?.reverse || ['bounce', 'elastic'].includes(clip.easing);
        for (const index of clip.headings) {
          for (const direction of reversing ? [index, (index + 4) % 8] : [index]) {
            const view = directionalArtwork[direction];
            if (profile.views.includes(view)) add('view', view);
          }
        }
      }
    }
    let variants = [{}];
    for (const [key, options] of values) {
      variants = variants.flatMap(variant => Array.from(options.values(), value => ({...variant, [key]: value})));
    }
    for (const variant of variants) {
      let assets;
      try {
        assets = actors.getRenderAssets(id, variant);
      } catch (error) {
        motionError('motions for ' + id, error.message);
      }
      for (const asset of assets.ids) assetIds.add(asset);
      for (const selection of assets.selections) selections.set(JSON.stringify(selection), selection);
    }
    actorAssets.set(id, {assetIds, selections});
  }
  return {
    duration,
    evaluate(time) {
      time = Math.min(duration, Math.max(0, motionNumber(time, 'time')));
      return new Map(Array.from(groups, ([id, {clips, base}]) => {
        const patch = applyMotionClips(clips, time, Boolean(schedule), base.scale);
        if (Object.hasOwn(patch, 'expression')) patch.expression = copyMotionValue(patch.expression);
        return [id, patch];
      }));
    },
    getMotionProviders: () => [...motionProviders],
    getMotionTransitions: () => [...motionTransitions],
    getAssetRequirements(actorIds = actorAssets.keys()) {
      const ids = new Set(), selections = new Map();
      for (const actorId of actorIds) {
        const assets = actorAssets.get(actorId);
        if (!assets) continue;
        for (const id of assets.assetIds) ids.add(id);
        for (const [key, selection] of assets.selections) selections.set(key, selection);
      }
      return {ids: [...ids], selections: JSON.parse(JSON.stringify([...selections.values()]))};
    }
  };
}

export function validateMotionConfig(configs, options) {
  createMotionEngine(configs, options);
  return configs;
}
