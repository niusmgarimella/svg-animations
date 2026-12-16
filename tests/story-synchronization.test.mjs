import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {loadAssetRegistry} from '../engine/asset-registry.mjs';
import {compileAnimationStory} from '../engine/core/animation-engine.js';
import {planStorySynchronization} from '../engine/audio/story-synchronization-engine.js';
import {synchronizationFingerprint} from '../engine/audio/synchronization-time.js';
import {createStudioHistory} from '../scripts/showcase/studio-model.js';
import {createAudioTimelineState} from '../scripts/showcase/audio-timeline-model.js';

const registry = loadAssetRegistry();
const compile = story => compileAnimationStory(story, {registry});
const color = {type: 'solid', color: '#223344'};
const storyFixture = () => ({
  template: 'scene-engine', title: 'Narration test', resolution: {width: 320, height: 180},
  actors: [{id: 'walker', rig: {renderer: 'rounded', appearancePreset: 'woman'}, view: 'right'}],
  scenes: [{id: 'first', start: 0, end: 4, background: color, layers: []},
    {id: 'second', start: 4, end: 8, background: color, layers: [], transition: {type: 'crossfade', duration: .3},
      camera: {keyframes: [{at: 0, zoom: 1}, {at: 2, x: 40, zoom: 1.2}]}}],
  camera: {keyframes: [{at: 1, x: 25}, {at: 6, rotation: .1}]},
  narration: [[.1, 1, 'Original cue']],
  timeline: {duration: 8, actions: [
    {id: 'walk', type: 'walk', actor: 'walker', start: .5, duration: 1, params: {to: [100, 100], rig: {speed: 1}}},
    {id: 'pose-cut', type: 'camera', start: 4, duration: 0, params: {mode: 'cut', zoom: 1.15}},
    {id: 'pan', type: 'camera', start: 5, duration: 1, params: {mode: 'pan', to: [140, 80]}}
  ]}
});

function audioFixture(story, {duration = 10, narration = [], subtitles = [], extra = {}} = {}) {
  const compiled = compile(story);
  return {
    schemaVersion: 1, storyTitle: story.title, storyFingerprint: synchronizationFingerprint(story),
    audioDurationSeconds: duration, animationDurationSeconds: compiled.scene.duration, audioReference: {filename: 'voice.wav'},
    sceneBoundaries: (compiled.timeline?.scenes ?? story.scenes).map(({id, start, end}) => ({id, start, end})),
    narration, subtitles, approvals: [['narration', narration], ['subtitle', subtitles]].flatMap(([track, cues]) =>
      cues.map((cue, index) => ({id: track + '-' + index, track, approved: true, cue: [...cue]}))),
    manualCorrections: [], unresolvedSegments: [], warnings: [], ...extra
  };
}

const plan = (story, audio, options) => planStorySynchronization(story, audio, options, compile);
const valid = result => { assert.equal(result.plan.status, 'valid', JSON.stringify(result.plan)); return result.story; };

test('subtitle-only applies approved Telugu and English cues with the original schedule and story', () => {
  const story = storyFixture();
  const before = structuredClone(story);
  const subtitles = [[.13, 1.25, 'నమస్కారం.'], [2, 3, 'Hello.']];
  const result = plan(story, audioFixture(story, {subtitles}), {strategy: 'subtitle-only'});
  const out = valid(result);
  assert.deepEqual(out.subtitles, subtitles);
  assert.deepEqual(out.timeline, story.timeline);
  assert.deepEqual(out.narration, story.narration);
  assert.deepEqual(story, before);
  assert.equal(result.plan.targetDurationSeconds, 8);
  const over = plan(story, audioFixture(story, {subtitles: [[8, 9, 'Too late']]}), {strategy: 'subtitle-only'});
  assert.equal(over.plan.errors[0].code, 'cue-outside-animation');
});

test('narration-only preserves the old caption fallback and blocks partial replacement without opt-in', () => {
  const story = storyFixture();
  const narration = [[.2, 1.4, 'Reviewed narration.']];
  const audio = audioFixture(story, {narration});
  audio.approvals.push({id: 'pending', track: 'narration', approved: false});
  audio.unresolvedSegments.push({id: 'pending', track: 'narration', approved: false, text: 'unreviewed'});
  const blocked = plan(story, audio, {strategy: 'narration-only'});
  assert.equal(blocked.plan.errors[0].code, 'partial-narration');
  const result = plan(story, audio, {strategy: 'narration-only', allowPartialNarration: true});
  const out = valid(result);
  assert.deepEqual(out.narration, narration);
  assert.deepEqual(out.subtitles, story.narration);
  assert.deepEqual(out.timeline, story.timeline);
  assert.match(JSON.stringify(result.plan.warnings), /partial-narration/);
  assert.equal(plan(story, audioFixture(story), {strategy: 'narration-only'}).plan.errors[0].code, 'no-approved-narration');
});

