(() => {
  const $ = id => document.getElementById(id);
  const {assets, stories, engines, stats} = SHOWCASE;
  const registry = new Map(Object.entries(assets));
  const profiles = {'running-track': createRunningTrackProfile};
  const names = text => text.replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  const pretty = value => JSON.stringify(value, null, 2);
  const storyById = id => stories.find(story => story.id === id);
  const previewPath = 'assets/character-preview.html';
  const cleanups = [];
  let toastTimer;

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.flat().filter(child => child != null));
    return node;
  }

  const title = (name, description) => el('header', {className: 'section-head'},
    el('h1', {}, name), el('p', {}, description));
  const card = (...children) => el('article', {className: 'card'}, ...children);
  const actions = (...children) => el('div', {className: 'actions'}, ...children);
  const list = items => el('ul', {}, items.map(item => el('li', {}, item)));
  const chips = items => el('div', {className: 'chips'}, items.map(item => el('span', {className: 'chip'}, item)));
  const link = (label, href, className = 'button') => el('a', {href, className}, label);
  const external = (label, href) => Object.assign(link(label, href), {target: '_blank', rel: 'noopener'});
  const button = (label, onclick, className = '') => el('button', {type: 'button', onclick, className}, label);
  const field = (label, control) => el('label', {className: 'field'}, label, control);
  const input = (type, value, props = {}) => el('input', {type, value, ...props});

  function select(values, value) {
    const node = el('select', {}, values.map(entry => {
      const [key, label] = Array.isArray(entry) ? entry : [entry, names(entry)];
      return el('option', {value: key}, label);
    }));
    if (value !== undefined) node.value = value;
    return node;
  }

  function announce(text) {
    clearTimeout(toastTimer);
    $('notice').textContent = text;
    $('notice').hidden = false;
    toastTimer = setTimeout(() => { $('notice').hidden = true; }, 3200);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const focused = document.activeElement;
      const temporary = el('textarea', {value: text, ariaLabel: 'Text to copy'});
      temporary.style.cssText = 'position:fixed;opacity:0;top:0';
      ($('viewer').open ? $('viewer') : document.body).append(temporary);
      temporary.select();
      const copied = document.execCommand('copy');
      temporary.remove();
      focused?.focus();
      if (!copied) {
        announce('Copy is blocked by the browser. Select the JSON to copy it manually.');
        return;
      }
    }
    announce('JSON copied.');
  }

  function example(value, label = 'JSON example') {
    const text = pretty(value);
    return el('details', {}, el('summary', {}, label), el('pre', {}, text),
      button('Copy JSON', () => copyText(text)));
  }

  function modal(title, content, tools = []) {
    $('viewer-title').textContent = title;
    $('viewer-body').replaceChildren(content);
    $('viewer-actions').replaceChildren(...tools);
    if (!$('viewer').open) $('viewer').showModal();
  }

  function preview(label, path, portrait = false) {
    const frame = el('iframe', {src: path, title: label, allowFullscreen: true, className: portrait ? 'portrait' : ''});
    modal(label, frame, [
      button('Fullscreen', async () => {
        try { await $('viewer-body').requestFullscreen(); }
        catch { announce('Fullscreen is unavailable in this browser. Open the preview in its own tab.'); }
      }),
      external('Open in new tab', path)
    ]);
  }

  function storyLinks(story) {
    const items = story.export ? [
      button('Preview', () => preview(story.title, story.export, story.height > story.width), 'primary'),
      external('Open animation', story.export)
    ] : [];
    return actions(items, button('View JSON', () => modal(story.title + ' JSON', el('pre', {}, pretty(story.story)), [
      button('Copy JSON', () => copyText(pretty(story.story))), external('Open source', story.source)
    ])), button('Copy JSON', () => copyText(pretty(story.story))));
  }

  function statusNode() {
    return el('div', {className: 'status', role: 'status'});
  }

  function status(node, content, error = false) {
    node.textContent = content;
    node.classList.toggle('error', error);
  }

  function overview() {
    const heroCanvas = el('canvas', {width: 550, height: 320, ariaLabel: 'Rounded, Stick, and Classic character renderers'});
    const context = heroCanvas.getContext('2d');
    const people = [
      {id: 'rounded', x: 110, rig: {renderer: 'rounded', appearancePreset: 'runner'}, view: 'front-right'},
      {id: 'stick', x: 268, rig: {renderer: 'stick'}, view: 'front'},
      {id: 'classic', x: 427, asset: 'woman', view: 'front'}
    ];
    const illustration = {
      title: 'Character styles', template: 'scene-engine', resolution: {width: 550, height: 320},
      actors: people.map(actor => ({y: actor.rig ? 256 : 194, scale: actor.rig ? 1.3 : 4.4, ...actor})),
      scenes: [{id: 'library', start: 0, end: 1, background: {type: 'solid', color: '#dce9d8'},
        layers: [{zIndex: 0, elements: people.map(({id}) => ({actor: id, x: 0, y: 0}))}]}]
    };
    const engine = createAnimationEngine(illustration, {registry, profiles, context, loadAssets});
    engine.initialize().catch(error => { heroCanvas.title = error.message; });
    cleanups.push(() => engine.destroy());
    return [
      el('div', {className: 'hero'}, el('div', {}, el('h1', {}, 'SVG Animation Project'),
        el('p', {}, 'Explore the engines, character rigs, and standalone animations built from story JSON.'),
        actions(link('Open Animation Studio', '#studio', 'button primary'), link('Browse animations', '#stories'))),
      heroCanvas),
      el('div', {className: 'stats', ariaLabel: 'Project inventory'}, Object.entries(stats).map(([name, value]) =>
        el('div', {className: 'stat'}, el('strong', {}, String(value)), el('span', {}, name)))),
      el('h2', {}, 'Explore the project'),
      el('div', {className: 'grid'},
        card(el('h3', {}, 'Characters and rig'), el('p', {}, 'Compare renderers, adjust poses, and inspect the shared skeleton.'),
          actions(link('Character studio', '#characters'), link('Rig inspector', '#character-rig'))),
        card(el('h3', {}, 'Motion and timing'), el('p', {}, 'Scrub movement, camera shots, and timed sequences.'),
          actions(link('Motion library', '#motions'), link('Timeline', '#timeline'))),
        card(el('h3', {}, 'Asset and audio libraries'), el('p', {}, 'Inspect registered artwork and audition browser audio.'),
          actions(link('Assets', '#assets'), link('Asset Builder', '#asset-builder'), link('Audio', '#audio'))))
    ];
  }

  function engineGallery() {
    return [title('Engines', 'Explore each core engine and its role in a JSON-driven animation.'),
      el('div', {className: 'grid'}, engines.map(engine => {
        const demo = storyById(engine.demo);
        return card(el('h2', {}, names(engine.id) + ' Engine'), el('p', {}, engine.description),
          el('p', {className: 'meta'}, link(engine.source, engine.source, '')),
          engine.capabilities ? list(engine.capabilities) : null,
          actions(demo?.export ? button('Preview demo', () => preview(demo.title, demo.export, demo.height > demo.width), 'primary') : null,
            demo ? external('Demo JSON', demo.source) : null, link('Engine reference', engine.reference)),
          engine.example ? example(engine.example) : null);
      })),
      el('h2', {className: 'panel-title'}, 'Engine extensions'),
      card(el('h3', {}, 'Interaction Engine'), el('p', {}, 'Coordinate characters, objects, vehicles, and environmental landmarks through the Timeline Engine.'),
        actions(link('Interaction library', '#interactions', 'button primary'),
          link('Extension source', 'engine/extensions/interaction-engine.js'),
          link('Interaction reference', 'docs/INTERACTION-REFERENCE.md#interaction-engine'))),
      el('h2', {className: 'panel-title'}, 'Shared modules'),
      card(chips(SHOWCASE.shared.map(source => source.replace('engine/shared/', ''))))];
  }

  function characters() {
    return [title('Characters', 'The character studio uses the production renderers and the common pose library.'),
      card(el('h2', {}, 'Character studio'), chips(SHOWCASE.renderers.map(style => style === 'classic' ? 'Classic SVG' : names(style))),
        el('p', {}, 'Switch styles or compare Rounded and Stick. Choose a preset, pose, view, height, build, colours, expression, and accessories. Use the speed and skeleton controls to inspect movement.'),
        actions(button('Open character studio', () => preview('Character studio', previewPath), 'primary'),
          external('Open standalone studio', previewPath))),
      el('div', {className: 'grid panel-title'},
        card(el('h2', {}, 'Body and build presets'), chips(SHOWCASE.characterPresets.map(names))),
        card(el('h2', {}, 'Appearance presets'), chips(SHOWCASE.characterAppearancePresets.map(names))),
        card(el('h2', {}, 'Supported rig views'), chips(SHOWCASE.characterViews.map(names))))];
  }

  function rig() {
    return [title('Character Rig', 'Inspect the shared rig that drives Stick and Rounded characters.'),
      card(el('h2', {}, 'Skeleton inspector'),
        el('p', {}, 'Choose a supported pose or scrub a movement. Select a joint to inspect its coordinates, rotation, attachment anchors, and body proportions.'),
        actions(button('Inspect the rig', () => preview('Character Rig inspector', previewPath + '?inspect=rig'), 'primary'),
          external('Open standalone inspector', previewPath + '?inspect=rig'),
          link('Rig reference', 'docs/CHARACTER-REFERENCE.md#character-rig'))),
      el('h2', {className: 'panel-title'}, 'Pose library'), card(chips(characterPoseNames.map(names)))];
  }

  function loadAssets(requirements, options) {
    return loadEmbeddedArtwork({slots: requirements.slots, images: assets}, options);
  }

  function livePlayer() {
    const canvas = el('canvas', {className: 'showcase-canvas', width: 700, height: 380, ariaLabel: 'Animation frame'});
    const message = statusNode();
    const time = el('span', {className: 'meta'}, '0.00 / 0.00 s');
    let engine;
    const play = button('Play', () => engine.getState().status === 'playing' ? engine.pause() : engine.play(), 'primary');
    const replay = button('Replay', () => engine.restart());
    const seek = input('range', 0, {min: 0, max: 1, step: .001, ariaLabel: 'Seek in seconds', oninput: () => engine.seek(Number(seek.value))});
    const speed = select([[.25, '0.25×'], [.5, '0.5×'], [1, '1×'], [1.5, '1.5×'], [2, '2×'], [4, '4×']], 1);
    const speedField = field('Playback speed', speed);
    speed.onchange = () => engine.setPlaybackSpeed(Number(speed.value));
    const controls = [play, replay, seek, speed];
    const refresh = state => {
      controls.forEach(control => { control.disabled = !state.ready; });
      play.textContent = state.status === 'playing' ? 'Pause' : 'Play';
      seek.max = state.duration || 1;
      seek.value = state.time;
      time.textContent = state.time.toFixed(2) + ' / ' + state.duration.toFixed(2) + ' s';
    };
    const dispose = () => { engine?.destroy(); engine = undefined; };
    cleanups.push(dispose);
    refresh({ready: false, time: 0, duration: 0});
    return {
      node: card(canvas, el('div', {className: 'controls actions'}, play, replay, seek, time, speedField), message),
      async load(story, rate = speed.value) {
        dispose();
        refresh({ready: false, time: 0, duration: 0});
        const {width, height} = story.resolution;
        if (width > 4096 || height > 4096) {
          status(message, 'This dashboard previews resolutions up to 4096 pixels per side. Use the Node exporter for this story.', true);
          return false;
        }
        canvas.width = width;
        canvas.height = height;
        status(message, 'Loading artwork…');
        const current = createAnimationEngine(story, {registry, profiles, context: canvas.getContext('2d'), loadAssets});
        engine = current;
        for (const type of ['frame-rendered', 'play', 'resume', 'pause', 'animation-complete']) {
          current.subscribe(type, () => { if (engine === current) refresh(current.getState()); });
        }
        current.subscribe('error', ({error}) => { if (engine === current) status(message, error.message, true); });
        try {
          await current.initialize();
          if (engine !== current) return false;
          speed.value = rate;
          current.setPlaybackSpeed(Number(rate));
          refresh(current.getState());
          status(message, 'Ready');
          return true;
        } catch {
          return false;
        }
      },
      seek(seconds) { if (engine?.getState().ready) engine.seek(seconds); }
    };
  }

  function motionStory(type, {duration, repeat, direction, distance, height, easing, pose, expression}) {
    const group = SHOWCASE.motions.find(motion => motion.id === type)?.group;
    const vehicle = group === 'Vehicle movements';
    const startX = type === 'reverse' ? 520 : 195;
    const y = vehicle ? 205 : 296;
    const end = .25 + duration * (repeat + 1) + .5;
    const to = [startX + (type === 'reverse' ? -distance : distance), y];
    let specific = {};
    if (['move', 'walk', 'run', 'drive', 'accelerate', 'decelerate', 'brake', 'reverse', 'turn'].includes(type)) specific = {to};
    if (type === 'turn' && !distance) specific = {to: Math.PI / 2};
    if (type === 'path') specific = {path: {type: 'quadratic', from: [startX, y], control: [startX + distance / 2, 110], to}};
    if (type === 'jump') specific = {height, displacement: [distance, 0], projection: 'side', landing: {duration: Math.min(.25, duration / 5)}};
    if (type === 'rotate') specific = {to: Math.PI / 2};
    if (type === 'scale') specific = {to: 1.3};
    if (type === 'fade') specific = {to: .2};
    if (type === 'flip') specific = {axis: 'x'};
    if (type === 'pose') specific = {to: pose};
    const keyframes = expression ? [{at: .5, state: {expression}}] : undefined;
    const actor = vehicle
      ? {asset: 'car-blue', scale: .65}
      : {rig: {renderer: 'rounded', appearancePreset: 'runner'}, view: 'front-right', scale: 2};
    return {
      title: names(type) + ' motion', template: 'scene-engine', resolution: {width: 700, height: 380},
      actors: [{id: 'sample', x: startX, y, ...actor, ...(type === 'stand' && {pose: 'sitting'}),
        ...(type === 'appear' && {visible: false})}],
      scenes: [{id: 'stage', start: 0, end, background: {type: 'solid', color: '#e2eadc'},
        layers: [{zIndex: 0, elements: [{actor: 'sample', x: 0, y: 0}]}]}],
      timeline: {duration: end, actions: [{id: 'motion-sample', actor: 'sample', type, start: .25, duration, repeat, direction,
        params: {easing, ...specific, ...(!vehicle && keyframes && {keyframes})}}]}
    };
  }

  function motions() {
    const groupNames = [...new Set(SHOWCASE.motions.map(motion => motion.group))];
    const type = select(SHOWCASE.motions.map(motion => motion.id), 'walk');
    const duration = input('number', 2, {required: true, min: .1, max: 12, step: .1});
    const distance = input('number', 270, {required: true, min: 0, max: 340, step: 1});
    const height = input('number', 65, {required: true, min: 0, max: 125, step: 1});
    const easing = select(Object.keys(motionEasings), 'linear');
    const repeat = input('number', 0, {required: true, min: 0, max: 8, step: 1});
    const direction = select(['forward', 'reverse', 'ping-pong'], 'forward');
    const pose = select(characterPoseNames, 'clapping');
    const expression = select([['', 'Keep expression'], ...roundedExpressions], '');
    const player = livePlayer();
    const code = el('pre');
    let json;
    const form = el('form', {}, el('div', {className: 'form-grid'},
      field('Action', type), field('Duration (s)', duration), field('Distance (px)', distance), field('Jump height (px)', height),
      field('Easing', easing), field('Extra repeats', repeat), field('Direction', direction), field('Pose target', pose), field('Expression keyframe', expression)),
      actions(el('button', {type: 'submit', className: 'primary'}, 'Apply motion'),
        button('Copy action JSON', () => copyText(pretty(json.timeline.actions[0])))));
    function controlState() {
      const kind = type.value;
      distance.disabled = !motionPositionTypes.includes(kind) || kind === 'stop';
      height.disabled = kind !== 'jump';
      pose.disabled = kind !== 'pose';
      expression.disabled = SHOWCASE.motions.find(motion => motion.id === kind)?.group === 'Vehicle movements';
    }
    type.onchange = controlState;
    function apply() {
      json = motionStory(type.value, {duration: +duration.value, distance: +distance.value, height: +height.value,
        repeat: +repeat.value, direction: direction.value, easing: easing.value, pose: pose.value, expression: expression.value});
      code.textContent = pretty(json.timeline.actions[0]);
      player.load(json);
    }
    form.onsubmit = event => { event.preventDefault(); apply(); };
    controlState();
    apply();
    return [title('Motions', 'Configure a real Timeline action and scrub the result on the Animation Engine clock.'),
      el('div', {className: 'split'}, player.node,
        card(el('h2', {}, 'Motion playground'), form,
          el('details', {open: true}, el('summary', {}, 'Action JSON'), code),
          el('p', {className: 'caption'}, 'Use zero distance for walking or running in place or for a vertical jump. Jump actions include a landing.'))),
      el('h2', {className: 'panel-title'}, 'Motion library'),
      el('div', {className: 'grid'}, groupNames.map(group => card(el('h3', {}, group),
        actions(SHOWCASE.motions.filter(motion => motion.group === group).map(({id}) => button(names(id), () => {
          type.value = id;
          controlState();
          if (form.reportValidity()) apply();
        }))))),
      card(el('h3', {}, 'Expressions and repeated actions'),
        el('p', {}, 'Set an expression keyframe on character movement. Extra repeats and direction apply the Timeline Engine’s repeat and ping-pong scheduling.')))];
  }

  function featureDemo(kind) {
    const story = storyById(kind + '-engine-demo');
    const camera = kind === 'camera';
    const interactions = kind === 'interaction';
    const label = interactions ? 'Interactions' : camera ? 'Camera' : 'Timeline';
    if (!story) return [title(label, 'The demonstration story is unavailable in this checkout.')];
    const lead = interactions ? 'Scrub a shared sequence of pickup, carrying, handover, throw, catch, seating, and vehicle entry and exit.'
      : camera ? 'Watch the camera reframe a moving scene while subtitles hold their screen positions.'
      : 'Explore cue times and the relationships between actions. The standalone player includes synchronized audio.';
    const compiled = compileAnimationStory(story.story, {registry, profiles});
    const milestones = compiled.timeline.getSchedule().filter(action => camera ? action.type === 'camera' :
      interactions ? action.type === 'interaction' : true);
    const frame = livePlayer();
    frame.load(story.story);
    const timeline = el('div', {className: 'asset-results', ariaLabel: label + ' actions'},
      milestones.map(action => button(action.id, () => frame.seek(action.start), 'timeline-cue')));
    Array.from(timeline.children).forEach((control, index) => {
      const {start, end, type} = milestones[index];
      control.append(el('small', {}, start.toFixed(2) + '–' + end.toFixed(2) + ' s · ' + type));
    });
    return [title(label, lead), el('div', {className: 'split'},
      el('div', {className: 'stack'}, frame.node,
        card(el('h2', {}, 'Standalone demonstration'), el('p', {}, 'The inline preview is silent. Open the full player for narration, music, and effects.'),
          storyLinks(story))),
      card(el('h2', {}, camera ? 'Camera actions' : interactions ? 'Scheduled interactions' : 'Scheduled actions'),
        chips(interactions ? ['Contact anchors', 'Attachments', 'Shared poses', 'Seat occupancy', 'Scripted trajectories']
          : camera ? ['Zoom', 'Pan', 'Rotation', 'Shake', 'Focus', 'Actor tracking', 'Group framing', 'Cuts', 'Reset', 'Bounds']
          : ['Sequences', 'Parallel groups', 'Dependencies', 'Delays', 'Repeats', 'Ping-pong', 'Scene transitions', 'Audio cues']),
        el('p', {className: 'caption'}, 'Select an action to seek to its start.'),
        timeline, example(interactions ? {interaction: story.story.interaction, actions: milestones.map(({id, type, actor, start, duration, params}) =>
          ({id, type, actor, start, duration, params}))} : camera ? {camera: story.story.camera,
          actions: story.story.timeline.actions.filter(action => action.type === 'camera').slice(0, 1)}
          : story.story.timeline, interactions ? 'Interaction JSON excerpt' : camera ? 'Camera JSON excerpt' : 'Timeline JSON'))),
      interactions ? card(el('h2', {}, 'Registered interactions'), chips(SHOWCASE.interactionTypes.map(names)),
        link('Interaction reference', 'docs/INTERACTION-REFERENCE.md#interaction-engine')) : null];
  }

  function assetLibrary() {
    const groupNames = ['Vehicles', 'Characters', 'Environment', 'Objects', 'Traffic signs',
      'Expressions', 'Components', 'Accessories', 'Other registered assets'];
    const groups = select([['', 'All categories'], ...groupNames], '');
    const search = input('search', '', {placeholder: 'Search by ID or category'});
    const result = el('div', {className: 'asset-results', ariaLabel: 'Registered assets'});
    const details = card();
    const prepare = createAssetCache(assets, SVG_TEMPLATES);
    let selected, request = 0;
    cleanups.push(() => { request++; prepare.clear(); });

    function inspect(id) {
      selected = id;
      const asset = assets[id];
      const controls = el('div', {className: 'form-grid'});
      const heading = el('h2', {}, id);
      const previewCanvas = el('canvas', {className: 'showcase-canvas asset-canvas', ariaLabel: 'Preview of ' + id,
        width: 520, height: 270});
      const context = previewCanvas.getContext('2d');
      const feedback = statusNode();
      const source = el('pre');
      const config = {};
      let selection;
      const entries = Object.entries(asset.properties ?? {});
      for (const [property, rule] of entries) {
        const initial = asset.defaults?.[property];
        const control = rule.type === 'choice' ? select(rule.values, initial) :
          input(rule.type === 'color' ? 'color' : 'number', initial ?? '', {
            ...(rule.min !== undefined && {min: rule.min}), ...(rule.max !== undefined && {max: rule.max}),
            ...(rule.type === 'decimal' && {step: 'any'})
          });
        if (initial === undefined && rule.type === 'choice') control.selectedIndex = -1;
        control.onchange = () => {
          if (!control.reportValidity()) return;
          if (control.value === '') delete config[property];
          else config[property] = control.type === 'number' ? control.valueAsNumber : control.value;
          draw();
        };
        controls.append(field(names(property), control));
      }
      async function draw() {
        const token = ++request;
        selection = entries.length ? {id, config: {...config}} : id;
        source.textContent = pretty({assets: {sample: selection}});
        status(feedback, 'Loading artwork…');
        context.clearRect(0, 0, 520, 270);
        try {
          const sprite = await prepare(id, selection.config);
          if (token !== request) return;
          const {renderWidth: w, renderHeight: h, width, height, anchor} = sprite;
          const scale = Math.min(460 / w, 210 / h);
          drawAssetSprite(context, sprite, {x: 260 + (anchor.x / width - .5) * w * scale,
            y: 135 + (anchor.y / height - .5) * h * scale, scale});
          status(feedback, 'Artwork ready.');
        } catch (error) {
          if (token === request) status(feedback, error.message || 'Artwork could not load.', true);
        }
      }
      details.replaceChildren(heading, el('p', {className: 'meta'}, asset.group + ' · ' + asset.format.toUpperCase()),
        previewCanvas, feedback, entries.length ? controls : el('p', {className: 'caption'}, 'This asset has no editable sprite properties.'),
        el('details', {open: true}, el('summary', {}, 'Asset slot JSON'), source,
          button('Copy JSON', () => copyText(source.textContent))));
      draw();
    }

    function filter() {
      const term = search.value.trim().toLowerCase();
      const found = [...registry.values()].filter(asset => (!groups.value || asset.group === groups.value) &&
        (asset.id + ' ' + asset.group + ' ' + asset.category).toLowerCase().includes(term));
      if (!found.some(asset => asset.id === selected)) {
        if (found.length) inspect(found[0].id);
        else {
          request++;
          selected = undefined;
          details.replaceChildren(el('h2', {}, 'No asset selected'),
            el('p', {}, groups.value === 'Components' && !term
              ? 'SVG components are code used by registered assets. The manifests contain no standalone component entries.'
              : 'Try another search or category.'));
          if (groups.value === 'Components') details.append(link('SVG component toolkit', 'assets/svg/components.js'));
        }
      }
      result.replaceChildren(...found.map(asset => {
        const control = button(asset.id, () => {
          inspect(asset.id);
          for (const item of result.children) item.setAttribute('aria-pressed', String(item === control));
        });
        control.setAttribute('aria-pressed', String(asset.id === selected));
        control.append(el('small', {}, asset.format.toUpperCase()));
        return control;
      }));
      if (!found.length) result.append(el('p', {}, 'No registered assets match.'));
      count.textContent = found.length + ' of ' + registry.size + ' assets';
    }
    const count = el('span', {className: 'meta', role: 'status'});
    search.oninput = groups.onchange = filter;
    filter();
    return [title('Assets', 'Browse manifest artwork and configure variants with the same properties used by the exporter.'),
      el('div', {className: 'split'},
        card(el('div', {className: 'filters'}, field('Search assets', search), field('Category', groups)), count, result),
        details),
      actions(external('Open existing SVG gallery', 'assets/asset-preview.html'),
        external('Open vehicle gallery', 'assets/vehicle-preview.html'))];
  }

  function audioLibrary() {
    const backend = createBrowserSceneAudio();
    const languages = new Set(['en-IN', 'en-GB', 'en-US', 'te-IN']);
    const language = select([...languages].map(lang => [lang, lang]), 'en-IN');
    const gender = select(['male', 'female'], 'male');
    const utterance = el('textarea', {value: 'Watch for people crossing the road and give them enough space.', rows: 3});
    const voices = statusNode();
    const speech = window.speechSynthesis;
    let sample, revision = 0;
    function scanVoices() {
      const installed = [...new Set((speech?.getVoices() ?? []).map(voice => voice.lang))].sort();
      for (const lang of installed.filter(lang => !languages.has(lang))) {
        languages.add(lang);
        language.add(new Option(lang, lang));
      }
      status(voices, installed.length ? 'Browser voice languages: ' + installed.join(', ') :
        'The browser has reported no installed voices. Speech availability and language fallback depend on the device.');
    }
    scanVoices();
    speech?.addEventListener('voiceschanged', scanVoices);
    function stop() {
      revision++;
      sample?.destroy();
      sample = undefined;
      backend.stop();
    }
    cleanups.push(() => { stop(); speech?.removeEventListener('voiceschanged', scanVoices); });
    function narration() {
      stop();
      if (!speech) return announce('Speech synthesis is unavailable in this browser.');
      backend.initialize({voice: {lang: language.value, gender: gender.value}, enabled: false});
      backend.play();
      backend.speak(utterance.value, 1);
    }
    async function cue(type, params, duration) {
      stop();
      const token = revision;
      if (!(window.AudioContext || window.webkitAudioContext)) return announce('Web Audio is unavailable in this browser.');
      sample = createAnimationEngine({
        title: 'Audio sample', template: 'scene-engine', resolution: {width: 720, height: 400},
        scenes: [{id: 'sample', start: 0, end: duration + .2,
          background: {type: 'solid', color: '#e2eadc'}, layers: []}],
        timeline: {duration: duration + .2, actions: [{id: 'cue', type, start: .12, duration, params}]}
      }, {registry, profiles, audio: backend});
      try {
        const current = sample;
        await current.initialize();
        if (token === revision) current.play();
      } catch (error) {
        if (token === revision) announce(error.message);
      }
    }
    const score = {notes: [60, 64, 67, null, 72, 67, 64, null], beat: .27, volume: .07};
    return [title('Audio', 'Audition the browser narration, synthesized effects, and Timeline Engine background music.'),
      el('div', {className: 'grid'},
        card(el('h2', {}, 'Narration'), field('Sample text', utterance),
          el('div', {className: 'form-grid'}, field('Preferred language', language), field('Preferred voice', gender)), voices,
          actions(button('Speak sample', narration, 'primary'), button('Stop audio', stop))),
        card(el('h2', {}, 'Sound effects'), actions(SHOWCASE.soundEffects.map(effect =>
          button(names(effect), () => cue('sound', {effect}, 1.1)))), example({type: 'sound', duration: 1, params: {effect: SHOWCASE.soundEffects[0]}})),
        card(el('h2', {}, 'Background music'), el('p', {}, 'A Timeline music cue plays MIDI note numbers and rests with a configurable beat and volume.'),
          actions(button('Play music sample', () => cue('music', score, 2.16))), example({type: 'music', duration: 2.16, params: score})))];
  }

  function storyLibrary() {
    const search = input('search', '', {placeholder: 'Search titles or templates'});
    const orientation = select([['', 'All orientations'], 'portrait', 'landscape', 'square']);
    const sort = select([['latest', 'Latest generated'], ['oldest', 'Oldest generated']], 'latest');
    const results = el('div', {className: 'grid'});
    const paired = new Set(stories.map(story => story.export));
    const unpaired = SHOWCASE.exports.filter(path => !paired.has(path));
    const extraExports = actions();
    function filter() {
      const term = search.value.toLowerCase().trim();
      let found = stories.filter(story => {
        const shape = story.height > story.width ? 'portrait' : story.width > story.height ? 'landscape' : 'square';
        return (!orientation.value || orientation.value === shape) &&
          [story.id, story.title, story.template, story.export].join(' ').toLowerCase().includes(term);
      });
      if (sort.value === 'oldest') {
        const exported = found.filter(story => story.export);
        const drafts = found.filter(story => !story.export);
        found = [...exported.reverse(), ...drafts];
      }
      results.replaceChildren(...found.map(story => card(el('h2', {}, story.title),
        chips([story.duration + ' s', story.width + ' × ' + story.height, story.template]),
        el('div', {className: 'meta'}, external(story.source, story.source)),
        el('p', {className: 'meta'}, story.export ? link(story.export, story.export, '') : 'No matching HTML export yet.'),
        storyLinks(story))));
      if (!found.length) results.append(el('p', {}, 'No stories match the current filters.'));
      const orderedExports = sort.value === 'oldest' ? [...unpaired].reverse() : unpaired;
      extraExports.replaceChildren(...orderedExports.map(path => external(path, path)));
    }
    search.oninput = orientation.onchange = sort.onchange = filter;
    filter();
    return [title('Stories', 'Open an existing standalone animation or inspect the JSON used to build it.'),
      el('div', {className: 'filters'}, field('Search stories', search), field('Orientation', orientation), field('Sort by', sort)),
      results, unpaired.length ? card(el('h2', {}, 'Additional standalone exports'), extraExports) : null];
  }

  function playground() {
    const options = select(stories.map(story => [story.id, story.title]), 'animation-engine-demo');
    const editor = el('textarea', {className: 'editor', spellcheck: false, wrap: 'off'});
    const feedback = statusNode();
    const player = livePlayer();
    const sourceCommand = el('pre', {}, 'node generate.mjs stories/my-story.json');
    function load() {
      const entry = storyById(options.value);
      if (!entry) return;
      editor.value = pretty(entry.story);
      status(feedback, 'Example loaded.');
    }
    function check() {
      const source = editor.value;
      let story;
      try { story = JSON.parse(source); }
      catch (error) { status(feedback, 'JSON syntax: ' + error.message, true); return; }
      if (!story || typeof story !== 'object' || Array.isArray(story) || typeof story.template !== 'string') {
        status(feedback, 'Story schema: expected an object with a template string.', true);
        return;
      }
      if (story.template !== 'scene-engine') {
        const original = storyById(options.value);
        const unchanged = original && JSON.stringify(story) === JSON.stringify(original.story);
        status(feedback, unchanged ? 'This saved legacy example passed the Node generator validation. Use its standalone export.'
          : 'Run the Node generator to validate and export edited legacy templates.');
        return;
      }
      try {
        compileAnimationStory(story, {registry, profiles});
        status(feedback, 'Story schema valid.');
        return story;
      } catch (error) {
        status(feedback, 'Story schema: ' + error.message, true);
      }
    }
    function download() {
      const url = URL.createObjectURL(new Blob([editor.value], {type: 'application/json'}));
      const downloadLink = el('a', {href: url, download: 'my-story.json'});
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    options.onchange = load;
    load();
    return [title('JSON Playground', 'Edit a story and validate it with the compiler used by the exporter.'),
      el('div', {className: 'split'}, card(field('Example story', options), field('Story JSON', editor),
        actions(button('Validate JSON', check), button('Preview scene', () => {
          const story = check();
          if (story) player.load(story);
        }, 'primary'), button('Copy JSON', () => copyText(editor.value)), button('Download JSON', download)), feedback),
      el('div', {className: 'stack'}, player.node,
        card(el('h2', {}, 'Generate a standalone animation'),
          el('p', {}, 'Save the JSON in stories/. Use Node for edited legacy templates or to export a self-contained HTML player with audio.'),
          sourceCommand)))];
  }

  function documentation() {
    return [title('Documentation', 'Find the authoring workflow, engine APIs, and tool integration reference.'),
      el('div', {className: 'grid'}, SHOWCASE.docs.map(doc => card(el('h2', {}, doc.title),
        link(doc.path, doc.path)))),
      card(el('h2', {}, 'Regenerate the showcase'), el('p', {}, 'Register artwork in the existing manifests. Add story JSON under stories/ and generate its HTML into exports/. Regenerate this page to refresh the inventory.'),
        el('pre', {}, 'node generate.mjs stories/my-story.json\nnpm run showcase'))];
  }

  const sections = [
    ['overview', 'Overview', '⌂', overview],
    ['studio', 'Animation Studio', '◧', () => [animationStudio({el, button, field, input, select, status, copyText, announce,
      cleanups, registry, profiles})]],
    ['video-export', 'Video Export', '▣', () => videoExportPanel({el, title, card, field, input, select, button, link, copyText, stories})],
    ['engines', 'Engines', '▤', engineGallery],
    ['characters', 'Characters', '♙', characters], ['character-rig', 'Character Rig', '⌘', rig],
    ['motions', 'Motions', '↝', motions], ['camera', 'Camera', '◉', () => featureDemo('camera')],
    ['timeline', 'Timeline', '≋', () => featureDemo('timeline')], ['interactions', 'Interactions', '↔', () => featureDemo('interaction')],
    ['assets', 'Assets', '◇', assetLibrary],
    ['asset-builder', 'Asset Builder', '✧', () => [assetBuilder({el, title, button, field, input, select, link,
      cleanups, registry, setLeaveGuard: guard => { leaveGuard = guard; }})]],
    ['audio', 'Audio', '♪', audioLibrary], ['stories', 'Stories', '▷', storyLibrary],
    ['token-analytics', 'Token Analytics', '◧', () => renderTokenDashboard(
      {el, title, card, actions, field, input, select, button, link, modal}, SHOWCASE.tokenAnalytics)],
    ['json-playground', 'JSON Playground', '{}', playground], ['documentation', 'Documentation', '▧', documentation]
  ];
  const nav = $('nav');
  for (const [id, label, icon] of sections) {
    const decoration = el('span', {className: 'nav-icon', ariaHidden: 'true'}, icon);
    nav.append(el('a', {href: '#' + id}, decoration, label));
  }
  const menu = $('menu');
  function setMenu(open) {
    nav.classList.toggle('expanded', open);
    menu.setAttribute('aria-expanded', String(open));
  }
  menu.onclick = () => setMenu(!nav.classList.contains('expanded'));
  $('viewer-close').onclick = () => $('viewer').close();
  $('viewer').addEventListener('close', () => $('viewer-body').replaceChildren());
  let current, leaveGuard;
  function navigate() {
    if (location.hash === '#main' && current) return;
    const [id, label, , render] = sections.find(([key]) => '#' + key === location.hash) ?? sections[0];
    if (current === id) return;
    if (leaveGuard && !leaveGuard()) {
      history.replaceState(null, '', '#' + current);
      return;
    }
    leaveGuard = undefined;
    if ($('viewer').open) $('viewer').close();
    for (const cleanup of cleanups.splice(0)) cleanup();
    for (const item of nav.children) {
      if (item.hash === '#' + id) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    const content = render();
    $('section').replaceChildren(...content.filter(Boolean));
    document.title = label + ' · SVG Animation Project';
    setMenu(false);
    if (current) {
      window.scrollTo(0, 0);
      $('main').focus({preventScroll: true});
    }
    current = id;
  }
  let dark = matchMedia('(prefers-color-scheme: dark)').matches;
  try { dark = localStorage.getItem('showcase-theme') ?? dark; } catch { /* Storage may be disabled for file URLs. */ }
  dark = dark === 'dark' || dark === true;
  function theme() {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme').setAttribute('aria-pressed', String(dark));
    $('theme').textContent = dark ? 'Light mode' : 'Dark mode';
  }
  $('theme').onclick = () => {
    dark = !dark;
    try { localStorage.setItem('showcase-theme', dark ? 'dark' : 'light'); } catch { /* Optional preference. */ }
    theme();
  };
  addEventListener('hashchange', navigate);
  theme();
  navigate();
})();
