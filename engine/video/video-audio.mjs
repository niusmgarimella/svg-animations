import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyzeAudio} from '../audio/audio-analysis-engine.mjs';
import {validateSynchronizationInput} from '../audio/synchronization-input.js';
import {synchronizationFingerprint, synchronizationNear} from '../audio/synchronization-time.js';
import {runMediaProcess} from '../media/media-process.mjs';
import {mediaFingerprint} from '../media/media-fingerprint.mjs';
import {planVideoAudioTracks, resolveVideoAudioPolicy, videoAudioDurationTolerance, videoStoryHasAudio} from './video-options.mjs';

const defaultAssets = fileURLToPath(new URL('../../assets/', import.meta.url));
export const videoAudioSampleRate = 48000;
export const videoAudioCodecs = {mp4: ['aac', 'aac'], webm: ['libopus', 'opus']};

async function readReviewReport(file, label, signal) {
  try {
    const info = await fs.stat(file);
    if (!info.isFile() || info.size > 48 * 1024 * 1024) throw Error('Expected a regular JSON file up to 48 MiB.');
    return JSON.parse(await fs.readFile(file, {encoding: 'utf8', signal}));
  } catch (error) {
    signal?.throwIfAborted();
    throw Error('Cannot read ' + label + ': ' + error.message, {cause: error});
  }
}

function sameScenes(expected, actual) {
  return Array.isArray(expected) && expected.length === actual.length && actual.every(({id, start, end}, index) =>
    expected[index]?.id === id && synchronizationNear(expected[index].start, start) && synchronizationNear(expected[index].end, end));
}

export function verifyVideoAudioReview(story, host, narration, {timeline, syncReport, onWarning = () => {}}) {
  const fingerprint = synchronizationFingerprint(story);
  if (syncReport !== undefined) {
    if (syncReport?.schemaVersion !== 1 || syncReport.status !== 'valid' ||
        !synchronizationNear(syncReport.targetDurationSeconds, host.duration) ||
        !sameScenes(syncReport.proposedScenes, host.sceneBoundaries) ||
        syncReport.targetFingerprint !== undefined && syncReport.targetFingerprint !== fingerprint) {
      throw Error('The synchronization plan does not match the selected story. Export the compiled synchronized story and its plan.');
    }
    if (!syncReport.targetFingerprint) onWarning('This older plan predates target story fingerprints. Verify the synchronized story identity.');
    verifyReviewedRecording(syncReport.audioFingerprint, narration, 'synchronization plan', onWarning);
    if (!Number.isFinite(syncReport.audioDurationSeconds) || syncReport.audioDurationSeconds <= 0 ||
        Math.abs(syncReport.audioDurationSeconds - narration.durationSeconds) > videoAudioDurationTolerance) {
      throw Error('The narration duration differs from the recording measured in the synchronization plan.');
    }
  }
  if (timeline !== undefined) {
    const isOriginal = syncReport && (!sameScenes(timeline?.sceneBoundaries, host.sceneBoundaries) ||
      Boolean(timeline?.storyFingerprint && timeline.storyFingerprint === syncReport.sourceFingerprint && timeline.storyFingerprint !== fingerprint));
    const warnings = [];
    try {
      validateSynchronizationInput(story, timeline,
        isOriginal ? syncReport.originalScenes : host.sceneBoundaries,
        isOriginal ? syncReport.originalDurationSeconds : host.duration,
        {warnings}, isOriginal ? syncReport.sourceFingerprint ?? '' : fingerprint);
    } catch (error) {
      throw Error('The Audio Timeline export cannot be used with this story: ' + error.message, {cause: error});
    }
    for (const warning of warnings) onWarning(warning.message);
    verifyReviewedRecording(timeline.audioFingerprint, narration, 'Audio Timeline export', onWarning);
    if (Math.abs(timeline.audioDurationSeconds - narration.durationSeconds) > videoAudioDurationTolerance) {
      throw Error('The narration duration differs from the recording measured in the Audio Timeline export.');
    }
    if (timeline.audioReference?.filename && timeline.audioReference.filename !== path.basename(narration.file) ||
        timeline.audioReference?.size && timeline.audioReference.size !== narration.size) {
      onWarning('The selected narration has a different filename or size from the reviewed recording. Verify its identity.');
    }
  }
}

