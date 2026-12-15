// A single cache serves both formats. Cache pending decodes as well as
// resolved images so simultaneous requests for one variant share a decode.
function createAssetCache(images, templates = {}, limit = Infinity) {
  const cache = new Map();
  function prepare(id, config) {
    const asset = images[id];
    if (!asset) throw Error('Unknown asset: ' + id);
    const vector = asset.format === 'svg';
    const properties = vector ? svgProperties(asset, config) : null;
    const key = JSON.stringify([id, properties]);
    if (!cache.has(key)) {
      const pending = (async () => {
        const image = new Image();
        image.src = vector && asset.template
          ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup(asset, templates[asset.template], properties))
          : asset.src;
        await image.decode();
        return {...asset, image};
      })();
      cache.set(key, pending);
      if (cache.size > limit) cache.delete(cache.keys().next().value);
      pending.catch(() => { if (cache.get(key) === pending) cache.delete(key); });
    }
    return cache.get(key);
  }
  prepare.clear = () => cache.clear();
  return prepare;
}

async function loadEmbeddedArtwork({slots, images}, {
  onProgress, signal, allowMissing = false, cache
} = {}) {
  const prepare = cache ?? createAssetCache(images, typeof SVG_TEMPLATES === 'undefined' ? {} : SVG_TEMPLATES);
  const sprites = new Map();
  const entries = Object.entries(slots);
  let loaded = 0;
  const dispose = () => { sprites.clear(); if (!cache) prepare.clear(); };
  const results = await Promise.allSettled(entries.map(async ([slot, selection]) => {
    const {id, config} = typeof selection === 'string' ? {id: selection} : selection;
    try {
      if (signal?.aborted) return;
      const sprite = await prepare(id, config);
      if (!signal?.aborted) sprites.set(slot, sprite);
    } finally {
      loaded++;
      if (!signal?.aborted) onProgress?.({loaded, total: entries.length, id});
    }
  }));
  const failure = results.findIndex(result => result.status === 'rejected');
  if (signal?.aborted || failure >= 0 && !allowMissing) {
    dispose();
    if (signal?.aborted) throw Error('Artwork loading was canceled');
    throw Error('Could not load artwork for ' + entries[failure][0], {cause: results[failure].reason});
  }
  return {sprites, failed: failure >= 0, dispose,
    drawAsset: (ctx, slot, pose) => drawAssetSprite(ctx, sprites.get(slot), pose)};
}

async function startWithEmbeddedAssets({slots, images}, start,
  failureHint = 'Some artwork could not load. Click Play to use the Canvas artwork.') {
  const controls = ['pp', 'rp', 'snd', 'seek'].map(id => document.getElementById(id));
  const hint = document.getElementById('hint');
  const readyHint = hint.textContent;
  hint.textContent = 'Loading artwork…';
  hint.setAttribute('aria-live', 'polite');
  controls.forEach(control => { control.disabled = true; });

  const {sprites, failed, drawAsset} = await loadEmbeddedArtwork({slots, images}, {allowMissing: true});

  const drawEmbeddedPng = (ctx, slot, ...box) => drawBoundPng(ctx, sprites.get(slot), ...box);
  const drawEmbeddedVehicle = typeof drawVehicleSprite === 'function'
    ? (ctx, slot, state) => drawVehicleSprite(ctx, sprites.get(slot), state)
    : undefined;
  start(drawEmbeddedPng, drawEmbeddedVehicle, drawAsset, images);
  hint.textContent = failed
    ? failureHint
    : readyHint;
  controls.forEach(control => { control.disabled = false; });
}
