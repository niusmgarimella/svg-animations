import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {findFFmpeg} from '../media/ffmpeg.mjs';
import {runMediaProcess} from '../media/media-process.mjs';
import {analyzeAudio} from './audio-analysis-engine.mjs';
import {whisperProvider} from './providers/whisper-provider.mjs';
import {normalizeTranscription, transcriptionToCues} from './transcription-normalizer.mjs';

export async function transcribeAudio(audioFile, {
  language = 'auto', modelPath, executable, wordTimestamps = false, includeCues = false, includeWaveform = false,
  silenceCheck = true, timeoutMs = 600000, env = process.env, provider = whisperProvider
} = {}) {
  const started = performance.now();
  const result = {
    filename: typeof audioFile === 'string' && audioFile ? path.basename(audioFile) : null,
    durationSeconds: null, provider: provider?.id ?? null, modelId: null, configuredLanguage: language,
    detectedLanguage: null, transcript: '', segments: [], processingDurationSeconds: null,
    status: 'ok', errors: [], warnings: []
  };
  let directory;
  function fail(code, message) {
    result.status = 'error';
    result.errors.push({code, message});
    return result;
  }
  function warn(code, message) {
    result.warnings.push({code, message});
  }

  try {
    if (!['en', 'te', 'auto'].includes(language)) {
      return fail('unsupported-language', 'Use en for English, te for Telugu, or auto for automatic detection.');
    }
    if (![wordTimestamps, includeCues, includeWaveform, silenceCheck].every(value => typeof value === 'boolean') ||
        !Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647 ||
        typeof provider?.configure !== 'function' || typeof provider?.recognize !== 'function') {
      return fail('invalid-configuration', 'Specify valid recognition options and a positive supported timeout.');
    }

    const audio = await analyzeAudio(audioFile, {env, waveform: includeWaveform, silence: silenceCheck});
    result.durationSeconds = audio.durationSeconds;
    if (audio.audioFingerprint) result.audioFingerprint = audio.audioFingerprint;
    if (!audio.metadata || !(audio.durationSeconds > 0)) {
      const error = audio.errors[0];
      return fail(error?.code ?? 'invalid-audio-duration', error?.message ?? 'Audio has no positive duration at millisecond precision.');
    }
    const ffmpeg = findFFmpeg(env);
    if (!ffmpeg) return fail('missing-ffmpeg', 'Put FFmpeg on PATH or set FFMPEG_BIN to prepare audio for recognition.');
    if (silenceCheck && !audio.silence) {
      warn('silence-check-unavailable', audio.errors[0]?.message ?? 'No silence analysis was available.');
    }
    if (audio.waveform) result.waveform = audio.waveform;
    else if (includeWaveform) warn('waveform-unavailable', audio.errors[0]?.message ?? 'No waveform analysis was available.');
    if (audio.silence?.summary.activeIntervalCount === 0) {
      warn('audio-is-silent', 'The entire recording meets the silence threshold. Review any recognized text.');
    }
    const configuration = await provider.configure({modelPath, executable, language, env});
    result.modelId = configuration.modelId;
    try {
      directory = await mkdtemp(path.join(os.tmpdir(), 'animation-transcription-'));
    } catch (error) {
      return fail('temporary-directory-failed', 'Cannot create a temporary directory. ' + error.message);
    }

    const input = path.join(directory, 'input.wav');
    try {
      await runMediaProcess(ffmpeg, [
        '-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-n', '-abort_on', 'empty_output',
        '-protocol_whitelist', 'file', '-f', audio.metadata.format, '-i', path.resolve(audioFile),
        '-map', '0:a:0', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', input
      ], {timeoutMs: 60000});
    } catch (error) {
      const details = error.killed ? 'FFmpeg preprocessing timed out.' : (error.stderr?.trim() || error.message);
      return fail('audio-preprocessing-failed', details);
    }

    const recognized = await provider.recognize({
      configuration, audioFile: input, directory, language, wordTimestamps, timeoutMs
    });
    if (!Array.isArray(recognized?.segments) || recognized.segments.some(segment => typeof segment?.text !== 'string')) {
      return fail('invalid-provider-output', 'The provider did not return an array of recognized segments.');
    }
    const reportedLanguage = typeof recognized.reportedLanguage === 'string' && recognized.reportedLanguage.trim() ?
      recognized.reportedLanguage : null;
    if (language === 'auto') {
      result.detectedLanguage = reportedLanguage;
      if (!reportedLanguage) warn('language-unavailable', 'The provider did not report a detected language.');
    } else if (reportedLanguage && reportedLanguage !== language) {
      warn('language-mismatch', 'The provider reported ' + reportedLanguage + ' for an explicit ' + language + ' request.');
    }
    result.segments = normalizeTranscription(recognized.segments, {
      durationSeconds: result.durationSeconds, silence: audio.silence, wordTimestamps, warnings: result.warnings
    });
    result.transcript = result.segments.map(segment => segment.text).filter(text => text.trim()).join('\n');
    if (!result.transcript) warn('empty-transcription', 'The provider returned no recognized text.');
    if (wordTimestamps && result.transcript && !result.segments.some(segment => segment.tokens?.length)) {
      warn('token-timestamps-unavailable', 'The provider did not return usable token timestamps.');
    }
    if (includeCues) {
      const {cues, warnings} = transcriptionToCues(result.segments, {durationSeconds: result.durationSeconds});
      result.cues = cues;
      result.warnings.push(...warnings);
    }
  } catch (error) {
    return fail(error.code ?? 'recognition-failed', error.message);
  } finally {
    if (directory) {
      try {
        await rm(directory, {recursive: true, force: true, maxRetries: 2});
      } catch (error) {
        warn('temporary-cleanup-failed', 'Cannot remove temporary audio or transcription files from ' + directory + '. ' + error.message);
      }
    }
    result.processingDurationSeconds = Math.round(performance.now() - started) / 1000;
  }
  return result;
}
