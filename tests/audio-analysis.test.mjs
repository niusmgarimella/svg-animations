import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {analyzeAudio} from '../engine/audio/audio-analysis-engine.mjs';
import {findFFprobe, findMediaExecutable} from '../engine/media/ffprobe.mjs';

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-analysis-test-'));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  return dir;
}

function pcmWave(file, samples) {
  const rate = 8000, channels = 2, frameSize = channels * 2;
  const bytes = Buffer.alloc(44 + samples * frameSize);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * frameSize, 28);
  bytes.writeUInt16LE(frameSize, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  fs.writeFileSync(file, bytes);
  return bytes;
}

function writeStory(file, end, timeline) {
  fs.writeFileSync(file, JSON.stringify({
    template: 'scene-engine', title: 'Narration test', resolution: {width: 320, height: 180},
    scenes: [{id: 'opening', start: 0, end, background: {type: 'solid', color: '#ABCDEF'}, layers: []}],
    timeline
  }));
}

const ffprobe = findFFprobe();
const withFFprobe = {skip: !ffprobe && 'FFprobe is unavailable'};
const existingWave = fileURLToPath(new URL('../assets/audio/dichotomy-of-control.wav', import.meta.url));
const existingStory = fileURLToPath(new URL('../stories/dichotomy-of-control.json', import.meta.url));
const cli = fileURLToPath(new URL('../analyze-audio.mjs', import.meta.url));

test('extracts WAV metadata and compares sample-accurate time with the compiled timeline', withFFprobe, async t => {
  const dir = workspace(t);
  const audio = path.join(dir, 'voice recording.WAV');
  const original = pcmWave(audio, 2569);
  const story = path.join(dir, 'animation.json');
  writeStory(story, .2);
  const result = await analyzeAudio(audio, {storyFile: story});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.filename, 'voice recording.WAV');
  assert.equal(result.durationSeconds, .321);
  assert.deepEqual(result.metadata, {
    format: 'wav', codec: 'pcm_s16le', sampleRateHz: 8000, channels: 2,
    bitRate: 256000, fileSizeBytes: original.length
  });
  assert.deepEqual(result.narrationCompatibility, {
    animationDurationSeconds: .2, audioDurationSeconds: .321, durationDifferenceSeconds: .121,
    exceedsTimeline: true, formatCompatible: true
  });
  assert.deepEqual(result.warnings.map(warning => warning.code), ['audio-exceeds-timeline']);
  writeStory(story, .321, {duration: .321, actions: []});
  const roundedEqual = await analyzeAudio(audio, {storyFile: story});
  assert.equal(roundedEqual.status, 'ok', JSON.stringify(roundedEqual.errors));
  assert.equal(roundedEqual.narrationCompatibility.animationDurationSeconds, .321);
  assert.equal(roundedEqual.narrationCompatibility.durationDifferenceSeconds, 0);
  assert.equal(roundedEqual.narrationCompatibility.exceedsTimeline, true);
  writeStory(story, .325);
  const shorter = await analyzeAudio(audio, {storyFile: story});
  assert.equal(shorter.narrationCompatibility.durationDifferenceSeconds, -.004);
  assert.equal(shorter.narrationCompatibility.exceedsTimeline, false);
  assert.deepEqual(fs.readFileSync(audio), original);
});

test('CLI analyzes a registered narration WAV and its story', withFFprobe, () => {
  const processResult = spawnSync(process.execPath, [cli, existingWave, existingStory], {encoding: 'utf8'});
  assert.equal(processResult.status, 0, processResult.stderr || processResult.stdout);
  const result = JSON.parse(processResult.stdout);
  assert.equal(result.status, 'ok');
  assert.equal(result.durationSeconds, 60);
  assert.equal(result.metadata.codec, 'pcm_s16le');
  assert.equal(result.metadata.sampleRateHz, 22050);
  assert.deepEqual(result.narrationCompatibility, {
    animationDurationSeconds: 60, audioDurationSeconds: 60, durationDifferenceSeconds: 0,
    exceedsTimeline: false, formatCompatible: true
  });
});

test('compares audio against an existing fixed-template story', withFFprobe, async () => {
  const storyFile = fileURLToPath(new URL('../stories/wrong-way.json', import.meta.url));
  const result = await analyzeAudio(existingWave, {storyFile});
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.narrationCompatibility.animationDurationSeconds, 30);
  assert.equal(result.narrationCompatibility.durationDifferenceSeconds, 30);
  assert.equal(result.narrationCompatibility.exceedsTimeline, true);
});

