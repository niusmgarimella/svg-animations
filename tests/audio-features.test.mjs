import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {analyzeAudio} from '../engine/audio/audio-analysis-engine.mjs';
import {measureAudioFeatures} from '../engine/audio/audio-features.mjs';
import {createSilenceDetector} from '../engine/audio/silence-detection-engine.mjs';
import {createWaveformCollector} from '../engine/audio/waveform-engine.mjs';
import {findFFmpeg} from '../engine/media/ffmpeg.mjs';
import {findFFprobe} from '../engine/media/ffprobe.mjs';

const cli = fileURLToPath(new URL('../analyze-audio.mjs', import.meta.url));
const ffmpeg = findFFmpeg();
const ffprobe = findFFprobe();
const withTools = {skip: !(ffmpeg && ffprobe) && 'FFmpeg and FFprobe are required'};
const rate = 8000;

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-features-test-'));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  return dir;
}

function wave(file, channels, segments) {
  const dataSize = 2 * channels * segments.reduce((frames, segment) => frames + segment.frames, 0);
  const bytes = Buffer.alloc(44 + dataSize);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + dataSize, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2 * channels, 28);
  bytes.writeUInt16LE(2 * channels, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(dataSize, 40);
  let offset = 44;
  for (const {frames, amplitude} of segments) {
    for (let frame = 0; frame < frames; frame++) {
      for (const value of amplitude) {
        bytes.writeInt16LE(value * (frame % 2 ? -1 : 1), offset);
        offset += 2;
      }
    }
  }
  fs.writeFileSync(file, bytes);
  return bytes;
}

function spans(intervals) {
  return intervals.map(({startSeconds, endSeconds}) => [startSeconds, endSeconds]);
}

test('collects incomplete PCM chunks without losing samples or mixing opposite channels', () => {
  const pcm = Buffer.alloc(16);
  [-.5, .5, -2, 2].forEach((sample, index) => pcm.writeFloatLE(sample, index * 4));
  const collector = createWaveformCollector({sampleRateHz: 4, channels: 2, resolution: 4});
  collector.write(pcm.subarray(0, 3));
  collector.write(pcm.subarray(3, 13));
  collector.write(pcm.subarray(13));
  assert.deepEqual(collector.finish(2).buckets, [
    {startSeconds: 0, endSeconds: .25, min: -.5, max: .5, peak: .5, rms: .5},
    {startSeconds: .25, endSeconds: .5, min: -1, max: 1, peak: 1, rms: 1}
  ]);
});

test('uses exact WAV sample boundaries and normalized stereo amplitudes', withTools, async t => {
  const file = path.join(workspace(t), 'voice recording.wav');
  const original = wave(file, 2, [{frames: 800, amplitude: [16384, -8192]}, {frames: 3, amplitude: [0, 0]}]);
  const result = await analyzeAudio(file, {waveform: true, resolution: 10});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.durationSeconds, .1);
  assert.equal(result.waveform.resolution, 10);
  assert.equal(result.silence, undefined);
  assert.deepEqual(result.waveform.buckets, [
    {startSeconds: 0, endSeconds: .1, min: -.5, max: .5, peak: .5, rms: Math.sqrt(.15625)},
    {startSeconds: .1, endSeconds: 803 / rate, min: 0, max: 0, peak: 0, rms: 0}
  ]);
  assert.deepEqual(fs.readFileSync(file), original);
});

test('detects leading, internal and trailing silence around multiple active intervals', withTools, async t => {
  const file = path.join(workspace(t), 'pauses.wav');
  wave(file, 2, [0, 16384, 0, 8192, 0].map(value => ({frames: 4000, amplitude: [0, value]})));
  const result = await analyzeAudio(file, {waveform: true, silence: true});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.waveform.buckets.length, 125);
  const {silence} = result;
  assert.deepEqual(spans(silence.silentIntervals), [[0, .5], [1, 1.5], [2, 2.5]]);
  assert.deepEqual(silence.silentIntervals.map(({leading, trailing}) => [leading, trailing]),
    [[true, false], [false, false], [false, true]]);
  assert.deepEqual(spans(silence.activeIntervals), [[.5, 1], [1.5, 2]]);
  assert.deepEqual(silence.activeIntervals.map(item => item.id), ['active-1', 'active-2']);
  assert.deepEqual(silence.summary, {
    leadingSilenceSeconds: .5, trailingSilenceSeconds: .5, totalSilentSeconds: 1.5,
    totalActiveSeconds: 1, silentIntervalCount: 3, activeIntervalCount: 2,
    silencePercentage: 60, activePercentage: 40
  });
});

test('applies threshold and minimum duration to all-silent, continuous and very short audio', withTools, async t => {
  const file = path.join(workspace(t), 'quiet.wav');
  wave(file, 1, [{frames: 3200, amplitude: [328]}]);
  const quiet = await analyzeAudio(file, {silence: true});
  assert.equal(quiet.status, 'ok', JSON.stringify(quiet.errors));
  assert.equal(quiet.silence.summary.silencePercentage, 100);
  assert.deepEqual(quiet.silence.activeIntervals, []);
  assert.deepEqual(quiet.silence.silentIntervals[0], {
    id: 'silence-1', startSeconds: 0, endSeconds: .4, durationSeconds: .4, leading: true, trailing: true
  });
  const detected = await analyzeAudio(file, {thresholdDb: -45});
  assert.deepEqual(detected.silence.silentIntervals, []);
  assert.deepEqual(spans(detected.silence.activeIntervals), [[0, .4]]);
  assert.equal(detected.silence.summary.activePercentage, 100);
  wave(file, 1, [{frames: 2, amplitude: [0]}]);
  const short = await analyzeAudio(file, {silence: true, waveform: true});
  assert.deepEqual(spans(short.waveform.buckets), [[0, 2 / rate]]);
  assert.deepEqual(spans(short.silence.activeIntervals), [[0, 2 / rate]]);
  const shortWithThreshold = await analyzeAudio(file, {minSilenceDuration: .0002});
  assert.deepEqual(spans(shortWithThreshold.silence.silentIntervals), [[0, 2 / rate]]);
});

