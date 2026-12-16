import {synchronizationFingerprint, synchronizationNear} from './synchronization-time.js';

const synchronizationObject = value => value && typeof value === 'object' && !Array.isArray(value);
const synchronizationPositive = value => Number.isFinite(value) && value > 0;

export function validateSynchronizationInput(story, audio, scenes, duration, plan,
  expectedFingerprint = synchronizationFingerprint(story)) {
  if (!synchronizationObject(audio) || audio.schemaVersion !== 1 || typeof audio.storyTitle !== 'string' ||
      !synchronizationPositive(audio.audioDurationSeconds) || !synchronizationPositive(audio.animationDurationSeconds) ||
      !Array.isArray(audio.sceneBoundaries) ||
      !['narration', 'subtitles', 'approvals', 'manualCorrections', 'unresolvedSegments', 'warnings'].every(key => Array.isArray(audio[key]))) {
    throw Error('Expected a Phase 12.5 Audio Timeline version 1 export with measured durations and review data.');
  }
  if (audio.audioReference !== null && (!synchronizationObject(audio.audioReference) ||
      audio.audioReference.filename !== null && typeof audio.audioReference.filename !== 'string')) {
    throw Error('Invalid audio reference in the Audio Timeline export.');
  }
  if (audio.audioReference?.durationSeconds != null &&
      (!synchronizationPositive(audio.audioReference.durationSeconds) ||
        Math.abs(audio.audioReference.durationSeconds - audio.audioDurationSeconds) > .05)) {
    throw Error('The export audio duration differs from its recording reference.');
  }
  if (audio.audioFingerprint !== undefined &&
      (typeof audio.audioFingerprint !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(audio.audioFingerprint))) {
    throw Error('The Audio Timeline export has an invalid recording fingerprint.');
  }
  if (audio.storyTitle !== story.title || !synchronizationNear(audio.animationDurationSeconds, duration) ||
      audio.sceneBoundaries.length !== scenes.length || scenes.some((scene, index) => {
        const saved = audio.sceneBoundaries[index];
        return !saved || saved.id !== scene.id || !Number.isFinite(saved.start) || !Number.isFinite(saved.end) ||
          !synchronizationNear(saved.start, scene.start) || !synchronizationNear(saved.end, scene.end) ||
          saved.durationSeconds !== undefined && !synchronizationNear(saved.durationSeconds, scene.end - scene.start);
      })) {
    throw Error('Audio Timeline export belongs to a different or stale story timing. Refresh it against the current story.');
  }
  if (audio.storyFingerprint !== undefined) {
    if (audio.storyFingerprint !== expectedFingerprint) {
      throw Error('Audio Timeline story fingerprint differs. Re-export the timeline from the current story.');
    }
  } else {
    plan.warnings.push({code: 'legacy-story-identity', message: 'This export predates story fingerprints. Verify that the matching scene boundaries describe the intended story.'});
  }
  const tracks = new Map([['narration', 'narration'], ['subtitle', 'subtitles']]);
  const ids = new Map();
  for (const approval of audio.approvals) {
    if (!approval || typeof approval.id !== 'string' || !approval.id || ids.has(approval.id) ||
        !tracks.has(approval.track) || typeof approval.approved !== 'boolean') throw Error('Invalid or duplicate cue approval.');
    ids.set(approval.id, approval);
  }
  for (const item of [...audio.manualCorrections, ...audio.unresolvedSegments]) {
    if (!item || typeof item.id !== 'string' || !tracks.has(item.track) || ids.get(item.id)?.track !== item.track) {
      throw Error('Review entries must reference their original cue approval records.');
    }
  }
  if (audio.unresolvedSegments.some(item => ids.get(item.id)?.approved || item.approved !== false)) {
    throw Error('An unresolved cue cannot be approved.');
  }
  if (audio.warnings.some(warning => !warning || typeof warning.code !== 'string' || typeof warning.message !== 'string')) {
    throw Error('Invalid Audio Timeline warnings.');
  }
  if (audio.warnings.some(warning => ['duration-mismatch', 'audio-identity-mismatch', 'audio-identity-pending'].includes(warning.code))) {
    throw Error('Resolve Audio Timeline report duration and recording identity issues before synchronizing.');
  }
  for (const [track, key] of tracks) {
    let last = 0;
    for (const cue of audio[key]) {
      if (!Array.isArray(cue) || cue.length !== 3 || !Number.isFinite(cue[0]) || !Number.isFinite(cue[1]) ||
          cue[0] < last || cue[1] <= cue[0] || cue[1] > audio.audioDurationSeconds ||
          typeof cue[2] !== 'string' || !cue[2].trim() || cue[2].length > 250) {
        throw Error('Invalid or overlapping ' + key + ' cue within the measured audio duration.');
      }
      last = cue[1];
    }
    const approved = audio.approvals.filter(item => item.track === track && item.approved);
    if (approved.length !== audio[key].length) throw Error('The ' + key + ' cues do not match the approval count.');
    if (approved.some(item => Object.hasOwn(item, 'cue'))) {
      const authored = approved.map(item => JSON.stringify(item.cue)).sort();
      const exported = audio[key].map(cue => JSON.stringify(cue)).sort();
      if (!authored.every((cue, index) => cue === exported[index])) throw Error('The ' + key + ' cues differ from the reviewed approval records.');
    } else if (approved.length) {
      plan.warnings.push({code: 'legacy-cue-identity', message: 'The legacy ' + key + ' export records approval counts. Verify the approved cue contents.'});
    }
  }
}
