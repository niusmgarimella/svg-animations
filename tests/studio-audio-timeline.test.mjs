import assert from 'node:assert/strict';
import {test} from 'node:test';
import {audioTimelineCueIssues, audioTimelineReportWarnings, createAudioTimelineState, parseAudioTimelineReport} from '../scripts/showcase/audio-timeline-model.js';
import {createAudioTimelinePlayback} from '../scripts/showcase/audio-timeline-playback.js';
import {audioTimelineScale, audioTimelineTime, audioTimelineWaveformColumns, audioTimelineX} from '../scripts/showcase/audio-timeline-waveform.js';

const analysis = {
  status: 'ok', filename: 'voice.wav', durationSeconds: 4,
  metadata: {format: 'wav', codec: 'pcm_s16le', sampleRateHz: 16000, channels: 1, fileSizeBytes: 128044, bitRate: 256000},
  warnings: []
};
const interval = (id, startSeconds, endSeconds) => ({id, startSeconds, endSeconds, durationSeconds: endSeconds - startSeconds});
const transcription = {
  ...analysis, configuredLanguage: 'te', provider: 'whisper.cpp', transcript: ' నమస్కారం',
  segments: [{...interval('speech-1', 0, 1.2), text: ' నమస్కారం', timingValid: true},
    {...interval('speech-2', null, 2), text: 'సమీక్ష', timingValid: false}]
};
const alignment = {
  status: 'ok', filename: 'voice.wav', durationSeconds: 4, originalScript: 'నమస్కారం. Keep going.',
  recognizedTranscript: ' నమస్కారం', reviewRequired: true, metrics: {}, warnings: [],
  segments: [
    {...interval('script-1', .2, 1.2), text: 'నమస్కారం.', matchedRecognizedText: 'నమస్కారం', matchStatus: 'exact-match',
      textSimilarity: 1, timestampSource: 'provider-token', reviewRequired: false},
    {...interval('script-2', 1.2, 1.5), text: 'Keep going.', matchedRecognizedText: '', matchStatus: 'ambiguous',
      textSimilarity: .5, timestampSource: null, reviewRequired: true}
  ]
};
const bucket = (startSeconds, endSeconds, min, max, peak, rms) => ({startSeconds, endSeconds, min, max, peak, rms});
const encoded = value => JSON.stringify(value);

test('validates Phase 12.1 to 12.4 reports and retains unresolved recognition timing', () => {
  const extended = {
    ...analysis,
    waveform: {resolution: 1, buckets: [bucket(0, 1, -.4, .3, .4, .2), bucket(3, 4.0003, 0, 0, 0, 0)]},
    silence: {thresholdDb: -35, minSilenceDuration: .3, summary: {},
      silentIntervals: [{...interval('silence-1', 0, .3), leading: true, trailing: false}],
      activeIntervals: [interval('active-1', .3, 4)]}
  };
  for (const [fixture, kind] of [[analysis, 'analysis'], [extended, 'analysis'], [transcription, 'transcription'], [alignment, 'alignment']]) {
    const result = parseAudioTimelineReport(encoded(fixture));
    assert.equal(result.kind, kind);
    assert.deepEqual(result.report, fixture);
    assert.ok(Object.isFrozen(result.report));
  }
  assert.ok(Object.isFrozen(parseAudioTimelineReport(encoded(alignment)).report.segments[0]));
  assert.throws(() => parseAudioTimelineReport('{bad'), SyntaxError);
  for (const report of [
    {...analysis, status: 'error'}, {...analysis, durationSeconds: 0},
    {...extended, waveform: {resolution: 1, buckets: [bucket(0, 1, -2, .3, 1, .2)]}},
    {...extended, waveform: {resolution: 1, buckets: [bucket(0, 1, 0, 0, 0, 0), bucket(.9, 2, 0, 0, 0, 0)]}},
    {...transcription, segments: [{...transcription.segments[1], timingValid: true}]},
    {...alignment, segments: [alignment.segments[0], alignment.segments[0]]}
  ]) assert.throws(() => parseAudioTimelineReport(encoded(report)), /Invalid audio report/);
});

