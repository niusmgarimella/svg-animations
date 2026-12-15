import fs from 'node:fs';
import path from 'node:path';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';

const execVideoFile = promisify(execFile);
const videoCodecs = {mp4: ['libx264', 'h264'], webm: ['libvpx-vp9', 'vp9']};
const videoCrf = {mp4: {low: 29, medium: 23, high: 18}, webm: {low: 40, medium: 33, high: 25}};

function findVideoExecutable(candidates, env) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const files = path.isAbsolute(candidate) || /[\\/]/.test(candidate) ? [path.resolve(candidate)] :
      (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean).flatMap(directory =>
        process.platform === 'win32' && !path.extname(candidate) ? [path.join(directory, candidate + '.exe')] :
          [path.join(directory, candidate)]);
    for (const file of files) {
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch { /* Check the next candidate. */ }
    }
  }
  return undefined;
}

export function findVideoBrowser(env = process.env) {
  const localChrome = {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'],
    win32: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)
      .map(directory => path.join(directory, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  };
  return findVideoExecutable(env.CHROME_BIN ? [env.CHROME_BIN] : [
    'chromium', 'chromium-browser', 'google-chrome', 'chrome', ...(localChrome[process.platform] ?? [])
  ], env);
}

export function findVideoTools(env = process.env) {
  const configured = (key, defaults) => env[key] ? [env[key]] : defaults;
  const browser = findVideoBrowser(env);
  const ffmpeg = findVideoExecutable(configured('FFMPEG_BIN', ['ffmpeg']), env);
  const ffprobe = findVideoExecutable(configured('FFPROBE_BIN', ['ffprobe']), env);
  const missing = [
    !browser && 'Chromium or Google Chrome (CHROME_BIN)',
    !ffmpeg && 'FFmpeg (FFMPEG_BIN)',
    !ffprobe && 'FFprobe (FFPROBE_BIN)'
  ].filter(Boolean);
  if (missing.length) throw Error('Missing video tools: ' + missing.join(', ') + '. Install the tools or set the indicated executable paths.');
  return {browser, ffmpeg, ffprobe};
}

export async function checkVideoEncoder(tools, format, {signal} = {}) {
  const codec = videoCodecs[format][0];
  const {stdout} = await execVideoFile(tools.ffmpeg, ['-hide_banner', '-encoders'],
    {signal, timeout: 15000, maxBuffer: 2 * 1024 * 1024});
  if (!stdout.split('\n').some(line => line.trim().split(/\s+/)[1] === codec)) {
    throw Error('This FFmpeg build lacks the ' + codec + ' encoder required for ' + format.toUpperCase() + '.');
  }
  await execVideoFile(tools.ffprobe, ['-version'], {signal, timeout: 15000, maxBuffer: 2 * 1024 * 1024});
}

export function videoEncoderArgs(options, file) {
  const {fps, quality, format} = options;
  const encoder = videoCodecs[format][0];
  const qualityArgs = format === 'mp4' ? ['-preset', 'medium', '-movflags', '+faststart'] :
    ['-b:v', '0', '-deadline', 'good', '-cpu-used', '3'];
  return ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'image2pipe',
    '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0', '-map', '0:v:0', '-an', '-sn', '-dn',
    '-c:v', encoder, '-crf', String(videoCrf[format][quality]), '-pix_fmt', 'yuv420p',
    ...qualityArgs, '-f', format, file];
}

export function startVideoEncoder(ffmpeg, options, file, {signal} = {}) {
  signal?.throwIfAborted();
  const child = spawn(ffmpeg, videoEncoderArgs(options, file), {windowsHide: true, stdio: ['pipe', 'ignore', 'pipe']});
  let stderr = '', ended, spawnError, inputError, killTimer;
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
  child.stdin.on('error', error => { inputError = error; });
  child.once('error', error => { spawnError = error; });
  const exit = new Promise(resolve => {
    child.once('close', (code, exitSignal) => {
      ended = {code, exitSignal};
      clearTimeout(killTimer);
      signal?.removeEventListener('abort', abort);
      resolve(ended);
    });
  });
  function abort() {
    if (ended) return;
    child.stdin.destroy();
    child.kill('SIGTERM');
    killTimer ??= setTimeout(() => child.kill('SIGKILL'), 2500);
  }
  signal?.addEventListener('abort', abort, {once: true});
  function failure() {
    signal?.throwIfAborted();
    const reason = stderr.trim() || spawnError?.message || inputError?.message ||
      ('exit ' + (ended?.exitSignal ?? ended?.code ?? 'unknown'));
    return Error('FFmpeg failed: ' + reason);
  }
  return {
    async frame(bytes) {
      signal?.throwIfAborted();
      if (ended || inputError || child.stdin.destroyed) {
        await exit;
        throw failure();
      }
      try {
        // Waiting for the write callback bounds buffering to the current frame.
        await new Promise((resolve, reject) => child.stdin.write(bytes, error => error ? reject(error) : resolve()));
      } catch {
        if (!signal?.aborted) await exit;
        throw failure();
      }
    },
    async finish() {
      child.stdin.end();
      await exit;
      signal?.throwIfAborted();
      if (spawnError || ended.code !== 0) throw failure();
    },
    async close() {
      if (ended) return;
      abort();
      await exit;
    }
  };
}

export async function verifyVideo(ffprobe, file, options, {signal} = {}) {
  const {stdout} = await execVideoFile(ffprobe, [
    '-v', 'error', '-count_packets', '-show_entries',
    'stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,r_frame_rate,nb_read_packets:format=duration,size',
    '-of', 'json', file
  ], {signal, maxBuffer: 2 * 1024 * 1024});
  const {streams, format} = JSON.parse(stdout);
  const video = streams?.find(stream => stream.codec_type === 'video');
  const rational = value => {
    const [numerator, denominator] = (value ?? '').split('/').map(Number);
    return numerator / denominator;
  };
  const fps = rational(video?.avg_frame_rate) || rational(video?.r_frame_rate);
  const duration = Number(format?.duration);
  const size = Number(format?.size);
  if (!video || streams.length !== 1 || video.codec_name !== videoCodecs[options.format][1] ||
      video.width !== options.width || video.height !== options.height || video.pix_fmt !== 'yuv420p' ||
      fps !== options.fps || Number(video.nb_read_packets) !== options.frames ||
      !Number.isFinite(duration) || Math.abs(duration - options.frames / fps) > 1 / fps + .001 ||
      !Number.isSafeInteger(size) || size <= 0) {
    throw Error('FFprobe could not verify the encoded video. Expected ' + options.frames + ' frames at ' +
      options.fps + ' FPS and ' + options.width + '×' + options.height + ' in ' + options.format.toUpperCase() + '.');
  }
  return {duration, fps, width: video.width, height: video.height, codec: video.codec_name, size, frames: options.frames};
}
