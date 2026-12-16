import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {transcribeAudio} from '../engine/audio/speech-recognition-engine.mjs';
import {parseWhisperOutput, whisperProvider} from '../engine/audio/providers/whisper-provider.mjs';
import {normalizeTranscription, transcriptionToCues} from '../engine/audio/transcription-normalizer.mjs';
import {findFFprobe, findMediaExecutable} from '../engine/media/ffprobe.mjs';
import {findFFmpeg} from '../engine/media/ffmpeg.mjs';

const cli = fileURLToPath(new URL('../transcribe-audio.mjs', import.meta.url));
const narration = fileURLToPath(new URL('../assets/audio/dichotomy-of-control.wav', import.meta.url));
const english = ' Take a moment.';
const telugu = ' నమస్కారం తెలుగు.';
const payload = (language, text) => ({
  model: {multilingual: true}, params: {translate: false}, result: {language},
  transcription: [{text, offsets: {from: 100, to: 900}, tokens: [
    {text, offsets: {from: 200, to: 700}, p: .92},
    {text: '[_BEG_]', offsets: {from: 0, to: 40}, p: .99}
  ]}]
});

function workspace(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-recognition-test-'));
  t.after(() => fs.rmSync(directory, {force: true, recursive: true}));
  return directory;
}

function makeWave(file, silent = false) {
  const rate = 24000, channels = 2, dataSize = rate * channels * 2;
  const bytes = Buffer.alloc(44 + dataSize);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * channels * 2, 28);
  bytes.writeUInt16LE(channels * 2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(dataSize, 40);
  if (!silent) {
    for (let offset = 44; offset < bytes.length; offset += 2) {
      bytes.writeInt16LE(Math.round(8192 * Math.sin((offset - 44) / 4 * 2 * Math.PI * 440 / rate)), offset);
    }
  }
  fs.writeFileSync(file, bytes);
  return bytes;
}

function fixture(t, response, {silent = false, mode} = {}) {
  const directory = workspace(t);
  const audio = path.join(directory, 'voice over.wav');
  const original = makeWave(audio, silent);
  const model = path.join(directory, 'ggml-test.bin');
  const invocation = path.join(directory, 'invocation.json');
  const executable = path.join(directory, 'mock-whisper-cli');
  fs.writeFileSync(model, JSON.stringify({response, invocation, mode}));
  fs.writeFileSync(executable, '#!' + process.execPath + '\n' + `
const fs = require('node:fs');
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const {response, invocation, mode} = JSON.parse(fs.readFileSync(option('-m'), 'utf8'));
const pcm = fs.readFileSync(option('-f'));
let offset = 12;
while (pcm.toString('ascii', offset, offset + 4) !== 'data' && offset + 8 < pcm.length) {
  const length = pcm.readUInt32LE(offset + 4);
  offset += 8 + length + length % 2;
}
fs.writeFileSync(invocation, JSON.stringify({
  args, directory: process.cwd(), rate: pcm.readUInt32LE(24), channels: pcm.readUInt16LE(22),
  bits: pcm.readUInt16LE(34), samples: pcm.readUInt32LE(offset + 4) / 2
}));
if (mode === 'hang') setInterval(() => {}, 1000);
else if (mode === 'fail') {
  console.error('failed to initialize whisper context');
  process.exit(3);
}
else fs.writeFileSync(option('-of') + '.json', typeof response === 'string' ? response : JSON.stringify(response));
`, {mode: 0o755});
  return {audio, executable, model, original, invocation};
}

const withMockTools = {skip: !(findFFprobe() && findFFmpeg()) || process.platform === 'win32' ?
  'Local media tools and a Unix executable fixture are required' : false};

test('parses whisper.cpp offsets, Unicode text, token confidence and clock fallback', () => {
  const parsed = parseWhisperOutput(payload('te', telugu), {language: 'te', wordTimestamps: true});
  assert.equal(parsed.reportedLanguage, 'te');
  assert.deepEqual(parsed.segments, [{
    text: telugu, startMs: 100, endMs: 900,
    tokens: [{text: telugu, confidence: .92, startMs: 200, endMs: 700}]
  }]);
  const raw = {transcription: [{text: english, timestamps: {from: '00:00:00,123', to: '00:00:01.456'}}]};
  assert.deepEqual(parseWhisperOutput(raw, {language: 'en'}).segments,
    [{text: english, startMs: 123, endMs: 1456}]);
  assert.throws(() => parseWhisperOutput({}, {}), {code: 'invalid-provider-output'});
  assert.throws(() => parseWhisperOutput({transcription: [{text: null}]}, {}), {code: 'invalid-provider-output'});
  assert.throws(() => parseWhisperOutput({...payload('en', english), model: {multilingual: false}}, {language: 'te'}),
    {code: 'invalid-model'});
});

