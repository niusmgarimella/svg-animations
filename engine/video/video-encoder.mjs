import path from 'node:path';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {findFFmpeg} from '../media/ffmpeg.mjs';
import {findMediaExecutable, findFFprobe, runFFprobe, probeMedia} from '../media/ffprobe.mjs';
import {readDecodedAudioSamples} from '../media/ffprobe-samples.mjs';
import {checkVideoAudioEncoder, videoAudioCodecs, videoAudioSampleRate} from './video-audio.mjs';

const execVideoFile = promisify(execFile);
const videoCodecs = {mp4: ['libx264', 'h264'], webm: ['libvpx-vp9', 'vp9']};
const videoCrf = {mp4: {low: 29, medium: 23, high: 18}, webm: {low: 40, medium: 33, high: 25}};

export function videoStreamDuration(stream) {
  const reported = Number(stream?.duration);
  if (Number.isFinite(reported) && reported > 0) return reported;
  const clock = stream?.tags?.DURATION;
  if (typeof clock !== 'string' || !/^\d+:\d{2}:\d{2}(?:\.\d+)?$/.test(clock)) return NaN;
  const [hours, minutes, seconds] = clock.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function findVideoBrowser(env = process.env) {
  const localChrome = {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'],
    win32: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)
      .map(directory => path.join(directory, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  };
  return findMediaExecutable(env.CHROME_BIN ? [env.CHROME_BIN] : [
    'chromium', 'chromium-browser', 'google-chrome', 'chrome', ...(localChrome[process.platform] ?? [])
  ], env);
}

export function findVideoTools(env = process.env) {
  const browser = findVideoBrowser(env);
  const ffmpeg = findFFmpeg(env);
  const ffprobe = findFFprobe(env);
  const missing = [
    !browser && 'Chromium or Google Chrome (CHROME_BIN)',
    !ffmpeg && 'FFmpeg (FFMPEG_BIN)',
    !ffprobe && 'FFprobe (FFPROBE_BIN)'
  ].filter(Boolean);
  if (missing.length) throw Error('Missing video tools: ' + missing.join(', ') + '. Install the tools or set the indicated executable paths.');
  return {browser, ffmpeg, ffprobe};
}

export async function checkVideoEncoder(tools, format, {signal, audio = false} = {}) {
  const codec = videoCodecs[format][0];
  const {stdout} = await execVideoFile(tools.ffmpeg, ['-hide_banner', '-encoders'],
    {signal, timeout: 15000, maxBuffer: 2 * 1024 * 1024});
  if (!stdout.split('\n').some(line => line.trim().split(/\s+/)[1] === codec)) {
    throw Error('This FFmpeg build lacks the ' + codec + ' encoder required for ' + format.toUpperCase() + '.');
  }
  if (audio) checkVideoAudioEncoder(format, stdout);
  await runFFprobe(tools.ffprobe, ['-version'], {signal, timeout: 15000});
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

export async function verifyVideo(ffprobe, file, options, {signal, audio = false} = {}) {
  const {data: {streams, format}, diagnostics} = await probeMedia(ffprobe, file, {
    args: ['-protocol_whitelist', 'file', '-count_packets'],
    entries: 'stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,r_frame_rate,nb_read_packets,start_time,duration,sample_rate,channels:stream_tags=DURATION:format=duration,size,format_name',
    signal
  });
  const video = streams?.find(stream => stream.codec_type === 'video');
  const rational = value => {
    const [numerator, denominator] = (value ?? '').split('/').map(Number);
    return numerator / denominator;
  };
  const fps = rational(video?.avg_frame_rate) || rational(video?.r_frame_rate);
  const duration = Number(format?.duration);
  const size = Number(format?.size);
  const expectedDuration = options.frames / options.fps;
  const videoDuration = videoStreamDuration(video);
  if (diagnostics.trim() || !video || streams.length !== (audio ? 2 : 1) ||
      !format?.format_name?.split(',').includes(options.format) || video.codec_name !== videoCodecs[options.format][1] ||
      video.width !== options.width || video.height !== options.height || video.pix_fmt !== 'yuv420p' ||
      fps !== options.fps || Number(video.nb_read_packets) !== options.frames ||
      Number.isFinite(videoDuration) && Math.abs(videoDuration - expectedDuration) > .002 ||
      !Number.isFinite(duration) || Math.abs(duration - expectedDuration) > 1 / fps + .001 ||
      !Number.isSafeInteger(size) || size <= 0) {
    throw Error('FFprobe could not verify the encoded video. Expected ' + options.frames + ' frames at ' +
      options.fps + ' FPS and ' + options.width + '×' + options.height + ' in ' + options.format.toUpperCase() + '.');
  }
  const verified = {duration, fps, width: video.width, height: video.height, codec: video.codec_name, size, frames: options.frames};
  if (!audio) return verified;

  const stream = streams.find(item => item.codec_type === 'audio');
  const packetCount = Number(stream?.nb_read_packets);
  const audioStart = Number(stream?.start_time);
  const videoStart = Number(video.start_time);
  const sampleRateHz = Number(stream?.sample_rate);
  const channels = stream?.channels;
  const startTolerance = options.format === 'webm' ? .010 : .002;
  if (!stream || stream.codec_name !== videoAudioCodecs[options.format][1] ||
      sampleRateHz !== videoAudioSampleRate || channels !== 2 ||
      !Number.isSafeInteger(packetCount) || packetCount < 1 ||
      !Number.isFinite(audioStart) || !Number.isFinite(videoStart) ||
      Math.abs(videoStart) > .002 || Math.abs(audioStart - videoStart) > startTolerance) {
    throw Error('FFprobe could not verify the muxed audio codec, channel layout or start time.');
  }
  const samples = await readDecodedAudioSamples(ffprobe, file, ['-protocol_whitelist', 'file', '-select_streams', 'a:0'], {signal});
  const expectedSamples = Math.round(expectedDuration * sampleRateHz);
  // MP4 can retain partial AAC frame padding. Opus discard padding preserves the sample count.
  const allowedPadding = options.format === 'mp4' ? 1024 : 1;
  const presentedDuration = Number(stream.duration);
  if (!Number.isSafeInteger(samples) || samples <= 0 || samples < expectedSamples - 1 ||
      samples > expectedSamples + allowedPadding ||
      Number.isFinite(presentedDuration) && Math.abs(presentedDuration - expectedDuration) > .002) {
    throw Error('FFprobe could not verify the muxed audio duration. Expected ' + expectedSamples +
      ' samples at ' + sampleRateHz + ' Hz, measured ' + samples + '.');
  }
  return {...verified, audio: {codec: stream.codec_name, channels, sampleRateHz, startSeconds: audioStart,
    durationSeconds: Number.isFinite(presentedDuration) ? presentedDuration : samples / sampleRateHz, decodedSamples: samples}};
}
