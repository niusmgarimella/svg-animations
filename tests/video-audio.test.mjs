import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {loadAssetRegistry} from '../engine/asset-registry.mjs';
import {compileAnimationStory} from '../engine/core/animation-engine.js';
import {analyzeAudio} from '../engine/audio/audio-analysis-engine.mjs';
import {alignTranscript} from '../engine/audio/transcript-alignment-engine.mjs';
import {createAudioTimelineState} from '../scripts/showcase/audio-timeline-model.js';
import {findFFmpeg} from '../engine/media/ffmpeg.mjs';
import {findFFprobe, probeMedia} from '../engine/media/ffprobe.mjs';
import {mediaFingerprint} from '../engine/media/media-fingerprint.mjs';
import {multiplexVideo} from '../engine/video/video-multiplex.mjs';
import {runMediaProcess} from '../engine/media/media-process.mjs';
import {synchronizationFingerprint} from '../engine/audio/synchronization-time.js';
import {planStorySynchronization} from '../engine/audio/story-synchronization-engine.js';
import {checkVideoAudioEncoder, muxVideoAudio, prepareVideoAudio, verifyVideoAudioReview, videoAudioMuxArgs} from '../engine/video/video-audio.mjs';
import {findVideoBrowser, verifyVideo} from '../engine/video/video-encoder.mjs';
import {exportVideo} from '../engine/video/video-engine.mjs';
import {parseVideoArgs, planVideoAudioTracks, resolveVideoAudioOptions, resolveVideoAudioPolicy, videoFrameCount} from '../engine/video/video-options.mjs';

const ffmpeg = findFFmpeg(), ffprobe = findFFprobe();
const mediaRequired = {skip: !(ffmpeg && ffprobe) && 'Local FFmpeg and FFprobe are required'};
const rate = 48000;
const scene = {id: 'opening', start: 0, end: 1.25, background: {type: 'solid', color: '#213b32'}, layers: []};
const story = {template: 'scene-engine', title: 'Audio video test', resolution: {width: 64, height: 48}, scenes: [scene],
  subtitles: [[.3, .8, 'నమస్కారం.']]};
const boundaries = ({scenes}) => scenes.map(({id, start, end}) => ({id, start, end}));
const timeline = (source = story, durationSeconds = .9) => ({
  schemaVersion: 1, storyTitle: source.title, storyFingerprint: synchronizationFingerprint(source),
  audioDurationSeconds: durationSeconds, animationDurationSeconds: source.scenes.at(-1).end,
  sceneBoundaries: boundaries(source), audioReference: {filename: 'voice.wav'},
  narration: [], subtitles: [], approvals: [], manualCorrections: [], unresolvedSegments: [], warnings: []
});

function workspace(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'video-audio-test-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  return directory;
}

function wave(file, length, frequency, start = 0, end = length) {
  const count = Math.round(length * rate);
  const data = Buffer.alloc(44 + count * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(count * 2, 40);
  for (let i = Math.round(start * rate); i < Math.round(end * rate); i++) {
    data.writeInt16LE(Math.round(10000 * Math.sin(2 * Math.PI * i * frequency / rate)), 44 + i * 2);
  }
  fs.writeFileSync(file, data);
  return file;
}

function pcm(file) {
  return execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1']);
}

function amplitude(buffer, frequency, start, end) {
  const first = Math.round(start * rate), last = Math.round(end * rate);
  let real = 0, imaginary = 0;
  for (let i = first; i < last; i++) {
    const value = buffer.readFloatLE(i * 8);
    const angle = 2 * Math.PI * i * frequency / rate;
    real += value * Math.cos(angle);
    imaginary += value * Math.sin(angle);
  }
  return 2 * Math.hypot(real, imaginary) / (last - first);
}

async function fixtureVideo(directory, options) {
  const file = path.join(directory, 'source.' + options.format);
  await runMediaProcess(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i',
    'color=c=white:size=' + options.width + 'x' + options.height + ':rate=' + options.fps,
    '-frames:v', String(options.frames), '-pix_fmt', 'yuv420p',
    '-c:v', options.format === 'mp4' ? 'libx264' : 'libvpx-vp9', file]);
  return file;
}

function videoDigest(file) {
  const bytes = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:v:0', '-c:v', 'copy', '-f', 'data', 'pipe:1']);
  return createHash('sha256').update(bytes).digest('hex');
}

