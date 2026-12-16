const toSeconds = value => Number.isSafeInteger(value) ? value / 1000 : null;
const validConfidence = value => Number.isFinite(value) && value >= 0 && value <= 1;
const validRange = (start, end, duration) => start !== null && end !== null && start >= 0 && start < end && end <= duration;

export function normalizeTranscription(segments, {durationSeconds, silence, wordTimestamps, warnings}) {
  let previousStart = -1, lastEnd = 0, silentIndex = 0;
  const silentIntervals = silence?.silentIntervals ?? [];

  function warn(code, message, segmentId) {
    warnings.push({code, message, segmentId});
  }

  return segments.map((source, index) => {
    const id = 'segment-' + (index + 1);
    const {text} = source;
    const startSeconds = toSeconds(source.startMs), endSeconds = toSeconds(source.endMs);
    const inRange = validRange(startSeconds, endSeconds, durationSeconds);
    const timingValid = inRange && startSeconds >= lastEnd;
    if (!inRange) {
      warn('invalid-timestamp', 'Segment timestamps are missing, reversed or outside the measured audio.', id);
    } else {
      if (startSeconds < previousStart) warn('nonchronological-timestamp', 'The segment starts before the preceding segment.', id);
      if (startSeconds < lastEnd) warn('overlapping-timestamp', 'The segment overlaps or precedes earlier segment timing.', id);
      previousStart = startSeconds;
      lastEnd = Math.max(lastEnd, endSeconds);
    }
    if (!text.trim()) warn('empty-segment', 'The segment contains no recognized text.', id);

    const segment = {
      id, startSeconds, endSeconds,
      durationSeconds: startSeconds !== null && endSeconds !== null && endSeconds > startSeconds ?
        (source.endMs - source.startMs) / 1000 : null,
      text, timingValid
    };
    if (validConfidence(source.confidence)) segment.confidence = source.confidence;
    if (timingValid && text.trim() && silentIntervals.length) {
      while (silentIntervals[silentIndex]?.endSeconds <= startSeconds) silentIndex++;
      let overlap = 0;
      for (let i = silentIndex; silentIntervals[i]?.startSeconds < endSeconds; i++) {
        const interval = silentIntervals[i];
        overlap += Math.min(interval.endSeconds, endSeconds) - Math.max(interval.startSeconds, startSeconds);
      }
      if (overlap > segment.durationSeconds / 2) {
        warn('speech-in-silence', 'Most of the segment overlaps detected silence. Review the recognized text and timing.', id);
      }
    }

    if (wordTimestamps && timingValid && Array.isArray(source.tokens)) {
      const tokens = [];
      let tokenEnd = startSeconds, rejected = false;
      for (const token of source.tokens) {
        if (!token.text.trim()) continue;
        const start = toSeconds(token.startMs), end = toSeconds(token.endMs);
        if (start === null && end === null) continue;
        if (!validRange(start, end, endSeconds) || start < tokenEnd) {
          rejected = true;
          continue;
        }
        const timed = {startSeconds: start, endSeconds: end, text: token.text};
        if (validConfidence(token.confidence)) timed.confidence = token.confidence;
        tokens.push(timed);
        tokenEnd = end;
      }
      if (tokens.length) segment.tokens = tokens;
      if (rejected) warn('invalid-token-timestamp', 'Some token times are invalid or overlap previous token timing.', id);
    }
    return segment;
  });
}

export function transcriptionToCues(segments, {durationSeconds = Infinity} = {}) {
  const cues = [], warnings = [];
  let lastEnd = 0;
  for (const {id, text, timingValid, startSeconds, endSeconds} of segments) {
    if (!timingValid || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) ||
        !validRange(startSeconds, endSeconds, durationSeconds) || startSeconds < lastEnd ||
        typeof text !== 'string' || !text.trim() || text.length > 250) {
      warnings.push({
        code: 'cue-omitted', segmentId: id,
        message: 'The segment does not meet the story cue timing or text requirements.'
      });
      continue;
    }
    cues.push([startSeconds, endSeconds, text]);
    lastEnd = endSeconds;
  }
  return {cues, warnings};
}
