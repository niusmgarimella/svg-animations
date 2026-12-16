import {planStorySynchronization} from '../../engine/audio/story-synchronization-engine.js';
import {synchronizationFingerprint} from '../../engine/audio/synchronization-time.js';

export function studioSynchronizationPanel({el, button, field, input, select, status, compile, getLive, preview, stopPreview, apply}) {
  const choices = [['proportional', 'Proportional'], ['scene-based', 'Scene-based'], ['manual', 'Manual scene boundaries'],
    ['subtitle-only', 'Subtitle only'], ['narration-only', 'Narration only']];
  let source, sourceScenes = [], fingerprint, saved, result, planKey, applied = false, previewing = false, disposed = false;
  let sceneSettings = [], mappings = [], mappingKey, readToken = 0;
  const strategy = select(choices, 'proportional');
  const narration = input('checkbox', '');
  const subtitles = input('checkbox', '');
  const partial = input('checkbox', '');
  const target = input('number', '', {min: 0, step: 'any', placeholder: 'Audio duration'});
  const file = input('file', '', {accept: '.json,application/json', hidden: true});
  const sourceLabel = el('p', {className: 'meta'}, 'Using current Audio Timeline review.');
  const notice = el('p', {className: 'studio-notice', role: 'status'});
  const totals = el('p', {className: 'meta'});
  const sceneControls = el('div', {className: 'studio-sync-settings'});
  const mappingControls = el('div', {className: 'studio-sync-settings'});
  const comparison = el('div', {className: 'studio-sync-comparison'});
  const generated = button('Generate Synchronization Plan', generate, 'primary');
  const previewButton = button('Preview Synchronized Animation', () => {
    if (!current()) return;
    previewing = preview(result.story, result.plan, report()) !== false;
    status(notice, previewing ? 'Previewing the proposed story. The Studio draft is unchanged.' : 'The proposed preview is unavailable.');
  });
  const applyButton = button('Apply Synchronization', () => {
    if (!current()) return;
    const story = result.story;
    applied = true;
    previewing = false;
    apply(story);
    status(notice, 'Synchronization applied to the draft. Use Studio Undo to restore the original.');
    buttons();
  });
  const cancel = button('Cancel', () => {
    if (previewing) stopPreview();
    previewing = false;
    result = undefined;
    applied = false;
    renderResult();
    status(notice, 'Synchronization closed.');
  });
  const download = button('Download Synchronized Story JSON', () => {
    if (!applied && !current() || !result?.story) return;
    const filename = result.story.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio-story';
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.story, null, 2) + '\n'], {type: 'application/json'}));
    const anchor = el('a', {href: url, download: filename + '-synchronized.json'});
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const useLive = button('Use current Audio Timeline', () => {
    readToken++;
    saved = undefined;
    sourceLabel.textContent = 'Using current Audio Timeline review.';
    invalidate();
    drawSettings();
  });
  const box = el('details', {className: 'studio-sync-panel'}, el('summary', {}, 'Synchronization'),
    el('div', {className: 'studio-sync-content'},
      el('div', {className: 'actions studio-actions'}, button('Import Audio Timeline export', () => file.click()), useLive),
      file, sourceLabel, totals,
      el('div', {className: 'studio-sync-fields'}, field('Synchronization strategy', strategy), field('Target duration (s)', target),
        el('label', {className: 'studio-check'}, narration, 'Replace narration with approved cues'),
        el('label', {className: 'studio-check'}, subtitles, 'Replace subtitles with approved cues'),
        el('label', {className: 'studio-check'}, partial, 'Allow partial narration replacement')),
      sceneControls, mappingControls,
      el('div', {className: 'actions studio-actions'}, generated, previewButton, applyButton, cancel, download),
      notice, comparison));

  function report() { return saved ?? getLive(); }

  function settings() {
    const grouped = new Map();
    mappings.forEach((control, cueIndex) => {
      const sceneId = control.value;
      if (!sceneId) return;
      const indices = grouped.get(sceneId) ?? [];
      indices.push(cueIndex);
      grouped.set(sceneId, indices);
    });
    const mode = strategy.value;
    const cueOnly = mode === 'narration-only' || mode === 'subtitle-only';
    return {strategy: mode, replaceNarration: narration.checked, replaceSubtitles: subtitles.checked,
      allowPartialNarration: partial.checked, targetDuration: cueOnly || target.value === '' ? undefined : target.valueAsNumber,
      boundaries: sceneSettings.map(entry => ({id: entry.id, end: entry.end.valueAsNumber})),
      lockedScenes: ['manual', 'scene-based'].includes(mode) ? sceneSettings.filter(entry => entry.lock.checked).map(entry => entry.id) : [],
      sceneMappings: [...grouped].map(([sceneId, cueIndices]) => ({sceneId, cueIndices}))};
  }

  function key() {
    const audio = report();
    return JSON.stringify([fingerprint, settings(), audio?.storyFingerprint, audio?.storyTitle, audio?.audioReference,
      audio?.audioDurationSeconds, audio?.animationDurationSeconds, audio?.sceneBoundaries,
      audio?.narration, audio?.subtitles, audio?.approvals, audio?.unresolvedSegments, audio?.warnings]);
  }

  function buttons() {
    const valid = Boolean(result?.story);
    previewButton.disabled = applyButton.disabled = !valid || applied;
    download.disabled = !valid;
    cancel.disabled = !result && !previewing;
    generated.disabled = !source || !report()?.audioDurationSeconds;
    useLive.disabled = !saved;
  }

  function invalidate() {
    if (previewing) stopPreview();
    previewing = false;
    if (result) {
      result = undefined;
      applied = false;
      status(notice, 'Inputs changed. Generate a new synchronization plan.');
    }
    renderResult();
  }

  function current() {
    if (!result?.story || applied) return false;
    if (planKey === key()) return true;
    invalidate();
    return false;
  }

  function drawSettings() {
    const audio = report();
    const mode = strategy.value;
    const manual = mode === 'manual', sceneBased = mode === 'scene-based';
    const oneTrack = mode === 'narration-only' || mode === 'subtitle-only';
    narration.disabled = subtitles.disabled = target.disabled = oneTrack;
    const audioDuration = audio?.audioDurationSeconds;
    const animation = sourceScenes.at(-1)?.end;
    const display = value => Number.isFinite(value) ? value.toFixed(3) + ' s' : '—';
    totals.textContent = 'Animation ' + display(animation) + ' · Audio ' + display(audioDuration) +
      ' · Audio − animation ' + display(Number.isFinite(animation) ? audioDuration - animation : null);
    sceneControls.hidden = !(manual || sceneBased);
    for (const setting of sceneSettings) setting.end.parentElement.hidden = !manual;
    mappingControls.hidden = !sceneBased;
    const cueKey = JSON.stringify([fingerprint, audio?.narration]);
    if (mappingKey !== cueKey) {
      mappingKey = cueKey;
      const list = [['', 'Unmapped'], ...sourceScenes.map(scene => [scene.id, scene.id])];
      mappings = (Array.isArray(audio?.narration) ? audio.narration : []).map((cue, index) => {
        const control = select(list, '');
        control.onchange = invalidate;
        control.setAttribute('aria-label', 'Scene for approved narration cue ' + (index + 1));
        return control;
      });
      mappingControls.replaceChildren(el('h4', {}, 'Scene-to-narration mapping'),
        ...(mappings.length ? mappings.map((control, index) => el('label', {className: 'field'},
          el('span', {dir: 'auto'}, display(audio.narration[index]?.[0]) + ' – ' + display(audio.narration[index]?.[1]) +
            ' · ' + String(audio.narration[index]?.[2] ?? '')), control)) :
          [el('p', {}, 'Approve narration cues to map them to scenes.')]));
    }
    buttons();
  }

  function renderResult() {
    comparison.replaceChildren();
    if (!result) { buttons(); return; }
    const {plan} = result;
    const format = number => Number.isFinite(number) ? number.toFixed(3) : '—';
    const warnings = [...plan.errors, ...plan.dependencyConflicts, ...plan.warnings, ...plan.motionWarnings, ...plan.interactionWarnings];
    comparison.append(el('h4', {}, 'Before and after'),
      el('p', {}, 'Original ' + format(plan.originalDurationSeconds) + ' s · Target ' +
        format(plan.targetDurationSeconds) + ' s · Audio ' + format(plan.audioDurationSeconds) + ' s'),
      el('p', {className: 'meta'}, plan.changes.length + ' timing or cue changes · ' +
        plan.unresolvedSegments.length + ' unresolved cue candidates'),
      plan.proposedScenes.length ? el('table', {},
        el('thead', {}, el('tr', {}, ['Scene', 'Original (s)', 'Proposed (s)', 'Scale'].map(text => el('th', {scope: 'col'}, text)))),
        el('tbody', {}, plan.proposedScenes.map((scene, i) => {
          const old = plan.originalScenes[i];
          return el('tr', {}, el('th', {scope: 'row'}, scene.id), el('td', {}, format(old.start) + ' – ' + format(old.end)),
            el('td', {}, format(scene.start) + ' – ' + format(scene.end)), el('td', {}, format(scene.scale) + '×'));
        }))) : '',
      warnings.length ? el('ul', {className: 'studio-audio-warnings'}, warnings.slice(0, 100)
        .map(warning => el('li', {}, (warning.actionId ? warning.actionId + ' · ' : '') + warning.message))) : '',
      plan.changes.length ? el('details', {}, el('summary', {}, 'Changed fields'), el('ul', {},
        plan.changes.slice(0, 100).map(change => el('li', {}, change.path))), plan.changes.length > 100 ?
        el('p', {className: 'meta'}, 'Showing the first 100 changed fields. The local CLI can write the full report.') : '') : '');
    buttons();
  }

  function generate() {
    if (!source) return;
    if (previewing) stopPreview();
    previewing = applied = false;
    result = planStorySynchronization(source, report(), settings(), compile);
    planKey = key();
    renderResult();
    status(notice, result.story ? 'Plan compiled successfully. Preview movement and contact before applying.' :
      'Synchronization plan has validation errors.', !result.story);
  }

  strategy.onchange = () => { invalidate(); drawSettings(); };
  for (const control of [narration, subtitles, partial, target]) control.oninput = invalidate;
  file.onchange = async () => {
    const chosen = file.files[0];
    file.value = '';
    if (!chosen) return;
    const token = ++readToken;
    try {
      if (chosen.size > 48 * 1024 * 1024) throw Error('Audio Timeline export exceeds the 48 MiB import limit.');
      const value = JSON.parse((await chosen.text()).replace(/^\uFEFF/, ''));
      if (disposed || token !== readToken) return;
      if (value?.schemaVersion !== 1 || !Array.isArray(value.narration) || !Array.isArray(value.sceneBoundaries)) {
        throw Error('Choose an Audio Timeline version 1 export.');
      }
      saved = value;
      sourceLabel.textContent = 'Using ' + chosen.name + '.';
      invalidate();
      drawSettings();
    } catch (error) {
      if (!disposed && token === readToken) status(notice, error.message, true);
    }
  };
  buttons();
  return {
    root: box,
    setSource(story, scenes, signature) {
      source = story;
      sourceScenes = scenes;
      if (signature !== fingerprint) {
        const wasApplied = applied && result?.story && signature === synchronizationFingerprint(result.story);
        fingerprint = signature;
        if (!wasApplied) invalidate();
        sceneSettings = scenes.map(scene => {
          const end = input('number', scene.end, {min: 0, step: 'any', oninput: invalidate});
          const lock = input('checkbox', '', {onchange: invalidate});
          return {id: scene.id, end, lock};
        });
        sceneControls.replaceChildren(el('h4', {}, 'Scene timing'),
          ...sceneSettings.map(row => el('div', {className: 'studio-sync-fields'}, row.id,
            field('End (s)', row.end), el('label', {className: 'studio-check'}, row.lock, 'Lock ' + row.id + ' duration'))));
      }
      drawSettings();
    },
    timelineChanged() {
      if (result && !applied && planKey !== key()) invalidate();
      drawSettings();
    },
    destroy() { disposed = true; readToken++; }
  };
}