test('audio options remain opt-in and validate paths, gains, and report requirements', () => {
  assert.deepEqual(resolveVideoAudioOptions({}), []);
  const args = parseVideoArgs(['story.json', '--narration', 'voice with spaces.MP3', '--music', 'music.wav',
    '--effects', 'effects.wav', '--music-gain', '0.4', '--audio-timeline', 'review.json']);
  assert.deepEqual(resolveVideoAudioOptions(args), [
    {role: 'narration', file: 'voice with spaces.MP3', gain: 1},
    {role: 'music', file: 'music.wav', gain: .4},
    {role: 'effects', file: 'effects.wav', gain: .5}
  ]);
  assert.deepEqual(resolveVideoAudioOptions({storyNarration: true}), [{role: 'narration', file: undefined, gain: 1}]);
  for (const options of [{narration: 'voice.aac'}, {musicGain: 1}, {effects: 'sfx.wav', effectsGain: 2.1},
    {narration: 'file.wav', storyNarration: true}, {syncReport: 'plan.json'}, {audioTimeline: 'plan.txt', narration: 'voice.wav'}]) {
    assert.throws(() => resolveVideoAudioOptions(options));
  }
  assert.throws(() => checkVideoAudioEncoder('webm', ' A..... aac AAC'), /lacks the libopus audio encoder/);
  const mux = videoAudioMuxArgs('/video file.mp4', '/final.mp4', [
    {file: '/voice file.wav', format: 'wav', gain: 1}
  ], {format: 'mp4', start: .1, end: .9, frames: 20, fps: 24});
  assert.ok(mux.includes('/voice file.wav'));
  assert.match(mux[mux.indexOf('-filter_complex') + 1], /start_sample=4800:end_sample=43200/);
});

test('checks reviewed narration against a synchronized story and its original Phase 12 timeline', () => {
  const review = timeline();
  const {story: candidate, plan} = planStorySynchronization(story, review);
  assert.ok(candidate, JSON.stringify(plan.errors));
  const host = {duration: .9, sceneBoundaries: boundaries(candidate)};
  const narration = {file: '/audio/voice.wav', durationSeconds: .9};
  assert.doesNotThrow(() => verifyVideoAudioReview(candidate, host, narration, {timeline: review, syncReport: plan}));
  assert.doesNotThrow(() => verifyVideoAudioReview(candidate, host, narration, {timeline: timeline(candidate), syncReport: plan}));
  assert.throws(() => verifyVideoAudioReview(story, {duration: 1.25, sceneBoundaries: boundaries(story)}, narration,
    {syncReport: plan}), /plan does not match/);
  assert.throws(() => verifyVideoAudioReview({...candidate, subtitles: []}, host, narration, {syncReport: plan}), /plan does not match/);
  assert.throws(() => verifyVideoAudioReview(candidate, host, {...narration, durationSeconds: 1}, {timeline: review, syncReport: plan}),
    /duration differs/);
  assert.throws(() => verifyVideoAudioReview(candidate, host, narration, {timeline: {...review, schemaVersion: 0}, syncReport: plan}),
    /version 1/);
});