function verifyReviewedRecording(expected, narration, label, onWarning) {
  if (!expected) onWarning('The ' + label + ' has no recording fingerprint. Verify the source before export.');
  else if (expected !== narration.audioFingerprint) throw Error('The selected narration fingerprint differs from the ' + label + '.');
}

export async function prepareVideoAudio(tracks, {story, host, settings, options, tools, assetDirectory, env, signal, onWarning = () => {}}) {
  const {audioTimeline, syncReport} = settings;
  const policy = resolveVideoAudioPolicy(settings, options.format ?? 'mp4', tracks);
  if (!tracks.length) return [];
  const reviewed = await Promise.all([
    audioTimeline === undefined ? undefined : readReviewReport(audioTimeline, 'Audio Timeline export', signal),
    syncReport === undefined ? undefined : readReviewReport(syncReport, 'synchronization plan', signal)
  ]);
  const results = await Promise.allSettled(tracks.map(async track => {
    if (track.file === undefined && !story?.narrationAudio) throw Error('This story does not declare a narrationAudio WAV.');
    const file = track.file === undefined ? path.resolve(assetDirectory ?? defaultAssets, 'audio', story.narrationAudio) :
      path.resolve(track.file);
    const analysis = await analyzeAudio(file, {env: {...(env ?? process.env), FFPROBE_BIN: tools.ffprobe}, signal});
    if (analysis.status !== 'ok' || !analysis.durationSeconds) {
      throw Error('Invalid ' + track.role + ' source ' + file + ': ' +
        (analysis.errors[0]?.message ?? 'The decoded audio has no positive duration at millisecond precision.'));
    }
    return {...track, file, format: analysis.metadata.format,
      durationSeconds: analysis.decodedSamples / analysis.metadata.sampleRateHz,
      audioFingerprint: analysis.audioFingerprint, size: analysis.metadata.fileSizeBytes};
  }));
  signal?.throwIfAborted();
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
  const prepared = results.map(result => result.value);
  const narration = prepared.find(track => track.role === 'narration');
  if (audioTimeline !== undefined || syncReport !== undefined) {
    verifyVideoAudioReview(story, host, narration, {timeline: reviewed[0], syncReport: reviewed[1], onWarning});
  }
  if ((narration?.offset || narration?.trimStart || narration?.trimEnd !== undefined) &&
      (reviewed[0] || reviewed[1] || story && (story.subtitles?.length || videoStoryHasAudio(story)))) {
    onWarning('Narration is repositioned or source-trimmed. Reviewed story cues retain their authored timestamps.');
  }
  if (policy.duckMusic) {
    const {stdout} = await runMediaProcess(tools.ffmpeg, ['-hide_banner', '-filters'], {signal, timeoutMs: 15000});
    if (!stdout.split('\n').some(line => line.trim().split(/\s+/)[1] === 'sidechaincompress')) {
      throw Error('Music ducking requires the FFmpeg sidechaincompress filter. Use an FFmpeg build with this filter or remove --duck-music.');
    }
  }
  return planVideoAudioTracks(prepared, host, options, policy, onWarning);
}

export function checkVideoAudioEncoder(format, encoderList) {
  const encoder = videoAudioCodecs[format][0];
  if (!encoderList.split('\n').some(line => line.trim().split(/\s+/)[1] === encoder)) {
    throw Error('This FFmpeg build lacks the ' + encoder + ' audio encoder required for ' + format.toUpperCase() + '.');
  }
}