test('closes unpaired EOF silence and clamps reported boundaries to the audio duration', () => {
  const detector = createSilenceDetector({sampleRateHz: rate, samples: 2 * rate, thresholdDb: -35, minSilenceDuration: .3});
  detector.read('[Parsed_silencedetect_0 @ 0x1] silence_start: -0.001');
  detector.read('[Parsed_silencedetect_0 @ 0x1] silence_end: 0.5');
  detector.read('[Parsed_silencedetect_0 @ 0x1] silence_start: 1.5');
  assert.deepEqual(spans(detector.finish().silentIntervals), [[0, .5], [1.5, 2]]);
  detector.read('[Parsed_silencedetect_0 @ 0x1] silence_start: 3');
  detector.read('[Parsed_silencedetect_0 @ 0x1] silence_end: 4');
  assert.deepEqual(spans(detector.finish().silentIntervals), [[0, .5], [1.5, 2]]);
});

test('streams MP3 waveform and silence on the decoded timeline', withTools, async t => {
  const dir = workspace(t);
  const wav = path.join(dir, 'voice.wav'), mp3 = path.join(dir, 'voice.mp3');
  wave(wav, 1, [0, 8192, 0].map(value => ({frames: rate / 2, amplitude: [value]})));
  const encoded = spawnSync(ffmpeg, ['-v', 'error', '-i', wav, '-ar', '44100', '-c:a', 'libmp3lame', mp3], {encoding: 'utf8'});
  if (/Unknown encoder|Encoder not found/i.test(encoded.stderr)) return t.skip('FFmpeg lacks libmp3lame');
  assert.equal(encoded.status, 0, encoded.stderr);
  const result = await analyzeAudio(mp3, {waveform: true, silence: true});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.durationSeconds, 1.5);
  assert.equal(result.waveform.buckets.at(-1).endSeconds, 1.5);
  assert.equal(result.silence.silentIntervals[0].leading, true);
  assert.equal(result.silence.silentIntervals.at(-1).trailing, true);
  assert.equal(result.silence.activeIntervals.length, 1);
  const [active] = result.silence.activeIntervals;
  assert.ok(Math.abs(active.startSeconds - .5) < .025);
  assert.ok(Math.abs(active.endSeconds - 1) < .025);
  assert.equal(result.narrationCompatibility.formatCompatible, false);
});

test('reports invalid settings and missing FFmpeg while preserving Phase 12.1 output', {skip: !ffprobe}, async t => {
  const dir = workspace(t);
  const file = path.join(dir, 'voice.wav');
  wave(file, 1, [{frames: 800, amplitude: [0]}]);
  const env = {...process.env, PATH: '', FFPROBE_BIN: ffprobe, FFMPEG_BIN: path.join(dir, 'not-installed')};
  const baseline = await analyzeAudio(file, {env});
  assert.equal(baseline.status, 'ok');
  assert.equal(baseline.waveform, undefined);
  assert.equal(baseline.silence, undefined);
  const enhanced = await analyzeAudio(file, {waveform: true, env});
  assert.equal(enhanced.errors[0].code, 'missing-ffmpeg');
  assert.deepEqual(enhanced.metadata, baseline.metadata);
  for (const options of [{resolution: 0}, {resolution: 1.5}, {thresholdDb: 1}, {thresholdDb: -Infinity},
    {minSilenceDuration: 0}, {minSilenceDuration: NaN}, {waveform: 'yes'}]) {
    assert.equal((await analyzeAudio(file, options)).errors[0].code, 'invalid-configuration');
  }
});

test('handles a failed or timed-out FFmpeg subprocess', {skip: process.platform === 'win32'}, async t => {
  const settings = {format: 'wav', sampleRateHz: 8000, samples: 800, channels: 1, silence: true, thresholdDb: -35, minSilenceDuration: .3};
  await assert.rejects(measureAudioFeatures(process.execPath, '/missing.wav', settings), /FFmpeg exited/);
  const stalled = path.join(workspace(t), 'stalled-ffmpeg');
  fs.writeFileSync(stalled, '#!/bin/sh\nexec sleep 10\n', {mode: 0o755});
  await assert.rejects(measureAudioFeatures(stalled, '/missing.wav', settings, {timeoutMs: 20}), /FFmpeg timed out/);
});

test('CLI writes optional JSON output once and refuses to overwrite input files', withTools, t => {
  const dir = workspace(t);
  const file = path.join(dir, 'voice.wav'), out = path.join(dir, 'measurements.json');
  const original = wave(file, 1, [{frames: 3200, amplitude: [0]}]);
  const args = [cli, file, '--resolution=10', '--silence-threshold', '-40', '--min-silence-duration', '.2'];
  const result = spawnSync(process.execPath, [...args, '-o', out], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  const report = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(report.waveform.buckets.length, 4);
  assert.equal(report.silence.thresholdDb, -40);
  assert.equal(report.silence.minSilenceDuration, .2);
  const duplicate = spawnSync(process.execPath, [...args, '--output', file], {encoding: 'utf8'});
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /EEXIST/);
  assert.deepEqual(fs.readFileSync(file), original);
});