for (const format of ['mp4', 'webm']) test('real FFmpeg mixes and trims audio for ' + format + ' without re-encoding the video',
    mediaRequired, async t => {
  const directory = workspace(t);
  const start = .25, end = 1.303, fps = 24;
  const options = {format, fps, start, end, frames: videoFrameCount(end - start, fps), width: 64, height: 48};
  const video = await fixtureVideo(directory, options);
  const voice = wave(path.join(directory, 'voice.wav'), 1.4, 500, .35, .95);
  const music = wave(path.join(directory, 'music.wav'), .8, 900);
  const effectWav = wave(path.join(directory, 'effects.wav'), 1.25, 1300, .95, 1.2);
  const effects = path.join(directory, 'effects.mp3');
  await runMediaProcess(ffmpeg, ['-v', 'error', '-i', effectWav, '-c:a', 'libmp3lame', effects]);
  const result = path.join(directory, 'export.' + format);
  const tracks = [{file: voice, format: 'wav', gain: .8}, {file: music, format: 'wav', gain: .3},
    {file: effects, format: 'mp3', gain: .5}];
  const originalAudio = tracks.map(track => fs.readFileSync(track.file));
  await muxVideoAudio(ffmpeg, video, result, tracks, options);
  const verified = await verifyVideo(ffprobe, result, options, {audio: true});
  assert.equal(verified.frames, options.frames);
  assert.equal(verified.audio.codec, format === 'mp4' ? 'aac' : 'opus');
  assert.equal(verified.audio.sampleRateHz, rate);
  assert.equal(verified.audio.channels, 2);
  assert.ok(Math.abs(verified.audio.durationSeconds - options.frames / fps) < .001);
  assert.equal(videoDigest(result), videoDigest(video));
  const samples = pcm(result);
  assert.ok(amplitude(samples, 900, .02, .08) > .04, 'music starts at the trimmed story position');
  assert.ok(amplitude(samples, 500, .02, .08) < .015, 'narration starts after its leading silence');
  assert.ok(amplitude(samples, 500, .2, .45) > .12, 'narration remains in the mix');
  assert.ok(amplitude(samples, 900, .2, .45) > .04, 'music plays under narration at lower gain');
  assert.ok(amplitude(samples, 900, .6, .68) < .015, 'music does not repeat after its source ends');
  assert.ok(amplitude(samples, 1300, .77, .90) > .07, 'MP3 effects remain aligned to the selected range');
  assert.ok(amplitude(samples, 1300, 1, 1.036) < .015, 'the effects tail is silent');
  tracks.forEach((track, index) => assert.deepEqual(fs.readFileSync(track.file), originalAudio[index]));
  await assert.rejects(verifyVideo(ffprobe, video, options, {audio: true}), /could not verify/);
  await assert.rejects(verifyVideo(ffprobe, result, options), /could not verify/);
  if (format === 'mp4') {
    const bytes = fs.readFileSync(result);
    assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'));
  }
});

test('real FFmpeg pads a one-frame WebM trim past the end of all recordings', mediaRequired, async t => {
  const directory = workspace(t);
  const options = {format: 'webm', fps: 60, start: 1, end: 1.01, frames: 1, width: 64, height: 48};
  const source = await fixtureVideo(directory, options);
  const voice = wave(path.join(directory, 'voice.wav'), .5, 500);
  const output = path.join(directory, 'export.webm');
  await muxVideoAudio(ffmpeg, source, output, [{file: voice, format: 'wav', gain: 1}], options);
  const metadata = await verifyVideo(ffprobe, output, options, {audio: true});
  assert.equal(metadata.audio.decodedSamples, 800);
  for (const value of pcm(output)) assert.equal(value, 0);
});

test('final verification rejects valid video with a truncated soundtrack', mediaRequired, async t => {
  const directory = workspace(t);
  const options = {format: 'mp4', fps: 24, frames: 24, width: 64, height: 48};
  const video = await fixtureVideo(directory, options);
  const voice = wave(path.join(directory, 'too-short.wav'), .25, 500);
  const output = path.join(directory, 'misaligned.mp4');
  await runMediaProcess(ffmpeg, ['-v', 'error', '-i', video, '-i', voice, '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-ac', '2', output]);
  await assert.rejects(verifyVideo(ffprobe, output, options, {audio: true}), /could not verify the muxed audio duration/);
});

test('preflights real audio, saved review, and story narration before creating staging', mediaRequired, async t => {
  const directory = workspace(t);
  fs.mkdirSync(path.join(directory, 'audio'));
  wave(path.join(directory, 'audio', 'voice.wav'), .9, 700);
  const input = path.join(directory, 'story.json');
  const output = path.join(directory, 'out.mp4');
  fs.writeFileSync(input, JSON.stringify({...story, narrationAudio: 'voice.wav'}));
  fs.writeFileSync(path.join(directory, 'broken.mp3'), 'invalid audio');
  const {sceneBoundaries} = {sceneBoundaries: boundaries(story)};
  const host = {duration: 1.25, sceneBoundaries};
  const tools = {ffmpeg, ffprobe};
  const warnings = [];
  const tracks = await prepareVideoAudio([{role: 'narration', gain: 1}], {
    story: {...story, narrationAudio: 'voice.wav'}, host, options: {start: 0, end: 1.25},
    settings: {}, tools, assetDirectory: directory, onWarning: message => warnings.push(message)
  });
  assert.equal(tracks[0].durationSeconds, .9);
  assert.match(warnings[0], /tail will be silent/);
  if (findVideoBrowser()) {
    await assert.rejects(exportVideo(input, {output, narration: path.join(directory, 'broken.mp3')}),
      /Invalid narration source/);
    assert.ok(!fs.existsSync(output));
    assert.ok(!fs.readdirSync(directory).some(name => name.startsWith('.video-export-')));
  }
});

