import {audioTimelineBlockingWarnings, audioTimelineReportLimit, createAudioTimelineState} from './audio-timeline-model.js';
import {createAudioTimelinePlayback} from './audio-timeline-playback.js';
import {audioTimelineFirstOverlap, audioTimelineScale, audioTimelineTime, audioTimelineX, drawAudioTimelineWaveform} from './audio-timeline-waveform.js';

const studioAudioLanes = [
  ['scene', 'Animation scenes'], ['waveform', 'Waveform'], ['silent', 'Silent intervals'], ['active', 'Active audio'],
  ['speech', 'Recognized speech'], ['narration', 'Aligned narration'], ['subtitle', 'Subtitle cues']
];

function studioAudioTextTime(value) {
  return Number.isFinite(value) ? value.toFixed(3) + ' s' : '—';
}

export function studioAudioTimeline({el, button, field, input, select, status, preview, controls, onTimelineChange}) {
  const state = createAudioTimelineState();
  const notice = el('p', {className: 'studio-notice', role: 'status'});
  const media = el('audio', {preload: 'metadata', hidden: true});
  const playback = createAudioTimelinePlayback({media, preview,
    async fingerprintFile(file) {
      if (!globalThis.crypto?.subtle || file.size > 64 * 1024 * 1024) return;
      const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      return 'sha256:' + Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    },
    onFile(file) {
      state.setAudio(file);
      status(notice, file?.durationSeconds ? 'Audio ready for local preview.' : file ? 'Reading audio metadata…' : '');
      refresh();
    },
    onUpdate() { updateTransport(); controls.update(); },
    onError(message) { status(notice, message, true); }
  });
  const audioFile = input('file', '', {accept: '.wav,.mp3,audio/wav,audio/mpeg', hidden: true});
  const reportFile = input('file', '', {accept: '.json,application/json', hidden: true});
  const audioToggle = input('checkbox', '', {onchange: () => playback.enable(audioToggle.checked, preview.time())});
  const play = button('Play', () => controls.toggle(), 'primary');
  const remove = button('Remove audio', () => playback.remove());
  const position = el('output', {className: 'studio-time', ariaLabel: 'Audio timeline position'});
  const scrub = input('range', 0, {min: 0, step: .001, ariaLabel: 'Audio timeline seek in seconds',
    oninput: () => controls.seek(Number(scrub.value))});
  const volume = input('range', 1, {min: 0, max: 1, step: .01, ariaLabel: 'External audio volume',
    oninput: () => playback.setVolume(Number(volume.value))});
  const mute = button('Mute audio', () => playback.mute(!playback.state.muted));
  const zoom = input('range', 1, {min: 1, max: 24, step: 1, oninput: changeZoom});
  const rms = input('checkbox', '', {onchange: drawVisible});
  const meta = el('div', {className: 'studio-audio-meta'});
  const warningList = el('ul', {className: 'studio-audio-warnings'});
  const grid = el('div', {className: 'studio-audio-grid'});
  const viewport = el('div', {className: 'studio-audio-scroll', onscroll: drawVisible}, grid);
  const inspector = el('section', {className: 'studio-audio-inspector', ariaLabel: 'Audio cue inspector'});
  const review = el('section', {className: 'studio-audio-review', ariaLabel: 'Cue review'});
  const reviewTrack = select([['narration', 'Narration'], ['subtitle', 'Subtitles']], 'narration');
  reviewTrack.onchange = () => { reviewPage = 0; drawReview(); };
  const undo = button('Undo cue edit', () => { state.undo(); refresh(); });
  const redo = button('Redo cue edit', () => { state.redo(); refresh(); });
  const exportButton = button('Download audio timeline JSON', download);
  const visible = new Set(studioAudioLanes.map(([key]) => key));
  const lanes = new Map();
  const sourceIndex = new Map();
  const ruler = el('div', {className: 'studio-audio-ruler', ariaLabel: 'Audio timeline time ruler'});
  const playhead = el('div', {className: 'studio-audio-playhead', ariaHidden: 'true'});
  let project = {duration: 0, scenes: [], subtitles: [], title: ''}, exportProject = project;
  let contentWidth = 1, extent = 1, scale = 1, selected, disposed = false, reviewPage = 0;
  let reportQueue = Promise.resolve();
  let issues = new Map();
  const details = el('details', {className: 'studio-audio-panel', ontoggle: () => { if (details.open) layout(); }},
    el('summary', {}, 'Audio Timeline'),
    el('div', {className: 'studio-audio-content'},
      el('div', {className: 'actions studio-actions'}, button('Import WAV or MP3', () => audioFile.click()), remove,
        button('Import audio report', () => reportFile.click()), exportButton),
      meta, notice, warningList,
      el('div', {className: 'studio-audio-transport'}, play, button('Pause', () => controls.pause()),
        button('Restart', () => controls.restart()), scrub, position,
        el('label', {className: 'studio-check'}, audioToggle, 'Use external narration for preview'),
        field('External volume', volume), mute),
      el('div', {className: 'studio-audio-settings'}, field('Audio timeline zoom', zoom),
        el('label', {className: 'studio-check'}, rms, 'Show RMS'),
        el('details', {className: 'studio-audio-visibility'}, el('summary', {}, 'Track visibility'),
          studioAudioLanes.map(([key, label]) => {
            const check = input('checkbox', '', {checked: true, onchange: () => {
              if (check.checked) visible.add(key);
              else visible.delete(key);
              renderGrid();
            }});
            return el('label', {className: 'studio-check'}, check, label);
          }))),
      viewport,
      el('div', {className: 'actions studio-actions'},
        button('Add narration cue', () => addCue('narration')), button('Add subtitle cue', () => addCue('subtitle')),
        undo, redo, button('Reset cue edits', () => { state.reset(); refresh(); })),
      el('div', {className: 'studio-audio-inspection'}, inspector, review),
      audioFile, reportFile, media));

  audioFile.onchange = () => {
    const file = audioFile.files[0];
    audioFile.value = '';
    if (!file) return;
    try { playback.replace(file); }
    catch (error) { status(notice, error.message, true); }
  };

  reportFile.onchange = () => {
    const file = reportFile.files[0];
    reportFile.value = '';
    if (!file) return;
    reportQueue = reportQueue.then(async () => {
      if (disposed) return;
      try {
        if (file.size > audioTimelineReportLimit) throw Error('Audio report exceeds the 48 MiB import limit.');
        const text = await file.text();
        if (disposed) return;
        const imported = state.importReport(text);
        if (imported === 'alignment') { selected = undefined; reviewPage = 0; }
        status(notice, 'Imported ' + imported + ' report.');
        refresh();
      } catch (error) {
        if (!disposed) status(notice, error.message, true);
      }
    });
  };

  function updateTransport() {
    const {active, playing, ready, time, muted} = playback.state;
    const shown = active ? time : preview.time();
    position.textContent = studioAudioTextTime(shown) + ' / ' + studioAudioTextTime(active ? state.audioDuration : project.duration);
    scrub.max = active ? state.audioDuration : project.duration;
    scrub.value = shown;
    scrub.disabled = !active && !preview.ready();
    play.textContent = (active ? playing : preview.playing()) ? 'Pause' : 'Play';
    play.disabled = scrub.disabled;
    audioToggle.checked = active;
    audioToggle.disabled = !ready;
    remove.disabled = !state.audio;
    volume.disabled = mute.disabled = !ready;
    mute.textContent = muted ? 'Unmute audio' : 'Mute audio';
    playhead.style.left = audioTimelineX(shown, scale) + 'px';
  }

  function refreshMetadata() {
    const {audio, reports, audioDuration} = state;
    const metadata = reports.analysis?.metadata;
    const file = audio?.filename ?? reports.analysis?.filename ?? reports.alignment?.filename ?? reports.transcription?.filename;
    const difference = audioDuration == null ? null : audioDuration - project.duration;
    meta.replaceChildren(
      el('dl', {}, [['Recording', file ?? 'Choose a local WAV or MP3'], ['Audio', studioAudioTextTime(audioDuration)],
        ['Animation', studioAudioTextTime(project.duration)],
        ['Audio − animation', difference === null ? '—' : (difference > 0 ? '+' : '') + studioAudioTextTime(difference)]]
        .map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
      metadata && el('p', {className: 'meta'}, metadata.format.toUpperCase() + ' · ' + metadata.codec + ' · ' +
        metadata.sampleRateHz + ' Hz · ' + metadata.channels + ' ch · ' +
        (metadata.bitRate ? Math.round(metadata.bitRate / 1000) + ' kb/s · ' : '') + metadata.fileSizeBytes.toLocaleString() + ' bytes'),
      el('p', {className: 'meta'}, ['analysis', 'transcription', 'alignment'].map(key =>
        key[0].toUpperCase() + key.slice(1) + (reports[key] ? ' loaded' : ' unavailable')).join(' · ')));
    const warnings = state.warnings();
    const reportWarnings = Object.values(reports).flatMap(report => report.warnings ?? [])
      .filter(warning => !warning.segmentId).slice(0, 20);
    warningList.replaceChildren(...warnings.map(warning => el('li', {}, warning.message)),
      ...(Object.keys(reports).length && audio ? [el('li', {}, 'Verify that the reports describe this recording.')] : []),
      ...reportWarnings.map(warning => el('li', {}, warning.message)));
    warningList.hidden = !warningList.childElementCount;
  }

  function addCue(track) {
    selected = {kind: track, id: state.addCue(track)};
    reviewTrack.value = track;
    refresh();
  }

  function timedItems() {
    const {reports} = state;
    const analysis = reports.analysis;
    const rangeItem = item => ({id: item.id, start: item.startSeconds, end: item.endSeconds, text: item.id});
    const labels = {
      scene: project.scenes.map(scene => ({id: scene.id, start: scene.start, end: scene.end, text: scene.id})),
      silent: (analysis?.silence?.silentIntervals ?? []).map(item => ({...rangeItem(item),
        text: item.leading && item.trailing ? 'Full silence' : item.leading ? 'Leading silence' : item.trailing ? 'Trailing silence' : 'Silence'})),
      active: (analysis?.silence?.activeIntervals ?? []).map(item => ({...rangeItem(item), text: 'Active audio'})),
      speech: (reports.transcription?.segments ?? []).filter(item => item.timingValid).map(item => ({...rangeItem(item), text: item.text, source: item})),
      narration: [], subtitle: state.cues.some(cue => cue.track === 'subtitle') ? [] :
        project.subtitles.map((cue, index) => ({id: 'story-subtitle-' + index, start: cue[0], end: cue[1], text: cue[2]}))
    };
    for (const cue of state.cues) {
      if (Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.start >= 0 && cue.start < cue.end) {
        labels[cue.track].push({...cue, editable: true, source: sourceIndex.get(cue.sourceId)});
      }
    }
    return labels;
  }

  function renderGrid() {
    const items = timedItems();
    const wave = state.reports.analysis?.waveform ?? state.reports.transcription?.waveform;
    lanes.clear();
    const rows = [];
    for (const [key, label] of studioAudioLanes) {
      if (!visible.has(key)) continue;
      const list = key === 'waveform' ? [] : items[key].sort((a, b) => a.start - b.start);
      let end = 0;
      const prefix = list.map(item => ({endSeconds: end = Math.max(end, item.end)}));
      const lane = el('div', {className: 'studio-audio-lane' + (key === 'waveform' ? ' studio-audio-waveform' : '')});
      const canvas = key === 'waveform' && wave ? el('canvas', {ariaLabel: 'Waveform min, max and peak amplitudes'}) : null;
      lanes.set(key, {lane, list, prefix, wave, canvas});
      rows.push(el('div', {className: 'studio-audio-label'}, label), lane);
    }
    ruler.replaceChildren(playhead);
    grid.replaceChildren(el('div', {className: 'studio-audio-label'}, 'Time'), ruler, ...rows);
    layout();
  }

  function laneWidth() {
    return Math.max(1, viewport.clientWidth - grid.firstElementChild.getBoundingClientRect().width);
  }

  function layout() {
    if (!details.open || !grid.firstElementChild) return;
    const reports = Object.values(state.reports);
    extent = Math.max(1, project.duration, state.audioDuration ?? 0, ...reports.map(report => report.durationSeconds));
    const viewWidth = laneWidth();
    scale = audioTimelineScale(extent, viewWidth, Number(zoom.value));
    contentWidth = Math.max(viewWidth, Math.ceil(audioTimelineX(extent, scale)));
    grid.style.setProperty('--audio-time-width', contentWidth + 'px');
    playhead.style.height = grid.offsetHeight + 'px';
    drawVisible();
    updateTransport();
  }

  function changeZoom() {
    const viewWidth = laneWidth();
    const anchor = (viewport.scrollLeft + viewWidth / 2) / scale;
    layout();
    viewport.scrollLeft = Math.max(0, audioTimelineX(anchor, scale) - viewWidth / 2);
    drawVisible();
  }

  function scrubRuler(event) {
    const x = event.clientX - ruler.getBoundingClientRect().left;
    controls.seek(audioTimelineTime(x, scale, extent));
  }
  ruler.onpointerdown = event => {
    if (event.button !== 0) return;
    ruler.setPointerCapture(event.pointerId);
    scrubRuler(event);
    ruler.onpointermove = scrubRuler;
  };
  ruler.onpointerup = ruler.onpointercancel = () => { ruler.onpointermove = null; };

  function choose(kind, item) {
    selected = {kind, id: item.id};
    if (item.editable) reviewTrack.value = kind;
    drawInspector();
    drawVisible();
  }

  function clipButton(kind, item) {
    const match = item.source?.matchStatus;
    const label = item.text.trim() || 'Untitled cue';
    const approved = item.editable && item.approved && !issues.get(item.id)?.length;
    const clip = button(label, event => {
      if (!item.editable || !event.detail) choose(kind, item);
    }, 'studio-audio-clip studio-audio-' + kind + (match ? ' studio-audio-' + match : '') +
      (approved ? ' studio-audio-approved' : ''));
    const crosses = kind === 'narration' && project.scenes.some(scene => scene.end > item.start && scene.end < item.end);
    const description = label + ' · ' + studioAudioTextTime(item.start) + ' – ' + studioAudioTextTime(item.end) +
      ' · ' + studioAudioTextTime(item.end - item.start) + (crosses ? ' · crosses a scene boundary' : '');
    clip.title = description;
    clip.setAttribute('aria-pressed', selected?.kind === kind && selected?.id === item.id);
    Object.assign(clip.style, {left: audioTimelineX(item.start, scale) + 'px', width: Math.max(4, audioTimelineX(item.end - item.start, scale)) + 'px'});
    if (crosses) clip.classList.add('studio-audio-crosses');
    if (item.editable) cueDrag(clip, kind, item);
    return clip;
  }

  function cueDrag(clip, kind, item) {
    const leftHandle = el('span', {className: 'studio-audio-resize start', title: 'Resize start', ariaHidden: 'true'});
    const rightHandle = el('span', {className: 'studio-audio-resize end', title: 'Resize end', ariaHidden: 'true'});
    clip.append(leftHandle, rightHandle);
    clip.onpointerdown = event => {
      if (event.button !== 0) return;
      const origin = event.clientX, anchorScroll = viewport.scrollLeft;
      const mode = event.target === leftHandle ? 'start' : event.target === rightHandle ? 'end' : 'move';
      let moved = false, start = item.start, end = item.end;
      clip.setPointerCapture(event.pointerId);
      clip.onpointermove = move => {
        const distance = move.clientX - origin + viewport.scrollLeft - anchorScroll;
        if (!moved && Math.abs(distance) < 3) return;
        moved = true;
        const delta = distance / scale;
        const limit = state.audioDuration ?? extent;
        if (mode === 'start') start = Math.max(0, Math.min(end - .001, item.start + delta));
        else if (mode === 'end') end = Math.min(limit, Math.max(start + .001, item.end + delta));
        else {
          const duration = item.end - item.start;
          start = Math.max(0, Math.min(limit - duration, item.start + delta));
          end = start + duration;
        }
        clip.style.left = audioTimelineX(start, scale) + 'px';
        clip.style.width = Math.max(4, audioTimelineX(end - start, scale)) + 'px';
      };
      const release = commit => {
        clip.onpointermove = clip.onpointerup = clip.onpointercancel = null;
        if (commit && moved) {
          state.edit(item.id, {start, end});
          selected = {kind, id: item.id};
          refresh();
        } else if (commit) choose(kind, item);
        else drawVisible();
      };
      clip.onpointerup = () => release(true);
      clip.onpointercancel = () => release(false);
    };
  }

  function drawVisible() {
    if (!details.open || !grid.firstElementChild) return;
    const left = viewport.scrollLeft, width = Math.max(1, Math.min(laneWidth(), contentWidth - left));
    const start = left / scale, end = (left + width) / scale;
    const stepSize = 65 / scale;
    const magnitude = 10 ** Math.floor(Math.log10(stepSize));
    const step = ([1, 2, 5, 10].find(unit => unit * magnitude >= stepSize) ?? 10) * magnitude;
    const ticks = [];
    for (let t = Math.floor(start / step) * step; t <= Math.min(extent, end) && ticks.length < 80; t += step) {
      const tick = el('span', {}, +(t.toFixed(3)) + ' s');
      tick.style.left = audioTimelineX(t, scale) + 'px';
      ticks.push(tick);
    }
    for (const old of Array.from(ruler.children)) if (old !== playhead) old.remove();
    ruler.append(...ticks);
    for (const [key, {lane, list, prefix, wave, canvas}] of lanes) {
      if (canvas) {
        if (!canvas.parentElement) lane.replaceChildren(canvas);
        drawAudioTimelineWaveform(canvas, {buckets: wave.buckets, left, width: Math.ceil(width), scale,
          rms: rms.checked, silence: state.reports.analysis?.silence?.silentIntervals});
        continue;
      }
      const clips = [];
      const first = audioTimelineFirstOverlap(prefix, start);
      for (let i = first; list[i]?.start < end && clips.length < 300; i++) {
        if (list[i].end > start) clips.push(clipButton(key, list[i]));
      }
      const empty = list.length ? '' : key === 'waveform' ? 'Import a waveform report' :
        ['speech', 'narration'].includes(key) ? 'No timed ' + (key === 'speech' ? 'speech' : 'narration') + ' segments' : 'No intervals';
      const message = empty || (clips.length >= 300 ? 'Zoom in to inspect the remaining clips' : '');
      const note = message ? el('span', {className: 'studio-audio-lane-note'}, message) : null;
      if (note) note.style.left = left + 8 + 'px';
      lane.replaceChildren(...clips, note ?? '');
    }
  }

  function detailRows(entries) {
    return el('dl', {}, entries.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value ?? '—'))));
  }

  function drawInspector() {
    const heading = el('h3', {}, 'Selection');
    const cue = selected && state.cues.find(item => item.id === selected.id && item.track === selected.kind);
    const item = cue ?? (selected && lanes.get(selected.kind)?.list.find(entry => entry.id === selected.id));
    if (!item) {
      inspector.replaceChildren(heading, el('p', {}, 'Select a scene, speech segment or cue to inspect.'));
      return;
    }
    const source = cue ? sourceIndex.get(cue.sourceId) : item.source;
    const numbers = detailRows([['Start', studioAudioTextTime(item.start)], ['End', studioAudioTextTime(item.end)],
      ['Duration', studioAudioTextTime(Number.isFinite(item.start) && Number.isFinite(item.end) ? item.end - item.start : null)]]);
    if (!cue) {
      inspector.replaceChildren(heading, el('p', {dir: 'auto'}, item.text), numbers,
        button('Seek to start', () => controls.seek(item.start)));
      return;
    }

    const messages = issues.get(cue.id) ?? [];
    const sourceWarnings = state.reports.alignment?.warnings?.filter(warning => warning.segmentId === cue.sourceId) ?? [];
    const crosses = project.scenes.some(scene => scene.end > cue.start && scene.end < cue.end);
    const start = input('number', cue.start ?? '', {min: 0, step: .001});
    const end = input('number', cue.end ?? '', {min: 0, step: .001});
    const text = el('textarea', {rows: 3, value: cue.text, dir: 'auto'});
    const approve = button(cue.approved ? 'Revoke approval' : 'Approve cue', () => {
      try { state.approve(cue.id, !cue.approved); refresh(); }
      catch (error) { status(notice, error.message, true); }
    });
    approve.disabled = !cue.approved && (messages.length > 0 ||
      state.warnings().some(warning => audioTimelineBlockingWarnings.includes(warning.code)));
    const save = el('button', {type: 'submit'}, 'Save cue edits');
    const form = el('form', {className: 'studio-audio-cue-form',
      oninput() { approve.disabled = true; },
      onsubmit(event) {
        event.preventDefault();
        try {
          state.edit(cue.id, {start: start.value === '' ? null : start.valueAsNumber,
            end: end.value === '' ? null : end.valueAsNumber, text: text.value});
          refresh();
        } catch (error) { status(notice, error.message, true); }
      }},
      field('Start (s)', start), field('End (s)', end), field('Cue text', text),
      el('div', {className: 'actions studio-actions'}, save, approve));
    inspector.replaceChildren(el('h3', {}, cue.track === 'subtitle' ? 'Subtitle cue' : 'Narration cue'),
      source && detailRows([['Original script', el('span', {dir: 'auto'}, source.text)],
        ['Matched recognition', el('span', {dir: 'auto'}, source.matchedRecognizedText || '—')],
        ['Match', source.matchStatus], ['Text similarity', Math.round(source.textSimilarity * 100) + '%'],
        ['Timestamp source', source.timestampSource ?? (source.timingWindow ?
          'Approximate window ' + studioAudioTextTime(source.timingWindow.startSeconds) + ' – ' +
            studioAudioTextTime(source.timingWindow.endSeconds) : 'Unresolved')],
        ['Source review', source.reviewRequired ? 'Required' : 'Clear']]) || '',
      numbers,
      el('p', {className: 'meta'}, (cue.approved && !messages.length ? 'Approved' : 'Approval pending') +
        (crosses ? ' · Crosses a scene boundary' : '')),
      form,
      el('ul', {className: 'studio-audio-warnings'}, [...messages, ...sourceWarnings.map(warning => warning.message)].map(message => el('li', {}, message))));
  }

  function drawReview() {
    const pending = state.cues.filter(cue => cue.track === reviewTrack.value && (!cue.approved || issues.get(cue.id)?.length));
    const untimed = pending.filter(cue => cue.start === null || cue.end === null);
    const timed = pending.filter(cue => cue.start !== null && cue.end !== null);
    const pageSize = 20;
    const ordered = [...untimed, ...timed];
    reviewPage = Math.min(reviewPage, Math.max(0, Math.ceil(ordered.length / pageSize) - 1));
    const row = cue => button((cue.start === null || cue.end === null ? 'Unresolved · ' : 'Review · ') +
      (cue.text.trim() || 'Untitled cue'), () => {
      selected = {kind: cue.track, id: cue.id};
      drawInspector();
      drawVisible();
    }, 'studio-audio-review-button');
    const begin = reviewPage * pageSize;
    const previous = button('Previous', () => { reviewPage--; drawReview(); });
    const next = button('Next', () => { reviewPage++; drawReview(); });
    previous.disabled = reviewPage === 0;
    next.disabled = begin + pageSize >= ordered.length;
    review.replaceChildren(el('h3', {}, 'Cue review'), field('Review track', reviewTrack),
      el('p', {className: 'meta'}, ordered.length ? untimed.length + ' unresolved · ' + timed.length + ' awaiting approval' :
        state.cues.length ? 'No pending cues on this track.' : 'Import an alignment report or add a cue.'),
      el('div', {className: 'studio-audio-review-list'}, ordered.slice(begin, begin + pageSize).map(row)),
      ordered.length > pageSize ? el('div', {className: 'actions studio-actions'}, previous, next) : '');
  }

  function refresh() {
    sourceIndex.clear();
    for (const segment of state.reports.alignment?.segments ?? []) sourceIndex.set(segment.id, segment);
    issues = state.validation();
    undo.disabled = !state.canUndo;
    redo.disabled = !state.canRedo;
    exportButton.disabled = !state.audio && !Object.keys(state.reports).length && !state.cues.length;
    refreshMetadata();
    renderGrid();
    drawInspector();
    drawReview();
    updateTransport();
    onTimelineChange?.();
  }

  function exportTimeline(forProject = exportProject) {
    return state.export({animationDuration: forProject.duration, sceneBoundaries: forProject.scenes,
      storyTitle: forProject.title, storyFingerprint: forProject.storyFingerprint});
  }

  function download() {
    const data = exportTimeline();
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = el('a', {href: url, download: 'audio-timeline.json'});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  resize?.observe(viewport);
  return {
    root: details, playback, updateTransport, exportTimeline,
    setStory(info, original = info) { project = info; exportProject = original; refresh(); },
    destroy() {
      disposed = true;
      resize?.disconnect();
      playback.destroy();
    }
  };
}
