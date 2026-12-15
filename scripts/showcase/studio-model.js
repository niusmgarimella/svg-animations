import {isCharacterTuningOption} from '../../engine/characters/character-poses.js';
import {independentMotionRegistry} from '../../engine/motions/motion-registry.js';

export const studioStorageKey = 'animation-studio-story-v1';

export function createStudioHistory(story, limit = 50) {
  let current = structuredClone(story);
  const past = [], future = [];
  return {
    get story() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    change(edit) {
      const next = structuredClone(current);
      edit(next);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      past.push(current);
      if (past.length > limit) past.shift();
      current = next;
      future.length = 0;
    },
    replace(next) {
      this.change(story => {
        for (const key of Object.keys(story)) delete story[key];
        Object.assign(story, structuredClone(next));
      });
    },
    undo() { if (past.length) { future.push(current); current = past.pop(); } },
    redo() { if (future.length) { past.push(current); current = future.pop(); } }
  };
}

export function studioWalkActions(actions = [], parent = null) {
  return actions.flatMap(action => [{action, parent}, ...studioWalkActions(action.actions, action)]);
}

export function studioId(prefix, used) {
  let n = 1;
  const ids = new Set(used);
  while (ids.has(prefix + '-' + n)) n++;
  return prefix + '-' + n;
}

export function studioDuration(story) {
  return story.timeline?.duration ?? story.scenes.at(-1).end;
}

export function studioSetDuration(story, duration) {
  if (story.timeline) story.timeline.duration = duration;
  if (story.scenes.at(-1).end !== undefined) story.scenes.at(-1).end = duration;
}

export function studioFitDuration(story, validate) {
  if (!story.timeline) return;
  try {
    validate(story);
  } catch (error) {
    const required = error.requiredDuration;
    if (!Number.isFinite(required) || required <= story.timeline.duration) return;
    const hundredths = Math.ceil(Number((required * 100).toPrecision(15))) / 100;
    const duration = Number.isFinite(hundredths) ? Math.max(required, hundredths) : required;
    studioSetDuration(story, duration);
    return duration;
  }
}

export function studioTimeline(story) {
  if (story.motions?.length || story.profile) throw Error('This project uses a legacy motion list or rendering profile. Its original choreography is preserved.');
  if (!story.timeline) {
    const duration = studioDuration(story);
    story.timeline = {duration, actions: []};
    delete story.motions;
  }
  return story.timeline;
}

export function studioDuplicateAction(story, id) {
  const {action, parent} = studioWalkActions(story.timeline.actions).find(entry => entry.action.id === id);
  const copy = structuredClone(action);
  const ids = studioWalkActions(story.timeline.actions).map(entry => entry.action.id);
  const replacements = new Map();
  const entries = studioWalkActions([copy]);
  for (const entry of entries) {
    const next = studioId(entry.action.type, ids);
    replacements.set(entry.action.id, next);
    ids.push(next);
    entry.action.id = next;
  }
  for (const entry of entries) {
    if (entry.action.dependsOn) entry.action.dependsOn = entry.action.dependsOn.map(dep => replacements.get(dep) ?? dep);
    if (entry.action.params?.interrupts) {
      entry.action.params.interrupts = entry.action.params.interrupts.map(dep => replacements.get(dep) ?? dep);
    }
  }
  (parent?.actions ?? story.timeline.actions).push(copy);
  return copy.id;
}

export function studioRemoveActions(story, predicate) {
  if (!story.timeline) return;
  const removed = new Set();
  function filter(actions) {
    return actions.filter(action => {
      if (predicate(action)) {
        for (const item of studioWalkActions([action])) removed.add(item.action.id);
        return false;
      }
      if (action.actions) {
        action.actions = filter(action.actions);
        if (!action.actions.length) {
          removed.add(action.id);
          return false;
        }
      }
      return true;
    });
  }
  story.timeline.actions = filter(story.timeline.actions);
  for (const {action} of studioWalkActions(story.timeline.actions)) {
    if (action.dependsOn) action.dependsOn = action.dependsOn.filter(id => !removed.has(id));
    if (action.params?.interrupts) action.params.interrupts = action.params.interrupts.filter(id => !removed.has(id));
  }
}

export function studioAddScene(story) {
  const id = studioId('scene', story.scenes.map(scene => scene.id));
  const start = studioDuration(story);
  const scene = {id, background: {type: 'solid', color: '#DDE9D8'}, layers: []};
  if (story.scenes.at(-1).end !== undefined) {
    Object.assign(scene, {start, end: start + 4});
  } else {
    const actions = studioTimeline(story).actions;
    const cue = studioId('scene-cut', studioWalkActions(actions).map(entry => entry.action.id));
    actions.push({id: cue, type: 'scene', start, duration: 0, params: {scene: id}});
  }
  story.scenes.push(scene);
  studioSetDuration(story, start + 4);
  return id;
}