test('reports invalid, overlapping, out-of-order and empty segments without rewriting text or time', () => {
  const warnings = [];
  const segments = normalizeTranscription([
    {text: english, startMs: 100, endMs: 500, tokens: [
      {text: ' Take', startMs: 100, endMs: 250}, {text: ' a', startMs: 240, endMs: 400},
      {text: ' moment.', startMs: 300, endMs: 500, confidence: .8}
    ]},
    {text: telugu, startMs: 450, endMs: 600},
    {text: ' earlier', startMs: 50, endMs: 100},
    {text: ' reversed', startMs: 900, endMs: 700},
    {text: ' negative', startMs: -1, endMs: 100},
    {text: ' out of range', startMs: 700, endMs: 2001},
    {text: ' missing', endMs: 1000},
    {text: ' ', startMs: 600, endMs: 700},
    {text: 'x'.repeat(251), startMs: 700, endMs: 800}
  ], {durationSeconds: 2, wordTimestamps: true, warnings});
  assert.deepEqual(segments.map(segment => segment.timingValid),
    [true, false, false, false, false, false, false, true, true]);
  assert.equal(segments[1].text, telugu);
  assert.equal(segments[4].startSeconds, -.001);
  assert.equal(segments[6].startSeconds, null);
  assert.deepEqual(segments[0].tokens, [
    {text: ' Take', startSeconds: .1, endSeconds: .25},
    {text: ' moment.', startSeconds: .3, endSeconds: .5, confidence: .8}
  ]);
  assert.ok(warnings.some(warning => warning.code === 'nonchronological-timestamp'));
  assert.ok(warnings.some(warning => warning.code === 'overlapping-timestamp'));
  assert.ok(warnings.some(warning => warning.code === 'empty-segment'));
  assert.ok(warnings.some(warning => warning.code === 'invalid-token-timestamp'));
  const converted = transcriptionToCues(segments, {durationSeconds: .8});
  assert.deepEqual(converted.cues, [[.1, .5, english]]);
  assert.equal(converted.warnings.length, 8);
  assert.deepEqual(transcriptionToCues(segments, {durationSeconds: .4}).cues, []);
});

test('rejects unsupported language, missing tools, missing model and invalid model configuration', async t => {
  assert.equal((await transcribeAudio(narration, {language: 'fr'})).errors[0].code, 'unsupported-language');
  assert.equal((await transcribeAudio(narration, {timeoutMs: 0})).errors[0].code, 'invalid-configuration');
  const directory = workspace(t);
  const options = {env: {...process.env, PATH: ''}, language: 'auto'};
  await assert.rejects(whisperProvider.configure(options), {code: 'missing-whisper'});
  await assert.rejects(whisperProvider.configure({...options, executable: process.execPath, env: {}}), {code: 'missing-model'});
  const modelPath = path.join(directory, 'ggml-base.en.bin');
  const configured = {...options, modelPath, executable: process.execPath};
  await assert.rejects(whisperProvider.configure(configured), {code: 'missing-model'});
  fs.writeFileSync(modelPath, '');
  await assert.rejects(whisperProvider.configure(configured), {code: 'invalid-model'});
  fs.writeFileSync(modelPath, 'test model');
  await assert.rejects(whisperProvider.configure({...configured, language: 'te'}), {code: 'invalid-model'});
  assert.equal((await whisperProvider.configure({...configured, language: 'en'})).modelId, 'ggml-base.en.bin');
});

test('runs mocked English recognition with real FFmpeg, preserves timeline and cleans up temporary files', withMockTools, async t => {
  const {audio, executable, model, invocation, original} = fixture(t, payload('en', english));
  const result = await transcribeAudio(audio, {
    env: {...process.env, WHISPER_BIN: executable, WHISPER_MODEL: model},
    language: 'en', wordTimestamps: true, includeCues: true, includeWaveform: true
  });
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.modelId, 'ggml-test.bin');
  assert.equal(result.detectedLanguage, null);
  assert.equal(result.durationSeconds, 1);
  assert.equal(result.transcript, english);
  assert.deepEqual(result.cues, [[.1, .9, english]]);
  assert.equal(result.waveform.buckets.length, 50);
  assert.deepEqual(result.segments[0].tokens, [{startSeconds: .2, endSeconds: .7, text: english, confidence: .92}]);
  const run = JSON.parse(fs.readFileSync(invocation));
  assert.deepEqual([run.rate, run.channels, run.bits, run.samples], [16000, 1, 16, 16000]);
  assert.ok(run.args.includes('-ojf'));
  assert.ok(!run.args.includes('-tr') && !run.args.includes('-vad'));
  assert.equal(fs.existsSync(run.directory), false);
  assert.deepEqual(fs.readFileSync(audio), original);
});

