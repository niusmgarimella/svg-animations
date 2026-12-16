import {analyzeAudio} from './audio-analysis-engine.mjs';
import {transcribeAudio} from './speech-recognition-engine.mjs';
import {transcriptionToCues} from './transcription-normalizer.mjs';
import {tokenizeNarration} from './text-normalizer.mjs';
import {segmentNarration} from './script-segmenter.mjs';
import {alignTokenSequences} from './sequence-aligner.mjs';
import {mapAlignedTiming, prepareRecognizedSegments} from './alignment-timestamps.mjs';

const maxCharacters = 250000;
const rounded = value => Number(value.toFixed(4));

function validTranscription(transcription) {
  return transcription?.status !== 'error' && typeof transcription?.transcript === 'string' &&
    Number.isFinite(transcription.durationSeconds) && transcription.durationSeconds > 0 &&
    Array.isArray(transcription.segments) &&
    transcription.segments.every(segment => typeof segment?.text === 'string');
}

function recognizedText(first, last, words, segmentInfo) {
  const left = words[first], right = words[last];
  return segmentInfo.slice(left.segmentIndex, right.segmentIndex + 1).map((segment, index, span) =>
    segment.text.slice(index ? 0 : left.startOffset, index === span.length - 1 ? right.endOffset : undefined)
  ).join('\n');
}

