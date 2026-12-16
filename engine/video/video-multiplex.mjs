import fs from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {describeVideoStory} from '../../generate.mjs';
import {findFFmpeg} from '../media/ffmpeg.mjs';
import {findFFprobe, probeMedia} from '../media/ffprobe.mjs';
import {mediaFingerprint} from '../media/media-fingerprint.mjs';
import {runMediaProcess} from '../media/media-process.mjs';
import {synchronizationFingerprint} from '../audio/synchronization-time.js';
import {checkOutput, preflightVideoProvenance, publishVideoWithProvenance} from './video-engine.mjs';
import {verifyVideo, videoStreamDuration} from './video-encoder.mjs';
import {checkVideoAudioEncoder, muxVideoAudio, prepareVideoAudio} from './video-audio.mjs';
import {resolveVideoAudioOptions, resolveVideoAudioPolicy, videoOutputFormat} from './video-options.mjs';

async function inspectMuxVideo(ffprobe, file, format, signal) {
  const {data: {streams, format: container}, diagnostics} = await probeMedia(ffprobe, file, {
    args: ['-protocol_whitelist', 'file', '-count_packets'],
    entries: 'stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,r_frame_rate,nb_read_packets,start_time,duration:stream_tags=DURATION:format=format_name,duration',
    signal
  });
  const video = streams?.find(item => item.codec_type === 'video');
  const audio = streams?.some(item => item.codec_type === 'audio');
  const frames = Number(video?.nb_read_packets);
  const rate = expression => {
    const [num, denom] = (expression ?? '').split('/').map(Number);
    return num / denom;
  };
  const fps = rate(video?.avg_frame_rate) || rate(video?.r_frame_rate);
  const duration = frames / fps;
  const signaled = videoStreamDuration(video) || Number(container?.duration);
  if (diagnostics.trim() || !video || streams.length !== (audio ? 2 : 1) || !container?.format_name?.split(',').includes(format) ||
      video.codec_name !== (format === 'mp4' ? 'h264' : 'vp9') || video.pix_fmt !== 'yuv420p' ||
      !Number.isSafeInteger(video.width) || !Number.isSafeInteger(video.height) ||
      !Number.isSafeInteger(frames) || frames <= 0 || !(fps > 0) || !Number.isFinite(duration) ||
      !Number.isFinite(signaled) || Math.abs(signaled - duration) > 1 / fps + .002 ||
      !Number.isFinite(Number(video.start_time)) || Math.abs(Number(video.start_time)) > .002) {
    throw Error('Multiplex-only requires a compatible zero-based H.264 MP4 or VP9 WebM with a verifiable frame rate and duration.');
  }
  return {audio, frames, fps, duration, width: video.width, height: video.height, format};
}

async function checkMuxProvenance(file, input, media, fingerprint, storyDuration, signal) {
  const info = await fs.stat(file);
  if (!info.isFile() || info.size > 1024 * 1024) throw Error('Choose a local video provenance JSON file up to 1 MiB.');
  const record = JSON.parse(await fs.readFile(file, {encoding: 'utf8', signal}));
  if (record?.schemaVersion !== 1 || record.videoFingerprint !== await mediaFingerprint(input, {signal}) ||
      record.format !== media.format || record.frames !== media.frames || record.fps !== media.fps ||
      !Number.isFinite(record.storyDuration) || !Number.isFinite(record.start) || !Number.isFinite(record.end) ||
      record.start < 0 || record.end <= record.start || record.end > record.storyDuration ||
      Math.abs(record.end - record.start - media.duration) > 1 / media.fps + .001 ||
      fingerprint && (record.storyFingerprint !== fingerprint || record.storyDuration !== storyDuration)) {
    throw Error('Video provenance differs from the existing video or selected story. Render the current story again.');
  }
  return record;
}

