import {createStudioHistory} from './studio-model.js';

export const audioTimelineReportLimit = 48 * 1024 * 1024;
export const audioTimelineBlockingWarnings = ['duration-mismatch', 'audio-identity-mismatch', 'audio-identity-pending'];
const audioTimelineItemLimit = 20000;
const audioTimelineStatuses = new Set(['exact-match', 'approximate-match', 'partial-match', 'unmatched', 'ambiguous']);
const audioTimelineTracks = ['narration', 'subtitle'];
const audioTimelineObject = value => value && typeof value === 'object' && !Array.isArray(value);
const audioTimelinePositive = value => Number.isFinite(value) && value > 0;
const audioTimelineText = value => typeof value === 'string';
const audioTimelineRange = (start, end, max) => Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && end <= max;
const audioTimelineRound = value => Math.round(value * 1000) / 1000;

function audioTimelineRequire(condition, label) {
  if (!condition) throw Error('Invalid audio report ' + label + '.');
}

function audioTimelineList(items, valid, label, limit = audioTimelineItemLimit) {
  audioTimelineRequire(Array.isArray(items) && items.length <= limit && items.every(valid), label);
}

function audioTimelineOrdered(items, label, start = 'startSeconds', end = 'endSeconds') {
  audioTimelineRequire(items.every((item, index) => !index || item[start] >= items[index - 1][end]), label);
}

function audioTimelineFrozen(root) {
  const stack = [root];
  while (stack.length) {
    const object = stack.pop();
    if (object && typeof object === 'object' && !Object.isFrozen(object)) {
      Object.freeze(object);
      for (const value of Object.values(object)) if (value && typeof value === 'object') stack.push(value);
    }
  }
  return root;
}

