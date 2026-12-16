import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {buildVideoCaptureHost} from '../../generate.mjs';
import {openVideoCapture} from './frame-capture.mjs';
import {checkVideoEncoder, findVideoTools, startVideoEncoder, verifyVideo} from './video-encoder.mjs';
import {resolveVideoAudioOptions, resolveVideoAudioPolicy, resolveVideoOptions, videoFitLayout, videoOutputFormat, videoStoryHasAudio} from './video-options.mjs';
import {muxVideoAudio, prepareVideoAudio} from './video-audio.mjs';
import {mediaFingerprint} from '../media/media-fingerprint.mjs';
import {synchronizationFingerprint} from '../audio/synchronization-time.js';

const videoDirectory = fileURLToPath(new URL('../../videos/', import.meta.url));

export async function checkOutput(file, overwrite) {
  try {
    const current = await fs.lstat(file);
    if (!current.isFile()) throw Error('Output must be a regular file path: ' + file);
    if (!overwrite) throw Error('Output already exists: ' + file + '. Use --overwrite to replace it.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function publishVideo(staged, output, overwrite, signal) {
  await checkOutput(output, overwrite);
  signal?.throwIfAborted();
  if (overwrite) {
    await fs.rename(staged, output);
    return;
  }
  try {
    await fs.link(staged, output);
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('Output already exists: ' + output + '. Use --overwrite to replace it.');
    throw error;
  }
}

export async function preflightVideoProvenance(file, output) {
  if (file === undefined) return;
  if (typeof file !== 'string' || !/\.json$/i.test(file) || path.resolve(file) === output) {
    throw Error('Choose a new JSON path for video provenance.');
  }
  await checkOutput(path.resolve(file), false);
}

export async function publishVideoWithProvenance(staged, output, {overwrite, signal, provenance, record}) {
  if (provenance === undefined) return publishVideo(staged, output, overwrite, signal);
  const report = path.resolve(provenance);
  const fingerprint = await mediaFingerprint(staged, {signal});
  await fs.writeFile(report, JSON.stringify({schemaVersion: 1, videoFingerprint: fingerprint, ...record}, null, 2) + '\n',
    {flag: 'wx'});
  try {
    await publishVideo(staged, output, overwrite, signal);
  } catch (error) {
    await fs.rm(report, {force: true});
    throw error;
  }
}

export async function exportVideo(storyFile, settings = {}, {
  signal, env, assetDirectory, onProgress = () => {}, onWarning = () => {}
} = {}) {
  const startedAt = performance.now();
  signal?.throwIfAborted();
  const format = videoOutputFormat(settings.output, settings.format);
  const output = settings.output === undefined ?
    path.join(videoDirectory, path.basename(storyFile, path.extname(storyFile)) + '.' + format) : path.resolve(settings.output);

  let story;
  onProgress({stage: 'validating', output});
  try {
    story = JSON.parse(await fs.readFile(storyFile, {encoding: 'utf8', signal}));
  } catch (error) {
    signal?.throwIfAborted();
    throw Error(error instanceof SyntaxError ? 'Invalid story JSON: ' + error.message :
      'Cannot read story ' + storyFile + ': ' + error.message, {cause: error});
  }
  const host = buildVideoCaptureHost(story, {assetDirectory});
  const options = resolveVideoOptions({...settings, format}, host);
  const audio = resolveVideoAudioOptions(settings);
  const audioPolicy = resolveVideoAudioPolicy(settings, format, audio);
  const details = {title: story.title, ...options, output, storyDuration: host.duration};
  if (videoStoryHasAudio(story)) {
    onWarning(audio.length ? 'Video sound uses the selected audio files. Browser speech and synthesized story audio are outside the mix.' :
      'This story contains audio cues. The default export is silent and includes any visual captions.');
  }
  await checkOutput(output, settings.overwrite);
  await preflightVideoProvenance(settings.provenance, output);
  signal?.throwIfAborted();
  onProgress({stage: 'checking-tools', ...details});
  const tools = findVideoTools(env);
  await checkVideoEncoder(tools, format, {signal, audio: audio.length > 0});
  const audioTracks = await prepareVideoAudio(audio, {story, host, settings, options, tools, assetDirectory, env, signal, onWarning});

  let profile, staging, frameDirectory, browser, encoder, frames = 0, renderingAt;
  function progress(stage) {
    const elapsed = (performance.now() - startedAt) / 1000;
    const remaining = renderingAt && frames && frames < options.frames ?
      (performance.now() - renderingAt) / 1000 * (options.frames - frames) / frames : undefined;
    onProgress({stage, ...details, framesRendered: frames, elapsed, remaining, frameDirectory});
  }
  try {
    signal?.throwIfAborted();
    await fs.mkdir(path.dirname(output), {recursive: true});
    staging = await fs.mkdtemp(path.join(path.dirname(output), '.video-export-'));
    const temporaryVideo = path.join(staging, 'capture.' + format);
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'animation-chromium-'));
    if (settings.keepFrames) frameDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'animation-frames-'));
    progress('initializing');
    browser = await openVideoCapture(tools.browser, profile, host.html, {signal});
    if (Math.abs(browser.duration - host.duration) > 1e-9) {
      throw Error('The capture host and compiler disagree on story duration.');
    }
    const layout = videoFitLayout(host.width, host.height, options.width, options.height, options.fit);
    encoder = startVideoEncoder(tools.ffmpeg, options, temporaryVideo, {signal});
    renderingAt = performance.now();
    progress('rendering');
    const digits = String(options.frames).length;
    for (let index = 0; index < options.frames; index++) {
      signal?.throwIfAborted();
      const frame = await browser.frame(index, options, layout);
      if (frameDirectory) {
        const name = 'frame-' + String(index + 1).padStart(digits, '0') + '.png';
        const target = path.join(frameDirectory, name);
        try {
          await fs.writeFile(target + '.part', frame, {flag: 'wx', signal});
          await fs.rename(target + '.part', target);
        } catch (error) {
          await fs.rm(target + '.part', {force: true});
          throw error;
        }
      }
      await encoder.frame(frame);
      frames++;
      progress('rendering');
    }
    const renderSeconds = (performance.now() - renderingAt) / 1000;
    progress('encoding');
    await encoder.finish();
    await browser.close();
    let stagedOutput = temporaryVideo;
    if (audioTracks.length) {
      progress('muxing');
      stagedOutput = path.join(staging, 'muxed.' + format);
      await muxVideoAudio(tools.ffmpeg, temporaryVideo, stagedOutput, audioTracks, {...options, audioPolicy}, {signal});
    }
    progress('verifying');
    const metadata = await verifyVideo(tools.ffprobe, stagedOutput, options, {signal, audio: audioTracks.length > 0});
    signal?.throwIfAborted();
    await publishVideoWithProvenance(stagedOutput, output, {
      overwrite: settings.overwrite, signal, provenance: settings.provenance,
      record: {storyFingerprint: synchronizationFingerprint(story), storyDuration: host.duration,
        start: options.start, end: options.end, frames: options.frames, fps: options.fps, format}
    });
    const result = {...details, metadata, frameDirectory, renderSeconds, elapsed: (performance.now() - startedAt) / 1000,
      ...(audioTracks.length && {audioTracks})};
    onProgress({stage: 'complete', ...result, framesRendered: frames});
    return result;
  } catch (error) {
    if (error.code === 'ENOSPC' || /no space left on device/i.test(error.message)) {
      throw Error('Video export ran out of disk space. Free space or choose a smaller output and try again.', {cause: error});
    }
    throw error;
  } finally {
    try {
      const closed = await Promise.allSettled([browser?.close(), encoder?.close()]);
      for (const result of closed) if (result.status === 'rejected') onWarning('Process cleanup failed: ' + result.reason.message);
    } finally {
      const dirs = [profile, staging].filter(Boolean);
      const cleaned = await Promise.allSettled(dirs.map(directory => fs.rm(directory, {
        recursive: true, force: true, maxRetries: 3
      })));
      for (const [index, result] of cleaned.entries()) if (result.status === 'rejected') {
        onWarning('Could not remove temporary files at ' + dirs[index] + ': ' + result.reason.message);
      }
    }
  }
}
