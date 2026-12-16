import {compileAnimationStory} from '../core/animation-engine.js';
import {validateSynchronizationInput} from './synchronization-input.js';
import {createSynchronizationTimeMap, proposeSynchronizationScenes, synchronizationFingerprint, synchronizationNear} from './synchronization-time.js';
import {retimeSynchronizationStory, verifySynchronizationSchedule} from './synchronization-adapters.js';

export const synchronizationStrategies = ['subtitle-only', 'narration-only', 'proportional', 'scene-based', 'manual'];

function synchronizationDroppedActions(actions, selected, plan) {
  const dropped = new Set();
  function collect(items, transformed = false) {
    for (const action of items) {
      if (selected.has(action.type)) {
        dropped.add(action.id);
        if (transformed) plan.dependencyConflicts.push({code: 'cue-in-transformed-group', actionId: action.id,
          message: 'Replacing a cue inside a repeated or reversed group requires an authored edit to that group.'});
      } else if (action.actions) {
        collect(action.actions, transformed || action.loop || (action.repeat ?? 0) !== 0 ||
          (action.direction ?? 'forward') !== 'forward');
        if (action.actions.every(child => dropped.has(child.id))) dropped.add(action.id);
      }
    }
  }
  function check(items) {
    for (const action of items) {
      if (dropped.has(action.id)) continue;
      for (const id of action.dependsOn ?? []) {
        if (dropped.has(id)) plan.dependencyConflicts.push({code: 'cue-dependency', actionId: action.id, dependencyId: id,
          message: 'A remaining action depends on a replaced cue or cue-only group. Revise that dependency in the draft.'});
      }
      if (action.actions) check(action.actions);
    }
  }
  collect(actions);
  check(actions);
  return dropped;
}

function synchronizationCueList(story, schedule, key, actionType) {
  return story[key] ?? schedule.filter(action => action.type === actionType)
    .map(action => [action.start, action.end, action.params.text]);
}