export function parseAudioTimelineReport(text) {
  if (!audioTimelineText(text) || text.length > audioTimelineReportLimit) throw Error('Audio report exceeds the import size limit.');
  const report = JSON.parse(text.replace(/^\uFEFF/, ''));
  audioTimelineRequire(audioTimelineObject(report) && report.status === 'ok' && audioTimelinePositive(report.durationSeconds) &&
    (report.filename === null || audioTimelineText(report.filename)), 'status, filename or duration');
  audioTimelineRequire(report.audioFingerprint === undefined || typeof report.audioFingerprint === 'string' &&
    /^sha256:[a-f0-9]{64}$/.test(report.audioFingerprint), 'recording fingerprint');
  const {durationSeconds: duration} = report;
  // Phase 12.2 intervals use the sample clock while the file-level duration is rounded to milliseconds.
  const span = item => audioTimelineObject(item) && audioTimelineRange(item.startSeconds, item.endSeconds, duration + .001);
  const nullableTime = value => value === null || Number.isFinite(value);
  const normalized = value => Number.isFinite(value) && value >= -1 && value <= 1;
  const proportion = value => Number.isFinite(value) && value >= 0 && value <= 1;
  const cue = value => Array.isArray(value) && value.length === 3 &&
    audioTimelineRange(value[0], value[1], duration + .001) && audioTimelineText(value[2]) && value[2].trim() && value[2].length <= 250;
  if (report.warnings !== undefined) audioTimelineList(report.warnings,
    item => audioTimelineObject(item) && audioTimelineText(item.code) && audioTimelineText(item.message) &&
      (item.segmentId === undefined || audioTimelineText(item.segmentId)), 'warnings');

  let kind;
  if (Object.hasOwn(report, 'originalScript')) {
    kind = 'alignment';
    audioTimelineRequire(audioTimelineText(report.originalScript) && audioTimelineText(report.recognizedTranscript) &&
      audioTimelineObject(report.metrics) && typeof report.reviewRequired === 'boolean', 'alignment header');
    audioTimelineList(report.segments, item => audioTimelineObject(item) && audioTimelineText(item.id) && item.id &&
      audioTimelineText(item.text) && audioTimelineText(item.matchedRecognizedText) &&
      audioTimelineStatuses.has(item.matchStatus) && proportion(item.textSimilarity) && typeof item.reviewRequired === 'boolean' &&
      (item.timestampSource === null || audioTimelineText(item.timestampSource)) &&
      (item.startSeconds === null && item.endSeconds === null || span(item)) &&
      (item.timingWindow === undefined || span(item.timingWindow)), 'alignment segments');
    audioTimelineRequire(new Set(report.segments.map(item => item.id)).size === report.segments.length, 'alignment segment IDs');
    if (report.cues !== undefined) {
      audioTimelineRequire(audioTimelineObject(report.cues), 'alignment cue lists');
      audioTimelineList(report.cues.narration, cue, 'narration cues');
      audioTimelineList(report.cues.subtitles, cue, 'subtitle cues');
    }
  } else if (Object.hasOwn(report, 'transcript')) {
    kind = 'transcription';
    audioTimelineRequire(audioTimelineText(report.transcript) && audioTimelineText(report.provider) &&
      audioTimelineText(report.configuredLanguage), 'transcription header');
    audioTimelineList(report.segments, item => audioTimelineObject(item) && audioTimelineText(item.id) &&
      audioTimelineText(item.text) && typeof item.timingValid === 'boolean' && nullableTime(item.startSeconds) &&
      nullableTime(item.endSeconds) && (!item.timingValid || span(item)), 'transcription segments');
    audioTimelineOrdered(report.segments.filter(item => item.timingValid), 'transcription segment order');
    if (report.cues !== undefined) audioTimelineList(report.cues, cue, 'transcription cues');
  } else {
    kind = 'analysis';
    const meta = report.metadata;
    audioTimelineRequire(audioTimelineObject(meta) && ['wav', 'mp3'].includes(meta.format) && audioTimelineText(meta.codec) &&
      Number.isSafeInteger(meta.sampleRateHz) && meta.sampleRateHz > 0 && Number.isSafeInteger(meta.channels) && meta.channels > 0 &&
      Number.isSafeInteger(meta.fileSizeBytes) && meta.fileSizeBytes > 0 &&
      (meta.bitRate === null || audioTimelinePositive(meta.bitRate)), 'metadata');
    if (report.silence !== undefined) {
      const silence = report.silence;
      audioTimelineRequire(audioTimelineObject(silence) && Number.isFinite(silence.thresholdDb) &&
        audioTimelinePositive(silence.minSilenceDuration) && audioTimelineObject(silence.summary), 'silence configuration');
      audioTimelineList(silence.silentIntervals, item => span(item) && audioTimelineText(item.id) &&
        typeof item.leading === 'boolean' && typeof item.trailing === 'boolean', 'silent intervals');
      audioTimelineList(silence.activeIntervals, item => span(item) && audioTimelineText(item.id), 'active intervals');
      audioTimelineOrdered(silence.silentIntervals, 'silent interval order');
      audioTimelineOrdered(silence.activeIntervals, 'active interval order');
    }
  }

  if (report.waveform !== undefined) {
    const waveform = report.waveform;
    audioTimelineRequire(audioTimelineObject(waveform) && Number.isInteger(waveform.resolution) &&
      waveform.resolution >= 1 && waveform.resolution <= 1000, 'waveform resolution');
    audioTimelineList(waveform.buckets, item => span(item) && normalized(item.min) && normalized(item.max) &&
      item.min <= item.max && proportion(item.peak) && proportion(item.rms), 'waveform buckets', 100000);
    audioTimelineOrdered(waveform.buckets, 'waveform bucket order');
  }
  return {kind, report: audioTimelineFrozen(report)};
}