test('proportional retiming adjusts absolute and scene-local camera keys and preserves spatial settings and cadence', () => {
  const story = storyFixture();
  const result = plan(story, audioFixture(story, {duration: 12, subtitles: [[.3, .8, 'Timing remains approved.']]}),
    {strategy: 'proportional', replaceSubtitles: true});
  const out = valid(result);
  assert.deepEqual(result.plan.proposedScenes.map(({start, end, scale}) => [start, end, scale]), [[0, 6, 1.5], [6, 12, 1.5]]);
  assert.deepEqual(out.camera.keyframes, [{at: 1.5, x: 25}, {at: 9, rotation: .1}]);
  assert.deepEqual(out.scenes[1].camera.keyframes, [{at: 0, zoom: 1}, {at: 3, x: 40, zoom: 1.2}]);
  assert.equal(out.scenes[1].transition.duration, .45);
  assert.equal(out.timeline.actions[0].duration, 1.5);
  assert.equal(out.timeline.actions[0].params.rig.speed, 1);
  assert.deepEqual(out.timeline.actions[0].params.to, [100, 100]);
  assert.deepEqual(out.timeline.actions[1].params, story.timeline.actions[1].params);
  assert.deepEqual(out.subtitles, [[.3, .8, 'Timing remains approved.']]);
  assert.ok(result.plan.motionWarnings.some(warning => warning.actionId === 'walk'));
});

test('scene-based mapping preserves scene order, approved cue envelopes, and scenes without narration', () => {
  const story = storyFixture();
  const audio = audioFixture(story, {narration: [[.1, 2.8, 'Opening'], [4.2, 7, 'Closing']]});
  const result = plan(story, audio, {strategy: 'scene-based', sceneMappings: [{sceneId: 'second', cueIndices: [1]}]});
  const out = valid(result);
  assert.equal(out.scenes[0].end, 4.2);
  assert.equal(out.scenes[1].end, 10);
  assert.ok(result.plan.warnings.some(warning => warning.code === 'unmapped-narration'));
  const reversed = plan(story, audio, {strategy: 'scene-based', sceneMappings: [
    {sceneId: 'first', cueIndices: [1]}, {sceneId: 'second', cueIndices: [0]}
  ]});
  assert.equal(reversed.plan.status, 'invalid');
  const locked = plan(story, audio, {strategy: 'scene-based', lockedScenes: ['first'],
    sceneMappings: [{sceneId: 'second', cueIndices: [1]}]});
  assert.equal(valid(locked).scenes[0].end, 4);
});

test('manual boundaries respect locks and reject incompatible camera and scene constraints', () => {
  const story = storyFixture();
  const audio = audioFixture(story);
  const result = plan(story, audio, {strategy: 'manual', lockedScenes: ['first'],
    boundaries: [{id: 'first', end: 4}, {id: 'second', start: 4, end: 11}]});
  assert.equal(valid(result).timeline.duration, 11);
  assert.equal(result.plan.targetDurationSeconds, 11);
  const impossible = plan(story, audio, {strategy: 'manual', lockedScenes: ['first'],
    boundaries: [{id: 'first', end: 4.5}, {id: 'second', end: 11}]});
  assert.match(impossible.plan.errors[0].message, /locked scene/);
  const gapped = plan(story, audio, {strategy: 'manual',
    boundaries: [{id: 'first', end: 4}, {id: 'second', start: 4.5, end: 11}]});
  assert.equal(gapped.plan.status, 'invalid');
});

test('keeps resolved sequence and dependency times when removing a nested cue, and blocks its dependents', () => {
  const story = storyFixture();
  delete story.narration;
  story.timeline.actions.push({id: 'sequence', type: 'sequence', start: 1, actions: [
    {id: 'old-voice', type: 'narration', duration: .5, params: {text: 'Old'}},
    {id: 'after-voice', type: 'text', duration: .5, delay: .25, params: {text: 'Retain', x: 12, y: 12}}
  ]});
  const audio = audioFixture(story, {narration: [[.1, 1.3, 'New']]});
  const result = plan(story, audio, {strategy: 'narration-only'});
  const out = valid(result);
  const schedule = compile(out).timeline.getSchedule();
  assert.equal(schedule.find(action => action.id === 'after-voice').start, 1.75);
  assert.equal(schedule.find(action => action.id === 'sequence').duration, 1.25);
  assert.equal(schedule.some(action => action.id === 'old-voice'), false);
  story.timeline.actions.at(-1).actions[1].dependsOn = ['old-voice'];
  const bad = plan(story, audioFixture(story, {narration: audio.narration}), {strategy: 'narration-only'});
  assert.equal(bad.plan.dependencyConflicts[0].code, 'cue-dependency');
});