export async function alignTranscript(script, {
  transcription, audioFile, language = 'auto', segmentation = 'sentence', tokenSimilarity = .8,
  segmentSimilarity = .7, includeCues = false, recognition = {}, env = process.env
} = {}) {
  const result = {
    status: 'ok', filename: null, durationSeconds: null, language: language === 'auto' ? null : language,
    originalScript: typeof script === 'string' && script.length <= maxCharacters ? script : null,
    recognizedTranscript: null, segments: [], metrics: null, reviewRequired: false, warnings: [], errors: []
  };
  function fail(code, message) {
    result.status = 'error';
    result.reviewRequired = true;
    result.errors.push({code, message});
    return result;
  }
  function warn(code, message, segmentId) {
    result.warnings.push({code, message, ...(segmentId && {segmentId})});
  }

  if (!['auto', 'en', 'te'].includes(language) || !['sentence', 'paragraph'].includes(segmentation) ||
      typeof includeCues !== 'boolean' ||
      ![tokenSimilarity, segmentSimilarity].every(value => Number.isFinite(value) && value >= .5 && value <= 1)) {
    return fail('invalid-configuration', 'Choose en, te or auto, sentence or paragraph segmentation, and similarity thresholds from 0.5 to 1.');
  }
  if (script === undefined || script === null) return fail('missing-script', 'Provide the original narration script.');
  if ((typeof script === 'string' && script.length > maxCharacters) || (Array.isArray(script) && script.length > 20000)) {
    return fail('alignment-too-large', 'Script exceeds the input limit.');
  }

  let authored;
  try {
    authored = segmentNarration(script, {language, segmentation, maxCharacters});
  } catch (error) {
    return fail(error.message.includes('character limit') ? 'alignment-too-large' : 'invalid-script', error.message);
  }
  result.originalScript = authored.originalScript;
  const scriptWords = [];
  const authoredSpans = authored.segments.map(segment => {
    const start = scriptWords.length;
    for (const token of tokenizeNarration(segment.text)) {
      scriptWords.push({...token, segmentId: segment.id, startOffset: token.startOffset + segment.startOffset,
        endOffset: token.endOffset + segment.startOffset});
    }
    return {segment, start, end: scriptWords.length};
  });
  if (!scriptWords.length) return fail('empty-script', 'The narration script contains no matchable text.');
  if (scriptWords.length > 20000) return fail('alignment-too-large', 'Script exceeds 20,000 tokens.');

  const saved = transcription !== undefined;
  if (!saved && audioFile === undefined) return fail('missing-transcription', 'Provide Phase 12.3 transcription data or a local audio file.');
  if (!saved) {
    transcription = await transcribeAudio(audioFile, {...recognition, language, env, wordTimestamps: true});
    if (transcription.status === 'error') {
      result.filename = transcription.filename;
      result.durationSeconds = transcription.durationSeconds;
      return fail(transcription.errors[0]?.code ?? 'recognition-failed',
        transcription.errors[0]?.message ?? 'Could not transcribe the audio.');
    }
  }
  if (!validTranscription(transcription)) {
    return fail('invalid-transcription', 'Expected successful Phase 12.3 output with text segments and a measured duration.');
  }
  if (transcription.transcript.length > maxCharacters || transcription.segments.length > 20000 ||
      transcription.segments.reduce((size, segment) => size + segment.text.length, 0) > maxCharacters ||
      transcription.segments.reduce((size, segment) => size + (segment.tokens?.length ?? 0), 0) > 100000) {
    return fail('alignment-too-large', 'Transcription exceeds the input limit.');
  }
  result.filename = typeof transcription.filename === 'string' ? transcription.filename : null;
  result.durationSeconds = transcription.durationSeconds;
  result.recognizedTranscript = transcription.transcript;
  if (transcription.audioFingerprint !== undefined) {
    if (typeof transcription.audioFingerprint !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(transcription.audioFingerprint)) {
      return fail('invalid-transcription', 'Invalid source recording fingerprint.');
    }
    result.audioFingerprint = transcription.audioFingerprint;
  }

  if (saved && audioFile !== undefined) {
    const measured = await analyzeAudio(audioFile, {env});
    if (measured.status !== 'ok') return fail(measured.errors[0].code, measured.errors[0].message);
    if (result.audioFingerprint && measured.audioFingerprint !== result.audioFingerprint) {
      return fail('audio-identity-mismatch', 'The local recording differs from the recording used for transcription.');
    }
    if (!result.audioFingerprint) warn('audio-identity-unverified', 'This transcription predates recording fingerprints.');
    if (Math.abs(measured.durationSeconds - result.durationSeconds) > .001000001) {
      return fail('audio-duration-mismatch', 'The local recording duration differs from the saved transcription.');
    }
    if (result.filename && measured.filename !== result.filename) {
      warn('audio-filename-mismatch', 'The local recording and saved transcription filenames differ. Verify the recording.');
    }
    result.filename = measured.filename;
    result.durationSeconds = measured.durationSeconds;
  }

  const recognizedLanguage = transcription.detectedLanguage ||
    (transcription.configuredLanguage !== 'auto' ? transcription.configuredLanguage : null);
  const languageMismatch = Boolean(recognizedLanguage && language !== 'auto' && recognizedLanguage !== language);
  if (languageMismatch) warn('language-mismatch', 'The transcription language differs from the requested alignment language.');
  if (language === 'auto') result.language = typeof recognizedLanguage === 'string' ? recognizedLanguage : null;

  const {words: recognized, segmentInfo} = prepareRecognizedSegments(
    transcription.segments, result.durationSeconds, result.warnings);
  if (!recognized.length) warn('empty-transcript', 'The transcription contains no matchable text.');
  const sourceWarnings = Array.isArray(transcription.warnings) ? transcription.warnings : [];
  const sourceReview = new Set(sourceWarnings.filter(warning => warning?.code === 'speech-in-silence').map(warning => warning.segmentId));
  const recordingNeedsReview = sourceWarnings.some(warning => ['audio-is-silent', 'language-mismatch'].includes(warning?.code)) ||
    result.warnings.some(warning => warning.code === 'audio-filename-mismatch');
  if (recordingNeedsReview) {
    warn('recording-review-required', 'Review the recording identity, language and speech recognition warnings before using cues.');
  }
  let alignment;
  try {
    alignment = alignTokenSequences(scriptWords, recognized, tokenSimilarity);
  } catch (error) {
    if (error.code !== 'alignment-too-large') throw error;
    return fail(error.code, error.message);
  }
  const {pairs, used, ambiguous, metrics} = alignment;
  const matchedTokenCount = metrics.exactMatches + metrics.approximateMatches;
  result.metrics = {
    ...metrics, matchedTokenCount, unmatchedTokenCount: scriptWords.length - matchedTokenCount,
    scriptTokenCount: scriptWords.length, recognizedTokenCount: recognized.length,
    scriptCoverage: matchedTokenCount / scriptWords.length,
    wordErrorRate: (metrics.insertions + metrics.deletions + metrics.substitutions) / scriptWords.length
  };
  result.unmatchedScriptTokens = scriptWords.filter((_, index) => !pairs[index]);
  result.unmatchedRecognizedTokens = recognized.filter((_, index) => !used[index])
    .map(({text, normalized, startOffset, endOffset, segmentId}) => ({text, normalized, startOffset, endOffset, segmentId}));
  if (recognized.length && !matchedTokenCount) warn('unmatched-script', 'No script tokens matched the recognized transcript.');

  result.segments = authoredSpans.map(({segment, start, end}) => {
    const matches = pairs.slice(start, end).filter(Boolean);
    const first = matches[0]?.index, last = matches.at(-1)?.index;
    const similarity = matches.length ? 2 * matches.reduce((sum, match) => sum + match.score, 0) /
      (end - start + last - first + 1) : 0;
    const disputed = ambiguous.subarray(start, end).some(Boolean);
    let matchStatus = !matches.length ? 'unmatched' : matches.length < end - start ? 'partial-match' :
      similarity === 1 ? 'exact-match' : 'approximate-match';
    let timing = null;
    if (disputed) {
      matchStatus = 'ambiguous';
      warn('ambiguous-alignment', 'An equally good alignment changes the placement of one or more words.', segment.id);
    } else if (matches.length && similarity >= segmentSimilarity) {
      timing = mapAlignedTiming(first, last, recognized, segmentInfo);
      if (!timing || timing.timingWindow) {
        matchStatus = 'ambiguous';
        warn('ambiguous-timing', 'The recognizer did not provide reliable boundaries for the matched text.', segment.id);
      }
    } else if (matches.length) {
      warn('low-segment-similarity', 'Text similarity is below the threshold for assigning timing.', segment.id);
    }

    const recognizedSegments = matches.length ?
      segmentInfo.slice(recognized[first].segmentIndex, recognized[last].segmentIndex + 1) : [];
    const flaggedSource = recognizedSegments.some(source => sourceReview.has(source.id));
    if (flaggedSource) warn('speech-in-silence', 'Matched recognition timing was flagged as speech during silence.', segment.id);
    return {
      ...segment,
      matchedRecognizedText: matches.length ? recognizedText(first, last, recognized, segmentInfo) : '',
      startSeconds: timing?.startSeconds ?? null, endSeconds: timing?.endSeconds ?? null,
      timestampSource: timing?.timestampSource ?? null,
      ...(timing?.timingWindow && {timingWindow: timing.timingWindow}),
      matchStatus, textSimilarity: rounded(similarity),
      unmatchedScriptTokens: scriptWords.slice(start, end).filter((_, index) => !pairs[start + index]).map(token => token.text),
      reviewRequired: matchStatus !== 'exact-match' || !timing || languageMismatch || flaggedSource || recordingNeedsReview
    };
  });

  let lastTimed = null;
  for (const segment of result.segments) {
    if (segment.startSeconds === null) continue;
    if (lastTimed && segment.startSeconds < lastTimed.endSeconds) {
      for (const conflict of [lastTimed, segment]) {
        conflict.matchStatus = 'ambiguous';
        conflict.reviewRequired = true;
        warn('overlapping-alignment', 'Mapped timing overlaps an adjacent script segment.', conflict.id);
      }
    }
    if (!lastTimed || segment.endSeconds >= lastTimed.endSeconds) lastTimed = segment;
  }
  result.reviewRequired = result.warnings.length > 0 || result.segments.some(segment => segment.reviewRequired);
  if (includeCues) {
    const resolved = result.segments.filter(segment => !segment.reviewRequired).map(segment => ({...segment, timingValid: true}));
    const {cues, warnings} = transcriptionToCues(resolved, {durationSeconds: result.durationSeconds});
    result.cues = {narration: cues, subtitles: cues.map(cue => [...cue])};
    if (warnings.length) {
      result.reviewRequired = true;
      result.warnings.push(...warnings);
      const omitted = new Set(warnings.map(warning => warning.segmentId));
      for (const segment of result.segments) if (omitted.has(segment.id)) segment.reviewRequired = true;
    }
  }
  return result;
}