test('CLI preserves mocked Telugu text, uses auto detection and flags recognition during silence', withMockTools, t => {
  const {audio, executable, model} = fixture(t, payload('te', telugu), {silent: true});
  const output = path.join(path.dirname(audio), 'report.json');
  const args = [cli, audio, '--language', 'auto', '--model', model, '--whisper-bin', executable, '--cues'];
  const run = spawnSync(process.execPath, [...args, '--output', output], {encoding: 'utf8'});
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(result.configuredLanguage, 'auto');
  assert.equal(result.detectedLanguage, 'te');
  assert.equal(result.transcript, telugu);
  assert.deepEqual(result.cues, [[.1, .9, telugu]]);
  assert.deepEqual(result.warnings.map(warning => warning.code), ['audio-is-silent', 'speech-in-silence']);
  assert.equal(spawnSync(process.execPath, [...args, '--output', output], {encoding: 'utf8'}).status, 1);
});

test('uses the existing MP3 decoder and explicit Telugu provider language', withMockTools, async t => {
  const {audio, executable, model, invocation} = fixture(t, payload('te', telugu));
  const mp3 = path.join(path.dirname(audio), 'voice.mp3');
  const encoded = spawnSync(findFFmpeg(), ['-v', 'error', '-i', audio, '-ar', '44100', '-c:a', 'libmp3lame', mp3], {encoding: 'utf8'});
  if (/Unknown encoder|Encoder not found/i.test(encoded.stderr)) return t.skip('FFmpeg lacks libmp3lame');
  assert.equal(encoded.status, 0, encoded.stderr);
  const result = await transcribeAudio(mp3, {modelPath: model, executable, language: 'te', silenceCheck: false});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.transcript, telugu);
  assert.equal(result.durationSeconds, 1);
  const {args, samples} = JSON.parse(fs.readFileSync(invocation));
  assert.equal(args[args.indexOf('-l') + 1], 'te');
  assert.equal(samples, 16000);
});

test('cleans up after empty, invalid and timed-out mocked recognition', withMockTools, async t => {
  for (const {data, mode, expected} of [
    {data: {result: {language: 'en'}, transcription: []}, expected: 'empty-transcription'},
    {data: '{invalid', expected: 'invalid-provider-output'},
    {data: '', mode: 'fail', expected: 'invalid-model'},
    {data: '', mode: 'hang', expected: 'recognition-timeout'}
  ]) {
    const {audio, executable, model, invocation} = fixture(t, data, {mode});
    const result = await transcribeAudio(audio, {
      executable, modelPath: model, language: 'en', timeoutMs: mode === 'hang' ? 500 : 5000, silenceCheck: false
    });
    assert.equal((result.errors[0] ?? result.warnings[0]).code, expected);
    assert.equal(result.transcript, '');
    assert.deepEqual(result.segments, []);
    assert.equal(fs.existsSync(JSON.parse(fs.readFileSync(invocation)).directory), false);
  }
});

test('returns missing FFmpeg and preserves audio validation failures', {skip: !findFFprobe()}, async t => {
  const directory = workspace(t);
  const env = {...process.env, FFPROBE_BIN: findFFprobe(), PATH: '', FFMPEG_BIN: path.join(directory, 'missing')};
  const missing = await transcribeAudio(path.join(directory, 'missing.wav'), {env});
  assert.equal(missing.errors[0].code, 'missing-audio');
  const corrupt = path.join(directory, 'corrupt.wav');
  fs.writeFileSync(corrupt, 'not audio');
  assert.equal((await transcribeAudio(corrupt, {env})).errors[0].code, 'audio-probe-failed');
  assert.equal((await transcribeAudio(narration, {env})).errors[0].code, 'missing-ffmpeg');
});

const realBinary = findMediaExecutable([process.env.WHISPER_BIN || 'whisper-cli'], process.env);
for (const [language, audio, script] of [
  ['en', process.env.WHISPER_TEST_EN_AUDIO || narration, /[A-Za-z]/],
  ['te', process.env.WHISPER_TEST_TE_AUDIO, /\p{Script=Telugu}/u]
]) {
  const skip = !realBinary || !process.env.WHISPER_MODEL || !audio || !findFFprobe() || !findFFmpeg();
  test('real local whisper.cpp recognition in ' + language,
    {skip: skip && 'Provide local whisper-cli, WHISPER_MODEL and a local audio fixture for this language'}, async () => {
      const result = await transcribeAudio(audio, {language, executable: realBinary});
      assert.equal(result.status, 'ok', JSON.stringify(result.errors));
      assert.match(result.transcript, script);
      assert.ok(result.segments.some(segment => segment.timingValid));
    });
}