export function videoAudioMuxArgs(video, output, tracks, {start, end, frames, fps, format, audioPolicy}) {
  const rate = videoAudioSampleRate;
  const sampleStart = Math.round(start * rate), sampleEnd = Math.round(end * rate);
  const samples = Math.round(frames * rate / fps);
  if (![sampleStart, sampleEnd, samples].every(Number.isSafeInteger) || samples < 1) throw Error('Audio export range is too large.');
  const args = ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-n', '-protocol_whitelist', 'file', '-i', video];
  const filter = ['anullsrc=r=' + rate + ':cl=stereo,atrim=end_sample=' + samples + '[bed]'];
  const labels = new Map();
  tracks.forEach(track => {
    const offset = Math.round((track.offset ?? 0) * rate);
    const effectiveEnd = Math.round((track.trackEnd ?? end) * rate);
    const sourceStart = Math.round((track.trimStart ?? 0) * rate);
    const from = Math.max(0, sampleStart - offset);
    const to = Math.min(sampleEnd, effectiveEnd) - offset;
    if (to <= from) return;
    const stream = labels.size + 1;
    const tag = '[audio' + stream + ']';
    labels.set(track.role ?? stream, tag);
    args.push(...(track.loop ? ['-stream_loop', '-1'] : []), '-protocol_whitelist', 'file', '-f', track.format, '-i', track.file);
    const fading = track.fadeIn || track.fadeOut;
    const chain = ['aresample=' + rate, 'aformat=sample_fmts=fltp:channel_layouts=stereo',
      'atrim=start_sample=' + (sourceStart + (fading ? 0 : from)) + ':end_sample=' + (sourceStart + to), 'asetpts=N/SR/TB'];
    if (track.fadeIn) chain.push('afade=t=in:ns=' + Math.round(track.fadeIn * rate));
    if (track.fadeOut) {
      const length = Math.round(track.fadeOut * rate);
      chain.push('afade=t=out:ss=' + Math.max(0, effectiveEnd - offset - length) + ':ns=' + length);
    }
    if (fading && from) chain.push('atrim=start_sample=' + from, 'asetpts=N/SR/TB');
    if (offset > sampleStart) chain.push('adelay=' + (offset - sampleStart) + 'S:all=1');
    chain.push('volume=' + track.gain);
    filter.push('[' + stream + ':a:0]' + chain.join(',') + tag);
  });
  if (audioPolicy?.duckMusic && labels.has('narration') && labels.has('music')) {
    filter.push(labels.get('narration') + 'asplit[voice][side]');
    filter.push('[side]apad=whole_len=' + samples + '[key]');
    filter.push(labels.get('music') + '[key]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=250[ducked]');
    labels.set('narration', '[voice]');
    labels.set('music', '[ducked]');
  }
  const inputs = ['[bed]', ...labels.values()];
  filter.push(inputs.join('') + 'amix=inputs=' + inputs.length + ':duration=first:normalize=0:dropout_transition=0,' +
    'alimiter=limit=0.95:level=false:latency=true,apad=whole_len=' + samples + ',atrim=end_sample=' + samples + ',asetpts=N/SR/TB[mix]');
  return [...args, '-filter_complex', filter.join(';'), '-map', '0:v:0', '-map', '[mix]',
    '-c:v', 'copy', '-c:a', videoAudioCodecs[format][0], '-ar', String(rate), '-ac', '2',
    '-b:a', (audioPolicy?.bitrate ?? (format === 'mp4' ? 192 : 128)) + 'k', '-map_metadata', '-1', '-map_chapters', '-1',
    '-avoid_negative_ts', 'disabled', ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), '-f', format, output];
}

export async function muxVideoAudio(ffmpeg, video, output, tracks, options, {signal} = {}) {
  signal?.throwIfAborted();
  for (const track of tracks) {
    if (track.audioFingerprint && track.audioFingerprint !== await mediaFingerprint(track.file, {signal})) {
      throw Error('The ' + track.role + ' recording changed after export preflight.');
    }
  }
  const args = videoAudioMuxArgs(video, output, tracks, options);
  try {
    await runMediaProcess(ffmpeg, args, {signal});
  } catch (error) {
    signal?.throwIfAborted();
    throw Error('FFmpeg audio mixing or muxing failed: ' + (error.stderr?.trim() || error.message), {cause: error});
  }
}
