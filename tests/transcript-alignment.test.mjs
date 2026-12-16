import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {alignTranscript} from '../engine/audio/transcript-alignment-engine.mjs';
import {tokenizeNarration} from '../engine/audio/text-normalizer.mjs';
import {findFFprobe, findMediaExecutable} from '../engine/media/ffprobe.mjs';
import {findFFmpeg} from '../engine/media/ffmpeg.mjs';
import {validate} from '../generate.mjs';

const cli = fileURLToPath(new URL('../align-transcript.mjs', import.meta.url));
const englishAudio = fileURLToPath(new URL('../assets/audio/dichotomy-of-control.wav', import.meta.url));
const speech = (text, startSeconds, endSeconds, extra = {}) => ({text, startSeconds, endSeconds, timingValid: true, ...extra});
const report = (segments, extra = {}) => ({
  filename: 'recording.wav', durationSeconds: 10, status: 'ok', configuredLanguage: 'en',
  transcript: segments.map(segment => segment.text).join('\n'), segments, ...extra
});
const align = (script, segments, options = {}) => alignTranscript(script, {transcription: report(segments), ...options});

function workspace(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-test-'));
  t.after(() => fs.rmSync(directory, {force: true, recursive: true}));
  return directory;
}

test('matches English case and punctuation while preserving script text, offsets and pauses', async () => {
  const script = '  Hello, world!\nTake a walk.  ';
  const result = await align(script, [speech(' hello WORLD', .123, 1.4), speech(' Take a walk', 2, 4)], {includeCues: true});
  assert.equal(result.status, 'ok');
  assert.equal(result.language, 'en');
  assert.equal(result.originalScript, script);
  assert.equal(result.recognizedTranscript, ' hello WORLD\n Take a walk');
  assert.equal(result.metrics.exactMatches, 5);
  assert.equal(result.metrics.wordErrorRate, 0);
  assert.equal(result.reviewRequired, false);
  assert.deepEqual(result.cues.narration, [[.123, 1.4, 'Hello, world!'], [2, 4, 'Take a walk.']]);
  assert.deepEqual(result.cues.narration, result.cues.subtitles);
  for (const segment of result.segments) assert.equal(script.slice(segment.startOffset, segment.endOffset), segment.text);
  assert.doesNotThrow(() => validate({
    template: 'scene-engine', title: 'Alignment cue validation', resolution: {width: 320, height: 180},
    scenes: [{id: 'opening', start: 0, end: 4, background: {type: 'solid', color: '#ABCDEF'}, layers: []}],
    ...result.cues
  }));
});

test('matches Telugu Unicode equivalents, vowel signs, mixed narration and numbers', async () => {
  const decomposed = 'క\u0c46\u0c56';
  assert.equal(decomposed.normalize('NFC'), 'కై');
  const script = `తెలుగు ${decomposed} 2026! THINK Café।`;
  const transcription = report([speech('తెలుగు కై 2026 think cafe\u0301', .1, 3)], {configuredLanguage: 'te'});
  const result = await alignTranscript([{id: 'te-opening', text: script}], {transcription, language: 'te'});
  assert.equal(result.metrics.exactMatches, 5);
  assert.equal(result.segments[0].text, script);
  assert.equal(result.segments[0].id, 'te-opening');
  assert.equal(result.segments[0].matchStatus, 'exact-match');
  assert.deepEqual(tokenizeNarration(decomposed), [{text: decomposed, normalized: 'కై', startOffset: 0, endOffset: 3}]);
  const different = await align('కా 2026', [speech('కి 2027', .1, 1)]);
  assert.equal(different.metrics.matchedTokenCount, 0);
  const numberTokens = tokenizeNarration('−3.14, 3 14 and 1,000.');
  assert.deepEqual(numberTokens.map(token => token.normalized), ['−3.14', '3', '14', 'and', '1,000']);
});

test('counts insertions, deletions and exact and approximate substitutions with strict WER', async () => {
  const result = await align([{text: 'Start walking today outside finish now'}],
    [speech('start walkin outside bonus ending now', .2, 3)],
    {tokenSimilarity: .8, includeCues: true});
  assert.deepEqual(result.metrics, {
    exactMatches: 3, approximateMatches: 1, insertions: 1, deletions: 1, substitutions: 2,
    matchedTokenCount: 4, unmatchedTokenCount: 2, scriptTokenCount: 6, recognizedTokenCount: 6,
    scriptCoverage: 4 / 6, wordErrorRate: 4 / 6
  });
  assert.deepEqual(result.unmatchedScriptTokens.map(token => token.text), ['today', 'finish']);
  assert.deepEqual(result.unmatchedRecognizedTokens.map(token => token.text), ['bonus', 'ending']);
  assert.equal(result.reviewRequired, true);
  assert.deepEqual(result.cues.narration, []);
  const approximate = await align('Start walking today.', [speech('start walkin today', .2, 3)]);
  assert.equal(approximate.segments[0].matchStatus, 'approximate-match');
  assert.equal(approximate.segments[0].textSimilarity, .9524);
  const strict = await align('Start walking today.', [speech('start walkin today', .2, 3)], {tokenSimilarity: 1});
  assert.equal(strict.segments[0].matchStatus, 'partial-match');
});