test('piecewise plans keep equal repeated instances or explicitly reject unequal scale across repeats', () => {
  const story = storyFixture();
  story.timeline.actions.push({id: 'repeated', type: 'parallel', start: 2, repeat: 1, direction: 'ping-pong',
    actions: [{id: 'label', type: 'text', duration: 1, params: {text: 'Repeated', x: 12, y: 12}}]});
  const audio = audioFixture(story);
  const supported = plan(story, audio, {strategy: 'manual', boundaries: [{id: 'first', end: 5}, {id: 'second', end: 12}]});
  const result = valid(supported);
  assert.deepEqual(compile(result).timeline.getSchedule().filter(action => action.id === 'label')
    .map(action => [action.start, action.end, action.direction]), [[2.5, 3.75, 'forward'], [3.75, 5, 'reverse']]);
  story.timeline.actions.at(-1).start = 3;
  const ambiguous = plan(story, audioFixture(story), {strategy: 'manual', boundaries: [{id: 'first', end: 5}, {id: 'second', end: 12}]});
  assert.equal(ambiguous.plan.dependencyConflicts[0].code, 'repeated-action-crosses-scale');
});

test('validates timeline export provenance and rejects altered or unapproved cues', () => {
  const story = storyFixture();
  const audio = audioFixture(story, {subtitles: [[0, 1, 'Approved']]});
  const moved = structuredClone(story);
  moved.actors[0].view = 'left';
  assert.match(plan(moved, audio).plan.errors[0].message, /fingerprint/);
  const older = structuredClone(audio);
  delete older.storyFingerprint;
  delete older.approvals[0].cue;
  assert.ok(plan(story, older).plan.warnings.some(warning => warning.code === 'legacy-story-identity'));
  const altered = structuredClone(audio);
  altered.subtitles[0][2] = 'Not reviewed';
  assert.match(plan(story, altered).plan.errors[0].message, /approval records/);
  altered.approvals[0].approved = false;
  assert.match(plan(story, altered).plan.errors[0].message, /approval count/);
});

test('production demos retain providers, transitions, vehicle geometry, and interaction dependencies', () => {
  for (const id of ['studio-motion-integration-demo', 'timeline-engine-demo', 'camera-engine-demo', 'motion-transition-demo',
    'jump-motion-demo', 'interaction-engine-demo', 'dont-block-junction', 'playing-with-kids-in-park']) {
    const story = JSON.parse(fs.readFileSync('stories/' + id + '.json', 'utf8'));
    const before = structuredClone(story);
    const compiled = compile(story);
    const result = plan(story, audioFixture(story, {duration: compiled.scene.duration * 1.2}));
    const out = valid(result);
    const synchronized = compile(out);
    assert.deepEqual(story, before);
    const providers = source => (source.timeline ?? source.motion)?.getMotionProviders() ?? [];
    assert.deepEqual(providers(synchronized).map(item => [item.actionId ?? item.id, item.requestedProvider, item.resolvedProvider]),
      providers(compiled).map(item => [item.actionId ?? item.id, item.requestedProvider, item.resolvedProvider]));
    if (id === 'interaction-engine-demo') {
      assert.ok(result.plan.interactionWarnings.length);
      const schedule = source => source.timeline.getSchedule().filter(action => action.type === 'interaction');
      assert.deepEqual(schedule(compiled).map(entry => entry.id), schedule(synchronized).map(entry => entry.id));
    }
    if (id === 'camera-engine-demo') {
      const entries = source => source.timeline.getSchedule().filter(action => action.type === 'drive');
      assert.deepEqual(entries(compiled).map(entry => entry.params.to), entries(synchronized).map(entry => entry.params.to));
    }
  }
});

test('current Audio Timeline export compiles and applying it is a single Studio history entry', () => {
  const story = storyFixture();
  const state = createAudioTimelineState();
  state.setAudio({filename: 'voice.wav', size: 100, durationSeconds: 10});
  const id = state.addCue('subtitle');
  state.edit(id, {start: .1, end: 1.1, text: 'నమస్కారం.'});
  state.approve(id);
  const audio = state.export({storyTitle: story.title, animationDuration: 8, sceneBoundaries: story.scenes.map(({id, start, end}) =>
    ({id, start, end})), storyFingerprint: synchronizationFingerprint(story)});
  const result = valid(plan(story, audio, {strategy: 'subtitle-only'}));
  const history = createStudioHistory(story);
  const original = history.story;
  history.replace(result);
  assert.deepEqual(history.story.subtitles, [[.1, 1.1, 'నమస్కారం.']]);
  history.undo();
  assert.deepEqual(history.story, original);
  history.redo();
  assert.deepEqual(history.story, result);
});

test('CLI defaults to plan output and writes new synchronized JSON only on explicit request', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'story-sync-test-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const story = storyFixture(), source = path.join(directory, 'story.json'), report = path.join(directory, 'audio.json');
  fs.writeFileSync(source, JSON.stringify(story));
  fs.writeFileSync(report, JSON.stringify(audioFixture(story, {subtitles: [[0, 1, 'Approved']]})));
  const run = (...extra) => spawnSync(process.execPath, ['synchronize-story.mjs', source, report, '--strategy', 'subtitle-only', ...extra], {encoding: 'utf8'});
  const preview = run();
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(JSON.parse(preview.stdout).status, 'valid');
  assert.equal(fs.readdirSync(directory).length, 2);
  const output = path.join(directory, 'new.json');
  assert.equal(run('--output', output).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(output)).subtitles, [[0, 1, 'Approved']]);
  assert.equal(run('--output', source).status, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(source)), story);
});
