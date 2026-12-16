import {isMotionType} from '../core/motion-engine.js';
import {synchronizationNear, synchronizationSeconds} from './synchronization-time.js';

const synchronizationGroup = action => action.type === 'sequence' || action.type === 'parallel';
const synchronizationMotionWarnings = new Set(['walk', 'run', 'sprint', 'backward', 'jump', 'drive', 'accelerate', 'brake', 'decelerate', 'stop']);

export function retimeSynchronizationStory(story, original, proposed, clock, compiled, dropped, plan) {
  const changed = (owner, key, value, path) => {
    if (owner[key] === value) return;
    plan.changes.push({path, before: owner[key] ?? null, after: value});
    owner[key] = value;
  };
  const factor = (owner, key, scale, path) => {
    if (owner?.[key] !== undefined && !synchronizationNear(scale, 1)) {
      changed(owner, key, synchronizationSeconds(owner[key] * scale), path + '.' + key);
    }
  };
  const temporalChange = original.some((scene, i) => scene.start !== proposed[i].start || scene.end !== proposed[i].end);
  const total = proposed.at(-1).end;
  if (temporalChange && story.profile) throw Error('This rendering profile has embedded choreography timings. Use a cue-only strategy.');
  const byScene = new Map(proposed.map((scene, i) => [scene.id, {next: scene, previous: original[i]}]));
  const transitionList = compiled.timeline?.getMotionTransitions() ?? compiled.motion?.getMotionTransitions() ?? [];
  const transitions = new Map(transitionList.map(item => [item.targetId, item]));
  const motionWarned = new Set();
  const interactionWarned = new Set();

  function motionWarning(type, id, scale) {
    if (synchronizationNear(scale, 1) || !synchronizationMotionWarnings.has(type) || motionWarned.has(id)) return;
    motionWarned.add(id);
    const unusual = scale < .8 || scale > 1.25;
    plan.motionWarnings.push({
      code: unusual ? 'large-motion-speed-change' : type === 'jump' ? 'jump-timing-review' : 'movement-review', actionId: id,
      message: type === 'jump' ? 'Review flight, takeoff and landing after changing jump duration.' :
        ['walk', 'run', 'sprint', 'backward'].includes(type) ?
          'Travel duration changes while gait cadence stays authored. Check speed and foot sliding.' :
          'Travel duration changes while geometry stays authored. Check speed and acceleration.'
    });
  }

  function parameters(type, params, start, oldDuration, nextDuration, path, id, spanClock, allowKeyframeWarp) {
    if (!oldDuration) return;
    const scale = nextDuration / oldDuration;
    if (isMotionType(type)) {
      motionWarning(type, id, scale);
      const incoming = transitions.get(id);
      const originalTransition = params?.transition;
      if (incoming && !synchronizationNear(scale, 1)) {
        const transitionDuration = synchronizationSeconds(incoming.duration * scale);
        if (typeof originalTransition === 'object') factor(originalTransition, 'duration', scale, path + '.transition');
        if (originalTransition === true || originalTransition?.duration === undefined) {
          changed(params, 'transition', {...(typeof originalTransition === 'object' ? originalTransition : {}), duration: transitionDuration}, path + '.transition');
        }
      }
      if (type === 'jump') factor(params?.landing, 'duration', scale, path + '.landing');
      if (allowKeyframeWarp && spanClock === null && params?.keyframes?.length) {
        for (const [i, key] of params.keyframes.entries()) {
          const at = (clock.map(start + key.at * oldDuration) - clock.map(start)) / nextDuration;
          changed(key, 'at', key.at === 0 || key.at === 1 ? key.at : synchronizationSeconds(at), path + '.keyframes[' + i + '].at');
        }
      }
    } else if (type === 'camera') {
      for (const key of ['blend', 'smoothing']) factor(params, key, scale, path);
    } else if (type === 'interaction') {
      if (spanClock === null) {
        plan.dependencyConflicts.push({code: 'interaction-crosses-scale', actionId: id,
          message: 'An interaction spans different scene scales. Use a common scale across the coordinated interval.'});
        return;
      }
      const phases = params.phases;
      if (phases && !synchronizationNear(scale, 1)) {
        const keys = Object.keys(phases);
        const before = keys.reduce((sum, key) => sum + phases[key], 0);
        for (const key of keys) factor(phases, key, scale, path + '.phases');
        if (keys.length && synchronizationNear(before, oldDuration)) {
          const tail = keys.at(-1);
          changed(phases, tail, synchronizationSeconds(nextDuration - keys.slice(0, -1)
            .reduce((sum, key) => sum + phases[key], 0)), path + '.phases.' + tail);
        }
      }
      factor(params, 'cancelAt', scale, path);
      if (temporalChange && !interactionWarned.has(id)) {
        interactionWarned.add(id);
        plan.interactionWarnings.push({code: 'interaction-review', actionId: id,
          message: 'Dependencies and contact phase proportions are preserved. Inspect actor contact and ownership in preview.'});
      }
    }
  }

  if (temporalChange) {
    story.scenes.forEach((scene, i) => {
      const {next, previous} = byScene.get(scene.id);
      const path = 'scenes[' + i + ']';
      if (Object.hasOwn(scene, 'start')) changed(scene, 'start', next.start, path + '.start');
      if (Object.hasOwn(scene, 'end')) changed(scene, 'end', next.end, path + '.end');
      if (scene.transition?.duration !== undefined) {
        changed(scene.transition, 'duration', synchronizationSeconds(clock.map(previous.start + scene.transition.duration) -
          next.start), path + '.transition.duration');
      }
      scene.camera?.keyframes?.forEach((key, j) => {
        changed(key, 'at', synchronizationSeconds(clock.map(previous.start + key.at) - next.start),
          path + '.camera.keyframes[' + j + '].at');
      });
    });
    story.camera?.keyframes?.forEach((key, i) => changed(key, 'at', clock.map(key.at), 'camera.keyframes[' + i + '].at'));
    if (story.timeline) changed(story.timeline, 'duration', total, 'timeline.duration');
    story.motions?.forEach((motion, index) => {
      const {start, duration, id, type} = motion;
      const path = 'motions[' + index + ']';
      const repeats = motion.repeat === 'infinite' || motion.loop ? Infinity : (motion.repeat ?? 0) + 1;
      const span = clock.uniformOver(start, Math.min(original.at(-1).end, start + duration * repeats));
      if (repeats > 1 && span === null) {
        plan.dependencyConflicts.push({code: 'motion-repeat-crosses-scale', actionId: id,
          message: 'A repeated motion spans unequal scales and cannot keep identical cycles.'});
        return;
      }
      const nextDuration = synchronizationSeconds(clock.map(start + duration) - clock.map(start));
      parameters(type, motion, start, duration, nextDuration, path, id, span, true);
      changed(motion, 'start', clock.map(start), path + '.start');
      changed(motion, 'duration', nextDuration, path + '.duration');
    });
  }

  if (!story.timeline || !temporalChange && !dropped.size) return;
  const schedule = compiled.timeline.getSchedule();
  const scheduled = new Map();
  for (const entry of schedule) {
    const entries = scheduled.get(entry.id) ?? [];
    entries.push(entry);
    scheduled.set(entry.id, entries);
  }

  function visit(actions, parentStart, parentPath, scopedScale) {
    return actions.flatMap((action, index) => {
      const path = parentPath + '[' + index + ']';
      if (dropped.has(action.id)) {
        plan.changes.push({path, before: action.id, after: null});
        return [];
      }
      const entries = scheduled.get(action.id);
      const first = entries?.[0];
      const transformed = action.repeat === 'infinite' || action.loop || action.repeat > 0 ||
        action.direction === 'reverse' || action.direction === 'ping-pong';
      if (scopedScale !== null) {
        for (const key of ['start', 'duration', 'delay']) factor(action, key, scopedScale, path);
        if (first && !synchronizationGroup(action) && action.params) {
          parameters(action.type, action.params, first.start, first.duration, synchronizationSeconds(first.duration * scopedScale),
            path + '.params', action.id, scopedScale, false);
        } else if (first && isMotionType(action.type)) motionWarning(action.type, action.id, scopedScale);
        if (action.actions) action.actions = visit(action.actions, first?.start ?? parentStart, path + '.actions', scopedScale);
        return [action];
      }
      if (!first) throw Error('Cannot retime an action without a visible schedule instance: ' + action.id);
      const spanEnd = entries.at(-1).naturalEnd;
      const slope = clock.uniformOver(first.start, Math.min(spanEnd, original.at(-1).end));
      const oldDelay = action.delay ?? 0;
      const beforeDelay = first.start - oldDelay;
      const mappedStart = clock.map(first.start);
      const start = synchronizationSeconds(Math.max(0, clock.map(beforeDelay) - clock.map(parentStart)));
      const delay = synchronizationSeconds(Math.max(0, mappedStart - clock.map(beforeDelay)));
      if (action.delay !== undefined) changed(action, 'delay', delay, path + '.delay');
      changed(action, 'start', start, path + '.start');
      if (transformed && slope === null) {
        plan.dependencyConflicts.push({code: 'repeated-action-crosses-scale', actionId: action.id,
          message: 'A repeated or reversed action spans unequal scene scales. Its authored instances cannot share one duration.'});
        return [action];
      }
      const nextDuration = synchronizationSeconds(clock.map(first.naturalEnd) - mappedStart);
      if (action.duration !== undefined || synchronizationGroup(action) && dropped.size) changed(action, 'duration', nextDuration, path + '.duration');
      if (action.params) parameters(action.type, action.params, first.start, first.duration, nextDuration,
        path + '.params', action.id, slope, !transformed);
      else if (isMotionType(action.type)) motionWarning(action.type, action.id, nextDuration / first.duration);
      if (action.actions) action.actions = visit(action.actions, first.start, path + '.actions', transformed ? slope : null);
      return [action];
    });
  }
  story.timeline.actions = visit(story.timeline.actions, 0, 'timeline.actions', dropped.size ? null : clock.scale);
}

export function verifySynchronizationSchedule(previous, next, mapping, dropped, plan) {
  const want = previous?.getSchedule().filter(entry => !dropped.has(entry.id)) ?? [];
  const found = next?.getSchedule() ?? [];
  const groups = entries => {
    const map = new Map();
    for (const entry of entries) {
      const list = map.get(entry.id) ?? [];
      list.push(entry);
      map.set(entry.id, list);
    }
    return map;
  };
  const actual = groups(found);
  for (const [id, series] of groups(want)) {
    const candidate = actual.get(id);
    if (!candidate || candidate.length !== series.length || series.some((entry, index) =>
      entry.direction !== candidate[index].direction || entry.cycle !== candidate[index].cycle ||
      !synchronizationNear(mapping.map(entry.start), candidate[index].start) ||
      !synchronizationNear(mapping.map(entry.end), candidate[index].end))) {
      plan.dependencyConflicts.push({code: 'changed-resolved-schedule', actionId: id,
        message: 'Compiled action instances do not preserve the proposed mapped times or playback order.'});
    }
  }
}
