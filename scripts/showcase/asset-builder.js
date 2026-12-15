function assetBuilder({el, title, button, field, input, select, link, cleanups, registry, setLeaveGuard}) {
  const entries = Object.fromEntries(registry);
  const artworkCache = createAssetCache(entries, SVG_TEMPLATES, 96);
  const categoryNames = [...new Set([...registry.values()].map(asset => asset.category).concat(
    ['buildings', 'nature', 'furniture', 'roads', 'food', 'backgrounds', 'custom']))].sort();
  const words = value => value.replaceAll('-', ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, letter => letter.toUpperCase());
  const typeName = asset => asset.file?.startsWith('custom/') ? 'Custom' : 'Built-in';
  const nameOf = asset => asset.name ?? words(asset.id);
  const feedback = el('p', {className: 'builder-feedback', role: 'status', ariaLive: 'polite'});
  const say = (text, error = false) => {
    feedback.textContent = text;
    feedback.classList.toggle('builder-error', error);
  };
  const search = input('search', '', {placeholder: 'Name or ID'});
  const group = select([['', 'All categories'], ...categoryNames], '');
  const format = select([['', 'All types'], ['svg', 'SVG'], ['png', 'PNG']], '');
  const origin = select([['', 'All origins'], ['Built-in', 'Built-in'], ['Custom', 'Custom']], '');
  const list = el('ul', {className: 'builder-results', ariaLabel: 'Registered assets'});
  const count = el('p', {className: 'meta', ariaLive: 'polite'});
  const fileInput = input('file', '', {accept: '.svg,.png,image/svg+xml,image/png', hidden: true});
  const library = el('aside', {className: 'card builder-library', ariaLabel: 'Asset Library'},
    el('div', {className: 'builder-panel-head'}, el('h2', {}, 'Asset Library'),
      button('Import Asset', () => fileInput.click(), 'primary'), fileInput),
    field('Search assets', search),
    el('div', {className: 'builder-fields'}, field('Category', group), field('Type', format), field('Origin', origin)),
    count, list);

  const canvas = el('canvas', {className: 'builder-canvas', ariaLabel: 'Asset preview'});
  const stage = el('div', {className: 'builder-stage'});
  stage.append(canvas);
  stage.dataset.background = 'transparent';
  const showGrid = input('checkbox', '', {checked: true});
  const showBounds = input('checkbox', '', {checked: true});
  const showAnchors = input('checkbox', '', {checked: true});
  const surface = select([['transparent', 'Transparent'], 'light', 'dark'], 'transparent');
  const rotation = input('range', '0', {min: -180, max: 180, step: 1});
  const displayScale = input('range', '1', {min: .25, max: 2, step: .05});
  const rotationOutput = el('output', {}, '0°');
  const scaleOutput = el('output', {}, '1×');
  const zoomOutput = el('output', {className: 'builder-zoom'}, '100%');
  const previewName = el('h2', {}, 'Asset Preview');
  const previewMeta = el('p', {className: 'meta'});
  const preview = el('section', {className: 'card builder-preview', ariaLabel: 'Asset Preview'},
    el('div', {className: 'builder-panel-head'}, previewName, previewMeta),
    el('div', {className: 'builder-toolbar'},
      button('−', () => setZoom(zoom / 1.25)), zoomOutput, button('+', () => setZoom(zoom * 1.25)),
      button('Fit', () => { displayScale.value = 1; setZoom(1); }), button('Reset preview', resetView)),
    stage,
    el('div', {className: 'builder-toolbar builder-options'}, field('Grid', showGrid), field('Bounds', showBounds),
      field('Anchors', showAnchors), field('Background', surface)),
    el('div', {className: 'builder-fields builder-transforms'},
      el('label', {className: 'field'}, el('span', {}, 'Rotation ', rotationOutput), rotation),
      el('label', {className: 'field'}, el('span', {}, 'Asset scale ', scaleOutput), displayScale)));
  preview.querySelector('button:first-child').setAttribute('aria-label', 'Zoom out');
  preview.querySelector('button:nth-of-type(2)').setAttribute('aria-label', 'Zoom in');

  const inspectorBody = el('div', {className: 'builder-inspector-body'});
  const save = button('Download registration package', download, 'primary');
  const inspector = el('aside', {className: 'card builder-inspector', ariaLabel: 'Asset Properties'},
    el('h2', {}, 'Asset Properties'), inspectorBody,
    el('div', {className: 'builder-save'}, save, button('Cancel', cancel),
      link('Registration instructions', 'docs/ASSET-BUILDER-REFERENCE.md#register-the-package')));
  const result = el('div', {className: 'builder-root'},
    title('Asset Builder', 'Browse, preview, and prepare SVG and PNG assets for local registration.'),
    feedback, el('div', {className: 'builder-layout'}, library, preview, inspector));

  let draft, selected, changed = false, zoom = 1, sprite, transform, anchorInputs, drag;
  let previewTicket = 0, importTicket = 0, disposed = false, thumbObserver;
  let importCache, importSource;
  const size = {width: 600, height: 420, pixelRatio: 1};
  const mayDiscard = () => !changed || window.confirm('Discard the unsaved Asset Builder draft?');
  setLeaveGuard(mayDiscard);
  const beforeUnload = event => {
    if (changed) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', beforeUnload);
  const sizeObserver = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width || !entry.contentRect.height) return;
    size.width = entry.contentRect.width;
    size.height = entry.contentRect.height;
    size.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * size.pixelRatio);
    canvas.height = Math.round(size.height * size.pixelRatio);
    redraw();
  });
  sizeObserver.observe(stage);
  cleanups.push(() => {
    disposed = true;
    sizeObserver.disconnect();
    thumbObserver?.disconnect();
    artworkCache.clear();
    importCache?.clear();
    window.removeEventListener('beforeunload', beforeUnload);
  });

  function setZoom(value) {
    zoom = Math.max(.25, Math.min(5, value));
    redraw();
  }

  function resetView() {
    rotation.value = 0;
    displayScale.value = 1;
    surface.value = 'transparent';
    showGrid.checked = showBounds.checked = showAnchors.checked = true;
    setZoom(1);
  }

  function metadataFor(asset, id = asset.id) {
    return {
      id, name: nameOf(asset), category: asset.category, description: asset.description ?? '',
      format: asset.format, orientation: asset.orientation, width: asset.width, height: asset.height,
      renderWidth: asset.renderWidth, renderHeight: asset.renderHeight, anchor: {...asset.anchor}
    };
  }

  function selectAsset(asset) {
    importTicket++;
    selected = asset.id;
    const metadata = metadataFor(asset, builderAssetId(asset.id + '-variant', registry));
    const named = Object.fromEntries(Object.entries(asset.interactionAnchors ?? {}).map(([id, point]) =>
      [id, {...builderLocalToNative(asset, point), ...(point.length === 3 && {angle: point[2]})}]));
    openDraft({metadata, named, source: {...asset, implementation: SVG_TEMPLATES[asset.template]}, config: {}});
    changed = false;
  }

  function openDraft(value) {
    drag = undefined;
    sprite = undefined;
    draft = {...value, activeAnchor: '', baseline: structuredClone({anchor: value.metadata.anchor, named: value.named})};
    importCache?.clear();
    importCache = importSource = undefined;
    for (const control of list.querySelectorAll('button')) {
      control.setAttribute('aria-pressed', String(control.dataset.asset === selected));
    }
    previewMeta.textContent = value.source.id ? nameOf(value.source) + ' · ' + value.source.id : value.source.filename;
    drawInspector();
    resetView();
    void preparePreview();
  }

  function cancel() {
    if (!draft || !mayDiscard()) return;
    importTicket++;
    changed = false;
    say('');
    if (selected) {
      selectAsset(registry.get(selected));
      return;
    }
    if (registry.size) {
      selectAsset(registry.values().next().value);
      return;
    }
    draft = sprite = transform = undefined;
    previewMeta.textContent = '';
    drawInspector();
    redraw();
  }

  async function importFile(file) {
    if (!file || !mayDiscard()) return;
    const ticket = ++importTicket;
    try {
      const type = builderCheckFilename(file.name);
      if (file.size > builderArtworkLimit) throw Error('Choose artwork smaller than 16 MiB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const source = {filename: file.name};
      let dimensions;
      if (type === 'svg') {
        source.svg = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
        dimensions = builderReadSvg(source.svg);
        source.dimensions = {width: dimensions.width, height: dimensions.height};
      } else {
        source.bytes = bytes;
        dimensions = builderReadPng(bytes);
      }
      if (ticket !== importTicket || disposed) return;
      const id = builderAssetId(file.name, registry);
      const {width, height} = dimensions;
      const fit = Math.min(1, 240 / Math.max(width ?? 240, height ?? 240));
      selected = undefined;
      changed = true;
      openDraft({
        source, config: {}, named: {},
        metadata: {
          id, name: words(file.name.slice(0, -4).slice(0, 100)), description: '', category: 'custom', format: type,
          width, height, renderWidth: width && +(width * fit).toFixed(3), renderHeight: height && +(height * fit).toFixed(3),
          orientation: 'fixed', anchor: {x: (width ?? 0) / 2, y: (height ?? 0) / 2}
        }
      });
    } catch (error) {
      if (ticket === importTicket && !disposed) say(error.message, true);
    }
  }

  function paintThumbnail(thumbnail, asset) {
    artworkCache(asset.id).then(image => {
      const context = thumbnail.getContext('2d');
      const scale = 33 / Math.max(asset.renderWidth, asset.renderHeight);
      drawAssetSprite(context, image, {
        x: 22 + (asset.anchor.x / asset.width - .5) * asset.renderWidth * scale,
        y: 22 + (asset.anchor.y / asset.height - .5) * asset.renderHeight * scale, scale
      });
    }, () => { thumbnail.title = 'Artwork unavailable'; });
  }

  function fillLibrary() {
    thumbObserver?.disconnect();
    if (typeof IntersectionObserver === 'function') {
      thumbObserver = new IntersectionObserver(items => {
        for (const item of items) {
          if (!item.isIntersecting) continue;
          thumbObserver.unobserve(item.target);
          paintThumbnail(item.target, registry.get(item.target.dataset.asset));
        }
      }, {root: list});
    }
    const term = search.value.trim().toLowerCase();
    const matches = [...registry.values()].filter(asset =>
      (!group.value || asset.category === group.value) &&
      (!format.value || asset.format === format.value) &&
      (!origin.value || typeName(asset) === origin.value) &&
      (asset.id + ' ' + nameOf(asset)).toLowerCase().includes(term));
    count.textContent = matches.length + ' of ' + registry.size + ' assets';
    list.replaceChildren(...matches.map(asset => {
      const thumbnail = el('canvas', {width: 44, height: 44, ariaHidden: 'true'});
      thumbnail.dataset.asset = asset.id;
      const option = button('', () => {
        if (asset.id !== selected && mayDiscard()) selectAsset(asset);
      }, 'builder-asset');
      option.dataset.asset = asset.id;
      option.setAttribute('aria-pressed', String(selected === asset.id));
      option.append(thumbnail, el('span', {}, el('strong', {}, nameOf(asset)),
        el('small', {}, asset.id + ' · ' + asset.format.toUpperCase())));
      if (thumbObserver) thumbObserver.observe(thumbnail);
      else paintThumbnail(thumbnail, asset);
      return el('li', {}, option);
    }));
    if (!matches.length) list.append(el('li', {className: 'meta'}, 'No assets match these filters.'));
  }

  function redraw() {
    const context = canvas.getContext('2d');
    context.setTransform(size.pixelRatio, 0, 0, size.pixelRatio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    rotationOutput.value = rotation.value + '°';
    scaleOutput.value = Number(displayScale.value) + '×';
    zoomOutput.value = Math.round(zoom * 100) + '%';
    stage.dataset.background = surface.value;
    canvas.style.cursor = sprite && showAnchors.checked ? 'crosshair' : 'default';
    transform = undefined;
    const dark = surface.value === 'dark';
    if (showGrid.checked) {
      context.beginPath();
      context.strokeStyle = dark ? '#ffffff20' : '#334d6933';
      context.lineWidth = 1;
      for (let x = size.width / 2 % 24; x < size.width; x += 24) {
        context.moveTo(x, 0);
        context.lineTo(x, size.height);
      }
      for (let y = size.height / 2 % 24; y < size.height; y += 24) {
        context.moveTo(0, y);
        context.lineTo(size.width, y);
      }
      context.stroke();
    }
    if (!sprite || !draft) return;
    const asset = draft.metadata;
    transform = builderPreviewTransform(asset, size, Number(rotation.value) * Math.PI / 180, zoom * Number(displayScale.value));
    drawAssetSprite(context, {...sprite, ...asset}, transform.placement);
    const {toPreview} = transform;
    if (showBounds.checked) {
      const bounds = [[0, 0], [asset.width, 0], [asset.width, asset.height], [0, asset.height]];
      context.beginPath();
      for (const [x, y] of bounds) {
        const point = toPreview({x, y});
        context.lineTo(point.x, point.y);
      }
      context.closePath();
      context.setLineDash([5, 4]);
      context.strokeStyle = dark ? '#a4d9ff' : '#21527a';
      context.stroke();
      context.setLineDash([]);
    }
    if (asset.orientation !== 'fixed') {
      const [dx, dy] = ({up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0]})[asset.orientation];
      const {x, y} = toPreview({x: asset.width * (.5 + .38 * dx), y: asset.height * (.5 + .38 * dy)});
      context.save();
      context.translate(x, y);
      context.rotate(Math.atan2(dy * asset.renderHeight, dx * asset.renderWidth) + transform.placement.rotation);
      context.beginPath();
      context.moveTo(-18, 0);
      context.lineTo(17, 0);
      context.lineTo(10, -6);
      context.moveTo(17, 0);
      context.lineTo(10, 6);
      context.strokeStyle = '#122733';
      context.lineWidth = 5;
      context.stroke();
      context.strokeStyle = '#85e7ff';
      context.lineWidth = 2;
      context.stroke();
      context.restore();
    }
    if (showAnchors.checked) {
      for (const [id, point] of [['', asset.anchor], ...Object.entries(draft.named)]) {
        const {x, y} = toPreview(point);
        const active = id === draft.activeAnchor;
        context.beginPath();
        context.arc(x, y, active ? 6 : 4, 0, 2 * Math.PI);
        context.fillStyle = id ? '#1b62b4' : '#9c3050';
        context.fill();
        context.strokeStyle = '#ffffff';
        context.lineWidth = 1.5;
        context.stroke();
        context.font = '600 12px system-ui';
        context.lineWidth = 3;
        context.strokeStyle = '#17283a';
        context.strokeText(id || 'Default', x + 9, y - 7);
        context.fillStyle = '#ffffff';
        context.fillText(id || 'Default', x + 9, y - 7);
      }
    }
  }

  function previewSource() {
    const {metadata, source, config} = draft;
    if (source.id) return artworkCache(source.id, config);
    const {format, width, height} = metadata;
    if (!width || !height) throw Error('Enter native width and height to preview this SVG.');
    let data;
    if (format === 'svg') {
      const {markup} = builderReadSvg(source.svg, metadata);
      data = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    } else if (!importCache) {
      data = 'data:image/png;base64,' + builderBytesToBase64(source.bytes);
    }
    if (!importCache || (data && importSource !== data)) {
      importCache?.clear();
      importSource = data;
      importCache = createAssetCache({draft: {...metadata, src: data, properties: {}}}, {});
    }
    return importCache('draft');
  }

  async function preparePreview() {
    const ticket = ++previewTicket;
    sprite = undefined;
    save.disabled = true;
    redraw();
    try {
      if (!draft) return;
      const image = await previewSource();
      if (ticket !== previewTicket || disposed) return;
      sprite = image;
      save.disabled = false;
      say('');
      redraw();
    } catch (error) {
      if (ticket === previewTicket && !disposed) say(error.message || 'Artwork could not be decoded.', true);
    }
  }

  function edit() {
    changed = true;
    say('');
  }

  function drawInspector() {
    inspectorBody.replaceChildren();
    if (!draft) {
      save.disabled = true;
      inspectorBody.append(el('p', {className: 'meta'}, 'Select an asset or import a local file.'));
      return;
    }
    const {metadata, source} = draft;
    const readOnly = (label, value) => field(label, input('text', value, {readOnly: true}));
    const textField = (label, key, options) => {
      const control = input('text', metadata[key], options);
      control.oninput = () => { metadata[key] = control.value; edit(); };
      return field(label, control);
    };
    const nameField = textField('Display name', 'name', {required: true, maxLength: 100});
    const idField = textField('New asset ID', 'id', {required: true, maxLength: 64});
    const description = el('textarea', {value: metadata.description, maxLength: 500, rows: 2});
    description.oninput = () => { metadata.description = description.value; edit(); };
    const category = select(categoryNames, metadata.category);
    category.onchange = () => { metadata.category = category.value; edit(); };
    const orientation = select(builderOrientations, metadata.orientation);
    orientation.onchange = () => { metadata.orientation = orientation.value; edit(); redraw(); };
    const dimensions = el('div', {className: 'builder-fields'});
    const props = [['Native width', 'width'], ['Native height', 'height'],
      ['Render width', 'renderWidth'], ['Render height', 'renderHeight']];
    for (const [label, key] of props) {
      const native = !key.startsWith('render');
      const editable = !native || (source.dimensions && !source.dimensions[key]);
      const control = input('number', metadata[key] ?? '', {readOnly: !editable, step: 'any', min: .001, max: builderDimensionLimit});
      control.onchange = () => {
        const value = control.valueAsNumber;
        if (!control.checkValidity() || !Number.isFinite(value) || value <= 0) {
          control.value = metadata[key] ?? '';
          say(label + ' must be a positive number up to ' + builderDimensionLimit + '.', true);
          return;
        }
        if (native) {
          const axis = key === 'width' ? 'x' : 'y';
          metadata.anchor[axis] = metadata[key] ? metadata.anchor[axis] * value / metadata[key] : value / 2;
          draft.baseline.anchor[axis] = value / 2;
          const renderKey = key === 'width' ? 'renderWidth' : 'renderHeight';
          if (!metadata[renderKey]) metadata[renderKey] = Math.min(value, 240);
        }
        metadata[key] = value;
        edit();
        if (native) {
          drawInspector();
          void preparePreview();
        } else redraw();
      };
      dimensions.append(field(label + (editable ? '' : ' (source)'), control));
    }
    const note = source.id ? 'Save as a new asset ID.' :
      'Native dimensions are editable when the source does not specify a reliable size.';
    inspectorBody.append(el('p', {className: 'meta'}, note), idField, nameField, field('Description', description),
      el('div', {className: 'builder-fields'}, field('Category', category),
        readOnly('Type (source)', metadata.format.toUpperCase()), field('Native orientation', orientation)),
      dimensions, renderAnchorEditor(), renderConfiguration());
  }

  function renderConfiguration() {
    const {source, config} = draft;
    const entries = Object.entries(source.properties ?? {});
    const box = el('section', {className: 'builder-properties'}, el('h3', {}, 'SVG configuration'));
    if (!entries.length) {
      box.append(el('p', {className: 'meta'}, 'This artwork has no configurable SVG properties.'));
      return box;
    }
    const controls = el('div', {className: 'builder-fields'});
    for (const [key, rule] of entries) {
      const value = config[key] ?? source.defaults[key];
      const numeric = ['number', 'decimal'].includes(rule.type);
      const control = rule.type === 'choice' ? select(rule.values, value) :
        input({color: 'color', number: 'range', decimal: 'range', boolean: 'checkbox'}[rule.type], value,
          numeric ? {min: rule.min, max: rule.max, step: rule.type === 'number' ? 1 : 'any'} : {});
      if (rule.type === 'boolean') control.checked = value;
      const current = el('output', {}, numeric ? String(value) : '');
      const label = el('label', {className: 'field'}, el('span', {}, words(key), current), control);
      const update = () => {
        try {
          const next = {...draft.config, [key]: numeric ? control.valueAsNumber :
            rule.type === 'boolean' ? control.checked : control.value};
          svgProperties(source, next);
          draft.config = next;
          if (numeric) current.value = String(next[key]);
          edit();
          void preparePreview();
        } catch (error) {
          say(error.message, true);
        }
      };
      control.addEventListener('input', update);
      controls.append(label);
    }
    box.append(controls, button('Reset configuration', () => {
      draft.config = {};
      edit();
      drawInspector();
      void preparePreview();
    }));
    return box;
  }

  const anchorPresets = {
    center: [.5, .5], 'top-center': [.5, 0], 'bottom-center': [.5, 1],
    'left-center': [0, .5], 'right-center': [1, .5], grip: [.5, .35],
    'chair-seat': [.5, .6], 'attachment-point': [.5, .5]
  };

  function renderAnchorEditor() {
    const {metadata, activeAnchor, named} = draft;
    const selection = select([['', 'Default anchor'], ...Object.keys(named)], activeAnchor);
    selection.onchange = () => { draft.activeAnchor = selection.value; drawInspector(); redraw(); };
    const preset = select(Object.keys(anchorPresets), 'center');
    const active = activeAnchor ? named[activeAnchor] : metadata.anchor;
    const coordinates = el('div', {className: 'builder-fields'});
    anchorInputs = {};
    for (const [axis, dimension] of [['x', 'width'], ['y', 'height']]) {
      const control = input('number', active[axis], {step: 'any', min: 0, max: metadata[dimension] ?? 0});
      control.onchange = () => {
        if (control.checkValidity() && Number.isFinite(control.valueAsNumber)) {
          setAnchor({...active, [axis]: control.valueAsNumber});
          return;
        }
        control.value = active[axis];
        say('Anchor coordinates must be inside the native image bounds.', true);
      };
      anchorInputs[axis] = control;
      coordinates.append(field(axis.toUpperCase() + ' (native px)', control));
    }
    const anchorName = input('text', activeAnchor, {maxLength: 64, placeholder: 'e.g. grip'});
    const checkAnchorName = () => {
      const value = anchorName.value;
      if (!builderIdPattern.test(value) || Object.hasOwn(named, value)) {
        say('Enter a unique lowercase anchor name using letters, numbers, or hyphens.', true);
        return undefined;
      }
      return value;
    };
    const applyPreset = () => {
      const [x, y] = anchorPresets[preset.value];
      setAnchor({x: x * metadata.width, y: y * metadata.height});
    };
    const addAnchor = () => {
      if (!metadata.width || !metadata.height) {
        say('Enter native dimensions before adding anchors.', true);
        return;
      }
      if (Object.keys(named).length >= 64) {
        say('An asset can have up to 64 interaction anchors.', true);
        return;
      }
      const value = checkAnchorName();
      if (!value) return;
      named[value] = {...metadata.anchor};
      draft.activeAnchor = value;
      applyPreset();
      drawInspector();
    };
    const rename = () => {
      const value = checkAnchorName();
      if (!value) return;
      named[value] = named[activeAnchor];
      delete named[activeAnchor];
      draft.activeAnchor = value;
      edit();
      drawInspector();
      redraw();
    };
    const remove = () => {
      delete named[activeAnchor];
      draft.activeAnchor = '';
      edit();
      drawInspector();
      redraw();
    };
    const reset = () => {
      metadata.anchor = structuredClone(draft.baseline.anchor);
      draft.named = structuredClone(draft.baseline.named);
      draft.activeAnchor = '';
      edit();
      drawInspector();
      redraw();
    };
    return el('section', {className: 'builder-properties'}, el('h3', {}, 'Anchors'),
      el('p', {className: 'meta'}, 'Select an anchor, then drag it in the preview or enter native pixel coordinates.'),
      field('Active anchor', selection), coordinates,
      field('Position preset', preset), button('Apply preset', applyPreset), button('Reset anchors', reset),
      field('Named anchor', anchorName), button('Add anchor', addAnchor),
      activeAnchor ? [button('Rename', rename), button('Remove anchor', remove)] : []);
  }

  function setAnchor({x, y}) {
    const {metadata, activeAnchor, named} = draft;
    if (!metadata.width || !metadata.height) {
      say('Enter native dimensions before placing anchors.', true);
      return;
    }
    const point = activeAnchor ? named[activeAnchor] : metadata.anchor;
    point.x = Number(Math.min(metadata.width, Math.max(0, x)).toFixed(4));
    point.y = Number(Math.min(metadata.height, Math.max(0, y)).toFixed(4));
    point.x = Math.min(metadata.width, point.x);
    point.y = Math.min(metadata.height, point.y);
    if (anchorInputs) {
      anchorInputs.x.value = point.x;
      anchorInputs.y.value = point.y;
    }
    edit();
    redraw();
  }

  function movePointer(event) {
    if (drag !== event.pointerId || !transform) return;
    const rect = canvas.getBoundingClientRect();
    setAnchor(transform.toNative({x: (event.clientX - rect.left) * size.width / rect.width,
      y: (event.clientY - rect.top) * size.height / rect.height}));
  }

  canvas.onpointerdown = event => {
    if (!transform || !showAnchors.checked || event.button !== 0) return;
    drag = event.pointerId;
    canvas.setPointerCapture(drag);
    movePointer(event);
  };
  canvas.onpointermove = movePointer;
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => { drag = undefined; };

  function download() {
    if (!sprite || !draft) return;
    try {
      const data = builderRegistrationPackage(draft, registry);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], {type: 'application/json'}));
      const link = el('a', {href: url, download: data.asset.id + '.asset.json'});
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      changed = false;
      say('Package downloaded. Install it with node scripts/register-asset.mjs <package.json>.');
    } catch (error) {
      say(error.message, true);
    }
  }

  for (const control of [search, group, format, origin]) control.addEventListener('input', fillLibrary);
  for (const control of [surface, showGrid, showBounds, showAnchors, rotation, displayScale]) {
    control.addEventListener('input', redraw);
  }
  fileInput.onchange = () => {
    void importFile(fileInput.files[0]);
    fileInput.value = '';
  };
  fillLibrary();
  if (registry.size) selectAsset(registry.values().next().value);
  else drawInspector();
  return result;
}