for (const format of ['mp4', 'webm']) test('Chrome and FFmpeg export a synchronized story with real audio in ' + format,
    {skip: process.env.VIDEO_BROWSER_TEST !== '1' || !findVideoBrowser() || !ffmpeg || !ffprobe}, async t => {
  const directory = workspace(t);
  const review = timeline();
  const {story: candidate, plan} = planStorySynchronization(story, review);
  assert.ok(candidate);
  const voice = wave(path.join(directory, 'voice.wav'), .9, 600);
  const input = path.join(directory, 'synchronized.json');
  const syncReport = path.join(directory, 'plan.json');
  const audioTimeline = path.join(directory, 'reviewed.json');
  const out = path.join(directory, 'out.' + format);
  for (const [file, content] of [[input, candidate], [syncReport, plan], [audioTimeline, review]]) {
    fs.writeFileSync(file, JSON.stringify(content));
  }
  const stages = [];
  const options = {format, output: out, narration: voice, syncReport, audioTimeline, fps: 24};
  const result = await exportVideo(input, options, {onProgress: event => stages.push(event.stage)});
  assert.equal(result.metadata.audio.codec, format === 'mp4' ? 'aac' : 'opus');
  assert.equal(result.metadata.frames, 22);
  assert.ok(stages.indexOf('muxing') < stages.indexOf('verifying'));
  const previous = fs.readFileSync(out);
  const controller = new AbortController();
  await assert.rejects(exportVideo(input, {...options, overwrite: true}, {
    signal: controller.signal,
    onProgress(event) { if (event.stage === 'muxing') controller.abort(Error('abort during mux stage')); }
  }), /abort during mux stage/);
  assert.deepEqual(fs.readFileSync(out), previous);
  assert.ok(!fs.readdirSync(directory).some(name => name.startsWith('.video-export-')));
  const {data} = await probeMedia(ffprobe, out, {entries: 'stream=codec_type'});
  assert.deepEqual(data.streams.map(item => item.codec_type), ['video', 'audio']);
});

test('narration protection distinguishes full-story overrun, configured trim and partial range', () => {
  const host = {duration: 2};
  const required = {start: .5, end: 1.5, format: 'mp4'};
  const long = {role: 'narration', durationSeconds: 2.2, offset: .1};
  const policy = resolveVideoAudioPolicy({}, 'mp4', [long]);
  assert.throws(() => planVideoAudioTracks([long], host, required, policy), /exceeds the full animation by 0.300 s/);
  const warnings = [];
  const allowed = resolveVideoAudioPolicy({allowAudioTrim: true}, 'mp4', [long]);
  planVideoAudioTracks([long], host, required, allowed, message => warnings.push(message));
  assert.match(warnings[0], /Approved narration trim removes 0.300 s/);
  assert.match(warnings[1], /partial video range/);
  const trimmed = {...long, trimStart: .2, trimEnd: 2.1};
  assert.equal(planVideoAudioTracks([trimmed], host, required, policy)[0].trackEnd, 2);
  assert.throws(() => planVideoAudioTracks([{...long, durationSeconds: 1}], host, required,
    resolveVideoAudioPolicy({audioPolicy: 'strict-match'}, 'mp4', [long])), /Strict narration match/);
  assert.throws(() => planVideoAudioTracks([{...long, offset: 2}], host, required, allowed), /Invalid narration offset/);
  assert.throws(() => planVideoAudioTracks([{...trimmed, fadeOut: 2}], host, required, policy), /fades exceed/);
  assert.throws(() => resolveVideoAudioPolicy({audioBitrate: 300}, 'webm', [long]), /32 to 256/);
});

