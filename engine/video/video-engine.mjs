import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {buildVideoCaptureHost} from '../../generate.mjs';
import {openVideoCapture} from './frame-capture.mjs';
import {checkVideoEncoder, findVideoTools, startVideoEncoder, verifyVideo} from './video-encoder.mjs';
import {resolveVideoOptions, videoFitLayout, videoOutputFormat, videoStoryHasAudio} from './video-options.mjs';

const videoDirectory = fileURLToPath(new URL('../../videos/', import.meta.url));

async function checkOutput(file, overwrite) {
  try {
    const current = await fs.lstat(file);
    if (!current.isFile()) throw Error('Output must be a regular file path: ' + file);
    if (!overwrite) throw Error('Output already exists: ' + file + '. Use --overwrite to replace it.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function publishVideo(staged, output, overwrite, signal) {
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
  const details = {title: story.title, ...options, output, storyDuration: host.duration};
  if (videoStoryHasAudio(story)) {
    onWarning('This story contains audio cues. VIDEO-01 exports silent video and includes any visual captions.');
  }
  await checkOutput(output, settings.overwrite);
  signal?.throwIfAborted();
  onProgress({stage: 'checking-tools', ...details});
  const tools = findVideoTools(env);
  await checkVideoEncoder(tools, format, {signal});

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
    progress('verifying');
    const metadata = await verifyVideo(tools.ffprobe, temporaryVideo, options, {signal});
    signal?.throwIfAborted();
    await publishVideo(temporaryVideo, output, settings.overwrite, signal);
    const result = {...details, metadata, frameDirectory, renderSeconds, elapsed: (performance.now() - startedAt) / 1000};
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