export function studioRemoveScene(story, id) {
  if (story.scenes.length <= 1) return;
  const oldDuration = studioDuration(story);
  const position = story.scenes.findIndex(scene => scene.id === id);
  story.scenes.splice(position, 1);
  const first = story.scenes[0];
  if (first.start !== undefined) {
    first.start = 0;
    delete first.transition;
    story.scenes.forEach((scene, index) => {
      scene.end = story.scenes[index + 1]?.start ?? oldDuration;
    });
  } else {
    studioRemoveActions(story, action => action.type === 'scene' && action.params.scene === id);
    if (!position) {
      const cue = studioWalkActions(story.timeline.actions).find(({action}) =>
        action.type === 'scene' && action.params.scene === first.id)?.action;
      if (cue) {
        Object.assign(cue, {start: 0, duration: 0, params: {scene: first.id}});
        delete cue.delay;
        delete cue.dependsOn;
      }
    }
  }
}

export function studioActorPlacement(scene, actor) {
  for (const layer of scene.layers) {
    const index = layer.elements.findIndex(item => item.actor === actor);
    if (index >= 0) return {layer, index};
  }
}

export function studioPlace(scene, element, zIndex = 5, space = 'world') {
  let layer = scene.layers.find(layer => layer.zIndex === zIndex && (layer.space ?? 'world') === space);
  if (!layer) {
    layer = {zIndex, elements: [], ...(space === 'screen' && {space})};
    scene.layers.push(layer);
  }
  layer.elements.push(element);
}

export function studioParseStory(source, validate) {
  const story = JSON.parse(source);
  if (story?.template !== 'scene-engine') throw Error('Import a scene-engine story JSON file.');
  validate(story);
  return story;
}

// These helpers author standard Timeline motion parameters. The compiled
// Timeline remains responsible for selecting and running the actual provider.
export function studioCharacterMotion(option, actor, previous) {
  const backward = option === 'backward';
  const type = backward ? 'walk' : option;
  const provider = independentMotionRegistry.get(type);
  if (!provider) throw Error('Unknown character motion ' + type + '.');
  if (backward && !actor.rig) throw Error('Select an articulated character for backward walking.');
  if (!provider.cyclic) return {type, duration: provider.duration, params: {}};

  const x = previous?.x ?? actor.x ?? 0, y = previous?.y ?? actor.y ?? 0;
  const left = ['left', 'front-left', 'back-left'].includes(previous?.view ?? actor.view);
  const direction = left ? -1 : 1;
  const params = backward ? {to: [x - direction * 130, y], autoFace: false,
    initial: {view: left ? 'left' : 'right'}, rig: {provider: 'legacy', variant: 'walking-backward'}} :
    {to: [x + direction * 160, y]};
  return {type, duration: 2, params};
}

export function studioSetMotionProvider(action, provider, hasRig) {
  const params = action.params ??= {};
  const rig = {...params.rig};
  const native = independentMotionRegistry.get(action.type);
  if (provider === (rig.provider ?? 'auto')) return;
  if (provider === 'independent') {
    for (const key of Object.keys(rig)) {
      if (!native.configuration.includes(key)) delete rig[key];
    }
    delete params.rate;
    if (!native.cyclic) {
      for (const key of ['takeoffPose', 'landingPose', 'landing']) delete params[key];
      if (params.projection !== 'side') delete params.projection;
    }
  } else if (provider === 'legacy') {
    for (const key of Object.keys(rig)) {
      if (!hasRig || !isCharacterTuningOption(key)) delete rig[key];
    }
  }
  if (provider === 'auto') delete rig.provider;
  else rig.provider = provider;
  if (Object.keys(rig).length) params.rig = rig;
  else delete params.rig;
}

export function studioClearTravel(params) {
  for (const key of ['to', 'displacement', 'path']) delete params[key];
  const states = [params.final, ...(params.keyframes ?? []).map(frame => frame.state)];
  for (const state of states) {
    if (!state) continue;
    delete state.x;
    delete state.y;
  }
  if (params.keyframes) params.keyframes = params.keyframes.filter(frame => Object.keys(frame.state).length);
}

export function studioSetJumpMode(action, mode, origin) {
  const params = action.params ??= {};
  if (mode === 'vertical') {
    if (params.path) params.from ??= params.path.from ?? params.path.points?.[0] ?? origin;
    studioClearTravel(params);
  }
  (params.rig ??= {}).mode = mode;
}