test('real FFmpeg offset, loop, fades and narration ducking preserve the PCM timeline', mediaRequired, async t => {
  const directory = workspace(t);
  const options = {format: 'mp4', fps: 24, frames: 48, width: 64, height: 48, start: 0, end: 2};
  const video = await fixtureVideo(directory, options);
  const narration = {role: 'narration', file: wave(path.join(directory, 'voice.wav'), .8, 510), format: 'wav',
    gain: 1, offset: .5, durationSeconds: .8, fadeIn: .1};
  const music = {role: 'music', file: wave(path.join(directory, 'music.wav'), .32, 900), format: 'wav',
    gain: .25, durationSeconds: .32, loop: true, fadeOut: .3};
  const audioPolicy = resolveVideoAudioPolicy({duckMusic: true, audioBitrate: 96}, 'mp4', [narration, music]);
  const prepared = planVideoAudioTracks([narration, music], {duration: 2}, options, audioPolicy);
  const output = path.join(directory, 'ducked.mp4');
  await muxVideoAudio(ffmpeg, video, output, prepared, {...options, audioPolicy});
  const metadata = await verifyVideo(ffprobe, output, options, {audio: true});
  assert.equal(metadata.audio.durationSeconds, 2);
  const samples = pcm(output);
  assert.ok(amplitude(samples, 510, .2, .35) < .01, 'offset inserts silence before speech');
  assert.ok(amplitude(samples, 510, .52, .55) < amplitude(samples, 510, .7, .85) * .75, 'voice fades in');
  assert.ok(amplitude(samples, 900, .7, .85) < amplitude(samples, 900, .18, .28) * .75, 'music ducks beneath narration');
  assert.ok(amplitude(samples, 900, 1.58, 1.67) > .035, 'music continues after its first source cycle');
  assert.ok(amplitude(samples, 900, 1.93, 1.98) < amplitude(samples, 900, 1.58, 1.67) * .5, 'music fades at the ending');
});

test('multiplex-only uses provenance and fails closed on existing audio or a changed recording', mediaRequired, async t => {
  const directory = workspace(t);
  const options = {format: 'mp4', fps: 24, frames: 30, width: 64, height: 48, start: 0, end: 1.25};
  const input = await fixtureVideo(directory, options);
  const voice = wave(path.join(directory, 'voice.wav'), 1, 500);
  const storyFile = path.join(directory, 'story.json');
  fs.writeFileSync(storyFile, JSON.stringify(story));
  const provenance = path.join(directory, 'render-provenance.json');
  fs.writeFileSync(provenance, JSON.stringify({schemaVersion: 1, videoFingerprint: await mediaFingerprint(input),
    storyFingerprint: synchronizationFingerprint(story), storyDuration: 1.25, ...options}));
  const out = path.join(directory, 'mixed.mp4');
  const settings = {output: out, narration: voice};
  await assert.rejects(multiplexVideo(input, storyFile, settings), /--video-provenance/);
  await assert.rejects(multiplexVideo(input, undefined, {...settings, output: input}), /different from the original/);
  const audio = timeline(story, 1);
  audio.audioFingerprint = await mediaFingerprint(voice);
  const reviewed = path.join(directory, 'review.json');
  fs.writeFileSync(reviewed, JSON.stringify(audio));
  await multiplexVideo(input, storyFile, {...settings, videoProvenance: provenance, audioTimeline: reviewed});
  assert.equal(videoDigest(input), videoDigest(out));
  const next = path.join(directory, 'next.mp4');
  await assert.rejects(multiplexVideo(out, undefined, {...settings, output: next}), /--replace-audio/);
  const result = await multiplexVideo(out, undefined, {...settings, output: next, replaceAudio: true});
  assert.equal(result.metadata.audio.codec, 'aac');
  assert.equal(videoDigest(out), videoDigest(next));
  wave(voice, 1, 1100);
  await assert.rejects(multiplexVideo(input, storyFile, {...settings, output: path.join(directory, 'wrong.mp4'),
    videoProvenance: provenance, audioTimeline: reviewed}), /fingerprint differs/);
  await assert.rejects(multiplexVideo(out, storyFile, {...settings, output: path.join(directory, 'stale.mp4'),
    videoProvenance: provenance, replaceAudio: true}), /provenance differs/);
  assert.ok(!fs.readdirSync(directory).some(name => name.startsWith('.video-export-')));
});

test('narration overrun fails before staging even when the selected video range is intentionally short',
    {skip: !findVideoBrowser() || !ffmpeg || !ffprobe}, async t => {
  const directory = workspace(t);
  const voice = wave(path.join(directory, 'voice.wav'), 2, 500);
  const input = path.join(directory, 'story.json');
  fs.writeFileSync(input, JSON.stringify(story));
  const stages = [];
  await assert.rejects(exportVideo(input, {output: path.join(directory, 'never.mp4'), narration: voice, start: .1, end: .5}, {
    onProgress: value => stages.push(value.stage)
  }), /exceeds the full animation by 0.750 s/);
  assert.ok(!stages.includes('initializing') && !stages.includes('rendering'));
  assert.deepEqual(fs.readdirSync(directory).sort(), ['story.json', 'voice.wav']);
});

