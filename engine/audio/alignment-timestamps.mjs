import {tokenizeNarration} from './text-normalizer.mjs';

const milliseconds = value => Number.isFinite(value) ? Number(value.toFixed(3)) : null;
const validRange = (start, end, duration) =>
  Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && end <= duration;

function providerPieces(segment, start, end) {
  if (!Array.isArray(segment.tokens) || !segment.tokens.length) return [];
  let textCursor = 0, lastEnd = start;
  const pieces = [];
  for (const token of segment.tokens) {
    const from = milliseconds(token?.startSeconds), to = milliseconds(token?.endSeconds);
    if (typeof token?.text !== 'string' || !token.text.trim() ||
        !validRange(token.startSeconds, token.endSeconds, end) || from < lastEnd || !validRange(from, to, end)) return [];
    const offset = segment.text.indexOf(token.text, textCursor);
    if (offset < 0) return [];
    textCursor = offset + token.text.length;
    lastEnd = to;
    pieces.push({text: token.text, startOffset: offset, endOffset: textCursor, startSeconds: from, endSeconds: to});
  }
  // An earliest and latest placement must agree before a timed piece can anchor text.
  textCursor = segment.text.length;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i];
    const latestStart = textCursor - piece.text.length;
    piece.unique = latestStart >= 0 && segment.text.lastIndexOf(piece.text, latestStart) === piece.startOffset;
    textCursor = segment.text.lastIndexOf(piece.text, latestStart);
  }
  return pieces;
}

function attachProviderTiming(words, pieces) {
  let first = 0;
  words.forEach((word, index) => {
    while (pieces[first]?.endOffset <= word.startOffset) first++;
    const left = pieces[first];
    if (!left?.unique || left.startOffset > word.startOffset || left.startOffset < (words[index - 1]?.endOffset ?? 0)) return;
    let right = left;
    for (let i = first + 1; right.endOffset < word.endOffset; i++) {
      const piece = pieces[i];
      if (!piece?.unique || piece.startOffset !== right.endOffset) return;
      right = piece;
    }
    if (right.endOffset > (words[index + 1]?.startOffset ?? Infinity)) return;
    word.tokenTiming = {startSeconds: left.startSeconds, endSeconds: right.endSeconds};
  });
}

export function prepareRecognizedSegments(segments, duration, warnings) {
  const words = [], segmentInfo = [];
  let lastEnd = 0;
  segments.forEach((segment, index) => {
    const id = typeof segment.id === 'string' && segment.id ? segment.id : 'recognition-' + (index + 1);
    const start = milliseconds(segment.startSeconds), end = milliseconds(segment.endSeconds);
    const inRange = validRange(segment.startSeconds, segment.endSeconds, duration) && validRange(start, end, duration);
    const timingValid = segment.timingValid !== false && inRange && start >= lastEnd;
    if (!timingValid) {
      warnings.push({code: 'invalid-recognition-timing', message: 'The recognition segment has no usable chronological timing.', segmentId: id});
    }
    if (inRange) lastEnd = Math.max(lastEnd, end);
    const local = tokenizeNarration(segment.text);
    if (timingValid) {
      const pieces = providerPieces(segment, start, end);
      if (segment.tokens?.length && !pieces.length) {
        warnings.push({code: 'invalid-provider-token-timing', message: 'Provider token timing could not be mapped to the recognized text.', segmentId: id});
      }
      attachProviderTiming(local, pieces);
    }
    const firstWord = words.length;
    for (const word of local) words.push({...word, segmentIndex: index, segmentId: id});
    segmentInfo.push({id, text: segment.text, firstWord, lastWord: words.length - 1,
      startSeconds: timingValid ? start : null, endSeconds: timingValid ? end : null, timingValid});
  });
  return {words, segmentInfo};
}

export function mapAlignedTiming(first, last, recognized, segmentInfo) {
  const left = segmentInfo[recognized[first].segmentIndex];
  const right = segmentInfo[recognized[last].segmentIndex];
  for (let i = recognized[first].segmentIndex; i <= recognized[last].segmentIndex; i++) {
    if (!segmentInfo[i].timingValid) return null;
  }
  const firstToken = recognized[first].tokenTiming;
  const lastToken = recognized[last].tokenTiming;
  const startSeconds = firstToken?.startSeconds ?? (left.firstWord === first ? left.startSeconds : null);
  const endSeconds = lastToken?.endSeconds ?? (right.lastWord === last ? right.endSeconds : null);
  if (startSeconds === null || endSeconds === null) {
    return {timingWindow: {startSeconds: left.startSeconds, endSeconds: right.endSeconds, source: 'approximate-segment-window'}};
  }
  if (startSeconds >= endSeconds) return null;
  const timestampSource = firstToken && lastToken ? 'provider-token' :
    firstToken || lastToken ? 'mixed-boundaries' : 'recognition-segment';
  return {startSeconds, endSeconds, timestampSource};
}
