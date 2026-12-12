const sceneColor = /^#[0-9a-f]{6}$/i;
const sceneName = /^[a-z0-9-]+$/;
const slideDirections = ['left', 'right', 'up', 'down'];

function sceneError(path, message) {
  throw new Error(path + ': ' + message);
}

function sceneObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    sceneError(path, 'expected an object');
  }
  if (fields) for (const key of Object.keys(value)) {
    if (!fields.includes(key)) sceneError(path + '.' + key, 'unknown field');
  }
}

function sceneNumber(value, path, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value)) sceneError(path, 'expected a finite number');
  if (value < min) sceneError(path, `must be at least ${min}`);
  if (value > max) sceneError(path, `must be at most ${max}`);
}

function validateBackground(background, path) {
  sceneObject(background, path);
  if (background.space !== undefined && !['world', 'screen'].includes(background.space)) {
    sceneError(path + '.space', 'expected world or screen');
  }
  if (background.matte !== undefined && (background.space !== 'world' ||
    typeof background.matte !== 'string' || !sceneColor.test(background.matte))) {
    sceneError(path + '.matte', 'expected an opaque #RRGGBB color for a world background');
  }
  if (background.type === 'solid') {
    sceneObject(background, path, ['type', 'color', 'space', 'matte']);
    if (typeof background.color !== 'string' || !sceneColor.test(background.color)) {
      sceneError(path + '.color', 'expected an opaque #RRGGBB color');
    }
    return;
  }
  if (background.type !== 'linear-gradient') {
    sceneError(path + '.type', 'expected solid or linear-gradient');
  }
  sceneObject(background, path, ['type', 'from', 'to', 'stops', 'space', 'matte']);
  for (const key of ['from', 'to']) {
    const point = background[key];
    if (!Array.isArray(point) || point.length !== 2) {
      sceneError(path + '.' + key, 'expected two normalized coordinates');
    }
    for (const axis of [0, 1]) sceneNumber(point[axis], `${path}.${key}[${axis}]`, 0, 1);
  }
  if (background.from.every((value, i) => value === background.to[i])) {
    sceneError(path + '.to', 'must differ from the start point');
  }
  if (!Array.isArray(background.stops) || background.stops.length < 2) {
    sceneError(path + '.stops', 'expected at least two [offset, color] stops');
  }
  let previous = 0;
  for (const [i, stop] of background.stops.entries()) {
    const stopPath = `${path}.stops[${i}]`;
    if (!Array.isArray(stop) || stop.length !== 2) sceneError(stopPath, 'expected [offset, color]');
    sceneNumber(stop[0], stopPath + '[0]', previous, 1);
    if (typeof stop[1] !== 'string' || !sceneColor.test(stop[1])) {
      sceneError(stopPath + '[1]', 'expected an opaque #RRGGBB color');
    }
    previous = stop[0];
  }
}

function validateTransition(scene, path, first) {
  const {transition} = scene;
  if (transition === undefined) return;
  sceneObject(transition, path);
  const {type, duration, direction} = transition;
  if (type === 'cut') {
    sceneObject(transition, path, ['type']);
    return;
  }
  if (!['fade', 'slide', 'crossfade'].includes(type)) {
    sceneError(path + '.type', 'expected cut, fade, slide or crossfade');
  }
  if (first) sceneError(path, 'the first scene must start with a cut');
  if (!Number.isFinite(duration) || duration <= 0 || scene.start + duration <= scene.start ||
    scene.start + duration > scene.end) {
    sceneError(path + '.duration', 'must be positive and fit within the incoming scene');
  }
  if (type === 'slide') {
    sceneObject(transition, path, ['type', 'duration', 'direction']);
    if (!slideDirections.includes(direction)) {
      sceneError(path + '.direction', 'expected left, right, up or down');
    }
  } else {
    sceneObject(transition, path, ['type', 'duration']);
  }
}

