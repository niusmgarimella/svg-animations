import {constants} from 'node:fs';
import {access, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {findMediaExecutable} from '../../media/ffprobe.mjs';
import {runMediaProcess} from '../../media/media-process.mjs';

function fail(code, message) {
  throw Object.assign(new Error(message), {code});
}

function clockMilliseconds(clock) {
  const parts = typeof clock === 'string' && /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(clock);
  if (!parts) return null;
  const [, hours, minutes, seconds, millis] = parts.map(Number);
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}

function timeRange(item) {
  if (item.offsets !== undefined) return {startMs: item.offsets?.from, endMs: item.offsets?.to};
  return {startMs: clockMilliseconds(item.timestamps?.from), endMs: clockMilliseconds(item.timestamps?.to)};
}

export function parseWhisperOutput(raw, {language, wordTimestamps}) {
  if (!Array.isArray(raw?.transcription) || raw.transcription.some(segment => typeof segment?.text !== 'string')) {
    fail('invalid-provider-output', 'whisper.cpp JSON must contain a transcription array with text for every segment.');
  }
  if (language !== 'en' && raw.model?.multilingual === false) {
    fail('invalid-model', 'This language setting requires a multilingual whisper.cpp model.');
  }
  if (raw.params?.translate === true) {
    fail('invalid-provider-output', 'whisper.cpp returned translated output instead of transcription.');
  }
  const segments = raw.transcription.map(segment => {
    const result = {text: segment.text, ...timeRange(segment)};
    if (wordTimestamps && Array.isArray(segment.tokens)) {
      result.tokens = segment.tokens
        .filter(token => typeof token?.text === 'string' && !/^\[_.*\]$/.test(token.text.trim()))
        .map(token => ({text: token.text, confidence: token.p, ...timeRange(token)}));
    }
    return result;
  });
  return {reportedLanguage: raw.result?.language, segments};
}

async function configure({executable, modelPath, language, env}) {
  if (executable !== undefined && (typeof executable !== 'string' || !executable.trim())) {
    fail('invalid-configuration', 'The whisper.cpp executable must be a nonblank path or command name.');
  }
  const configuredBin = executable ?? env.WHISPER_BIN;
  const bin = findMediaExecutable(configuredBin ? [configuredBin] : ['whisper-cli'], env);
  if (!bin) fail('missing-whisper', 'Put whisper-cli on PATH or set WHISPER_BIN or --whisper-bin.');
  const configuredModel = modelPath ?? env.WHISPER_MODEL;
  if (configuredModel === undefined) fail('missing-model', 'Specify a local model with --model or WHISPER_MODEL.');
  if (typeof configuredModel !== 'string' || !configuredModel.trim()) {
    fail('invalid-model', 'The model must be a nonblank local file path.');
  }
  const model = path.resolve(configuredModel);
  const modelId = path.basename(model);
  try {
    const info = await stat(model);
    if (!info.isFile() || !info.size) fail('invalid-model', 'The model must be a nonempty regular file.');
    await access(model, constants.R_OK);
  } catch (error) {
    if (error.code === 'invalid-model') throw error;
    if (error.code === 'ENOENT') fail('missing-model', 'Model file does not exist: ' + model);
    fail('invalid-model', 'Cannot read model file. ' + error.message);
  }
  if (language !== 'en' && /\.en(?:[.-]|$)/i.test(modelId)) {
    fail('invalid-model', 'Telugu and automatic language detection require a multilingual model.');
  }
  return {bin: path.resolve(bin), model, modelId};
}

async function recognize({configuration, audioFile, directory, language, wordTimestamps, timeoutMs}) {
  const base = path.join(directory, 'transcription');
  try {
    await runMediaProcess(configuration.bin, [
      '-m', configuration.model, '-f', audioFile, '-l', language,
      wordTimestamps ? '-ojf' : '-oj', '-of', base, '-np'
    ], {timeoutMs, cwd: directory});
  } catch (error) {
    if (error.killed && error.signal === 'SIGKILL') {
      fail('recognition-timeout', 'whisper.cpp timed out after ' + timeoutMs + ' ms.');
    }
    const details = error.stderr?.trim().slice(-2000) || error.message;
    if (/failed to (?:initialize whisper context|load (?:the )?model)|invalid model/i.test(details)) {
      fail('invalid-model', 'whisper.cpp could not initialize the configured model. ' + details);
    }
    fail('recognition-failed', 'whisper.cpp failed. ' + details);
  }
  let raw;
  try {
    const bytes = await readFile(base + '.json');
    raw = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch (error) {
    fail('invalid-provider-output', 'Cannot read whisper.cpp UTF-8 JSON output. ' + error.message);
  }
  return parseWhisperOutput(raw, {language, wordTimestamps});
}

export const whisperProvider = {id: 'whisper.cpp', configure, recognize};