test('compares filenames and durations independently and never uses filenames as proof', () => {
  const audio = {filename: 'another.wav', durationSeconds: 4.01};
  assert.deepEqual(audioTimelineReportWarnings({analysis, alignment}, audio).map(issue => issue.code),
    ['filename-mismatch', 'filename-mismatch']);
  assert.deepEqual(audioTimelineReportWarnings({analysis, alignment: {...alignment, durationSeconds: 5}}).map(issue => issue.code),
    ['duration-mismatch']);
  assert.deepEqual(audioTimelineReportWarnings({analysis}, {filename: 'voice.wav', durationSeconds: 5}).map(issue => issue.code),
    ['duration-mismatch']);
});

test('edits, validates, approves, undoes, redoes and exports separate cues without changing imports', () => {
  const state = createAudioTimelineState();
  state.importReport(encoded(alignment));
  const first = 'narration/script-1', second = 'narration/script-2', subtitle = 'subtitle/script-1';
  assert.equal(state.cues.find(cue => cue.id === second).start, null);
  assert.throws(() => state.approve(second), /both timing boundaries/);
  state.approve(first);
  state.edit(second, {start: .8, end: 2});
  assert.throws(() => state.approve(second), /Overlaps/);
  assert.equal(state.cues.find(cue => cue.id === first).approved, false);
  state.undo();
  assert.equal(state.cues.find(cue => cue.id === first).approved, true);
  state.redo();
  assert.equal(state.cues.find(cue => cue.id === first).approved, false);
  state.edit(second, {start: 1.4, end: 2.0314, text: 'Keep moving.'});
  state.approve(first);
  state.approve(second);
  state.edit(subtitle, {text: 'తెలుగు ఉపశీర్షిక'});
  state.approve(subtitle);
  const scenes = [{id: 'opening', start: 0, end: 1, durationSeconds: 1}];
  const output = state.export({animationDuration: 1, sceneBoundaries: scenes, storyTitle: 'Test'});
  assert.equal(output.schemaVersion, 1);
  assert.deepEqual(output.originalAlignment, alignment);
  assert.equal(state.reports.alignment.segments[1].startSeconds, 1.2);
  assert.equal(output.audioDurationSeconds, 4);
  assert.equal(output.animationDurationSeconds, 1);
  assert.deepEqual(output.narration, [[.2, 1.2, 'నమస్కారం.'], [1.4, 2.031, 'Keep moving.']]);
  assert.deepEqual(output.subtitles, [[.2, 1.2, 'తెలుగు ఉపశీర్షిక']]);
  assert.deepEqual(output.sceneBoundaries, scenes);
  assert.equal(output.manualCorrections.length, 2);
  assert.equal(output.unresolvedSegments.length, 1);
  state.setAudio({filename: 'voice.wav', size: 128044, durationSeconds: null});
  state.setAudio({filename: 'voice.wav', size: 128044, durationSeconds: 3});
  assert.throws(() => state.approve(first), /duration mismatches/);
  assert.deepEqual(state.export({}).narration, []);
  state.reset();
  assert.equal(state.cues.find(cue => cue.id === second).start, null);
  state.undo();
  assert.equal(state.cues.find(cue => cue.id === second).start, 1.4);
});

test('checks audio boundaries, unresolved timing, blank text and nested overlaps per track', () => {
  const cue = (id, start, end, text = 'x', track = 'narration') => ({id, start, end, text, track});
  const issues = audioTimelineCueIssues([
    cue('a', 0, 3), cue('b', 1, 1.3), cue('c', 2, 2.2), cue('d', 3, 3.4),
    cue('e', 3.5, 5), cue('f', null, 2, ''), cue('g', 0, 3, 'x', 'subtitle')
  ], 4);
  for (const id of ['a', 'b', 'c']) assert.match(issues.get(id).join(), /Overlaps/);
  assert.deepEqual(issues.get('d'), []);
  assert.match(issues.get('e').join(), /within the audio/);
  assert.match(issues.get('f').join(), /Set both timing boundaries/);
  assert.match(issues.get('f').join(), /Enter cue text/);
  assert.deepEqual(issues.get('g'), []);
});

test('maps time and zoom and aggregates waveform into visible columns', () => {
  const fitted = audioTimelineScale(20, 500, 1);
  assert.equal(fitted, 25);
  assert.equal(audioTimelineScale(20, 500, 4), 100);
  assert.equal(audioTimelineTime(audioTimelineX(3.5, fitted), fitted, 20), 3.5);
  assert.equal(audioTimelineTime(600, fitted, 20), 20);
  const data = [bucket(0, .5, -.2, .5, .5, .25), bucket(.5, 1, -.7, .1, .7, .3), bucket(1, 2, 0, .2, .2, .1)];
  assert.deepEqual(audioTimelineWaveformColumns(data, 0, 2, 1), [
    {min: -.7, max: .5, peak: .7, rms: .3}, {min: 0, max: .2, peak: .2, rms: .1}
  ]);
  assert.deepEqual(audioTimelineWaveformColumns(data, 2, 2, 2), [
    {min: 0, max: .2, peak: .2, rms: .1}, {min: 0, max: .2, peak: .2, rms: .1}
  ]);
});