export function planStorySynchronization(story, audio, options = {}, compile = compileAnimationStory) {
  const {strategy = 'proportional', replaceNarration = false, replaceSubtitles = false, allowPartialNarration = false} = options;
  const plan = {
    schemaVersion: 1, status: 'invalid', strategy,
    sourceFingerprint: null, originalDurationSeconds: null, targetDurationSeconds: null,
    audioDurationSeconds: null, originalScenes: [], proposedScenes: [], sceneMappings: [],
    changes: [], preserved: ['Scene and actor IDs', 'Assets, layer order and spatial properties', 'Action references and repeat counts',
      'Motion provider selection, gait cadence, direction and path geometry', 'Sound envelopes, music tempo and existing audio asset reference'],
    unresolvedSegments: [], dependencyConflicts: [], motionWarnings: [], interactionWarnings: [], warnings: [], errors: []
  };
  const failed = (code, message) => {
    plan.errors.push({code, message});
    return {plan, story: null};
  };
  if (!synchronizationStrategies.includes(strategy) ||
      [replaceNarration, replaceSubtitles, allowPartialNarration].some(value => typeof value !== 'boolean')) {
    return failed('strategy', 'Select a supported synchronization strategy and valid cue replacement settings.');
  }

  let compiled, original, proposed;
  try {
    if (story?.template !== 'scene-engine') throw Error('Synchronization requires a Scene Engine story.');
    compiled = compile(story);
    original = (compiled.timeline?.scenes ?? story.scenes).map(({id, start, end}) => ({id, start, end}));
    plan.originalDurationSeconds = compiled.scene.duration;
    plan.originalScenes = original;
    plan.sourceFingerprint = synchronizationFingerprint(story);
    validateSynchronizationInput(story, audio, original, compiled.scene.duration, plan);
    plan.audioDurationSeconds = audio.audioDurationSeconds;
    if (audio.audioFingerprint) plan.audioFingerprint = audio.audioFingerprint;
    plan.unresolvedSegments = structuredClone(audio.unresolvedSegments);
    plan.warnings.push(...audio.warnings.map(warning => ({...warning})));
  } catch (error) {
    return failed('invalid-input', error.message);
  }

  try {
    proposed = proposeSynchronizationScenes(original, audio, {...options, strategy}, plan);
  } catch (error) {
    return failed('scene-constraints', error.message);
  }
  plan.targetDurationSeconds = proposed.at(-1).end;
  plan.proposedScenes = proposed.map((scene, index) => ({...scene,
    scale: (scene.end - scene.start) / (original[index].end - original[index].start)
  }));
  const target = plan.targetDurationSeconds;
  if (!synchronizationNear(target, audio.audioDurationSeconds)) {
    plan.warnings.push({code: 'audio-duration-difference', message: 'Audio and proposed animation durations differ.'});
  }
  const narration = strategy === 'narration-only' || (strategy !== 'subtitle-only' && replaceNarration);
  const subtitles = strategy === 'subtitle-only' || (strategy !== 'narration-only' && replaceSubtitles);
  const schedule = compiled.timeline?.getSchedule() ?? [];
  const selected = new Set([...(narration ? ['narration'] : []), ...(subtitles ? ['subtitle'] : [])]);
  for (const type of selected) {
    const key = type === 'subtitle' ? 'subtitles' : 'narration';
    if (!audio[key].length) return failed('no-approved-' + type, 'No approved ' + key + ' cues are available.');
    const outside = audio[key].findIndex(cue => cue[1] > target);
    if (outside !== -1) return failed('cue-outside-animation', key + ' cue ' + (outside + 1) + ' extends beyond the proposed animation.');
    const previous = synchronizationCueList(story, schedule, key, type);
    if (audio.approvals.some(approval => approval.track === type && !approval.approved) || audio[key].length < previous.length) {
      plan.warnings.push({code: 'partial-' + type, message: 'Only reviewed ' + key + ' cues will be included. Review the missing or combined cues.'});
      if (type === 'narration' && previous.length && !allowPartialNarration) {
        return failed('partial-narration', 'Replacing existing narration with a partial set requires explicit confirmation.');
      }
    }
    audio[key].forEach(([start, end], index) => {
      if (proposed.some(scene => scene.end > start && scene.end < end)) {
        plan.warnings.push({code: 'cue-crosses-scene', message: key + ' cue ' + (index + 1) + ' crosses a proposed scene boundary.'});
      }
    });
  }
  if ((narration || proposed.some((scene, i) => scene.end !== original[i].end)) && story.narrationAudio) {
    plan.warnings.push({code: 'existing-audio-reference', message: 'The existing story WAV reference is preserved. Verify that it matches reviewed voice-over before export.'});
  }
  if (plan.unresolvedSegments.length) plan.warnings.push({code: 'unresolved-cues',
    message: plan.unresolvedSegments.length + ' unresolved cue candidates remain in the review report.'});

  const dropped = synchronizationDroppedActions(story.timeline?.actions ?? [], selected, plan);
  if (plan.dependencyConflicts.length) return failed('dependency-conflict', 'Existing dependencies prevent replacing the selected cues.');
  const next = structuredClone(story);
  const clock = createSynchronizationTimeMap(original, proposed);
  try {
    retimeSynchronizationStory(next, original, proposed, clock, compiled, dropped, plan);
    if (plan.dependencyConflicts.length) return failed('dependency-conflict', 'The proposed time map cannot preserve all coordinated actions.');
    const mapCues = cues => cues.map(([start, end, text]) => [clock.map(start), clock.map(end), text]);
    function writeCues(key, cues) {
      if (JSON.stringify(next[key]) === JSON.stringify(cues)) return;
      plan.changes.push({path: key, before: next[key] ?? null, after: cues});
      next[key] = cues;
    }
    for (const [key, replace] of [['narration', narration], ['subtitles', subtitles]]) {
      if (replace) writeCues(key, structuredClone(audio[key]));
      else if (next[key] !== undefined) writeCues(key, mapCues(next[key]));
    }
    if (narration && !subtitles && story.subtitles === undefined && !schedule.some(entry => entry.type === 'subtitle')) {
      const captions = synchronizationCueList(story, schedule, 'narration', 'narration');
      writeCues('subtitles', mapCues(captions));
      plan.warnings.push({code: 'caption-fallback-preserved', message: 'Original implicit captions were saved as a separate subtitle track.'});
    }
    const result = compile(next);
    const scenes = result.timeline?.scenes ?? next.scenes;
    if (!synchronizationNear(result.scene.duration, target) ||
        scenes.length !== proposed.length || scenes.some((scene, i) => scene.id !== proposed[i].id ||
          !synchronizationNear(scene.start, proposed[i].start) || !synchronizationNear(scene.end, proposed[i].end))) {
      throw Error('Compiled scene boundaries differ from the proposed synchronization plan.');
    }
    verifySynchronizationSchedule(compiled.timeline, result.timeline, clock, dropped, plan);
    const providers = source => source.timeline?.getMotionProviders() ?? source.motion?.getMotionProviders() ?? [];
    const selectedProviders = entries => entries.map(({id, actionId, actor, type, requestedProvider, resolvedProvider, engineVersion}) =>
      [actionId ?? id, actor, type, requestedProvider, resolvedProvider, engineVersion])
      .sort((a, b) => a[0].localeCompare(b[0]));
    if (JSON.stringify(selectedProviders(providers(compiled))) !== JSON.stringify(selectedProviders(providers(result)))) {
      throw Error('The synchronized story changes motion provider resolution.');
    }
    if (plan.dependencyConflicts.length) return failed('dependency-conflict', 'The compiled schedule differs from the mapped choreography.');
    plan.targetFingerprint = synchronizationFingerprint(next);
    plan.status = 'valid';
    return {plan, story: next};
  } catch (error) {
    return failed('compilation', error.message);
  }
}
