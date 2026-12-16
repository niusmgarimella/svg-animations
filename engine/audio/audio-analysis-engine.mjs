import {constants} from 'node:fs';
import {access, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {validate, storyOutputInfo} from '../../generate.mjs';
import {findFFprobe, probeMedia} from '../media/ffprobe.mjs';
import {readDecodedAudioSamples} from '../media/ffprobe-samples.mjs';
import {mediaFingerprint} from '../media/media-fingerprint.mjs';
import {findFFmpeg} from '../media/ffmpeg.mjs';
import {measureAudioFeatures} from './audio-features.mjs';
import {defaultWaveformResolution, maxWaveformBuckets, validWaveformResolution} from './waveform-engine.mjs';
import {defaultSilenceThreshold, defaultMinimumSilence, validSilenceConfig} from './silence-detection-engine.mjs';

const milliseconds = seconds => Number(seconds.toFixed(3));
const inputFormats = new Map([['.wav', 'wav'], ['.mp3', 'mp3']]);

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export async function analyzeAudio(audioFile, options = {}) {
  const {storyFile, env = process.env, signal,
    waveform = options.resolution !== undefined,
    silence = options.thresholdDb !== undefined || options.minSilenceDuration !== undefined,
    resolution = defaultWaveformResolution, thresholdDb = defaultSilenceThreshold,
    minSilenceDuration = defaultMinimumSilence} = options;
  signal?.throwIfAborted();
  const result = {
    filename: typeof audioFile === 'string' && audioFile ? path.basename(audioFile) : null,
    durationSeconds: null, metadata: null, status: 'ok', errors: [], warnings: [], narrationCompatibility: null
  };
  function fail(code, message) {
    result.status = 'error';
    result.errors.push({code, message});
    return result;
  }

  if (!result.filename) return fail('missing-audio', 'Specify a local audio file.');
  if (typeof waveform !== 'boolean' || typeof silence !== 'boolean' ||
      !validWaveformResolution(resolution) || !validSilenceConfig(thresholdDb, minSilenceDuration)) {
    return fail('invalid-configuration', 'Use a waveform resolution of 1–1000 buckets per second, ' +
      'a finite silence threshold at or below 0 dB with a positive linear amplitude, and a representable minimum silence of at least 1 microsecond.');
  }
  const file = path.resolve(audioFile);
  let info;
  try {
    info = await stat(file);
    if (!info.isFile()) return fail('unreadable-audio', 'The audio path must point to a regular file.');
    await access(file, constants.R_OK);
  } catch (error) {
    return error.code === 'ENOENT' ? fail('missing-audio', 'Audio file does not exist.') :
      fail('unreadable-audio', 'Cannot read audio file. ' + error.message);
  }

  const format = inputFormats.get(path.extname(file).toLowerCase());
  if (!format) return fail('unsupported-format', 'Audio analysis accepts WAV and MP3 files.');
  const ffprobe = findFFprobe(env);
  if (!ffprobe) return fail('missing-ffprobe', 'Put FFprobe on PATH or set FFPROBE_BIN to its executable.');
  const inputArgs = ['-protocol_whitelist', 'file', '-f', format, '-select_streams', 'a:0'];
  let duration, samples;
  try {
    const {data, diagnostics} = await probeMedia(ffprobe, file, {
      args: inputArgs,
      entries: 'stream=codec_type,codec_name,sample_rate,channels,bit_rate:format=format_name,bit_rate',
      timeout: 15000, signal
    });
    const audio = data.streams?.[0];
    if (diagnostics.trim()) throw Error(diagnostics.trim());
    if (data.format?.format_name !== format || audio?.codec_type !== 'audio' ||
        !audio.codec_name || (format === 'mp3' && audio.codec_name !== 'mp3')) {
      throw Error('The file does not contain ' + format.toUpperCase() + ' audio.');
    }
    const sampleRateHz = positiveInteger(audio.sample_rate);
    const channels = positiveInteger(audio.channels);
    if (!sampleRateHz || !channels) throw Error('FFprobe did not report a valid sample rate and channel count.');
    samples = await readDecodedAudioSamples(ffprobe, file, inputArgs, {signal});
    if (!positiveInteger(samples)) return fail('invalid-audio-duration', 'Audio must contain a positive number of decoded samples.');
    duration = samples / sampleRateHz;
    result.durationSeconds = milliseconds(duration);
    result.decodedSamples = samples;
    result.audioFingerprint = await mediaFingerprint(file, {signal});
    result.metadata = {format, codec: audio.codec_name, sampleRateHz, channels,
      bitRate: positiveInteger(audio.bit_rate) ?? positiveInteger(data.format.bit_rate), fileSizeBytes: info.size};
  } catch (error) {
    signal?.throwIfAborted();
    return fail('audio-probe-failed', 'Cannot analyze audio. ' + error.message);
  }

  const compatibility = result.narrationCompatibility = {
    animationDurationSeconds: null, audioDurationSeconds: result.durationSeconds,
    durationDifferenceSeconds: null, exceedsTimeline: null, formatCompatible: format === 'wav'
  };
  if (!compatibility.formatCompatible) {
    result.warnings.push({code: 'narration-format-unsupported', message: 'Existing narration playback requires a WAV asset.'});
  }
  if (waveform || silence) {
    const {sampleRateHz, channels} = result.metadata;
    const ffmpeg = findFFmpeg(env);
    if (waveform && (resolution > sampleRateHz || Math.ceil(duration * resolution) > maxWaveformBuckets)) {
      fail('invalid-configuration', 'Waveform resolution must fit the sample rate and the ' +
        maxWaveformBuckets + '-bucket limit. Choose a lower resolution.');
    } else if (!ffmpeg) {
      fail('missing-ffmpeg', 'Put FFmpeg on PATH or set FFMPEG_BIN to its executable for waveform or silence analysis.');
    } else {
      try {
        const features = await measureAudioFeatures(ffmpeg, file, {
          format, sampleRateHz, channels, samples, waveform, silence, resolution, thresholdDb, minSilenceDuration
        });
        Object.assign(result, features);
      } catch (error) {
        fail('audio-analysis-failed', error.message);
      }
    }
  }
  if (storyFile === undefined) return result;

  try {
    const storyPath = path.resolve(storyFile);
    if (!(await stat(storyPath)).isFile()) throw Error('The story path must point to a regular file.');
    const story = JSON.parse(await readFile(storyPath, 'utf8'));
    validate(story);
    const animationDuration = storyOutputInfo(story).duration;
    if (!Number.isFinite(animationDuration) || animationDuration <= 0) throw Error('Story duration must be positive and finite.');
    compatibility.animationDurationSeconds = animationDuration;
    compatibility.durationDifferenceSeconds = milliseconds(duration - animationDuration) || 0;
    compatibility.exceedsTimeline = duration > animationDuration;
    if (compatibility.exceedsTimeline) {
      result.warnings.push({code: 'audio-exceeds-timeline', message: 'Audio runs longer than the animation timeline.'});
    }
  } catch (error) {
    return fail('invalid-story', 'Cannot compare story duration. ' + error.message);
  }
  return result;
}