test('flags equally good repeated-phrase placements and resolves repeats using surrounding context', async () => {
  const uncertain = await align('Turn left.', [speech('turn left', .1, 1), speech('turn left', 3, 4)], {includeCues: true});
  assert.equal(uncertain.segments[0].matchStatus, 'ambiguous');
  assert.equal(uncertain.segments[0].startSeconds, null);
  assert.deepEqual(uncertain.cues.narration, []);
  assert.ok(uncertain.warnings.some(warning => warning.code === 'ambiguous-alignment'));
  const clear = await align('Turn left. Stop here. Turn left.', [
    speech('turn left', .1, 1), speech('stop here', 2, 3), speech('turn left', 4, 5)
  ], {includeCues: true});
  assert.deepEqual(clear.cues.narration.map(cue => cue[0]), [.1, 2, 4]);
});

test('uses timed provider pieces to split two sentences in a single recognition segment', async () => {
  const tokens = [
    speech(' Save', .1, .3), speech(' ener', .5, .7), speech('gy.', .7, .9),
    speech(' Take', 1.4, 1.6), speech(' breaks.', 1.7, 2)
  ];
  const input = speech(' Save energy. Take breaks.', 0, 2.2, {tokens});
  const result = await align('Save energy. Take breaks.', [input], {includeCues: true});
  assert.deepEqual(result.segments.map(segment => segment.timestampSource), ['provider-token', 'provider-token']);
  assert.deepEqual(result.cues.narration, [[.1, .9, 'Save energy.'], [1.4, 2, 'Take breaks.']]);
  const coarse = await align('Save energy. Take breaks.', [{...input, tokens: undefined}], {includeCues: true});
  assert.deepEqual(coarse.cues.narration, []);
  assert.ok(coarse.segments.every(segment => segment.startSeconds === null && segment.timingWindow.source === 'approximate-segment-window'));
});

test('rejects unlocated, repeated or multiword provider pieces as internal word boundaries', async () => {
  const source = speech(' Go now. Go now.', .1, 4, {tokens: [speech(' Go now.', 1, 2)]});
  const result = await align('Go now. Go now.', [source], {includeCues: true});
  assert.ok(result.segments.every(segment => segment.matchStatus === 'ambiguous'));
  assert.deepEqual(result.cues.narration, []);
});

test('maps a sentence across recognition segments and supports paragraph segmentation', async () => {
  const result = await align('Keep a safe distance.\r\n\r\nNow slow down.', [
    speech('Keep a', .1, 1), speech('safe distance.', 1.4, 2.1), speech('Now slow down.', 3, 4)
  ], {segmentation: 'paragraph', includeCues: true});
  assert.equal(result.segments[0].matchedRecognizedText, 'Keep a\nsafe distance');
  assert.deepEqual(result.cues.narration, [[.1, 2.1, 'Keep a safe distance.'], [3, 4, 'Now slow down.']]);
  assert.equal(result.segments[1].startOffset, 25);
});

test('preserves partial matches, excludes invalid timestamps and flags upstream silence', async () => {
  const partial = await align('Take a long walk.', [speech('take a walk', .1, 2)]);
  assert.equal(partial.segments[0].matchStatus, 'partial-match');
  assert.deepEqual(partial.segments[0].unmatchedScriptTokens, ['long']);
  const invalid = await align('Take a walk. Keep going.', [
    speech('take a walk', .1, 2),
    speech('keep going', 1.5, 12, {timingValid: false})
  ], {includeCues: true});
  assert.equal(invalid.segments[1].startSeconds, null);
  assert.ok(invalid.warnings.some(warning => warning.code === 'invalid-recognition-timing'));
  assert.deepEqual(invalid.cues.narration, [[.1, 2, 'Take a walk.']]);
  const flagged = await alignTranscript('Take a walk.', {includeCues: true, transcription: report(
    [speech('take a walk', .1, 2, {id: 'model-1'})],
    {warnings: [{code: 'speech-in-silence', segmentId: 'model-1'}]})});
  assert.deepEqual(flagged.cues.narration, []);
  assert.equal(flagged.segments[0].reviewRequired, true);
});

