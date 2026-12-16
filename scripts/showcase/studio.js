const studioMotionChoices = [
  ...[['walk', 'Walking'], ['run', 'Running'], ['sprint', 'Sprinting'], ['jump', 'Jumping']]
    .filter(([type]) => independentMotionRegistry.has(type)),
  ['backward', 'Walk backward'],
  ['sit', 'Sit'], ['stand', 'Stand / Get up'], ['wave', 'Wave'], ['waving-both', 'Wave both hands'],
  ['standing', 'Idle'], ['crouching', 'Crouch'], ['bending', 'Bend'], ['turning', 'Turn'],
  ['clapping', 'Clap'], ['dancing', 'Dance'], ['falling', 'Fall'], ['move', 'Move'],
  ['camera', 'Camera'], ['interaction', 'Interaction'], ['narration', 'Narration'], ['subtitle', 'Subtitle'],
  ['text', 'On-screen text'], ['music', 'Music'], ['sound', 'Sound effect']
];

function animationStudio({el, button, field, input, select, status, copyText, announce, cleanups, registry, profiles}) {
  const storageKey = studioStorageKey;
  const demo = SHOWCASE.stories.find(entry => entry.id === 'animation-studio-demo').story;
  const motionDemo = SHOWCASE.stories.find(entry => entry.id === 'studio-motion-integration-demo')?.story;
  const transitionDemo = SHOWCASE.stories.find(entry => entry.id === 'motion-transition-demo')?.story;
  const compile = story => compileAnimationStory(story, {registry, profiles});
  const blank = () => ({title: 'Untitled animation', template: 'scene-engine', resolution: {width: 960, height: 540},
    playback: {frameRate: 30, volume: .8}, actors: [], assets: {},
    scenes: [{id: 'scene-1', start: 0, end: 10, background: {type: 'solid', color: '#DDE9D8'}, layers: []}],
    timeline: {duration: 10, actions: []}});
  let draft = demo;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) draft = studioParseStory(saved, compile);
  } catch {
    // An unavailable or temporarily invalid draft should still open the studio.
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.template === 'scene-engine' && saved.scenes?.length && saved.resolution) draft = saved;
    } catch {}
  }
  if (draft !== demo) studioFitDuration(draft, compile);
  const history = createStudioHistory(draft);
  const get = () => history.story;
  const cache = createAssetCache(SHOWCASE.assets, SVG_TEMPLATES, 96);
  const actors = () => get().actors ?? [];
  const activeScene = story => story.scenes.find(scene => scene.id === sceneId) ?? story.scenes[0];
  const actionEntries = story => studioWalkActions(story.timeline?.actions);
  const actionEntry = story => actionEntries(story).find(({action}) => action.id === actionId);
  const actorAt = story => story.actors?.find(actor => actor.id === actorId);
  const assetId = selection => typeof selection === 'string' ? selection : selection?.id;
  const titleCase = text => text.replaceAll('-', ' ').replace(/^./, char => char.toUpperCase());
  const actorOptions = () => actors().map(actor => [actor.id, titleCase(actor.id)]);
  const sceneOptions = () => get().scenes.map(scene => [scene.id, titleCase(scene.id)]);
  const optionNone = ['', 'None'];
  const defaultColor = '#DDE9D8';
  const duration = () => studioDuration(get()) || 10;
  const wrap = (label, controls) => el('section', {className: 'studio-fields'}, el('h3', {}, label), controls);
  const controls = (...children) => el('div', {className: 'actions studio-actions'}, children);
  const notice = el('p', {className: 'studio-notice', role: 'status'});
  const timelineStatus = el('p', {className: 'meta'});
  const left = el('aside', {className: 'studio-panel', ariaLabel: 'Project controls'});
  const right = el('aside', {className: 'studio-panel', ariaLabel: 'Properties'});
  const canvas = el('canvas', {ariaLabel: 'Animation Studio live preview'});
  const monitor = el('div', {className: 'studio-monitor'}, canvas);
  const timecode = el('output', {className: 'studio-time'}, '0.00 s');
  const timelineGrid = el('div', {className: 'studio-timeline-grid'});
  const timelineViewport = el('div', {className: 'studio-timeline-scroll'}, timelineGrid);
  const playhead = el('div', {className: 'studio-playhead', ariaHidden: 'true'});
  const file = input('file', '', {accept: '.json,application/json', hidden: true});
  const jsonView = el('pre', {}, '');
  const exportBox = el('details', {className: 'studio-export'});
  const playButton = button('Play', togglePreview, 'primary');
  const seek = input('range', 0, {min: 0, max: duration(), step: .001, ariaLabel: 'Seek in seconds',
    oninput: () => seekPreview(Number(seek.value))});
  const speed = select([[.25, '0.25×'], [.5, '0.5×'], [1, '1×'], [1.5, '1.5×'], [2, '2×']], 1);
  const loop = input('checkbox', '', {ariaLabel: 'Loop playback', onchange: () => {
    audioTimeline.playback.setLoop(loop.checked);
    if (engine?.getState().ready) engine.setLoop(loop.checked);
  }});
  const zoom = input('range', 85, {min: 28, max: 220, step: 1, ariaLabel: 'Timeline zoom', oninput: drawTimeline});
  const playControls = [playButton, button('Stop', () => useExternal() ? audioTimeline.playback.stop() : engine.stop()),
    button('Replay', restartPreview),
    button('−1 frame', () => stepPreview(-1)), button('+1 frame', () => stepPreview(1)),
    button('Mute', () => useExternal() ? audioTimeline.playback.mute(!audioTimeline.playback.state.muted) :
      engine.getState().muted ? engine.unmute() : engine.mute()),
    button('Fullscreen', () => monitor.requestFullscreen().catch(() => announce('Fullscreen is unavailable.'))),
    seek, speed, loop];
  speed.onchange = () => {
    audioTimeline.playback.setSpeed(Number(speed.value));
    if (engine?.getState().ready) engine.setPlaybackSpeed(Number(speed.value));
  };
  const undo = button('Undo', () => { history.undo(); refresh(); });
  const redo = button('Redo', () => { history.redo(); refresh(); });
  let sceneId, actorId, actionId, placement, inspect = 'actor', groupTarget, currentPlan, timer, refreshTimer, disposed = false;
  let engine, recordingSource, position = 0, revision = 0;
  let storageMessage = '', validatedStory, previewStory, previewAudioReference, baseAudioProject;
  let synchronization;
  const audioTimeline = studioAudioTimeline({el, button, field, input, select, status,
    preview: {
      ready: () => Boolean(engine?.getState().ready), playing: () => engine?.getState().status === 'playing',
      duration: () => previewDuration(), time: () => position,
      pause: () => { if (engine?.getState().status === 'playing') engine.pause(); },
      show(time) {
        if (!engine?.getState().ready) return false;
        engine.seek(Math.min(engine.getDuration(), time));
        return true;
      }
    },
    controls: {
      toggle: togglePreview, pause: pausePreview, restart: restartPreview, seek: seekPreview,
      update: () => updateTime(engine?.getState() ?? {ready: false})
    },
    onTimelineChange() {
      if (previewStory && JSON.stringify(audioTimeline.exportTimeline().audioReference) !== previewAudioReference) {
        cancelSynchronizationPreview();
        status(notice, 'Audio changed. The synchronized preview was stopped.');
      }
      synchronization?.timelineChanged();
    }
  });
  synchronization = studioSynchronizationPanel({el, button, field, input, select, status, compile,
    getLive: () => audioTimeline.exportTimeline(baseAudioProject),
    preview: showSynchronizationPreview, stopPreview: cancelSynchronizationPreview,
    apply(story) {
      pausePreview();
      history.replace(story);
      refresh();
    }
  });
  audioTimeline.root.querySelector('.studio-audio-content').append(synchronization.root);

  function useExternal() { return audioTimeline.playback.state.active; }
  function previewDuration() { return previewStory ? studioDuration(previewStory) : duration(); }

  function audioProject(story, plan, fingerprint) {
    const scenes = plan?.timeline?.scenes ?? story.scenes;
    const scheduled = plan?.timeline?.getSchedule() ?? [];
    const cueType = scheduled.some(action => action.type === 'subtitle') ? 'subtitle' :
      story.subtitles === undefined ? 'narration' : null;
    const compiledCues = scheduled.filter(action => action.type === cueType)
      .map(action => [action.start, action.end, action.params.text]);
    return {title: story.title, duration: studioDuration(story), storyFingerprint: fingerprint,
      scenes: scenes.filter(scene => Number.isFinite(scene.start) && Number.isFinite(scene.end))
        .map(({id, start, end}) => ({id, start, end, durationSeconds: end - start})),
      subtitles: compiledCues.length ? compiledCues : story.subtitles ?? story.narration ?? []};
  }

  function showSynchronizationPreview(story, _plan, input) {
    if (story.resolution.width > 4096 || story.resolution.height > 4096) return false;
    const live = audioTimeline.exportTimeline(baseAudioProject);
    if (useExternal() && live.audioReference &&
        (Math.abs(live.audioDurationSeconds - input.audioDurationSeconds) > .05 ||
          input.audioReference?.filename && input.audioReference.filename !== live.audioReference.filename)) return false;
    clearTimeout(timer);
    clearTimeout(refreshTimer);
    pausePreview();
    previewStory = story;
    previewAudioReference = JSON.stringify(live.audioReference);
    audioTimeline.setStory(audioProject(story, compile(story)), baseAudioProject);
    loadPreview(story, ++revision);
    return true;
  }

  function cancelSynchronizationPreview() {
    if (!previewStory) return;
    pausePreview();
    previewStory = undefined;
    previewAudioReference = undefined;
    if (baseAudioProject) audioTimeline.setStory(baseAudioProject);
    loadPreview(get(), ++revision);
  }

  function pausePreview() {
    if (useExternal()) audioTimeline.playback.pause();
    else if (engine?.getState().status === 'playing') engine.pause();
  }

  function togglePreview() {
    if (useExternal()) {
      if (audioTimeline.playback.state.playing) pausePreview();
      else audioTimeline.playback.play();
    } else if (engine?.getState().ready) {
      if (engine.getState().status === 'playing') engine.pause();
      else engine.play();
    }
  }

  function seekPreview(time) {
    if (useExternal()) audioTimeline.playback.seek(time);
    else if (engine?.getState().ready) engine.seek(time);
  }

  function restartPreview() {
    if (useExternal()) {
      audioTimeline.playback.stop();
      audioTimeline.playback.play();
    } else if (engine?.getState().ready) engine.replay();
  }

  function stepPreview(frames) {
    if (useExternal()) audioTimeline.playback.step(frames, get().playback?.frameRate ?? 30);
    else if (engine?.getState().ready) engine.step(frames);
  }

  function number(label, value, update, options = {}) {
    const {min, max, step = .1, optional = false} = options;
    return field(label, input('number', value ?? '', {step, ...(min !== undefined && {min}), ...(max !== undefined && {max}),
      onchange(event) {
        const control = event.target;
        if (optional && !control.value) return update(undefined);
        const next = control.valueAsNumber;
        if (!control.checkValidity() || !Number.isFinite(next)) {
          return status(notice, 'Enter a valid number for ' + label.toLowerCase() + '.', true);
        }
        update(next);
      }}));
  }

  function text(label, value, update, multiline = false) {
    const change = event => update(event.target.value);
    return field(label, multiline ? el('textarea', {value: value ?? '', rows: 3, onchange: change}) :
      input('text', value ?? '', {onchange: change}));
  }

  function choices(label, values, current, update) {
    const options = values.map(value => Array.isArray(value) ? value : [value, titleCase(value)]);
    if (current !== undefined && !options.some(([value]) => String(value) === String(current))) {
      options.push([current, titleCase(String(current)) + ' (imported)']);
    }
    const node = select(options, current);
    node.onchange = () => update(node.value);
    return field(label, node);
  }

  function color(label, value, update) {
    return field(label, input('color', value ?? defaultColor, {onchange: event => update(event.target.value)}));
  }

  function assign(object, key, value) {
    if (value === undefined) delete object[key];
    else object[key] = value;
  }

  function report(action) {
    try { action(); }
    catch (error) { status(notice, error.message, true); }
  }

  function change(edit, {fit = false} = {}) {
    report(() => {
      history.change(story => {
        edit(story);
        if (fit) studioFitDuration(story, compile);
      });
      refresh();
    });
  }

  function replace(story) {
    pausePreview();
    if (useExternal()) audioTimeline.playback.stop();
    history.replace(story);
    actorId = sceneId = actionId = groupTarget = placement = undefined;
    inspect = 'actor';
    position = 0;
    refresh();
  }

  function updateTime(state) {
    const external = audioTimeline.playback.state;
    const total = previewDuration();
    if (external.active) position = Math.min(external.time, total);
    else if (state.ready) position = state.time;
    timecode.textContent = position.toFixed(2) + ' / ' + total.toFixed(2) + ' s';
    seek.max = Math.max(.01, total);
    seek.value = position;
    playhead.style.left = position * Number(zoom.value) + 'px';
    playButton.textContent = (external.active ? external.playing : state.status === 'playing') ? 'Pause' : 'Play';
    playControls[5].textContent = (external.active ? external.muted : state.muted) ? 'Unmute' : 'Mute';
    for (const control of playControls) control.disabled = !state.ready;
    audioTimeline.updateTransport();
  }

  function newEngine(story) {
    engine?.destroy();
    recordingSource = story.narrationAudio;
    let current;
    const audio = createBrowserSceneAudio(recordingSource ? 'assets/audio/' + encodeURIComponent(recordingSource) : undefined,
      () => current.getState());
    current = createAnimationEngine(story, {registry, profiles, context: canvas.getContext('2d'), audio,
      loadAssets: (requirements, options) => loadEmbeddedArtwork({slots: requirements.slots, images: SHOWCASE.assets}, {...options, cache})});
    for (const event of ['frame-rendered', 'play', 'resume', 'pause', 'stop', 'ready', 'animation-complete']) {
      current.subscribe(event, ({state} = {}) => {
        if (engine === current && (event !== 'frame-rendered' || !useExternal())) updateTime(state ?? current.getState());
      });
    }
    engine = current;
  }

  async function loadPreview(story, token) {
    if (disposed || token !== revision) return;
    const target = Math.min(position, previewDuration());
    if (useExternal()) audioTimeline.playback.pause();
    const ready = engine?.getState();
    const wasPlaying = ready?.status === 'playing';
    const muted = ready?.ready ? ready.muted : story.playback?.muted;
    const {width, height} = story.resolution;
    if (width > 4096 || height > 4096) {
      return status(notice, 'The story is valid. Studio preview supports up to 4096 pixels per side. Use the Node export workflow.');
    }
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    if (!engine || recordingSource !== story.narrationAudio) newEngine(story);
    const current = engine;
    try {
      const pending = current.loadStory(story);
      updateTime(current.getState());
      await pending;
      if (disposed || token !== revision || current !== engine) return;
      current.setPlaybackSpeed(Number(speed.value));
      current.setLoop(loop.checked);
      if (muted) current.mute();
      if (useExternal()) audioTimeline.playback.seek(audioTimeline.playback.state.time);
      else {
        current.seek(target);
        if (wasPlaying && target < previewDuration()) current.play();
      }
      status(notice, previewStory === story ? 'Synchronized preview ready. The Studio draft is unchanged.' :
        storageMessage || 'Story valid. Preview ready.');
      updateTime(current.getState());
    } catch (error) {
      if (token === revision && !disposed) status(notice, error.message, true);
    }
  }

  function validateDraft() {
    const story = get();
    const token = ++revision;
    clearTimeout(timer);
    validatedStory = story;
    try {
      currentPlan = compile(story);
      status(notice, 'Story valid. Updating preview…');
      timer = setTimeout(() => loadPreview(story, token), 130);
    } catch (error) {
      currentPlan = undefined;
      pausePreview();
      const detail = Number.isFinite(error.requiredDuration) ?
        titleCase(error.actionId) + ' needs at least ' + (Math.ceil(error.requiredDuration * 100) / 100) +
        ' s. Use Fit duration to actions to keep the full clip.' : error.message;
      status(notice, detail + (engine?.getState().ready ? ' The preview shows the last valid edit.' : ''), true);
    }
    const fingerprint = synchronizationFingerprint(story);
    baseAudioProject = audioProject(story, currentPlan, fingerprint);
    synchronization.setSource(currentPlan ? story : undefined, baseAudioProject.scenes, fingerprint);
    audioTimeline.setStory(baseAudioProject);
    drawTimeline();
    const action = actionEntry(story)?.action;
    if (inspect === 'action' && (independentMotionRegistry.has(action?.type) || canEditTransition(action))) drawRight();
  }

  function refresh() {
    if (previewStory) pausePreview();
    previewStory = undefined;
    previewAudioReference = undefined;
    if (!actorAt(get())) actorId = actors()[0]?.id;
    if (!actionEntry(get())) actionId = undefined;
    sceneId = activeScene(get()).id;
    undo.disabled = !history.canUndo;
    redo.disabled = !history.canRedo;
    seek.max = Math.max(.01, duration());
    jsonView.textContent = JSON.stringify(get(), null, 2);
    try {
      localStorage.setItem(storageKey, jsonView.textContent);
      storageMessage = '';
    } catch {
      storageMessage = 'Story valid. Browser storage is unavailable. Download JSON to keep your draft.';
    }
    drawLeft();
    drawRight();
    clearTimeout(refreshTimer);
    clearTimeout(timer);
    revision++;
    status(notice, 'Checking story…');
    refreshTimer = setTimeout(validateDraft, 80);
  }

  function selectInspector(mode) {
    inspect = mode;
    drawRight();
  }

  function newActor(style = 'stick', stock) {
    change(story => {
      const collection = story.actors ??= [];
      const rig = !stock && style !== 'classic';
      actorId = studioId(stock ? assetId(stock) : 'character', collection.map(actor => actor.id));
      const scene = activeScene(story);
      const actor = {id: actorId, x: Math.round(story.resolution.width * .38), y: Math.round(story.resolution.height * .72),
        scale: rig ? 1.25 : 1, ...(rig ? {view: 'right', rig: {renderer: style}} : {asset: stock ?? 'man'})};
      collection.push(actor);
      studioPlace(scene, {actor: actorId, x: 0, y: 0});
      inspect = 'actor';
    });
  }

  function addStock(id) {
    change(story => {
      const assets = story.assets ??= {};
      const alias = Object.hasOwn(assets, id) && assetId(assets[id]) !== id ? studioId(id, Object.keys(assets)) : id;
      assets[alias] ??= id;
      const scene = activeScene(story);
      const layer = {zIndex: 0, elements: [{asset: alias, x: story.resolution.width / 2, y: story.resolution.height * .68}]};
      scene.layers.push(layer);
      placement = [scene.layers.length - 1, 0];
      inspect = 'asset';
    });
  }

  function switchActor(id) { actorId = id; selectInspector('actor'); drawLeft(); }

  function drawLeft() {
    const story = get(), scene = activeScene(story);
    const layout = story.resolution;
    const stock = Object.entries(SHOWCASE.assets).map(([id, value]) => [id, (value.name ?? titleCase(id)) + ' · ' + value.group]);
    let chosenStock = 'tree-small';
    const add = select(studioMotionChoices, 'walk');
    add.setAttribute('aria-label', 'Action to add');
    const assetOptions = scene.layers.flatMap((layer, j) => layer.elements.flatMap((element, k) => element.asset ?
      [[j + '/' + k, titleCase(element.asset) + ' · layer ' + layer.zIndex + ' · ' + (k + 1)]] : []));
    left.replaceChildren(
      wrap('Project', [
        text('Project title', story.title, value => change(next => { next.title = value; })),
        choices('Canvas preset', [['960,540', 'Landscape · 960 × 540'], ['1920,1080', 'Landscape · 1920 × 1080'],
          ['1080,1920', 'Portrait · 1080 × 1920'], ['540,960', 'Portrait · 540 × 960'], ['custom', 'Custom']],
        ['960,540', '1920,1080', '1080,1920', '540,960'].includes([layout.width, layout.height].join()) ?
          [layout.width, layout.height].join() : 'custom', value => {
          if (value === 'custom') return;
          const [width, height] = value.split(',').map(Number);
          change(next => { next.resolution = {width, height}; });
        }),
        el('div', {className: 'studio-pair'},
          number('Width', layout.width, value => change(next => { next.resolution.width = value; }), {min: 1, step: 1}),
          number('Height', layout.height, value => change(next => { next.resolution.height = value; }), {min: 1, step: 1})),
        number('Project duration (s)', duration(), value => change(next => studioSetDuration(next, value)), {min: .05, step: .01}),
        button('Fit duration to actions', () => change(next => studioFitDuration(next, compile)))
      ]),
      wrap('Scenes', [
        choices('Scene', sceneOptions(), scene.id, value => { sceneId = value; placement = undefined; drawLeft(); selectInspector('scene'); }),
        controls(button('Scene settings', () => selectInspector('scene')), button('Add scene', () => change(next => {
          sceneId = studioAddScene(next); placement = undefined; inspect = 'scene';
        })))
      ]),
      wrap('Characters and props', [
        choices('Selected actor', actors().length ? actorOptions() : [['', 'No actors']], actorId, switchActor),
        controls(button('Add Stick', () => newActor()), button('Add Rounded', () => newActor('rounded')),
          button('Add Classic', () => newActor('classic')))
      ]),
      wrap('Artwork', [
        choices('Registered asset', stock, chosenStock, value => { chosenStock = value; }),
        controls(button('Place artwork', () => addStock(chosenStock)), button('Add as prop actor', () => newActor('classic', chosenStock))),
        assetOptions.length ? choices('Placed artwork', [optionNone, ...assetOptions], placement?.join('/') ?? '', value => {
          placement = value ? value.split('/').map(Number) : undefined; selectInspector('asset');
        }) : null
      ]),
      wrap('Actions', [
        field('Action type', add),
        controls(button(groupTarget ? 'Add to group' : 'Add action', () => addAction(add.value), 'primary'),
          groupTarget ? button('Add at top level', () => { groupTarget = undefined; drawLeft(); }) : null)
      ]));
  }

  function actorInspector() {
    const actor = actorAt(get());
    if (!actor) return el('p', {}, 'Add a character or prop to edit its properties.');
    const scene = activeScene(get());
    const where = studioActorPlacement(scene, actor.id);
    const member = (key, value) => change(story => assign(actorAt(story), key, value));
    const look = (key, value) => change(story => assign(actorAt(story).appearance ??= {}, key, value));
    const rigField = (key, value) => change(story => assign(actorAt(story).rig, key, value));
    const rig = actor.rig, art = SHOWCASE.assets[actor.asset];
    const style = rig ? rig.renderer ?? 'rounded' : art?.category === 'characters' ? 'classic' : 'prop';
    const appearance = actor.appearance ?? {};
    const props = art?.properties ?? {};
    const view = currentPlan?.actors?.getActor(actor.id) ? currentPlan.actors.getAvailableViews(actor.id) :
      rig ? SHOWCASE.characterViews : Object.keys(art?.actorViews?.views ?? {[art?.actorViews?.default ?? 'top']: {}});
    const defaultView = actor.view ?? art?.actorViews?.default ?? view[0];
    const fields = [
      style !== 'prop' ? choices('Renderer', [['stick', 'Stick'], ['rounded', 'Rounded'], ['classic', 'Classic SVG']], style, value => {
        change(story => {
          const target = actorAt(story);
          if (value === 'classic') {
            delete target.rig;
            delete target.appearance;
            delete target.pose;
            delete target.expression;
            target.asset = 'man';
            target.view = 'front';
          } else {
            if (!target.rig) {
              delete target.asset;
              delete target.appearance;
              delete target.expression;
              delete target.pose;
            }
            target.rig = {...target.rig, renderer: value};
          }
        });
      }) : el('p', {className: 'meta'}, titleCase(actor.asset)),
      style === 'classic' ? choices('Classic artwork', Object.entries(SHOWCASE.assets)
        .filter(([, asset]) => asset.category === 'characters' && asset.format === 'svg').map(([id]) => id),
      actor.asset, value => change(story => {
        const target = actorAt(story);
        target.asset = value;
        delete target.view;
        delete target.pose;
        delete target.appearance;
      })) : null,
      choices('Orientation', view, defaultView, value => member('view', value)),
      el('div', {className: 'studio-pair'},
        number('X', actor.x ?? 0, value => member('x', value)), number('Y', actor.y ?? 0, value => member('y', value)),
        number('Scale', actor.scale ?? 1, value => member('scale', value), {min: .01, step: .01}),
        number('Rotation (°)', (actor.rotation ?? 0) * 180 / Math.PI, value => member('rotation', value * Math.PI / 180))),
      where ? number('Layer order', where.layer.zIndex, value => change(story => {
        const next = activeScene(story);
        const location = studioActorPlacement(next, actor.id);
        const [element] = location.layer.elements.splice(location.index, 1);
        studioPlace(next, element, value);
      }), {step: 1}) : el('p', {className: 'meta'}, 'This actor has no placement in the selected scene.')
    ];
    if (rig) {
      const proportion = key => number(titleCase(key.replace(/[A-Z]/g, letter => ' ' + letter)), rig.proportions?.[key],
        value => change(story => assign(actorAt(story).rig.proportions ??= {}, key, value)),
        {min: .01, max: 10000, step: .01, optional: true});
      fields.push(wrap('Appearance', [
        choices('Body preset', [optionNone, ...SHOWCASE.characterPresets], rig.preset ?? '', value => rigField('preset', value || undefined)),
        style === 'rounded' ? choices('Appearance preset', [optionNone, ...SHOWCASE.characterAppearancePresets],
          rig.appearancePreset ?? '', value => rigField('appearancePreset', value || undefined)) : null,
        choices('Build', [optionNone, 'slim', 'average', 'broad', 'athletic'], rig.build ?? '', value => rigField('build', value || undefined)),
        number('Height', rig.height, value => rigField('height', value), {min: 1, max: 10000, optional: true}),
        el('div', {className: 'studio-pair'},
          style === 'stick' ? color('Body', appearance.bodyColor ?? '#275A53', value => look('bodyColor', value)) :
            color('Trousers', appearance.trousers ?? '#354D68', value => look('trousers', value)),
          style === 'stick' ? color('Head', appearance.headColor ?? '#CF9978', value => look('headColor', value)) :
            color('Skin', appearance.skin ?? '#CE9270', value => look('skin', value)),
          color('Clothing', appearance.clothing ?? '#4F9B9C', value => look('clothing', value)),
          color('Hair colour', appearance.hair ?? '#302939', value => look('hair', value))),
        choices('Clothing style', style === 'stick' ? ['none', 'shirt', 'jacket'] : ['shirt', 'jacket', 'uniform', 'coat', 'sport', 'none'],
          appearance.clothingStyle ?? (style === 'stick' ? 'none' : 'shirt'), value => look('clothingStyle', value)),
        choices('Hair style', style === 'stick' ? ['none', 'short', 'sweep', 'bun'] : roundedHairStyles,
          appearance.hairStyle ?? (style === 'stick' ? 'none' : 'short'), value => look('hairStyle', value)),
        choices('Expression', style === 'stick' ? ['neutral', 'happy', 'sad', 'surprised', 'determined'] : roundedExpressions,
          appearance.face ?? (typeof actor.expression === 'string' ? actor.expression : 'neutral'),
          value => change(story => {
            const target = actorAt(story);
            delete target.expression;
            (target.appearance ??= {}).face = value;
          })),
        style === 'stick' ? number('Line thickness', appearance.lineWidth ?? 2.75, value => look('lineWidth', value),
          {min: .25, max: 20, step: .05}) :
          number('Limb thickness', appearance.limbThickness ?? 1, value => look('limbThickness', value), {min: .4, max: 2.5, step: .05}),
        el('details', {}, el('summary', {}, 'Body proportions'), el('div', {className: 'studio-pair'},
          ...['shoulderWidth', 'hipWidth', 'thigh', 'shin', 'upperArm', 'forearm'].map(proportion)))
      ]));
    } else if (style === 'classic') {
      for (const key of ['skin', 'clothing', 'hair']) if (Object.hasOwn(props, key)) {
        fields.push(color(titleCase(key), appearance[key] ?? art.defaults[key], value => look(key, value)));
      }
      const faces = Object.entries(SHOWCASE.assets).filter(([, value]) => value.category === 'expressions').map(([id]) => id);
      fields.push(choices('Expression', [optionNone, ...faces], typeof actor.expression === 'string' ? actor.expression : '',
        value => member('expression', value || undefined)));
    }
    fields.push(controls(
      where ? button('Remove from scene', () => change(story => {
        const {layer, index} = studioActorPlacement(activeScene(story), actor.id);
        layer.elements.splice(index, 1);
      })) : button('Place in scene', () => change(story => studioPlace(activeScene(story), {actor: actor.id, x: 0, y: 0}))),
      button('Duplicate actor', () => change(story => {
        const copy = structuredClone(actorAt(story));
        copy.id = studioId('character', story.actors.map(value => value.id));
        copy.x = (copy.x ?? 0) + 60;
        story.actors.push(copy);
        studioPlace(activeScene(story), {actor: copy.id, x: 0, y: 0}, where?.layer.zIndex);
        actorId = copy.id;
      })),
      button('Delete actor', () => change(story => {
        story.actors = story.actors.filter(value => value.id !== actor.id);
        if (story.interaction?.anchors) delete story.interaction.anchors[actor.id];
        if (story.motions) story.motions = story.motions.filter(motion => motion.actor !== actor.id);
        studioRemoveActions(story, action => action.actor === actor.id || action.params?.target === actor.id ||
          action.params?.item === actor.id || action.params?.targets?.includes(actor.id) ||
          action.params?.participants?.some(person => person.actor === actor.id) || action.params?.part === actor.id);
        for (const layout of story.scenes) for (const layer of layout.layers) {
          layer.elements = layer.elements.filter(element => element.actor !== actor.id);
        }
      }))));
    return fields;
  }

  function sceneInspector() {
    const story = get(), scene = activeScene(story);
    const cut = actionEntries(story).find(({action}) => action.type === 'scene' && action.params.scene === scene.id)?.action;
    const resolved = currentPlan?.timeline?.scenes.find(item => item.id === scene.id) ?? scene;
    const first = (resolved.start ?? 0) === 0;
    const current = resolved.transition ?? {type: 'cut'};
    const adjust = edit => change(next => edit(activeScene(next),
      cut ? actionEntries(next).find(({action}) => action.id === cut.id).action : undefined, next));
    function transition(type, seconds = .35, direction = 'left') {
      adjust((layout, cue) => {
        if (cue) {
          cue.duration = type === 'cut' ? 0 : seconds;
          Object.assign(cue.params, {transition: type});
          assign(cue.params, 'direction', type === 'slide' ? direction : undefined);
        } else {
          layout.transition = type === 'cut' ? {type} : {type, duration: seconds, ...(type === 'slide' && {direction})};
        }
      });
    }
    return [
      el('p', {className: 'meta'}, titleCase(scene.id)),
      color(scene.background.type === 'solid' ? 'Background colour' : 'Replace gradient with a solid colour',
        scene.background.color ?? scene.background.stops?.[0]?.[1], value => adjust(layout => { layout.background = {type: 'solid', color: value}; })),
      !first ? number('Scene start (s)', cut?.start ?? scene.start ?? resolved.start, value => adjust((layout, cue, next) => {
        if (cue) cue.start = value;
        else {
          const scenes = next.scenes;
          const index = scenes.findIndex(item => item.id === layout.id);
          if (value <= scenes[index - 1].start || value >= layout.end) throw Error('Scene start must fall between its neighboring boundaries.');
          layout.start = value;
          scenes[index - 1].end = value;
        }
      }), {min: .01, step: .01}) : null,
      !first ? choices('Transition', ['cut', 'fade', 'crossfade', 'slide'], current.type,
        value => transition(value, current.duration ?? .35, current.direction)) : null,
      current.type !== 'cut' ? number('Transition duration (s)', current.duration,
        value => transition(current.type, value, current.direction), {min: .01, step: .01}) : null,
      current.type === 'slide' ? choices('Slide direction', ['left', 'right', 'up', 'down'], current.direction,
        value => transition('slide', current.duration, value)) : null,
      controls(button('Preview scene', () => seekPreview(resolved.start ?? 0)),
        story.scenes.length > 1 ? button('Delete scene', () => change(next => {
          studioRemoveScene(next, scene.id); placement = undefined;
        })) : null)
    ];
  }

  function artworkInspector() {
    if (!placement) return el('p', {}, 'Place registered artwork or select an existing placement.');
    const locate = story => {
      const [j, k] = placement;
      const scene = activeScene(story), layer = scene.layers[j];
      return {scene, layer, k, element: layer?.elements[k]};
    };
    const {layer, element} = locate(get());
    if (!element?.asset) return el('p', {}, 'Select a placed asset.');
    const member = (key, value) => change(story => { locate(story).element[key] = value; });
    const move = (zIndex, space) => change(story => {
      const current = locate(story);
      current.layer.elements.splice(current.k, 1);
      studioPlace(current.scene, current.element, zIndex, space);
      const j = current.scene.layers.findIndex(value => value.elements.includes(current.element));
      placement = [j, current.scene.layers[j].elements.indexOf(current.element)];
    });
    const space = layer.space ?? 'world';
    return [
      el('p', {className: 'meta'}, titleCase(element.asset)),
      choices('Coordinate space', ['world', 'screen'], space, value => move(layer.zIndex, value)),
      el('div', {className: 'studio-pair'},
        number('X', element.x, value => member('x', value)), number('Y', element.y, value => member('y', value)),
        number('Scale', element.scale ?? 1, value => member('scale', value), {min: .01, step: .01}),
        number('Rotation (°)', (element.rotation ?? 0) * 180 / Math.PI, value => member('rotation', value * Math.PI / 180)),
        number('Opacity', element.opacity ?? 1, value => member('opacity', value), {min: 0, max: 1, step: .01}),
        number('Layer order', layer.zIndex, value => move(value, space), {step: 1})),
      button('Remove artwork', () => change(story => {
        const current = locate(story);
        current.layer.elements.splice(current.k, 1);
        placement = undefined;
      }))
    ];
  }

  const positionTypes = [...independentMotionRegistry.list().map(provider => provider.name), 'move', 'drive', 'accelerate', 'decelerate', 'brake', 'reverse', 'path'];
  const easing = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'bounce', 'elastic', 'step'];
  const cameraModes = ['pan', 'zoom', 'follow', 'focus', 'frame', 'rotate', 'shake', 'cut', 'reset'];

  function cameraDefault(mode, story) {
    const center = [story.resolution.width / 2, story.resolution.height / 2];
    const ids = (story.actors ?? []).map(actor => actor.id);
    return {mode, ...({
      pan: {to: center}, zoom: {to: 1.2}, rotate: {to: .15}, shake: {amount: [6, 4]},
      follow: {target: actorId ?? ids[0], offset: [0, -30]}, focus: {target: actorId ?? ids[0]},
      frame: {targets: ids.slice(0, 2), padding: 80}, cut: {x: center[0], y: center[1], zoom: 1}
    })[mode]};
  }

  function addAction(option) {
    change(story => {
      const timeline = studioTimeline(story), source = actorAt(story);
      const selected = groupTarget && actionEntries(story).find(({action}) => action.id === groupTarget)?.action;
      const characterMotion = option === 'backward' || independentMotionRegistry.has(option);
      const rigOnly = !characterMotion && !['sit', 'stand', 'wave', 'move', 'camera', 'interaction',
        'narration', 'subtitle', 'text', 'music', 'sound'].includes(option);
      const type = option === 'backward' ? 'walk' : rigOnly ? 'pose' : option;
      const actorRequired = characterMotion || ['sit', 'stand', 'wave', 'move', 'pose', 'interaction'].includes(type);
      if (actorRequired && !source) throw Error('Add and select an actor first.');
      if (rigOnly && !source.rig) throw Error('Select an articulated character for this pose.');
      const id = studioId(type, actionEntries(story).map(entry => entry.action.id));
      const previous = source && currentPlan?.evaluate(position).actors.get(source.id);
      let params = {};
      let length = 1.5;
      if (characterMotion) {
        ({params, duration: length} = studioCharacterMotion(option, source, previous));
      } else if (type === 'move') {
        params = {to: [(previous?.x ?? source.x ?? 0) + 160, previous?.y ?? source.y ?? 0]};
        length = 2;
      } else if (type === 'pose') {
        params = {to: option};
      } else if (type === 'camera') {
        params = cameraDefault('pan', story);
      } else if (type === 'interaction') {
        const others = (story.actors ?? []).filter(actor => actor.id !== source.id);
        const target = others.find(actor => !actor.rig && !['characters', 'vehicles'].includes(SHOWCASE.assets[actor.asset]?.category));
        if (target && source.rig) params = {kind: 'pick-up', target: target.id};
        else {
          const character = others.find(actor => actor.rig || SHOWCASE.assets[actor.asset]?.category === 'characters');
          if (!character) throw Error('Add a second character or prop actor before creating an interaction.');
          params = {kind: 'greet', target: character.id};
        }
      } else if (type === 'text') {
        params = {text: 'On-screen text', x: story.resolution.width / 2, y: story.resolution.height * .15, size: 38};
        length = 2;
      } else if (['narration', 'subtitle'].includes(type)) {
        params = {text: 'Add your text here.'};
        length = 2;
      } else if (type === 'music') {
        params = {notes: [60, 64, 67, null], beat: .4, volume: .05};
        length = 3.2;
      } else if (type === 'sound') {
        params = {effect: 'ding'};
        length = .4;
      }
      const start = Math.min(position, timeline.duration);
      const action = {id, type, ...(actorRequired && {actor: source.id}), duration: length, params};
      if (!selected || selected.type === 'parallel') action.start = selected ? 0 : Number(start.toFixed(3));
      (selected?.actions ?? timeline.actions).push(action);
      actionId = id;
      inspect = 'action';
    }, {fit: true});
  }

  const changeAction = edit => change(story => {
    const entry = actionEntry(story);
    if (entry) edit(entry.action, story, entry.parent);
  }, {fit: true});
  const changeParam = (key, value) => changeAction(action => assign(action.params ??= {}, key, value));
  function pointFields(label, value, update, fallback = [0, 0]) {
    const point = value ?? fallback;
    return el('div', {className: 'studio-pair'}, ...['X', 'Y'].map((axis, i) =>
      number(label + ' ' + axis, point[i], next => update(point.map((previous, j) => j === i ? next : previous)))));
  }

  function cameraFields(params) {
    const fields = [choices('Camera operation', cameraModes, params.mode, mode => changeAction((action, story) => {
      action.params = cameraDefault(mode, story);
      action.duration = ['cut', 'reset'].includes(mode) ? 0 : Math.max(.1, action.duration || 1);
    }))];
    switch (params.mode) {
      case 'pan': fields.push(pointFields('Center', params.to, value => changeParam('to', value))); break;
      case 'zoom':
      case 'rotate': fields.push(number(params.mode === 'zoom' ? 'Zoom level' : 'Rotation (radians)', params.to,
        value => changeParam('to', value), {min: params.mode === 'zoom' ? .01 : undefined, step: .01})); break;
      case 'cut':
        for (const key of ['x', 'y', 'zoom', 'rotation']) fields.push(number(titleCase(key), params[key],
          value => changeParam(key, value), {optional: true, min: key === 'zoom' ? .01 : undefined, step: .01}));
        break;
      case 'focus':
      case 'follow':
        fields.push(choices('Target actor', [optionNone, ...actorOptions()], params.target ?? '', value => changeParam('target', value || undefined)));
        break;
      case 'frame':
        fields.push(el('fieldset', {}, el('legend', {}, 'Frame actors'), actorOptions().map(([id, label]) =>
          el('label', {className: 'studio-check'}, input('checkbox', '', {checked: params.targets?.includes(id) ?? false,
            onchange: event => changeParam('targets', event.target.checked ?
              [...params.targets ?? [], id] : params.targets.filter(target => target !== id))}), label))));
        fields.push(number('Framing padding', params.padding ?? 48, value => changeParam('padding', value), {min: 0}));
        break;
      case 'shake':
        fields.push(pointFields('Shake amplitude', params.amount, value => changeParam('amount', value), [6, 4]),
          number('Shake frequency', params.frequency ?? 8, value => changeParam('frequency', value), {min: .01}));
    }
    if (['focus', 'follow', 'frame'].includes(params.mode)) {
      fields.push(pointFields('Offset', params.offset, value => changeParam('offset', value)));
    }
    if (['follow', 'frame'].includes(params.mode)) {
      fields.push(number('Look-ahead', params.lookAhead ?? 0, value => changeParam('lookAhead', value), {min: 0}),
        number('Blend time (s)', params.blend, value => changeParam('blend', value), {min: 0, optional: true}));
    }
    if (!['cut', 'reset'].includes(params.mode)) fields.push(choices('Easing', easing, params.easing ?? 'linear', value => changeParam('easing', value)));
    return fields;
  }

  function providerFields(action, source, requested, resolutions, mixed) {
    const selection = [['auto', 'Auto'], ['independent', 'Independent']];
    if (action.type !== 'sprint') selection.push(['legacy', 'Legacy']);
    const distinct = new Map(resolutions.map(record => [
      JSON.stringify([record.resolvedProvider, record.fallbackReason]), record]));
    const label = value => value === 'auto' ? 'Auto' : titleCase(value);
    const details = resolutions.length ? [...distinct.values()].map(record => el('dl', {},
      el('dt', {}, 'Resolved'), el('dd', {}, label(record.resolvedProvider)),
      ...(record.engineVersion ? [el('dt', {}, 'Engine version'), el('dd', {}, record.engineVersion),
        el('dt', {}, record.category === 'locomotion' ? 'Native cycle' : 'Native action'),
        el('dd', {}, record.nativeDuration + ' s'),
        el('dt', {}, 'Category'), el('dd', {}, titleCase(record.category))] : []),
      el('dt', {}, 'Compatibility'), el('dd', {}, record.compatibility === 'fallback' ? 'Legacy fallback' : 'Compatible'),
      ...(record.fallbackReason ? [el('dt', {}, 'Reason'), el('dd', {}, record.fallbackReason)] : []))) :
      [el('p', {}, validatedStory === get() ? 'Provider unavailable. See the validation message.' : 'Checking provider…')];
    return [
      choices('Motion provider', selection, requested, value => changeAction(next => studioSetMotionProvider(next, value, Boolean(source?.rig)))),
      el('section', {className: 'studio-provider meta', ariaLabel: 'Motion provider information', ariaLive: 'polite'},
        el('h3', {}, titleCase(action.type) + ' provider'),
        el('p', {}, 'Requested ' + label(requested)), ...details,
        mixed && el('p', {}, 'Timeline instances use different providers. Select an explicit provider to edit its tuning.')),
      action.type === 'sprint' ? null :
        el('p', {className: 'meta'}, 'Switching to an explicit provider clears tuning that only the other provider uses.')
    ];
  }

  function facingField(params) {
    const view = params.initial?.view;
    const selected = view === 'left' || view === 'right' ? view : params.autoFace === false ? 'fixed' :
      typeof params.autoFace === 'string' ? params.autoFace : params.autoFace === true ? 'travel' : '';
    return choices('Facing', [['', 'Motion default'], ['travel', 'Follow travel'], ['fixed', 'Keep actor view'],
      ['left', 'Face left'], ['right', 'Face right']], selected, value => changeAction(next => {
      const options = next.params ??= {};
      const side = value === 'left' || value === 'right';
      if (options.initial || side) {
        const initial = options.initial ??= {};
        assign(initial, 'view', side ? value : undefined);
        if (!Object.keys(initial).length) delete options.initial;
      }
      assign(options, 'autoFace', side || value === 'fixed' ? false : value === 'travel' ? true : value || undefined);
    }));
  }

  function motionFields(action, params) {
    const fields = [];
    const source = actors().find(actor => actor.id === action.actor);
    const base = [source?.x ?? 0, source?.y ?? 0];
    const item = currentPlan?.timeline?.getSchedule().find(entry => entry.id === action.id);
    const atStart = item && currentPlan?.evaluate(item.start).actors.get(action.actor);
    const origin = params.from ?? [atStart?.x ?? base[0], atStart?.y ?? base[1]];
    const native = independentMotionRegistry.get(action.type);
    const provider = params.rig?.provider ?? 'auto';
    const resolutions = validatedStory === get() ? currentPlan?.timeline?.getMotionProviders()
      .filter(record => record.actionId === action.id) ?? [] : [];
    const mixed = new Set(resolutions.map(record => record.resolvedProvider)).size > 1;
    const usesIndependent = Boolean(native && !mixed &&
      (resolutions[0] ? resolutions[0].resolvedProvider === 'independent' : provider !== 'legacy'));
    const legacyControls = !mixed && !usesIndependent;
    const tune = (key, value) => changeAction(next => assign((next.params ??= {}).rig ??= {}, key, value));
    if (native) fields.push(...providerFields(action, source, provider, resolutions, mixed));
    if (positionTypes.includes(action.type)) {
      const isJump = action.type === 'jump';
      const independentJump = isJump && usesIndependent;
      const vertical = independentJump && params.rig?.mode === 'vertical';
      const allowInPlace = Boolean(native);
      const path = params.path;
      const positionKeys = params.keyframes?.some(({state}) => 'x' in state || 'y' in state);
      const mode = path ? path.type : params.displacement ? 'displacement' : params.to ? 'destination' :
        positionKeys ? 'keyframes' : independentJump && !vertical ? 'native-distance' : 'in-place';
      const standardPath = ['linear', 'quadratic', 'cubic', 'waypoints'].includes(mode);
      const builtInTypes = [['destination', 'Destination'], ['linear', 'Straight path'], ['quadratic', 'Curve'],
        ['cubic', 'Curve with two handles'], ['waypoints', 'Waypoints']];
      if (isJump) builtInTypes.splice(0, builtInTypes.length,
        ['destination', 'Destination'], ['displacement', 'Displacement']);
      if (independentJump) builtInTypes.unshift(['native-distance', 'Provider distance']);
      else if (allowInPlace) builtInTypes.unshift(['in-place', isJump ? 'Vertical jump' : 'In place']);
      if (mode === 'keyframes') builtInTypes.push(['keyframes', 'Authored position keyframes']);
      if (independentJump) {
        fields.push(choices('Jump mode', [['forward', 'Forward jump'], ['vertical', 'Vertical jump']],
          params.rig?.mode ?? 'forward', value => changeAction(next => studioSetJumpMode(next, value, origin))));
        const legacyHeight = params.height !== undefined && params.rig?.height === undefined;
        fields.push(number('Jump height (provider units)', params.rig?.height ?? params.height ?? native.defaultHeight,
          value => legacyHeight ? changeParam('height', value) : tune('height', value), {min: 0, step: .01}));
        if (!vertical && mode === 'native-distance') {
          fields.push(number('Jump distance (world units)', params.rig?.distance ?? native.defaultDistance,
            value => tune('distance', value), {min: 0, step: .01}));
        } else if (!vertical) {
          fields.push(el('p', {className: 'meta'}, 'The authored travel controls set the jump’s ground distance.'));
        }
      }
      if (!vertical) fields.push(choices('Travel mode', builtInTypes, mode, value => changeAction(next => {
        if (value === 'keyframes') return;
        const options = next.params ??= {};
        studioClearTravel(options);
        if (['linear', 'quadratic', 'cubic', 'waypoints'].includes(value)) delete options.from;
        if (value === 'destination') options.to = [origin[0] + 140, origin[1]];
        if (value === 'displacement') options.displacement = [140, 0];
        if (['linear', 'quadratic', 'cubic', 'waypoints'].includes(value)) {
          const to = [origin[0] + 180, origin[1]];
          options.path = value === 'waypoints' ? {type: value, points: [origin, to]} : {
            type: value, from: origin, to, ...(value === 'quadratic' && {control: [origin[0] + 90, origin[1] - 70]}),
            ...(value === 'cubic' && {control1: [origin[0] + 60, origin[1] - 70], control2: [origin[0] + 120, origin[1] + 70]})
          };
        }
      })));
      if (!vertical && path && !standardPath) fields.push(el('p', {className: 'meta'}, 'This imported path is preserved. Its geometry is editable in JSON.'));
      if (!vertical && path && standardPath) {
        if (path.type === 'waypoints') {
          fields.push(...path.points.map((value, index) => el('div', {className: 'studio-actions'},
            pointFields('Point ' + (index + 1), value, next => changeAction(action => { action.params.path.points[index] = next; })),
            path.points.length > 2 ? button('Remove point ' + (index + 1), () =>
              changeAction(action => action.params.path.points.splice(index, 1))) : null)),
          button('Add waypoint', () => changeAction(action => {
            const points = action.params.path.points;
            const [x, y] = points.at(-1);
            points.push([x + 45, y]);
          })));
        } else {
          for (const [key, label] of [['from', 'Start'], ['to', 'End'], ['control', 'Handle'],
            ['control1', 'First handle'], ['control2', 'Second handle']]) if (path[key]) {
            fields.push(pointFields(label, path[key], value => changeAction(action => { action.params.path[key] = value; })));
          }
        }
      }
      if (!path) {
        fields.push(el('label', {className: 'studio-check'}, input('checkbox', '', {checked: Boolean(params.from),
          onchange: event => changeParam('from', event.target.checked ? origin : undefined)}), 'Use explicit start'));
        if (params.from) fields.push(pointFields('Start', params.from, value => changeParam('from', value)));
      }
      if (!vertical && (mode === 'destination' || mode === 'displacement')) {
        const target = params.to ?? params.displacement;
        const delta = mode === 'destination' ? target.map((value, index) => value - origin[index]) : target;
        const distance = Math.hypot(...delta);
        const changeTravel = (length, angle) => {
          const vector = [Math.cos(angle) * length, Math.sin(angle) * length].map(value => Number(value.toFixed(4)));
          changeParam(mode === 'destination' ? 'to' : 'displacement',
            mode === 'destination' ? vector.map((value, index) => value + origin[index]) : vector);
        };
        fields.push(pointFields(mode === 'destination' ? 'End' : 'Distance', target,
          value => changeParam(mode === 'destination' ? 'to' : 'displacement', value)),
          number('Travel distance', Number(distance.toFixed(3)), value => changeTravel(value, Math.atan2(delta[1], delta[0])), {min: 0, step: .001}),
          number('Travel heading (°)', Number((Math.atan2(delta[1], delta[0]) * 180 / Math.PI).toFixed(2)),
            value => changeTravel(distance, value * Math.PI / 180), {step: .01}));
      }
      if (native || !isJump) fields.push(facingField(params));
      if (isJump && legacyControls) fields.push(number('Jump height', params.height ?? 40, value => changeParam('height', value),
        {min: 0}), number('Landing recovery (s)', params.landing?.duration, value => changeAction(next => {
          const landing = next.params.landing ??= {};
          assign(landing, 'duration', value);
          if (!Object.keys(landing).length) delete next.params.landing;
        }), {min: .01, step: .01, optional: true}));
      fields.push(choices('Easing', easing, params.easing ?? 'linear', value => changeParam('easing', value)));
    }
    if (usesIndependent && native.configuration.includes('speed')) {
      fields.push(number('Motion speed', params.rig?.speed ?? 1, value => tune('speed', value), {min: 0, step: 'any'}));
    }
    if (legacyControls && source?.rig && ['walk', 'run', 'jump', 'pose'].includes(action.type)) {
      if (action.type === 'walk' || action.type === 'run') {
        const variants = action.type === 'walk' ? ['walking', 'walking-in-place', 'walking-backward'] :
          ['running', 'running-in-place', 'sprinting'];
        fields.push(choices('Gait', variants, params.rig?.variant ?? variants[0], value => changeAction(next => {
          (next.params.rig ??= {}).variant = value;
          if (value === 'walking-backward') next.params.autoFace = false;
        })));
        fields.push(number('Stride length', params.rig?.strideLength, value => changeAction(next =>
          assign(next.params.rig ??= {}, 'strideLength', value)), {min: 0, max: 10000, optional: true}),
          number('Arm swing (radians)', params.rig?.armSwing, value => changeAction(next =>
            assign(next.params.rig ??= {}, 'armSwing', value)), {min: 0, max: 3.14, step: .01, optional: true}));
      }
      if (action.type === 'jump') fields.push(choices('Jump pose', [optionNone, 'jump-forward', 'jump-vertical', 'jump-backward'],
        params.rig?.variant ?? '', value => tune('variant', value || undefined)));
      fields.push(number('Motion speed', params.rig?.speed ?? 1, value => tune('speed', value), {min: .01, max: 100, step: .01}));
    }
    if (action.type === 'pose') {
      if (typeof params.to === 'string') fields.push(choices('Pose', characterPoseNames, params.to, value => changeParam('to', value)));
      else fields.push(el('p', {className: 'meta'}, 'Imported joint angles are preserved. Edit individual joints in JSON.'));
    }
    return fields;
  }

  function interactionFields(action, params) {
    const options = actorOptions().filter(([id]) => id !== action.actor);
    const category = actor => actor.rig ? 'characters' : SHOWCASE.assets[actor.asset]?.category;
    const targets = recipe => options.filter(([id]) => {
      const actor = actors().find(value => value.id === id);
      if (recipe.vehicleKind && !actor.asset?.startsWith(recipe.vehicleKind)) return false;
      const type = category(actor);
      if (recipe.target === 'item') return !['characters', 'vehicles'].includes(type);
      if (recipe.target === 'environment') return ['environment', 'objects'].includes(type);
      return !recipe.target || type === recipe.target + 's';
    });
    const recipe = interactionHandlers[params.kind];
    const anchorNames = id => {
      const actor = actors().find(value => value.id === id);
      return Object.keys({...((actor?.rig) ? characterAnchors : {}), ...SHOWCASE.assets[actor?.asset]?.interactionAnchors,
        ...get().interaction?.anchors?.[id]});
    };
    const anchorField = (key, label, id) => choices(label,
      [optionNone, ...new Set(['center', 'top', 'bottom', 'both-hands', ...anchorNames(id)])],
      params[key] ?? '', value => changeParam(key, value || undefined));
    const fields = [
      choices('Interaction kind', SHOWCASE.interactionTypes, params.kind, kind => changeAction(next => {
        const spec = interactionHandlers[kind];
        const target = targets(spec)[0]?.[0];
        next.params = {kind, ...(target && {target})};
        next.duration = spec.instant ? 0 : Math.max(1.3, next.duration);
        if (spec.mode === 'throw') next.params.trajectory = {to: [get().resolution.width * .75, get().resolution.height * .65], height: 75};
      })),
      choices('Target actor or prop', [optionNone, ...targets(recipe)], params.target ?? '', value => changeParam('target', value || undefined))
    ];
    if (recipe.item) fields.push(choices('Separate object', [optionNone, ...options.filter(([id]) => id !== params.target)],
      params.item ?? '', value => changeParam('item', value || undefined)));
    if (recipe.hand) fields.push(choices('Hand', [optionNone, 'left', 'right', 'both'], params.hand ?? '',
      value => changeParam('hand', value || undefined)));
    fields.push(anchorField('sourceAnchor', 'Source anchor', action.actor), anchorField('targetAnchor', 'Target anchor', params.target),
      anchorField('childAnchor', 'Object anchor', params.target));
    const roles = [recipe.receiver && 'receiver', recipe.holder && 'holder',
      ['shared', 'group', 'paired'].includes(recipe.mode) && 'helper',
      recipe.mode === 'seat' && 'driver', recipe.mode === 'seat' && 'passenger'].filter(Boolean);
    if (roles.length) {
      const participants = params.participants ?? [];
      fields.push(wrap('Participants', [
        ...participants.map((person, index) => el('div', {className: 'studio-fields studio-participant'},
          choices('Role', roles, person.role, value => changeAction(next => { next.params.participants[index].role = value; })),
          choices('Participant', options.filter(([id]) => id !== params.target), person.actor,
            value => changeAction(next => { next.params.participants[index].actor = value; })),
          choices('Participant anchor', [optionNone, ...anchorNames(person.actor)], person.anchor ?? '',
            value => changeAction(next => assign(next.params.participants[index], 'anchor', value || undefined))),
          button('Remove participant', () => changeAction(next => next.params.participants.splice(index, 1))))),
        button('Add participant', () => report(() => {
          const candidate = options.find(([id]) => id !== params.target && !participants.some(person => person.actor === id));
          if (!candidate) throw Error('Add another actor to assign a participant.');
          changeAction(next => { (next.params.participants ??= []).push({actor: candidate[0], role: roles[0]}); });
        }))
      ]));
    }
    if (recipe.mode === 'travel' || ['release', 'unseat'].includes(recipe.mode)) {
      fields.push(pointFields('Travel distance', params.distance, value => changeParam('distance', value)));
    }
    if (recipe.mode === 'throw') {
      const trajectory = params.trajectory ?? {};
      fields.push(pointFields('Throw destination', trajectory.to,
        value => changeParam('trajectory', {...trajectory, to: value})),
        number('Arc height', trajectory.height ?? 75,
          value => changeParam('trajectory', {...trajectory, height: value}), {min: 0}));
    }
    if (recipe.mode === 'state') {
      fields.push(choices('Moving part actor', [optionNone, ...options.filter(([id]) => id !== params.target)], params.part ?? '',
        value => changeParam('part', value || undefined)),
        number('Part angle (radians)', params.angle, value => changeParam('angle', value), {step: .01, optional: true}));
    }
    return fields;
  }

  function audioInspector() {
    const voice = get().voice ?? {lang: 'en-IN', gender: 'male'};
    const installed = window.speechSynthesis?.getVoices().filter(voice => voice.localService) ?? [];
    const setVoice = (key, value) => change(story => assign(story.voice ??= {lang: 'en-IN', gender: 'male'}, key, value));
    return [
      choices('Narration language', ['en-IN', 'en-US', 'en-GB', 'te-IN'].map(lang => [lang, lang]), voice.lang, value => setVoice('lang', value)),
      choices('Voice preference', ['male', 'female'], voice.gender, value => setVoice('gender', value)),
      choices('Installed browser voice', [['', 'Automatic'], ...new Map(installed.map(item => [item.name, item.name + ' · ' + item.lang]))],
        voice.name ?? '', value => setVoice('name', value || undefined)),
      number('Narration speed', voice.rate ?? 1, value => setVoice('rate', value), {min: .25, max: 3, step: .05}),
      number('Master volume', get().playback?.volume ?? 1,
        value => change(story => { (story.playback ??= {}).volume = value; }), {min: 0, max: 1, step: .05}),
      el('p', {className: 'meta'}, get().narrationAudio ? 'The story uses a local voice recording. Narration voice settings apply to speech fallback.' :
        (installed.length ? 'Browser voices may differ on another device.' : 'No local browser voice was reported. Captions remain available.'))
    ];
  }

  function staticCameraInspector() {
    const settings = get().camera ?? {};
    return [
      el('p', {className: 'meta'}, 'Set the default framing. Add a Camera action to change it during playback.'),
      ...['x', 'y', 'zoom', 'rotation', 'minZoom', 'maxZoom'].map(key => number(({x: 'Center X', y: 'Center Y',
        zoom: 'Zoom level', rotation: 'Rotation (radians)', minZoom: 'Minimum zoom', maxZoom: 'Maximum zoom'})[key],
      settings[key], value => change(story => assign(story.camera ??= {}, key, value)),
      {min: key.toLowerCase().includes('zoom') ? .01 : undefined, step: .01, optional: true}))
    ];
  }

  function canEditTransition(action) {
    const type = action?.type === 'pose' && action.params?.to === 'standing' ? 'stand' : action?.type;
    return motionTransitionPresets.some(preset => preset.target === type);
  }

  function transitionFields(action) {
    const config = action.params?.transition;
    const enabled = config === true || Boolean(config && typeof config === 'object');
    const metadata = validatedStory === get() ? currentPlan?.timeline?.getMotionTransitions()
      .find(record => record.targetId === action.id) : undefined;
    const update = (key, value) => changeAction(next => {
      const params = next.params ??= {};
      const options = {...params.transition};
      assign(options, key, value);
      params.transition = Object.keys(options).length ? options : true;
    });
    return wrap('Transition', [
      el('label', {className: 'studio-check'}, input('checkbox', '', {checked: enabled,
        onchange: event => changeParam('transition', event.target.checked ? true : undefined)}), 'Enable pose transition'),
      enabled && el('section', {className: 'studio-provider meta', ariaLabel: 'Pose transition information', ariaLive: 'polite'},
        el('p', {}, 'Destination ' + titleCase(action.id)),
        metadata ? el('dl', {},
          el('dt', {}, 'Source'), el('dd', {}, titleCase(metadata.sourceId)),
          el('dt', {}, 'Preset'), el('dd', {}, titleCase(metadata.sourceType) + ' → ' +
            titleCase(metadata.targetType) + ' · ' + metadata.preset.duration + ' s'),
          el('dt', {}, 'Compatibility'), el('dd', {}, titleCase(metadata.compatibility))) :
          el('p', {}, validatedStory === get() ? 'Transition unavailable. See the validation message.' : 'Checking transition…')),
      enabled && number('Transition duration (s)', config?.duration ?? metadata?.duration,
        value => update('duration', value), {min: 0, step: 'any', optional: true}),
      enabled && choices('Transition easing', motionTransitionEasings, config?.easing ?? metadata?.easing ?? motionTransitionEasings[0],
        value => update('easing', value))
    ]);
  }

  function actionInspector() {
    const entry = actionEntry(get());
    if (!entry) return el('p', {}, 'Select an action on the timeline.');
    const {action, parent} = entry;
    const params = action.params ?? {};
    const isGroup = Array.isArray(action.actions);
    const instant = (action.type === 'scene' && (params.transition ?? 'cut') === 'cut') ||
      (action.type === 'camera' && ['cut', 'reset'].includes(params.mode)) ||
      (action.type === 'interaction' && interactionHandlers[params.kind].instant);
    const canRepeat = !instant && action.type !== 'scene';
    const fields = [
      el('p', {className: 'meta'}, titleCase(action.id) + ' · ' + titleCase(action.type)),
      parent ? el('p', {className: 'meta'}, 'Inside ' + titleCase(parent.id) + '. Start time is relative to its group.') : null,
      number('Start (s)', action.start, value => changeAction(next => assign(next, 'start', value)), {min: 0, step: .01, optional: true}),
      !instant ? number(independentMotionRegistry.has(action.type) ? 'Clip duration (s)' : 'Duration (s)', action.duration, value => changeAction(next => assign(next, 'duration', value)),
        {min: .01, step: .01, optional: isGroup}) : null,
      action.actor ? choices('Actor', actorOptions(), action.actor, value => changeAction(next => { next.actor = value; })) : null,
      canRepeat ? number('Plays (blank repeats to project end)', action.repeat === 'infinite' || action.loop ? undefined : (action.repeat ?? 0) + 1,
        value => changeAction(next => { delete next.loop; assign(next, 'repeat', value === undefined ? 'infinite' : value - 1); }),
        {min: 1, max: 10000, step: 1, optional: true}) : null,
      canRepeat ? choices('Playback direction', ['forward', 'reverse', 'ping-pong'], action.direction ?? 'forward',
        value => changeAction(next => { next.direction = value; })) : null,
      number('Delay after dependencies (s)', action.delay ?? 0, value => changeAction(next => { next.delay = value; }), {min: 0, step: .01})
    ];
    const dependencies = actionEntries(get()).filter(entry => entry.parent === parent && entry.action.id !== action.id);
    if (dependencies.length) fields.push(el('details', {open: Boolean(action.dependsOn?.length)},
      el('summary', {}, 'Start after …'), el('fieldset', {className: 'studio-dependencies'}, dependencies.map(({action: candidate}) =>
        el('label', {className: 'studio-check'}, input('checkbox', '', {checked: action.dependsOn?.includes(candidate.id) ?? false,
          onchange: event => changeAction(next => {
            const ids = next.dependsOn ?? [];
            next.dependsOn = event.target.checked ? [...ids, candidate.id] : ids.filter(id => id !== candidate.id);
          })}), titleCase(candidate.id))))));
    if (isGroup) fields.push(choices('Group layout', ['sequence', 'parallel'], action.type,
      value => changeAction(next => { next.type = value; })),
      button('Add a child action', () => { groupTarget = action.id; drawLeft(); left.querySelector('[aria-label="Action to add"]').focus(); }));
    else if (action.type === 'camera') fields.push(...cameraFields(params));
    else if (action.type === 'interaction') fields.push(...interactionFields(action, params));
    else if (['text', 'narration', 'subtitle'].includes(action.type)) {
      fields.push(text('Text', params.text, value => changeParam('text', value), true));
      if (action.type === 'text') fields.push(
        choices('Coordinate space', ['screen', 'world'], params.space ?? 'screen', value => changeParam('space', value)),
        pointFields('Text position', [params.x, params.y], ([x, y]) => changeAction(next => Object.assign(next.params, {x, y}))),
        number('Text size', params.size ?? 48, value => changeParam('size', value), {min: 1}),
        color('Text colour', params.color ?? '#FFFFFF', value => changeParam('color', value)));
    } else if (action.type === 'sound') {
      fields.push(choices('Sound effect', SHOWCASE.soundEffects, params.effect, value => changeParam('effect', value)));
    } else if (action.type === 'music') {
      fields.push(text('MIDI notes (use – for a rest)', params.notes.map(note => note ?? '–').join(', '), value => report(() => {
        if (!value.trim()) throw Error('Enter at least one note or rest.');
        const notes = value.split(',').map(note => /^[–-]$/.test(note.trim()) ? null : Number(note.trim()));
        if (notes.some(note => note !== null && (!Number.isInteger(note) || note < 24 || note > 96))) {
          throw Error('Use MIDI notes from 24 to 96, separated by commas.');
        }
        changeParam('notes', notes);
      })),
      number('Beat length (s)', params.beat, value => changeParam('beat', value), {min: .05, step: .01}),
      number('Music volume', params.volume ?? .04, value => changeParam('volume', value), {min: 0, max: .15, step: .01}));
    } else if (action.type === 'scene') {
      fields.push(button('Scene settings', () => { sceneId = params.scene; drawLeft(); selectInspector('scene'); }));
    } else if (positionTypes.includes(action.type) || ['pose', 'wave', 'sit', 'stand'].includes(action.type)) {
      fields.push(...motionFields(action, params));
    } else fields.push(el('p', {className: 'meta'}, 'This action’s imported parameters are preserved. Edit those parameters in JSON.'));
    if (canEditTransition(action)) fields.push(transitionFields(action));
    if (action.type !== 'scene') fields.push(controls(
      button('Duplicate action', () => change(story => { actionId = studioDuplicateAction(story, action.id); })),
      button('Delete action', () => change(story => { studioRemoveActions(story, item => item.id === action.id); groupTarget = undefined; }))));
    if (!parent && action.type !== 'scene' && !isGroup) fields.push(controls(...['sequence', 'parallel'].map(type =>
      button(type === 'sequence' ? 'Wrap in sequence' : 'Wrap in parallel', () => changeAction((next, story) => {
        const list = story.timeline.actions;
        const id = studioId(type, actionEntries(story).map(entry => entry.action.id));
        const {start, dependsOn, delay} = next;
        const group = {id, type, ...(start !== undefined && {start}), ...(dependsOn?.length && {dependsOn}),
          ...(delay && {delay}), actions: [next]};
        list[list.indexOf(next)] = group;
        for (const key of ['start', 'dependsOn', 'delay']) delete next[key];
        for (const item of list) if (item !== group && item.dependsOn) {
          item.dependsOn = item.dependsOn.map(dep => dep === next.id ? id : dep);
        }
        actionId = groupTarget = id;
      })))));
    return fields;
  }

  function drawRight() {
    const tabs = [['actor', 'Actor'], ['action', 'Action'], ['scene', 'Scene'], ['asset', 'Artwork'],
      ['camera', 'Camera'], ['audio', 'Audio']];
    right.replaceChildren(el('div', {className: 'studio-tabs', role: 'group', ariaLabel: 'Property panels'},
      tabs.map(([key, title]) => {
        const tab = button(title, () => selectInspector(key));
        tab.setAttribute('aria-pressed', inspect === key);
        return tab;
      })), wrap(tabs.find(([key]) => key === inspect)[1], {
        actor: actorInspector, action: actionInspector, scene: sceneInspector, asset: artworkInspector,
        camera: staticCameraInspector, audio: audioInspector
      }[inspect]()));
  }

  const tracks = [['scene', 'Scenes'], ['actor', 'Characters'], ['motion', 'Character motions'], ['camera', 'Camera'],
    ['interaction', 'Interactions'], ['narration', 'Narration'], ['subtitle', 'Subtitles'], ['music', 'Music'], ['sound', 'Sound effects'],
    ['text', 'Overlays'], ['group', 'Action groups']];
  const trackFor = type => ['sequence', 'parallel'].includes(type) ? 'group' : tracks.some(([key]) => key === type) ? type :
    type === 'effect' ? 'text' : 'motion';

  function timelineItems() {
    const story = get(), total = duration();
    const layouts = currentPlan?.timeline?.scenes ?? story.scenes;
    const items = [];
    for (const scene of layouts) {
      const start = scene.start ?? 0, end = scene.end ?? total;
      items.push({type: 'scene', id: scene.id, start, end, label: titleCase(scene.id), kind: 'scene'});
      const stack = new Set(scene.layers.flatMap(layer => layer.elements.map(element => element.actor).filter(Boolean)));
      for (const id of stack) items.push({type: 'actor', start, end, id, label: titleCase(id), kind: 'actor', scene: scene.id});
    }
    const resolved = currentPlan?.timeline?.getSchedule() ?? actionEntries(story).map(({action}) => ({
      ...action, start: action.start ?? 0, end: (action.start ?? 0) + (action.duration ?? 0)
    }));
    const rest = [...resolved, ...(story.motions ?? []).map(action => ({...action, end: action.start + action.duration, legacy: true})),
      ...[['narration',story.narration], ['subtitle',story.subtitles]].flatMap(([type, cues]) => (cues ?? [])
        .map(([start,end,text], index) => ({id: type + '-' + index, type, start, end, legacy: true, label: text})))];
    const visible = rest.slice(0, 600);
    for (const entry of visible) {
      const {id, type, start, end, legacy, actor} = entry;
      items.push({id, type: trackFor(type), start, end, kind: legacy ? 'legacy' : 'action', length: entry.duration,
        label: entry.label ?? titleCase(entry.params?.mode ?? entry.params?.kind ?? id) + (actor ? ' · ' + actor : '')});
    }
    timelineStatus.textContent = rest.length > visible.length ? 'Showing the first 600 scheduled clips.' :
      'Drag a clip to move it. Drag its right edge to resize.';
    return items;
  }

  const selectAction = id => { actionId = id; selectInspector('action'); drawTimeline(); };
  function pickItem(item) {
    if (item.kind === 'action') selectAction(item.id);
    if (item.kind === 'scene') { sceneId = item.id; placement = undefined; selectInspector('scene'); drawLeft(); drawTimeline(); }
    if (item.kind === 'actor') { sceneId = item.scene; switchActor(item.id); drawTimeline(); }
    if (item.kind === 'legacy') status(notice, 'This imported track is preserved. Edit this cue in its original JSON.');
  }

  function draggable(clip, item, action, unit) {
    if (!action || item.kind !== 'action' || action.parent || action.action.dependsOn?.length ||
      action.action.type === 'scene') return;
    if (item.length > 0 && !action.action.actions) {
      clip.append(el('span', {className: 'studio-resize', title: 'Resize clip', ariaHidden: 'true'}));
    }
    clip.onpointerdown = event => {
      if (event.button !== 0) return;
      const x = event.clientX, pointer = event.pointerId;
      const resizing = event.target.classList.contains('studio-resize');
      let delta = 0;
      clip.setPointerCapture(pointer);
      clip.onpointermove = move => {
        delta = (move.clientX - x) / unit;
        if (Math.abs(move.clientX - x) < 4) return;
        if (resizing) clip.style.width = Math.max(12, (item.end - item.start + delta) * unit) + 'px';
        else clip.style.transform = 'translateX(' + (Math.max(-(item.start ?? 0), delta) * unit) + 'px)';
      };
      const release = (commit) => {
        clip.onpointermove = clip.onpointerup = clip.onpointercancel = null;
        if (commit && Math.abs(delta * unit) >= 4) {
          change(story => {
            const next = actionEntries(story).find(entry => entry.action.id === item.id).action;
            const round = value => Number(value.toFixed(2));
            if (resizing) next.duration = round(Math.max(.05, next.duration + delta));
            else next.start = round(Math.max(0, Math.min(duration() - .01, (next.start ?? 0) + delta)));
            actionId = item.id;
            inspect = 'action';
          }, {fit: true});
        } else if (commit) pickItem(item);
        else drawTimeline();
      };
      clip.onpointerup = () => release(true);
      clip.onpointercancel = () => release(false);
    };
  }

  function drawTimeline() {
    const items = timelineItems();
    const indexed = new Map(actionEntries(get()).map(entry => [entry.action.id, entry]));
    const unit = Number(zoom.value);
    const extent = Math.max(1, duration(), ...items.map(item => item.end));
    const gridWidth = Math.max(420, extent * unit);
    const markerInterval = unit >= 72 ? 1 : unit >= 45 ? 2 : 5;
    timelineGrid.style.setProperty('--studio-time-width', gridWidth + 'px');
    timelineGrid.style.setProperty('--studio-grid-unit', markerInterval * unit + 'px');
    const graduation = [];
    for (let second = 0; second <= extent && graduation.length < 1500; second += markerInterval) {
      const tick = el('span', {}, String(second) + 's');
      tick.style.left = second * unit + 'px';
      graduation.push(tick);
    }
    const ruler = el('div', {className: 'studio-ruler', ariaLabel: 'Timeline time ruler'}, graduation, playhead);
    function scrub(event) {
      const time = Math.max(0, Math.min(duration(), (event.clientX - ruler.getBoundingClientRect().left) / unit));
      position = time;
      if (engine?.getState().ready || useExternal()) seekPreview(time);
      else updateTime({time, ready: false});
    }
    ruler.onpointerdown = event => {
      if (event.button !== 0) return;
      ruler.setPointerCapture(event.pointerId);
      scrub(event);
      ruler.onpointermove = scrub;
    };
    ruler.onpointerup = ruler.onpointercancel = () => { ruler.onpointermove = null; };
    let playheadHeight = 28;
    const rows = tracks.flatMap(([track, label]) => {
      const bands = [];
      const clips = items.filter(item => item.type === track).sort((a,b) => a.start - b.start).map(item => {
        const width = Math.max(12, (item.end - item.start) * unit);
        const x = item.start * unit;
        let index = bands.findIndex(end => end <= x);
        if (index < 0) index = bands.length;
        bands[index] = x + width + 2;
        const isSelected = item.kind === 'action' && item.id === actionId || item.kind === 'actor' && item.id === actorId ||
          item.kind === 'scene' && item.id === sceneId;
        const clip = button(item.label, event => { if (!event.detail || !clip.onpointerdown) pickItem(item); },
          'studio-clip studio-clip-' + track);
        clip.setAttribute('aria-pressed', isSelected);
        clip.title = item.label + ' · ' + item.start.toFixed(2) + '–' + item.end.toFixed(2) + ' s';
        Object.assign(clip.style, {left: x + 'px', width: width + 'px', top: (index * 26 + 3) + 'px'});
        draggable(clip, item, indexed.get(item.id), unit);
        return clip;
      });
      const lane = el('div', {className: 'studio-track'}, clips);
      const height = Math.max(31, bands.length * 26 + 5);
      lane.style.minHeight = height + 'px';
      playheadHeight += height;
      return [el('div', {className: 'studio-track-label'}, label), lane];
    });
    timelineGrid.replaceChildren(el('div', {className: 'studio-track-label studio-ruler-label'}, 'Time'), ruler, ...rows);
    playhead.style.left = position * unit + 'px';
    playhead.style.height = playheadHeight + 'px';
  }

  function jsonForExport() {
    const story = get();
    compile(story);
    return JSON.stringify(story, null, 2) + '\n';
  }

  function exportName() {
    return get().title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio-story';
  }

  function download() {
    const data = jsonForExport();
    const url = URL.createObjectURL(new Blob([data], {type: 'application/json'}));
    const link = el('a', {download: exportName() + '.json', href: url});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    try {
      const imported = studioParseStory(await selected.text(), compile);
      if (!disposed) replace(imported);
    } catch (error) {
      if (!disposed) status(notice, error.message, true);
    }
  };

  const command = el('pre', {}, '');
  exportBox.append(el('summary', {}, 'JSON and standalone HTML'),
    controls(button('Copy validated JSON', () => report(() => copyText(jsonForExport()))),
      button('Download story JSON', () => report(download))),
    el('p', {}, 'Save the downloaded story in the project’s stories folder. From the project root, run the production exporter.'),
    command, button('Copy export command', () => copyText(command.textContent)),
    el('a', {href: '#video-export', className: 'button'}, 'Video Export settings'),
    el('details', {}, el('summary', {}, 'Live story JSON'), jsonView));
  exportBox.ontoggle = () => {
    command.textContent = 'node generate.mjs stories/' + exportName() + '.json';
  };

  const root = el('div', {className: 'animation-studio'},
    el('header', {className: 'studio-toolbar'}, el('h1', {}, 'Animation Studio'),
      controls(button('New project', () => replace(blank())), button('Load demo', () => replace(demo)),
        motionDemo && button('Load motion demo', () => replace(motionDemo)),
        transitionDemo && button('Load transition demo', () => replace(transitionDemo)),
        button('Import JSON', () => file.click()), undo, redo, button('Export', () => {
          exportBox.open = true;
          command.textContent = 'node generate.mjs stories/' + exportName() + '.json';
          exportBox.querySelector('summary').focus();
        }, 'primary'), file)),
    el('div', {className: 'studio-transport'}, controls(...playControls.slice(0, 7)), field('Preview speed', speed),
      el('label', {className: 'studio-check'}, loop, 'Loop'), seek, timecode),
    notice,
    el('div', {className: 'studio-workspace'}, left, monitor, right),
    audioTimeline.root,
    el('section', {className: 'studio-timeline-panel', ariaLabel: 'Multi-track timeline'},
      el('div', {className: 'studio-timeline-header'}, el('h2', {}, 'Timeline'), field('Timeline zoom', zoom), timelineStatus),
      timelineViewport),
    exportBox);

  function voicesChanged() { if (inspect === 'audio') drawRight(); }
  window.speechSynthesis?.addEventListener('voiceschanged', voicesChanged);
  cleanups.push(() => {
    disposed = true;
    revision++;
    clearTimeout(timer);
    clearTimeout(refreshTimer);
    synchronization.destroy();
    audioTimeline.destroy();
    engine?.destroy();
    cache.clear();
    window.speechSynthesis?.removeEventListener('voiceschanged', voicesChanged);
  });
  updateTime({ready: false, time: 0});
  refresh();
  return root;
}