export function audioTimelineReportWarnings(reports, audio) {
  const entries = Object.entries(reports);
  const reference = audio?.durationSeconds ? audio : (reports.analysis ?? reports.alignment ?? reports.transcription);
  if (!reference) return [];
  const warnings = [];
  const identity = audio?.audioFingerprint ?? entries.find(([, report]) => report.audioFingerprint)?.[1].audioFingerprint;
  if (audio?.identityPending) warnings.push({code: 'audio-identity-pending', message: 'Checking the recording fingerprint.'});
  if (identity && audio && !audio.audioFingerprint && !audio.identityPending) {
    warnings.push({code: 'audio-identity-unverified', message: 'The browser could not fingerprint the selected recording.'});
  }
  for (const [kind, report] of entries) {
    if (identity && report.audioFingerprint !== identity) warnings.push({
      code: report.audioFingerprint ? 'audio-identity-mismatch' : 'audio-identity-unverified', kind,
      message: report.audioFingerprint ? kind + ' belongs to a different recording.' : kind + ' has no recording fingerprint.'
    });
    if (report === reference) continue;
    const filename = reference.filename ?? reference.name;
    if (filename && report.filename && filename !== report.filename) {
      warnings.push({code: 'filename-mismatch', kind, message: kind + ' names ' + report.filename + ', while the reference is ' + filename + '.'});
    }
    if (Math.abs(reference.durationSeconds - report.durationSeconds) > (reference === audio ? .05 : .001000001)) {
      warnings.push({code: 'duration-mismatch', kind, message: kind + ' duration ' + report.durationSeconds.toFixed(3) +
        ' s differs from the reference ' + reference.durationSeconds.toFixed(3) + ' s.'});
    }
  }
  return warnings;
}

function audioTimelineSeed(alignment) {
  return alignment?.segments.flatMap(segment => {
    const unresolved = segment.matchStatus === 'ambiguous' || segment.startSeconds === null || !segment.timestampSource;
    return audioTimelineTracks.map(track => ({
      id: track + '/' + segment.id, sourceId: segment.id, track, text: segment.text,
      start: unresolved ? null : segment.startSeconds, end: unresolved ? null : segment.endSeconds, approved: false
    }));
  }) ?? [];
}

export function audioTimelineCueIssues(cues, duration) {
  const issues = new Map(cues.map(cue => [cue.id, []]));
  for (const cue of cues) {
    const messages = issues.get(cue.id);
    if (cue.start === null || cue.end === null) messages.push('Set both timing boundaries.');
    else if (!audioTimelineRange(cue.start, cue.end, duration ?? Infinity)) messages.push('Use non-negative, increasing times within the audio duration.');
    if (!cue.text.trim() || cue.text.length > 250) messages.push('Enter cue text between 1 and 250 characters.');
    if (!audioTimelinePositive(duration)) messages.push('Load audio or a report to establish its duration.');
  }
  for (const track of audioTimelineTracks) {
    const timed = cues.filter(cue => cue.track === track && audioTimelineRange(cue.start, cue.end, Infinity))
      .sort((left, right) => left.start - right.start);
    let furthest;
    for (const cue of timed) {
      if (furthest && cue.start < furthest.end) {
        for (const item of [cue, furthest]) {
          const messages = issues.get(item.id);
          if (!messages.includes('Overlaps another cue on this track.')) messages.push('Overlaps another cue on this track.');
        }
      }
      if (!furthest || cue.end > furthest.end) furthest = cue;
    }
  }
  return issues;
}