class MockMedia extends EventTarget {
  currentTime = 0;
  duration = 0;
  paused = true;
  ended = false;
  muted = false;
  volume = 1;
  src = '';
  get currentSrc() { return this.src; }
  load() {}
  removeAttribute() { this.src = ''; }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  async play() { this.paused = false; }
  decode(duration) { this.duration = duration; this.dispatchEvent(new Event('loadedmetadata')); }
}

function playbackFixture() {
  const media = new MockMedia();
  const shown = [], revoked = [], errors = [], files = [];
  let nextId = 0, nextUrl = 0, nativePauses = 0, projectDuration = 3;
  const pending = new Map();
  const player = createAudioTimelinePlayback({
    media, preview: {duration: () => projectDuration, pause: () => nativePauses++, show: time => shown.push(time)},
    onFile: file => files.push(file), onUpdate() {}, onError: error => errors.push(error),
    urls: {createObjectURL: () => 'blob:fixture-' + ++nextUrl, revokeObjectURL: url => revoked.push(url)},
    requestFrame: task => { pending.set(++nextId, task); return nextId; },
    cancelFrame: id => pending.delete(id)
  });
  function advance(time) {
    media.currentTime = time;
    const tasks = [...pending.values()];
    pending.clear();
    tasks.forEach(task => task());
  }
  return {media, player, shown, revoked, errors, files, pending, advance,
    setDuration: value => { projectDuration = value; }, nativePauses: () => nativePauses};
}

test('external playback follows the media clock, stops at the common duration and uses one frame loop', async () => {
  const {media, player, shown, pending, advance, nativePauses, setDuration} = playbackFixture();
  player.replace({name: 'voice.WAV', size: 500});
  media.decode(4);
  assert.equal(player.state.active, true);
  player.setSpeed(1.5);
  player.setVolume(.4);
  player.mute(true);
  await player.play();
  await player.play();
  assert.equal(media.playbackRate, 1.5);
  assert.equal(media.volume, .4);
  assert.equal(media.muted, true);
  assert.equal(pending.size, 1);
  advance(1.123);
  assert.equal(shown.at(-1), 1.123);
  assert.equal(pending.size, 1);
  advance(3.1);
  assert.equal(shown.at(-1), 3);
  assert.equal(player.state.playing, false);
  assert.equal(media.paused, true);
  assert.equal(pending.size, 0);
  assert.ok(nativePauses() > 0);
  setDuration(6);
  player.seek(3.8);
  await player.play();
  media.currentTime = 4;
  media.ended = true;
  media.dispatchEvent(new Event('ended'));
  assert.equal(shown.at(-1), 4);
  assert.equal(pending.size, 0);
  player.destroy();
});

test('audio replacement, rejection, removal and destroy stop playback and revoke unused URLs', async () => {
  const {media, player, revoked, errors, pending} = playbackFixture();
  assert.throws(() => player.replace({name: 'voice.ogg', size: 50}), /WAV or MP3/);
  player.replace({name: 'voice.wav', size: 50});
  media.decode(4);
  await player.play();
  player.replace({name: 'replacement.mp3', size: 40});
  assert.equal(pending.size, 0);
  assert.equal(media.paused, true);
  assert.deepEqual(revoked, ['blob:fixture-1']);
  media.decode(2);
  media.play = async () => { throw new DOMException('Blocked', 'NotAllowedError'); };
  await player.play();
  assert.match(errors[0], /blocked audio playback/);
  player.remove();
  assert.deepEqual(revoked, ['blob:fixture-1', 'blob:fixture-2']);
  player.replace({name: 'broken.wav', size: 50});
  media.dispatchEvent(new Event('error'));
  assert.match(errors.at(-1), /could not decode/);
  player.destroy();
  assert.deepEqual(revoked, ['blob:fixture-1', 'blob:fixture-2', 'blob:fixture-3']);
});
