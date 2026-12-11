// A single cache serves both formats. Cache pending decodes as well as
// resolved images so simultaneous requests for one variant share a decode.
function createAssetCache(images, templates = {}) {
  const cache = new Map();
  return function prepare(id, config) {
    const asset = images[id];
    const vector = asset.format === 'svg';
    const properties = vector ? svgProperties(asset, config) : null;
    const key = JSON.stringify([id, properties]);
    if (!cache.has(key)) {
      const pending = (async () => {
        const image = new Image();
        image.src = vector
          ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup(asset, templates[asset.template], properties))
          : asset.src;
        await image.decode();
        return {...asset, image};
      })();
      cache.set(key, pending);
    }
    return cache.get(key);
  };
}

async function startWithEmbeddedAssets({slots, images}, start) {
  const controls = ['pp', 'rp', 'snd', 'seek'].map(id => document.getElementById(id));
  const hint = document.getElementById('hint');
  const readyHint = hint.textContent;
  hint.textContent = 'Loading artwork…';
  hint.setAttribute('aria-live', 'polite');
  controls.forEach(control => { control.disabled = true; });

  const prepare = createAssetCache(images, typeof SVG_TEMPLATES === 'undefined' ? {} : SVG_TEMPLATES);
  const sprites = new Map();
  const results = await Promise.allSettled(Object.entries(slots).map(async ([slot, selection]) => {
    const {id, config} = typeof selection === 'string' ? {id:selection} : selection;
    sprites.set(slot, await prepare(id, config));
  }));

  const drawEmbeddedPng = (ctx, slot, ...box) => drawBoundPng(ctx, sprites.get(slot), ...box);
  const drawEmbeddedVehicle = typeof drawVehicleSprite === 'function'
    ? (ctx, slot, state) => drawVehicleSprite(ctx, sprites.get(slot), state)
    : undefined;
  const drawEmbeddedAsset = (ctx, slot, pose) => drawAssetSprite(ctx, sprites.get(slot), pose);
  start(drawEmbeddedPng, drawEmbeddedVehicle, drawEmbeddedAsset);
  hint.textContent = results.some(result => result.status === 'rejected')
    ? 'Some artwork could not load. Click Play to use the Canvas artwork.'
    : readyHint;
  controls.forEach(control => { control.disabled = false; });
}