export function createAudioTimelineState() {
  let history = createStudioHistory({cues: []}), audio = null, nextId = 0;
  const reports = {};
  const duration = () => audio?.durationSeconds ?? reports.analysis?.durationSeconds ??
    reports.alignment?.durationSeconds ?? reports.transcription?.durationSeconds ?? null;
  const cues = () => history.story.cues;
  const warnings = () => audioTimelineReportWarnings(reports, audio);
  const originals = () => audioTimelineSeed(reports.alignment);
  function invalidateApprovals() {
    history = createStudioHistory({cues: cues().map(cue => ({...cue, approved: false}))});
  }
  function validation() {
    return audioTimelineCueIssues(cues(), duration());
  }
  return {
    get audio() { return audio; },
    get reports() { return {...reports}; },
    get audioDuration() { return duration(); },
    get cues() { return cues(); },
    get canUndo() { return history.canUndo; },
    get canRedo() { return history.canRedo; },
    setAudio(next) {
      if (next?.filename !== audio?.filename || next?.size !== audio?.size ||
          next?.audioFingerprint !== audio?.audioFingerprint || !next?.durationSeconds) invalidateApprovals();
      audio = next;
    },
    importReport(text) {
      const {kind, report} = parseAudioTimelineReport(text);
      reports[kind] = report;
      if (kind === 'alignment') history = createStudioHistory({cues: originals()});
      else invalidateApprovals();
      return kind;
    },
    addCue(track) {
      if (!audioTimelineTracks.includes(track)) throw Error('Choose a cue track.');
      const id = 'manual/' + (++nextId);
      history.change(state => state.cues.push({id, track, sourceId: null, start: null, end: null, text: '', approved: false}));
      return id;
    },
    edit(id, patch) {
      history.change(state => {
        const cue = state.cues.find(item => item.id === id);
        if (!cue) throw Error('Select a cue to edit.');
        for (const key of ['start', 'end', 'text']) {
          if (!Object.hasOwn(patch, key)) continue;
          const value = patch[key];
          if (key === 'text' ? !audioTimelineText(value) : value !== null && !Number.isFinite(value)) throw Error('Invalid cue value.');
          cue[key] = key === 'text' || value === null ? value : audioTimelineRound(value);
        }
        cue.approved = false;
        const issues = audioTimelineCueIssues(state.cues, duration());
        for (const item of state.cues) if (issues.get(item.id).length) item.approved = false;
      });
    },
    approve(id, approved = true) {
      if (approved && warnings().some(warning => audioTimelineBlockingWarnings.includes(warning.code))) {
        throw Error('Resolve report duration mismatches or recording identity issues before approving cues.');
      }
      const issues = validation().get(id);
      if (!issues || approved && issues.length) throw Error(issues?.join(' ') || 'Select a cue to approve.');
      history.change(state => { state.cues.find(item => item.id === id).approved = approved; });
    },
    reset() { history.replace({cues: originals()}); },
    undo() { history.undo(); },
    redo() { history.redo(); },
    warnings, validation,
    export({animationDuration, sceneBoundaries, storyTitle, storyFingerprint}) {
      const issues = validation();
      const contextWarnings = warnings();
      const blocked = contextWarnings.some(warning => audioTimelineBlockingWarnings.includes(warning.code));
      const fingerprint = audio ? audio.audioFingerprint :
        (reports.alignment ?? reports.transcription ?? reports.analysis)?.audioFingerprint;
      const approved = cue => cue.approved && !blocked && !issues.get(cue.id).length;
      const cueArray = track => cues().filter(cue => cue.track === track && approved(cue))
        .sort((a, b) => a.start - b.start).map(({start, end, text}) => [start, end, text]);
      const source = new Map(originals().map(cue => [cue.id, cue]));
      return {
        schemaVersion: 1, storyTitle, ...(storyFingerprint && {storyFingerprint}), ...(fingerprint && {audioFingerprint: fingerprint}),
        audioReference: audio ?? (reports.analysis || reports.alignment || reports.transcription ?
          {filename: (reports.analysis ?? reports.alignment ?? reports.transcription).filename} : null),
        audioMetadata: reports.analysis?.metadata ?? null, audioDurationSeconds: duration(),
        animationDurationSeconds: animationDuration, sceneBoundaries,
        originalAlignment: reports.alignment ?? null,
        narration: cueArray('narration'), subtitles: cueArray('subtitle'),
        manualCorrections: cues().flatMap(cue => {
          const before = source.get(cue.id);
          const after = {start: cue.start, end: cue.end, text: cue.text};
          return before && ['start', 'end', 'text'].every(key => before[key] === after[key]) ? [] :
            [{id: cue.id, track: cue.track, before: before ? {start: before.start, end: before.end, text: before.text} : null, after}];
        }),
        approvals: cues().map(cue => {
          const accepted = approved(cue);
          return {id: cue.id, track: cue.track, approved: accepted, ...(accepted && {cue: [cue.start, cue.end, cue.text]})};
        }),
        unresolvedSegments: cues().filter(cue => !approved(cue)).map(cue => ({...cue, approved: false, issues: issues.get(cue.id)})),
        warnings: [...contextWarnings, ...(reports.alignment?.warnings ?? []),
          ...cues().flatMap(cue => issues.get(cue.id).map(message => ({code: 'cue-validation', cueId: cue.id, message}))) ]
      };
    }
  };
}