export function validateSceneConfig(config) {
  const {resolution, scenes, assets = {}, actors = []} = config ?? {};
  sceneObject(resolution, 'resolution', ['width', 'height']);
  for (const key of ['width', 'height']) {
    if (!Number.isSafeInteger(resolution[key]) || resolution[key] <= 0) {
      sceneError('resolution.' + key, 'expected a positive integer');
    }
  }
  sceneObject(assets, 'assets');
  for (const [slot, selection] of Object.entries(assets)) {
    const path = 'assets.' + slot;
    if (!sceneName.test(slot)) sceneError(path, 'expected a lowercase asset alias');
    const asset = typeof selection === 'string' ? {id: selection} : selection;
    sceneObject(asset, path, ['id', 'config']);
    if (typeof asset.id !== 'string' || !sceneName.test(asset.id)) {
      sceneError(path + '.id', 'expected a manifest asset ID');
    }
    if (asset.config !== undefined) {
      sceneObject(asset.config, path + '.config');
    }
  }
  if (!Array.isArray(actors)) sceneError('actors', 'expected an array');
  const actorIds = new Set(actors.map(actor => actor?.id).filter(id => typeof id === 'string'));
  if (!Array.isArray(scenes) || !scenes.length) sceneError('scenes', 'expected a nonempty array');
  let previousEnd = 0;
  const ids = new Set();
  for (const [i, scene] of scenes.entries()) {
    const path = `scenes[${i}]`;
    sceneObject(scene, path, ['id', 'start', 'end', 'background', 'layers', 'transition', 'camera']);
    if (typeof scene.id !== 'string' || !sceneName.test(scene.id) || ids.has(scene.id)) {
      sceneError(path + '.id', 'expected a unique lowercase scene ID');
    }
    ids.add(scene.id);
    if (scene.start !== previousEnd) {
      sceneError(path + '.start', `expected ${previousEnd} for contiguous scenes`);
    }
    if (!Number.isFinite(scene.end) || scene.end <= scene.start) {
      sceneError(path + '.end', 'must be a finite time greater than start');
    }
    previousEnd = scene.end;
    validateBackground(scene.background, path + '.background');
    validateTransition(scene, path + '.transition', i === 0);
    if (!Array.isArray(scene.layers)) sceneError(path + '.layers', 'expected an array');
    for (const [j, layer] of scene.layers.entries()) {
      const layerPath = `${path}.layers[${j}]`;
      sceneObject(layer, layerPath, ['zIndex', 'elements', 'space']);
      if (layer.space !== undefined && !['world', 'screen'].includes(layer.space)) {
        sceneError(layerPath + '.space', 'expected world or screen');
      }
      sceneNumber(layer.zIndex, layerPath + '.zIndex');
      if (!Array.isArray(layer.elements)) sceneError(layerPath + '.elements', 'expected an array');
      for (const [k, element] of layer.elements.entries()) {
        const elementPath = `${layerPath}.elements[${k}]`;
        sceneObject(element, elementPath, ['asset', 'actor', 'x', 'y', 'scale', 'rotation', 'opacity', 'visible']);
        if (element.actor !== undefined) {
          if (layer.space === 'screen') sceneError(elementPath + '.actor', 'actors require a world layer');
          if (element.asset !== undefined || !actorIds.has(element.actor)) {
            sceneError(elementPath + '.actor', 'expected a declared actor ID without an asset alias');
          }
        } else if (typeof element.asset !== 'string' || !Object.hasOwn(assets, element.asset)) {
          sceneError(elementPath + '.asset', 'expected a declared asset alias');
        }
        for (const key of ['x', 'y']) sceneNumber(element[key], elementPath + '.' + key);
        sceneNumber(element.rotation === undefined ? 0 : element.rotation, elementPath + '.rotation');
        if (element.scale !== undefined && (!Number.isFinite(element.scale) || element.scale <= 0)) {
          sceneError(elementPath + '.scale', 'expected a positive finite scale');
        }
        sceneNumber(element.opacity === undefined ? 1 : element.opacity, elementPath + '.opacity', 0, 1);
        if (element.visible !== undefined && typeof element.visible !== 'boolean') {
          sceneError(elementPath + '.visible', 'expected a boolean');
        }
      }
    }
  }
  return config;
}