test('40-second offline workshop pipeline with real narration and saved timestamp fixtures',
    {skip: process.env.VIDEO_BROWSER_TEST !== '1' || !findVideoBrowser() || !ffmpeg || !ffprobe, timeout: 180000}, async t => {
  const directory = workspace(t);
  const original = JSON.parse(fs.readFileSync(new URL('../stories/Faster-Is-Slower-Paradox.json', import.meta.url)));
  const voice = path.resolve('assets/audio', original.narrationAudio);
  const started = performance.now();
  const recording = await analyzeAudio(voice, {waveform: true, silence: true, resolution: 25});
  assert.equal(recording.status, 'ok');
  assert.equal(recording.durationSeconds, 40);
  assert.equal(recording.waveform.buckets.length, 1000);
  // Use authored timings as deterministic saved recognition fixtures. This does not run Whisper.
  const transcription = {status: 'ok', filename: recording.filename, audioFingerprint: recording.audioFingerprint,
    durationSeconds: recording.durationSeconds, provider: 'saved-fixture', configuredLanguage: 'en',
    transcript: original.narration.map(([, , text]) => text).join('\n'),
    segments: original.narration.map(([startSeconds, endSeconds, text], index) => ({
      id: 'fixture-' + index, startSeconds, endSeconds, text, timingValid: true
    }))};
  const alignment = await alignTranscript(original.narration.map(([, , text]) => text), {transcription, language: 'en'});
  assert.equal(alignment.metrics.scriptCoverage, 1);
  assert.equal(alignment.audioFingerprint, recording.audioFingerprint);
  const studio = createAudioTimelineState();
  studio.importReport(JSON.stringify(recording));
  studio.importReport(JSON.stringify(transcription));
  studio.importReport(JSON.stringify(alignment));
  studio.setAudio({filename: recording.filename, durationSeconds: recording.durationSeconds, audioFingerprint: recording.audioFingerprint});
  for (const cue of studio.cues) studio.approve(cue.id);
  const registry = loadAssetRegistry();
  const compile = candidate => compileAnimationStory(candidate, {registry});
  const source = compile(original);
  const review = studio.export({storyTitle: original.title, storyFingerprint: synchronizationFingerprint(original),
    animationDuration: source.scene.duration, sceneBoundaries: (source.timeline?.scenes ?? original.scenes).map(({id, start, end}) => ({id, start, end}))});
  const synchronized = planStorySynchronization(original, review, {replaceNarration: true, replaceSubtitles: true}, compile);
  assert.equal(synchronized.plan.status, 'valid', JSON.stringify(synchronized.plan.errors));
  assert.equal(compile(synchronized.story).scene.duration, 40);
  const files = {story: path.join(directory, 'synced.json'), plan: path.join(directory, 'plan.json'),
    review: path.join(directory, 'review.json'), provenance: path.join(directory, 'render.json')};
  for (const [file, json] of [[files.story, synchronized.story], [files.plan, synchronized.plan], [files.review, review]]) {
    fs.writeFileSync(file, JSON.stringify(json));
  }
  const music = wave(path.join(directory, 'music.wav'), 1.1, 320);
  const audioSettings = {narration: voice, audioTimeline: files.review, syncReport: files.plan, audioPolicy: 'strict-match'};
  const mp4 = await exportVideo(files.story, {...audioSettings, output: path.join(directory, 'full.mp4'), width: 180, fps: 24,
    provenance: files.provenance});
  const webm = await exportVideo(files.story, {...audioSettings, output: path.join(directory, 'full.webm'), width: 180, fps: 24,
    music, loopMusic: true, musicGain: .12});
  const muxed = await multiplexVideo(mp4.output, files.story, {...audioSettings, output: path.join(directory, 'muxed.mp4'),
    videoProvenance: files.provenance, replaceAudio: true, music, loopMusic: true});
  for (const result of [mp4, webm, muxed]) {
    assert.deepEqual([result.metadata.frames, result.metadata.fps, result.metadata.audio.sampleRateHz, result.metadata.audio.channels],
      [960, 24, 48000, 2]);
    assert.ok(Math.abs(result.metadata.audio.durationSeconds - 40) < .001);
  }
  assert.equal(videoDigest(mp4.output), videoDigest(muxed.output));
  t.diagnostic(JSON.stringify({seconds: (performance.now() - started) / 1000,
    mp4: {elapsed: mp4.elapsed, rendering: mp4.renderSeconds, ...mp4.metadata},
    webm: {elapsed: webm.elapsed, rendering: webm.renderSeconds, ...webm.metadata},
    multiplex: {elapsed: muxed.elapsed, ...muxed.metadata}}));
});
