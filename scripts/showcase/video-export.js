function videoExportPanel({el, title, card, field, input, select, button, link, copyText, stories}) {
  const supported = stories.filter(story => story.template === 'scene-engine');
  const heading = title('Video Export', 'Choose settings for a local MP4 or WebM export.');
  if (!supported.length) {
    return [heading, card(el('p', {}, 'Save a Scene Engine story in stories/ and regenerate the showcase to select it.'),
      link('Open Animation Studio', '#studio'))];
  }
  const storyField = select(supported.map(story => [story.id, story.title]), supported[0].id);
  const format = select([['mp4', 'MP4 (H.264)'], ['webm', 'WebM (VP9)']], 'mp4');
  const output = input('text', '');
  const presets = select([
    ['authored', 'Fit authored size within Full HD'], ['hd', 'HD · 1280 × 720'],
    ['full-hd', 'Full HD · 1920 × 1080'], ['4k', '4K · 3840 × 2160'],
    ['vertical', 'Vertical · 1080 × 1920'], ['square', 'Square · 1080 × 1080'], ['custom', 'Custom']
  ], 'authored');
  const dimension = value => input('number', String(value), {min: 2, max: 4096, step: 2});
  const width = dimension(1920), height = dimension(1080);
  const dimensions = el('div', {className: 'video-export-fields', hidden: true},
    field('Width (px)', width), field('Height (px)', height));
  const fps = select(videoFrameRates.map(rate => [String(rate), String(rate) + ' FPS']), '30');
  const quality = select(videoQualities, 'high');
  const fit = select([['contain', 'Contain (pad)'], ['cover', 'Cover (crop)'], ['stretch', 'Stretch']], 'contain');
  const rangeStart = input('number', '', {min: 0, step: 'any', placeholder: '0'});
  const rangeEnd = input('number', '', {min: 0, step: 'any'});
  const narration = input('text', '');
  const music = input('text', '');
  const effects = input('text', '');
  const storyNarration = input('checkbox', '');
  const number = placeholder => input('number', '', {min: 0, step: 'any', placeholder});
  const audioPolicy = select([['match-video', 'Match video'], ['strict-match', 'Strict match'], ['explicit-trim', 'Explicit trim']], 'match-video');
  const audioBitrate = number('192 or 128');
  const measuredNarration = number('');
  const audioTimeline = input('text', '');
  const syncReport = input('text', '');
  const allowAudioTrim = input('checkbox', ''), loopMusic = input('checkbox', ''), duckMusic = input('checkbox', '');
  const trackControl = (role, label, source, gain) => {
    const fields = [['Gain', 'Gain', gain], ['Offset', 'Start offset (s)', '0'],
      ['FadeIn', 'Fade-in (s)', '0'], ['FadeOut', 'Fade-out (s)', '0'],
      ['TrimStart', 'Source trim start (s)', '0'], ['TrimEnd', 'Source trim end (s)', 'Source end']];
    const controls = Object.fromEntries(fields.map(([key, _, placeholder]) => [role + key, number(placeholder)]));
    return {controls: {[role]: source, ...controls}, node: el('fieldset', {className: 'video-export-track'},
      el('legend', {}, label), field(label + ' WAV or MP3 path', source), el('div', {className: 'video-export-fields'},
        fields.map(([key, caption]) => field(label + ' ' + caption, controls[role + key]))))};
  };
  const controls = [trackControl('narration', 'Narration', narration, '1'), trackControl('music', 'Music', music, '0.25'),
    trackControl('effects', 'Sound effects', effects, '0.5')];
  const audioValues = {...Object.assign({}, ...controls.map(track => track.controls)), audioPolicy, audioBitrate, audioTimeline, syncReport};
  const audioFlags = {storyNarration, allowAudioTrim, loopMusic, duckMusic};
  const summary = el('dl', {className: 'video-export-summary', ariaLive: 'polite'});
  const audioNote = el('p', {className: 'video-export-notice'});
  const problem = el('p', {className: 'video-export-notice', role: 'status', hidden: true});
  const command = el('code');
  const copy = button('Copy Command', () => copyText(command.textContent), 'primary');
  const draftNote = el('p', {className: 'video-export-notice', hidden: true},
    'Studio has a browser draft that differs from the saved story list. Download the updated story JSON before exporting it. ',
    link('Open Animation Studio', '#studio'));
  try {
    const draft = localStorage.getItem(studioStorageKey);
    if (draft) {
      const snapshot = JSON.stringify(JSON.parse(draft));
      draftNote.hidden = supported.some(entry => JSON.stringify(entry.story) === snapshot);
    }
  } catch { /* Storage is optional on local file URLs. */ }

  const selected = () => supported.find(story => story.id === storyField.value);
  const defaultOutput = story => 'videos/' + story.source.split('/').at(-1).replace(/\.json$/i, '') + '.' + format.value;
  const quote = value => "'" + value.replaceAll("'", "'\"'\"'") + "'";

  function refresh() {
    const story = selected();
    dimensions.hidden = presets.value !== 'custom';
    rangeEnd.placeholder = String(story.duration);
    try {
      const specification = {
        format: videoOutputFormat(output.value, format.value), fps: fps.value, quality: quality.value, fit: fit.value,
        ...(rangeStart.value && {start: rangeStart.value}), ...(rangeEnd.value && {end: rangeEnd.value})
      };
      if (presets.value === 'custom') Object.assign(specification, {width: width.value, height: height.value});
      else if (presets.value !== 'authored') specification.preset = presets.value;
      const options = resolveVideoOptions(specification, story);
      const audioSettings = Object.fromEntries([...Object.entries(audioValues).map(([key, control]) => [key, control.value.trim()]),
        ...Object.entries(audioFlags).map(([key, control]) => [key, control.checked])].filter(([, value]) => value));
      const audio = resolveVideoAudioOptions(audioSettings);
      const policy = resolveVideoAudioPolicy(audioSettings, format.value, audio);
      if (storyNarration.checked && !story.story.narrationAudio) throw Error('The selected story has no narrationAudio WAV.');
      if (audio.some(track => (track.offset ?? 0) >= story.duration)) throw Error('Audio offsets must start inside the story.');
      const narrationTrack = audio.find(track => track.role === 'narration');
      const notes = [];
      if (narrationTrack && measuredNarration.value) {
        const measured = measuredNarration.valueAsNumber;
        if (!(measured > 0)) throw Error('Measured narration duration must be positive.');
        planVideoAudioTracks([{...narrationTrack, durationSeconds: measured}], story, options, policy, message => notes.push(message));
      }
      if (narrationTrack && !audioTimeline.value && !syncReport.value) notes.push('No saved review report is selected.');
      if (narrationTrack && !measuredNarration.value) notes.push('The local exporter measures narration and rejects unapproved truncation.');
      audioBitrate.placeholder = format.value === 'mp4' ? '192' : '128';
      audioNote.textContent = audio.length ? 'The local export command mixes the selected recordings and preserves visual captions.' :
        videoStoryHasAudio(story.story) ? 'Silent export with the story’s visual captions.' : 'Silent export.';
      if (notes.length) audioNote.textContent += ' ' + notes.join(' ');
      const duration = seconds => Number(seconds.toFixed(3)) + ' s';
      summary.replaceChildren(...[
        ['Story duration', duration(story.duration)],
        ['Export duration', duration(options.duration)],
        ['Output size', options.width + ' × ' + options.height],
        ['Estimated frames', options.frames.toLocaleString('en-US')]
      ].map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))));
      command.textContent = [
        'node generate-video.mjs', quote(story.source), '--output', quote(output.value),
        '--width', options.width, '--height', options.height, '--fps', options.fps,
        '--format', options.format, '--quality', options.quality, '--fit', options.fit,
        ...(rangeStart.value ? ['--start', rangeStart.value] : []),
        ...(rangeEnd.value ? ['--end', rangeEnd.value] : []),
        ...Object.entries(videoAudioValueFlags).flatMap(([flag, key]) =>
          audioSettings[key] && !(key === 'audioPolicy' && audioSettings[key] === 'match-video') ? [flag, quote(audioSettings[key])] : []),
        ...Object.entries(videoAudioSwitchFlags).flatMap(([flag, key]) => audioSettings[key] ? [flag] : [])
      ].join(' ');
      problem.hidden = true;
      copy.disabled = false;
    } catch (error) {
      problem.hidden = false;
      problem.textContent = error.message;
      summary.replaceChildren();
      command.textContent = '';
      copy.disabled = true;
    }
  }

  storyField.onchange = () => {
    output.value = defaultOutput(selected());
    rangeStart.value = rangeEnd.value = '';
    narration.value = music.value = effects.value = '';
    storyNarration.checked = false;
    refresh();
  };
  format.onchange = () => {
    output.value = output.value.replace(/\.(mp4|webm)$/i, '.' + format.value);
    refresh();
  };
  for (const control of [output, presets, width, height, fps, quality, fit, rangeStart, rangeEnd, measuredNarration,
    ...Object.values(audioValues), ...Object.values(audioFlags)]) control.oninput = refresh;
  output.value = defaultOutput(selected());
  refresh();
  return [heading, el('div', {className: 'split video-export-layout'},
    card(el('h2', {}, 'Export settings'), field('Story', storyField), field('Output file', output),
      field('Resolution', presets), dimensions,
      el('div', {className: 'video-export-fields'}, field('Frame rate', fps), field('Format', format),
        field('Quality', quality), field('Aspect ratio', fit)),
      el('details', {}, el('summary', {}, 'Export a time range'),
        el('div', {className: 'video-export-fields'}, field('Start (seconds)', rangeStart), field('End (seconds)', rangeEnd))),
      el('details', {}, el('summary', {}, 'External audio'),
        el('label', {className: 'studio-check'}, storyNarration, 'Use the story’s narration WAV'),
        controls.map(track => track.node),
        el('div', {className: 'video-export-fields'}, field('Audio duration policy', audioPolicy),
          field('Audio bitrate (kbps)', audioBitrate), field('Measured narration duration (s), optional', measuredNarration),
          field('Audio Timeline report path', audioTimeline), field('Synchronization report path', syncReport)),
        el('label', {className: 'studio-check'}, allowAudioTrim, 'Allow narration truncation'),
        el('label', {className: 'studio-check'}, loopMusic, 'Loop background music'),
        el('label', {className: 'studio-check'}, duckMusic, 'Duck music under narration'))),
    card(el('h2', {}, 'Terminal command'), summary, audioNote, draftNote, problem,
      el('p', {}, 'Run the command from the project root.'), el('pre', {className: 'video-export-command'}, command),
      el('div', {className: 'actions'}, copy, link('Video Export reference', 'docs/VIDEO-EXPORT-REFERENCE.md'))))];
}