export function createSceneEngine(config, {
  drawAsset,
  drawActor,
  orderElements,
  beforeLayers,
  afterLayers,
  cameraTransform,
  createCanvas = () => document.createElement('canvas')
} = {}) {
  validateSceneConfig(config);
  const {width, height} = config.resolution;
  const scenes = JSON.parse(JSON.stringify(config.scenes));
  for (const scene of scenes) scene.layers.sort((a, b) => a.zIndex - b.zIndex);
  const duration = scenes.at(-1).end;
  let buffer, bufferContext;

  function getFrame(time) {
    if (!Number.isFinite(time)) sceneError('time', 'expected finite playback seconds');
    time = Math.max(0, Math.min(time, duration));
    let lower = 0, upper = scenes.length - 1;
    while (lower < upper) {
      const middle = Math.floor((lower + upper) / 2);
      if (time < scenes[middle].end) upper = middle;
      else lower = middle + 1;
    }
    const {id, start, transition} = scenes[lower];
    const transitioning = transition && transition.type !== 'cut' && time < start + transition.duration;
    return {
      time, sceneIndex: lower, sceneId: id,
      previousSceneIndex: transitioning ? lower - 1 : null,
      transition: transitioning ? transition.type : 'cut',
      progress: transitioning ? (time - start) / transition.duration : 1
    };
  }

  function drawBackground(ctx, background) {
    if (background.type === 'solid') {
      ctx.fillStyle = background.color;
    } else {
      const {from, to, stops} = background;
      const gradient = ctx.createLinearGradient(from[0] * width, from[1] * height, to[0] * width, to[1] * height);
      for (const [offset, color] of stops) gradient.addColorStop(offset, color);
      ctx.fillStyle = gradient;
    }
    ctx.fillRect(0, 0, width, height);
  }

  function drawScene(ctx, scene, time, state) {
    if (scene.background.space === 'world') {
      ctx.fillStyle = scene.background.matte ?? '#000000';
      ctx.fillRect(0, 0, width, height);
    } else drawBackground(ctx, scene.background);
    ctx.save();
    try {
      cameraTransform?.(ctx, time, scene.id, state);
      drawWorld(ctx, scene, time, state);
    } finally {
      ctx.restore();
    }
    for (const layer of scene.layers) {
      if (layer.space === 'screen') drawElements(ctx, layer.elements, state, scene.id);
    }
  }

  function drawElements(ctx, elements, state, sceneId) {
    for (const {asset, actor, x, y, scale = 1, rotation = 0, opacity = 1, visible = true} of elements) {
      if (!visible || opacity === 0) continue;
      const pose = {x, y, scale, rotation, opacity};
      if (actor === undefined) drawAsset(ctx, asset, pose);
      else drawActor(ctx, actor, pose, state, sceneId);
    }
  }

  function drawWorld(ctx, scene, time, state) {
    if (scene.background.space === 'world') drawBackground(ctx, scene.background);
    if (beforeLayers) {
      ctx.save();
      try {
        beforeLayers(ctx, time, scene.id, state);
      } finally {
        ctx.restore();
      }
    }
    const layers = scene.layers.filter(layer => layer.space !== 'screen');
    if (orderElements) drawElements(ctx, orderElements({...scene, layers}, state), state, scene.id);
    else for (const layer of layers) drawElements(ctx, layer.elements, state, scene.id);
    if (afterLayers) {
      ctx.save();
      try {
        afterLayers(ctx, time, scene.id, state);
      } finally {
        ctx.restore();
      }
    }
  }

  function drawBuffered(ctx, scene, x, y, time, state) {
    // Flatten each scene before compositing so opacity applies to the entire frame.
    if (!buffer) {
      buffer = createCanvas();
      buffer.width = width;
      buffer.height = height;
      bufferContext = buffer.getContext('2d');
    }
    drawScene(bufferContext, scene, time, state);
    ctx.drawImage(buffer, x, y);
  }

  function render(ctx, time, {frame = getFrame(time), state, scaleX = 1, scaleY = 1} = {}) {
    const current = scenes[frame.sceneIndex];
    const previous = scenes[frame.previousSceneIndex];
    const {progress, transition} = frame;
    ctx.save();
    try {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (transition === 'crossfade') {
        drawScene(ctx, previous, frame.time, state);
        ctx.globalAlpha = progress;
        if (progress > 0) drawBuffered(ctx, current, 0, 0, frame.time, state);
      } else if (transition === 'fade') {
        drawScene(ctx, progress < 0.5 ? previous : current, frame.time, state);
        ctx.globalAlpha = 1 - Math.abs(2 * progress - 1);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
      } else if (transition === 'slide') {
        const {direction} = current.transition;
        const dx = direction === 'left' ? width : direction === 'right' ? -width : 0;
        const dy = direction === 'up' ? height : direction === 'down' ? -height : 0;
        const x = -Math.round(dx * progress), y = -Math.round(dy * progress);
        drawBuffered(ctx, previous, x, y, frame.time, state);
        drawBuffered(ctx, current, x + dx, y + dy, frame.time, state);
      } else {
        drawScene(ctx, current, frame.time, state);
      }
    } finally {
      ctx.restore();
    }
    return frame;
  }

  for (const [field, draw] of [['asset', drawAsset], ['actor', drawActor]]) {
    if (typeof draw !== 'function' && scenes.some(scene => scene.layers.some(layer =>
      layer.elements.some(element => element[field] !== undefined)))) {
      throw new Error(field === 'asset' ? 'drawAsset: expected an asset drawing function' :
        'drawActor: expected an actor drawing function');
    }
  }
  return {width, height, duration, getFrame, render};
}