test('MP3 duration excludes encoder padding and reports WAV narration compatibility', withFFprobe, async t => {
  const ffmpeg = findMediaExecutable([process.env.FFMPEG_BIN || 'ffmpeg'], process.env);
  if (!ffmpeg) return t.skip('FFmpeg is unavailable for generating the MP3 fixture');
  const dir = workspace(t);
  const wav = path.join(dir, 'voice.wav');
  const mp3 = path.join(dir, 'voice.mp3');
  pcmWave(wav, 3017);
  const encoded = spawnSync(ffmpeg, ['-v', 'error', '-i', wav, '-ar', '44100', '-c:a', 'libmp3lame', mp3], {encoding: 'utf8'});
  if (/Unknown encoder|Encoder not found/i.test(encoded.stderr)) return t.skip('FFmpeg lacks libmp3lame');
  assert.equal(encoded.status, 0, encoded.stderr);
  const result = await analyzeAudio(mp3);
  assert.equal(result.status, 'ok', JSON.stringify(result.errors));
  assert.equal(result.durationSeconds, .377);
  assert.equal(result.metadata.codec, 'mp3');
  assert.equal(result.metadata.channels, 2);
  assert.equal(result.narrationCompatibility.formatCompatible, false);
  assert.equal(result.narrationCompatibility.animationDurationSeconds, null);
  assert.equal(result.warnings[0].code, 'narration-format-unsupported');
  fs.copyFileSync(mp3, wav);
  assert.equal((await analyzeAudio(wav)).errors[0].code, 'audio-probe-failed');
});

test('reports missing files, unsupported paths and missing FFprobe as JSON errors', async t => {
  const dir = workspace(t);
  const unsupported = path.join(dir, 'voice.ogg');
  fs.writeFileSync(unsupported, '');
  const missing = path.join(dir, 'missing.wav');
  assert.equal((await analyzeAudio(missing)).errors[0].code, 'missing-audio');
  assert.equal((await analyzeAudio(dir)).errors[0].code, 'unreadable-audio');
  assert.equal((await analyzeAudio(unsupported)).errors[0].code, 'unsupported-format');
  const env = {...process.env, PATH: '', FFPROBE_BIN: path.join(dir, 'ffprobe')};
  const processResult = spawnSync(process.execPath, [cli, existingWave], {env, encoding: 'utf8'});
  assert.equal(processResult.status, 1);
  const result = JSON.parse(processResult.stdout);
  assert.equal(result.status, 'error');
  assert.equal(result.errors[0].code, 'missing-ffprobe');
});

test('rejects corrupt, truncated and zero-duration audio', withFFprobe, async t => {
  const dir = workspace(t);
  const audio = path.join(dir, 'bad.wav');
  fs.writeFileSync(audio, 'not an audio file');
  assert.equal((await analyzeAudio(audio)).errors[0].code, 'audio-probe-failed');
  const original = pcmWave(audio, 8000);
  fs.writeFileSync(audio, original.subarray(0, -1130));
  assert.equal((await analyzeAudio(audio)).errors[0]?.code, 'audio-probe-failed');
  pcmWave(audio, 0);
  assert.equal((await analyzeAudio(audio)).errors[0].code, 'invalid-audio-duration');
});

test('keeps measured audio metadata when story JSON is missing or invalid', withFFprobe, async t => {
  const story = path.join(workspace(t), 'broken.json');
  const missing = await analyzeAudio(existingWave, {storyFile: story});
  assert.equal(missing.errors[0].code, 'invalid-story');
  for (const data of ['{"broken":', '{"template":"unknown"}']) {
    fs.writeFileSync(story, data);
    const result = await analyzeAudio(existingWave, {storyFile: story});
    assert.equal(result.status, 'error');
    assert.equal(result.errors[0].code, 'invalid-story');
    assert.equal(result.durationSeconds, 60);
    assert.equal(result.narrationCompatibility.animationDurationSeconds, null);
  }
  writeStory(story, 0);
  assert.equal((await analyzeAudio(existingWave, {storyFile: story})).errors[0].code, 'invalid-story');
});