export async function multiplexVideo(inputFile, storyFile, settings = {}, {
  env, signal, assetDirectory, onWarning = () => {}, onProgress = () => {}
} = {}) {
  const started = performance.now();
  signal?.throwIfAborted();
  if (settings.output === undefined) throw Error('Multiplex-only requires an explicit new output path.');
  if (['fps', 'width', 'height', 'preset', 'quality', 'fit', 'start', 'end', 'keepFrames'].some(key => settings[key] !== undefined)) {
    throw Error('Multiplex-only preserves the source frames and range. Omit rendering settings.');
  }
  const input = path.resolve(inputFile);
  const output = path.resolve(settings.output);
  const sourceInfo = await fs.stat(input);
  if (!sourceInfo.isFile()) throw Error('Choose an existing regular video file.');
  const outputInfo = await fs.stat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (input === output || outputInfo?.ino === sourceInfo.ino && outputInfo.dev === sourceInfo.dev) {
    throw Error('Choose an output different from the original video.');
  }
  const format = videoOutputFormat(input, settings.format);
  videoOutputFormat(output, format);
  await checkOutput(output, settings.overwrite);
  await preflightVideoProvenance(settings.provenance, output);
  const tracks = resolveVideoAudioOptions(settings);
  const audioPolicy = resolveVideoAudioPolicy(settings, format, tracks);
  if (!tracks.length) throw Error('Select at least one audio source for multiplex-only export.');
  const ffmpeg = findFFmpeg(env);
  const ffprobe = findFFprobe(env);
  if (!ffmpeg || !ffprobe) throw Error('Multiplex-only requires local FFmpeg and FFprobe.');
  const tools = {ffmpeg, ffprobe};
  const source = await inspectMuxVideo(ffprobe, input, format, signal);
  if (source.audio && !settings.replaceAudio) throw Error('The source already has audio. Pass --replace-audio to replace it.');
  if (!storyFile && (settings.audioTimeline !== undefined || settings.syncReport !== undefined)) {
    throw Error('Specify the story JSON to validate an Audio Timeline or synchronization report.');
  }
  const story = storyFile ? JSON.parse(await fs.readFile(storyFile, {encoding: 'utf8', signal})) : undefined;
  const host = story ? describeVideoStory(story, {assetDirectory}) : {duration: source.duration};
  const fingerprint = story ? synchronizationFingerprint(story) : undefined;
  const verified = settings.videoProvenance ?
    await checkMuxProvenance(settings.videoProvenance, input, source, fingerprint, host.duration, signal) : undefined;
  if (story && !verified) {
    if (!settings.acknowledgeUnverifiedVideo) {
      throw Error('Provide --video-provenance or --acknowledge-unverified-video to associate this video with a story.');
    }
    if (Math.abs(source.duration - host.duration) > 1 / source.fps + .001) {
      throw Error('An unverified video must match the full story duration. Supply provenance for a partial export.');
    }
    onWarning('The selected story and video have no verified provenance. Confirm their timing and captions.');
  }
  if (verified && !story) host.duration = verified.storyDuration;
  const options = {...source, start: verified?.start ?? 0, end: verified?.end ?? Math.min(host.duration, source.duration), audioPolicy};
  const {stdout} = await runMediaProcess(ffmpeg, ['-hide_banner', '-encoders'], {signal, timeoutMs: 15000});
  checkVideoAudioEncoder(format, stdout);
  const selected = await prepareVideoAudio(tracks, {story, host, settings, options, tools, assetDirectory, env, signal, onWarning});
  await fs.mkdir(path.dirname(output), {recursive: true});
  const staging = await fs.mkdtemp(path.join(path.dirname(output), '.video-export-'));
  try {
    const staged = path.join(staging, 'muxed.' + format);
    const details = {...options, title: story?.title ?? path.basename(input), output};
    onProgress({stage: 'muxing', ...details});
    await muxVideoAudio(ffmpeg, input, staged, selected, options, {signal});
    onProgress({stage: 'verifying', ...details});
    const metadata = await verifyVideo(ffprobe, staged, options, {signal, audio: true});
    await publishVideoWithProvenance(staged, output, {
      overwrite: settings.overwrite, signal, provenance: settings.provenance,
      record: {storyFingerprint: verified?.storyFingerprint, storyDuration: host.duration,
        start: options.start, end: options.end, frames: source.frames, fps: source.fps, format}
    });
    const result = {...details, metadata, audioTracks: selected, elapsed: (performance.now() - started) / 1000};
    onProgress({stage: 'complete', ...result});
    return result;
  } finally {
    await fs.rm(staging, {recursive: true, force: true, maxRetries: 3})
      .catch(error => onWarning('Could not clean temporary video files: ' + error.message));
  }
}