test('handles missing inputs, language mismatch, empty text, unmatched text and input limits', async () => {
  assert.equal((await alignTranscript()).errors[0].code, 'missing-script');
  assert.equal((await alignTranscript('Speak.')).errors[0].code, 'missing-transcription');
  assert.equal((await align('   ', [])).errors[0].code, 'empty-script');
  assert.equal((await align('hello', [], {tokenSimilarity: 2})).errors[0].code, 'invalid-configuration');
  assert.equal((await alignTranscript('hello', {transcription: {segments: []}})).errors[0].code, 'invalid-transcription');
  const empty = await align('Speak.', []);
  assert.equal(empty.segments[0].matchStatus, 'unmatched');
  assert.equal(empty.warnings[0].code, 'empty-transcript');
  const unmatched = await align('yellow bus', [speech('green tree', 1, 2)], {language: 'te', includeCues: true});
  assert.equal(unmatched.segments[0].matchStatus, 'unmatched');
  assert.deepEqual(unmatched.cues.narration, []);
  assert.ok(unmatched.warnings.some(warning => warning.code === 'language-mismatch'));
  assert.ok(unmatched.warnings.some(warning => warning.code === 'unmatched-script'));
  const oversized = await align('word '.repeat(2100), [speech('other '.repeat(2100), 0, 1)]);
  assert.equal(oversized.errors[0].code, 'alignment-too-large');
});

test('CLI reuses saved JSON without media tools, handles invalid JSON and protects existing files', t => {
  const dir = workspace(t);
  const script = path.join(dir, 'original.txt'), json = path.join(dir, 'recognition.json'), output = path.join(dir, 'aligned.json');
  const text = 'Hello world.';
  fs.writeFileSync(script, text);
  fs.writeFileSync(json, JSON.stringify(report([speech('Hello world.', 1, 2)])));
  const env = {...process.env, PATH: '', WHISPER_BIN: path.join(dir, 'missing-whisper')};
  const run = args => spawnSync(process.execPath, [cli, script, json, ...args], {encoding: 'utf8', env});
  const result = run(['--cues', '--output', output]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')).cues.narration, [[1, 2, text]]);
  assert.match(run(['-o', script]).stderr, /EEXIST/);
  assert.equal(fs.readFileSync(script, 'utf8'), text);
  fs.writeFileSync(json, '{invalid');
  assert.match(run([]).stderr, /Invalid transcription JSON/);
});

test('checks saved audio duration and uses Phase 12.3 when no saved transcription is supplied',
    {skip: !findFFprobe() || !findFFmpeg()}, async () => {
  const provider = {
    id: 'mock', async configure() { return {modelId: 'fixture'}; },
    async recognize() {
      return {reportedLanguage: 'en', segments: [{text: 'Control your actions.', startMs: 1000, endMs: 2000}]};
    }
  };
  const result = await alignTranscript('Control your actions.', {
    audioFile: englishAudio, recognition: {provider, silenceCheck: false}, includeCues: true
  });
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.durationSeconds, 60);
  assert.deepEqual(result.cues.narration, [[1, 2, 'Control your actions.']]);
  const saved = report([speech('Control your actions.', 1, 2)], {filename: path.basename(englishAudio)});
  const different = await alignTranscript('Control your actions.', {transcription: saved, audioFile: englishAudio});
  assert.equal(different.errors[0].code, 'audio-duration-mismatch');
  const verified = await alignTranscript('Control your actions.', {
    transcription: {...saved, durationSeconds: 60}, audioFile: englishAudio, recognition: {modelPath: '/unavailable'}
  });
  assert.equal(verified.status, 'ok', JSON.stringify(verified.errors));
});

for (const language of ['en', 'te']) {
  const code = language.toUpperCase();
  const audio = process.env['WHISPER_TEST_' + code + '_AUDIO'];
  const script = process.env['WHISPER_TEST_' + code + '_SCRIPT'];
  const executable = findMediaExecutable([process.env.WHISPER_BIN || 'whisper-cli'], process.env);
  const ready = executable && process.env.WHISPER_MODEL && audio && script && findFFprobe() && findFFmpeg();
  test('real local voice-over alignment in ' + language, {skip: !ready && 'Requires local Whisper, model, audio and matching script'}, async () => {
    const result = await alignTranscript(fs.readFileSync(script, 'utf8'), {audioFile: audio, language, recognition: {executable}});
    assert.equal(result.status, 'ok', JSON.stringify(result.errors));
    assert.ok(result.metrics.scriptCoverage > .5);
    assert.ok(result.segments.some(segment => segment.startSeconds !== null));
  });
}
