import {svgProperties} from '../../assets/svg/components.js';
import {characterAnchors, characterViews, createCharacterRig} from '../characters/character-rig.js';
import {characterGestureNames, characterPoseNames, composeCharacterPose, sampleCharacterPose} from '../characters/character-poses.js';
import {defaultCharacterRenderer, resolveCharacterRenderer, validateCharacterAppearance} from '../characters/character-renderer.js';
import {getCharacterAppearancePreset, roundedExpressions} from '../characters/character-appearance-presets.js';
import {projectIndependentMotion} from '../motions/motion-adapter.js';

const actorViews = ['front', 'back', 'left', 'right', 'top',
  'front-left', 'front-right', 'back-left', 'back-right'];
const oppositeSide = {left: 'right', right: 'left', 'front-left': 'front-right',
  'front-right': 'front-left', 'back-left': 'back-right', 'back-right': 'back-left'};
const facingDirections = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const transformDefaults = {x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, visible: true, flipX: false, flipY: false};
const actorFields = ['asset', 'rig', 'appearance', 'pose', 'expression', 'attachments', 'view', 'facingDirection',
  ...Object.keys(transformDefaults)];
const attachmentFields = ['asset', 'config', 'anchor', ...Object.keys(transformDefaults)];
const idPattern = /^[a-z0-9][a-z0-9_-]*$/;
const copyActorData = value => JSON.parse(JSON.stringify(value));

function actorError(path, reason) {
  throw new Error(path + ': ' + reason);
}

function actorObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) actorError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (fields && !fields.includes(key)) actorError(path + '.' + key, 'unknown field');
  }
}

function actorId(value, path) {
  if (typeof value !== 'string' || !idPattern.test(value)) actorError(path, 'expected a lowercase ID');
}

function actorTransform(source, path) {
  const result = {};
  for (const [key, defaultValue] of Object.entries(transformDefaults)) {
    const value = Object.hasOwn(source, key) ? source[key] : defaultValue;
    if (typeof defaultValue === 'boolean' ? typeof value !== 'boolean' : !Number.isFinite(value)) {
      actorError(path + '.' + key, 'expected ' + (typeof defaultValue === 'boolean' ? 'a boolean' : 'a finite number'));
    }
    result[key] = value;
  }
  if (result.scale <= 0) actorError(path + '.scale', 'must be positive');
  if (result.opacity < 0 || result.opacity > 1) actorError(path + '.opacity', 'must be between 0 and 1');
  return result;
}

function actorAsset(registry, id, path) {
  actorId(id, path);
  const asset = registry.get(id);
  if (!['svg', 'png'].includes(asset?.format)) actorError(path, 'unknown asset ' + id);
  return asset;
}

function assetSelection(asset, config, path) {
  actorObject(config, path);
  if (asset.format === 'png') {
    if (Object.keys(config).length) actorError(path, 'PNG artwork does not support appearance properties');
    return {id: asset.id};
  }
  try {
    const resolved = svgProperties(asset, config);
    return {id: asset.id, config: Object.fromEntries(Object.keys(config).sort().map(key => [key, resolved[key]]))};
  } catch (error) {
    actorError(path, error.message);
  }
}

function defaultArtworkView(asset) {
  return asset.actorViews?.default ?? (['up', 'right', 'down', 'left'].includes(asset.orientation) ? 'top' : 'front');
}

function artworkViews(asset) {
  return asset.actorViews?.views ?? {[defaultArtworkView(asset)]: {}};
}

function resolveArtwork(registry, base, view, path) {
  const views = artworkViews(base);
  if (!Object.hasOwn(views, view)) return undefined;
  const entry = views[view];
  actorObject(entry, path, ['asset', 'config', 'mirrorOf', 'mirrorable', 'anchors', 'poses']);
  if (Object.hasOwn(entry, 'mirrorable') && typeof entry.mirrorable !== 'boolean') {
    actorError(path + '.mirrorable', 'expected a boolean');
  }
  let source = entry;
  const mirrored = Object.hasOwn(entry, 'mirrorOf');
  if (mirrored) {
    if (entry.mirrorOf !== oppositeSide[view] || !Object.hasOwn(views, entry.mirrorOf) ||
      views[entry.mirrorOf]?.mirrorable !== true || Object.hasOwn(views[entry.mirrorOf], 'mirrorOf')) {
      actorError(path, 'mirrorOf must reference explicitly mirrorable opposite artwork');
    }
    if (Object.keys(entry).length !== 1) actorError(path, 'a mirror uses the source artwork and anchors');
    source = views[entry.mirrorOf];
  }
  const asset = source.asset === undefined ? base : actorAsset(registry, source.asset, path + '.asset');
  if (base.category !== asset.category) actorError(path + '.asset', 'view artwork must share the base category');
  const config = source.config === undefined ? {} : source.config;
  assetSelection(asset, config, path + '.config');
  const anchors = source.anchors === undefined ? {} : source.anchors;
  actorObject(anchors, path + '.anchors');
  for (const [name, point] of Object.entries(anchors)) {
    if (!Array.isArray(point) || point.length !== 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      actorError(path + '.anchors.' + name, 'expected [x, y] in actor-local units');
    }
  }
  if (source.poses !== undefined && (!Array.isArray(source.poses) || !source.poses.length ||
    !source.poses.every(pose => asset.properties?.pose?.values.includes(pose)) ||
    !source.poses.includes(config.pose ?? asset.defaults?.pose))) {
    actorError(path + '.poses', 'expected registered poses including the view default');
  }
  return {asset, config, anchors, mirrored, poses: source.poses ?? asset.properties?.pose?.values ?? []};
}

function compileActor(registry, config, path, characterRenderers) {
  actorObject(config, path, ['id', ...actorFields]);
  actorId(config.id, path + '.id');
  let rig, renderer, rendererName, stylePreset;
  if (config.rig !== undefined) {
    if (config.asset !== undefined) actorError(path + '.rig', 'choose one of rig or asset');
    if (typeof createCharacterRig !== 'function') actorError(path + '.rig', 'this export does not include the Character Rig');
    actorObject(config.rig, path + '.rig', ['preset', 'build', 'height', 'proportions', 'limits', 'joints',
      'renderer', 'appearancePreset']);
    const {renderer: name = defaultCharacterRenderer, appearancePreset, joints, ...settings} = config.rig;
    if (typeof name !== 'string') actorError(path + '.rig.renderer', 'expected a renderer name');
    rendererName = name;
    renderer = resolveCharacterRenderer(name, characterRenderers);
    if (typeof renderer !== 'function') actorError(path + '.rig.renderer', 'unknown character renderer ' + name);
    try {
      if (appearancePreset !== undefined) stylePreset = getCharacterAppearancePreset(appearancePreset);
      rig = createCharacterRig({preset: stylePreset?.preset, build: stylePreset?.build, ...settings});
      if (joints !== undefined) {
        actorObject(joints, path + '.rig.joints');
        rig.evaluate({joints});
      }
    } catch (error) { actorError(path + '.rig', error.message); }
  }
  const base = rig ? {category: 'characters'} : actorAsset(registry, config.asset, path + '.asset');
  const defaultView = rig ? 'front' : defaultArtworkView(base);
  const view = config.view === undefined ? defaultView : config.view;
  if (!actorViews.includes(view)) actorError(path + '.view', 'unknown view ' + view);
  const available = new Map();
  for (const name of rig ? characterViews : Object.keys(artworkViews(base))) {
    if (!actorViews.includes(name)) actorError(path + '.view', 'unknown registered view ' + name);
    available.set(name, rig ? {anchors: characterAnchors, poses: characterPoseNames, mirrored: false} :
      resolveArtwork(registry, base, name, path + '.views.' + name));
  }
  if (!available.has(defaultView)) actorError(path + '.view', 'registered default view has no artwork');
  const artwork = available.get(view);
  if (!artwork) actorError(path + '.view', base.id + ' has no artwork for ' + view);
  const assetIds = new Set(rig ? [] : [base.id, ...Array.from(available.values(), item => item.asset.id)]);
  const facingDirection = config.facingDirection === undefined ? 'up' : config.facingDirection;
  if (!facingDirections.includes(facingDirection)) actorError(path + '.facingDirection', 'unknown direction ' + facingDirection);

  const authored = config.appearance === undefined ? {} : config.appearance;
  actorObject(authored, path + '.appearance');
  const appearance = stylePreset ? {...stylePreset.appearance, ...authored} : authored;
  for (const key of ['view', 'pose']) {
    if (Object.hasOwn(appearance, key)) actorError(path + '.appearance.' + key, 'use the actor ' + key + ' field');
  }
  const poseName = config.pose === undefined ? stylePreset?.pose : config.pose;
  if (poseName !== undefined && ![...available.values()].some(item => item.poses.includes(poseName))) {
    actorError(path + '.pose', 'no view supports pose ' + poseName);
  }
  if (rig) {
    try { validateCharacterAppearance(appearance, rendererName); } catch (error) { actorError(path + '.appearance', error.message); }
  } else {
    const candidates = [base, ...Array.from(available.values(), value => value.asset)];
    for (const [key, value] of Object.entries(appearance)) {
      const supported = candidates.find(asset => Object.hasOwn(asset.properties ?? {}, key));
      if (!supported) actorError(path + '.appearance.' + key, 'property is unavailable for this actor');
      assetSelection(supported, {[key]: value}, path + '.appearance');
    }
  }
  const carried = {};
  for (const key of Object.keys(artwork.asset?.properties ?? {})) {
    if (Object.hasOwn(appearance, key)) carried[key] = appearance[key];
    else if (base !== artwork.asset && !['view', 'pose'].includes(key) && Object.hasOwn(base.defaults ?? {}, key)) {
      carried[key] = base.defaults[key];
    }
  }
  const selected = {...artwork.config, ...carried};
  if (artwork.poses.includes(poseName)) selected.pose = poseName;
  const body = rig ? undefined : assetSelection(artwork.asset, selected, path + '.appearance');
  const state = {...config, ...actorTransform(config, path), view, facingDirection, appearance,
    ...(stylePreset?.pose && {pose: poseName})};
  const parts = rig ? [] : [{selection: body, pose: {x: 0, y: 0}}];
  const attachments = config.attachments === undefined ? stylePreset?.attachments ?? [] : config.attachments;
  if (!Array.isArray(attachments)) actorError(path + '.attachments', 'expected an array');
  const ids = new Set();
  const addPart = (attachment, partPath, expression = false) => {
    actorObject(attachment, partPath, expression ? attachmentFields : ['id', ...attachmentFields]);
    if (!expression) {
      actorId(attachment.id, partPath + '.id');
      if (ids.has(attachment.id)) actorError(partPath + '.id', 'duplicate attachment ID');
      ids.add(attachment.id);
    }
    const asset = actorAsset(registry, attachment.asset, partPath + '.asset');
    if (!expression && asset.category === 'expressions') {
      actorError(partPath + '.asset', 'use the actor expression field for facial expressions');
    }
    assetIds.add(asset.id);
    const config = attachment.config === undefined ? {} : attachment.config;
    let selection = assetSelection(asset, config, partPath + '.config');
    const pose = actorTransform(attachment, partPath);
    const anchor = attachment.anchor;
    if (anchor !== undefined && (typeof anchor !== 'string' ||
      ![...available.values()].some(item => Object.hasOwn(item.anchors, anchor)))) {
      actorError(partPath + '.anchor', 'unknown anchor ' + anchor);
    }
    if (expression) {
      if (base.category !== 'characters' || asset.category !== 'expressions') {
        actorError(partPath + '.asset', 'expected an expression asset on a character');
      }
      const face = resolveArtwork(registry, asset, view, partPath + '.view');
      if (!face || view === 'top' || view.startsWith('back')) return;
      assetIds.add(face.asset.id);
      selection = assetSelection(face.asset, {...face.config, ...config}, partPath + '.config');
      pose.flipX = pose.flipX !== (face.mirrored !== artwork.mirrored);
    }
    if (rig) {
      if (pose.visible && pose.opacity > 0) parts.push({selection, pose,
        anchor: anchor ?? (expression ? 'head' : undefined), ...(expression && {expression})});
      return;
    }
    if (anchor !== undefined && !Object.hasOwn(artwork.anchors, anchor)) return;
    const [x, y] = anchor !== undefined ? artwork.anchors[anchor] :
      expression ? artwork.anchors.expression ?? [0, -(artwork.asset.renderHeight + pose.scale * asset.renderHeight) / 2] :
        [0, 0];
    if (pose.visible && pose.opacity > 0) parts.push({selection, pose: {...pose, x: x + pose.x, y: y + pose.y}});
  };
  const nativeExpression = rig && roundedExpressions.includes(config.expression) &&
    (rendererName === 'rounded' || !registry.get(config.expression)) ? config.expression : undefined;
  if (!nativeExpression && config.expression !== undefined && config.expression !== null) {
    addPart(typeof config.expression === 'string' ? {asset: config.expression, scale: 0.45} : config.expression,
      path + '.expression', true);
  }
  for (const [index, attachment] of attachments.entries()) addPart(attachment, `${path}.attachments[${index}]`);
  state.attachments = attachments;
  for (const {selection, pose} of parts) {
    Object.freeze(selection.config);
    Object.freeze(selection);
    Object.freeze(pose);
  }
  const blinkPhase = rig ? Array.from(config.id).reduce((phase, char) => (phase * 31 + char.charCodeAt(0)) % 353, 0) / 100 : 0;
  return {state: copyActorData(state), view: {selection: body, mirrored: artwork.mirrored},
    available, parts, assetIds, rig, renderer, nativeExpression, blinkPhase};
}

function applyActorTransform(ctx, {x = 0, y = 0, rotation = 0, scale = 1, flipX = false, flipY = false,
  opacity = 1, visual}, mirrored = false) {
  ctx.translate(x + (visual?.x ?? 0), y + (visual?.y ?? 0));
  ctx.rotate(rotation);
  ctx.scale((flipX !== mirrored ? -scale : scale) * (visual?.scaleX ?? 1),
    (flipY ? -scale : scale) * (visual?.scaleY ?? 1));
  ctx.globalAlpha *= opacity;
}

function actorIsVisible(state, placement) {
  return state.visible && state.opacity > 0 && placement?.visible !== false && placement?.opacity !== 0;
}

export function rotateActorPoint([x, y], angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [cos * x - sin * y, sin * x + cos * y];
}

export function createActorEngine(configs = [], {registry, drawAsset, characterRenderers = {}} = {}) {
  if (typeof registry?.get !== 'function') actorError('registry', 'expected an asset registry');
  function compileList(list) {
    if (!Array.isArray(list)) actorError('actors', 'expected an array');
    const result = new Map();
    for (const [i, config] of list.entries()) {
      const actor = compileActor(registry, config, `actors[${i}]`, characterRenderers);
      if (result.has(actor.state.id)) actorError(`actors[${i}].id`, 'duplicate actor ID');
      result.set(actor.state.id, actor);
    }
    return result;
  }
  const initial = compileList(configs);
  let actors = new Map(initial);
  function requireActor(id) {
    const actor = actors.get(id);
    if (!actor) actorError('actor', 'unknown actor ' + id);
    return actor;
  }
  function createActor(config) {
    const actor = compileActor(registry, config, 'actor', characterRenderers);
    if (actors.has(actor.state.id)) actorError('actor.id', 'duplicate actor ID');
    actors.set(actor.state.id, actor);
    return copyActorData(actor.state);
  }
  function updateActor(id, patch) {
    const {state} = requireActor(id);
    actorObject(patch, 'actor update', actorFields);
    const actor = compileActor(registry, {...state, ...patch}, 'actor ' + id, characterRenderers);
    actors.set(id, actor);
    return copyActorData(actor.state);
  }
  function attachObject(id, attachment) {
    return updateActor(id, {attachments: [...requireActor(id).state.attachments, attachment]});
  }
  function detachObject(id, attachmentId) {
    const {attachments} = requireActor(id).state;
    const remaining = attachments.filter(attachment => attachment.id !== attachmentId);
    if (remaining.length === attachments.length) return false;
    updateActor(id, {attachments: remaining});
    return true;
  }
  function renderVariant(actor, {view = actor.state.view, pose = actor.state.pose,
    expression = actor.state.expression, gesture = actor.state.appearance.gesture} = {}) {
    const base = actor.state;
    if (view === base.view && pose === base.pose && expression === base.expression &&
      gesture === base.appearance.gesture) return actor;
    actor.variants ??= new Map();
    const key = JSON.stringify({view, pose, expression, gesture});
    if (!actor.variants.has(key)) {
      const appearance = gesture === undefined ? base.appearance : {...base.appearance, gesture};
      actor.variants.set(key, compileActor(registry, {...base, appearance, view, pose, expression},
        'actor ' + base.id, characterRenderers));
    }
    return actor.variants.get(key);
  }
  function evaluateRig(actor, overrides, time = 0) {
    const {state, parts, rig} = actor;
    if (!rig) return;
    const independentPose = overrides?.rigBody?.motionPose;
    let skeleton;
    if (independentPose) {
      actor.independentReference ??= rig.evaluate({}, state.view);
      skeleton = projectIndependentMotion(actor.independentReference, independentPose);
    } else {
      const base = sampleCharacterPose(overrides?.pose ?? state.pose ?? 'standing');
      const gesture = state.appearance.gesture;
      const restArms = gesture === 'wave' || gesture === 'stop'
        ? sampleCharacterPose(gesture === 'wave' ? 'waving' : 'pointing') : undefined;
      const pose = composeCharacterPose(base, overrides?.rigBody, overrides?.rigArms ?? restArms, overrides?.rigHead);
      if (overrides?.elevation > 0) {
        pose.grounded = false;
        pose.normalizeGround = true;
      }
      for (const [id, axes] of Object.entries(state.rig.joints ?? {})) {
        pose.joints[id] = {...pose.joints[id], ...axes};
      }
      skeleton = rig.evaluate(pose, state.view);
    }
    const attachments = parts.flatMap(part => {
      if (!part.anchor) return [{...part, depth: 0}];
      const anchor = skeleton.anchors[part.anchor];
      if (!anchor.visible) return [];
      const {x, y, rotation} = part.pose;
      const {axisX, axisY} = anchor;
      const project = key => anchor[key] + axisX[key] * x + axisY[key] * y;
      return [{...part, depth: project('depth') + .01, pose: {...part.pose,
        x: project('x'), y: project('y'), rotation: rotation + anchor.angle}}];
    });
    return {skeleton, appearance: {...state.appearance}, proportions: skeleton.proportions,
      view: skeleton.view, attachments, time, expression: actor.nativeExpression, blinkPhase: actor.blinkPhase};
  }
  function renderActor(ctx, id, placement, overrides, evaluatedRig) {
    const variant = renderVariant(requireActor(id), overrides);
    const {state, parts, view, rig, renderer} = variant;
    const transform = overrides ? {...state, ...overrides} : state;
    if (!actorIsVisible(transform, placement)) return;
    if ((!rig || parts.length) && typeof drawAsset !== 'function') actorError('drawAsset', 'expected an asset drawing function');
    ctx.save();
    try {
      if (placement) applyActorTransform(ctx, placement);
      applyActorTransform(ctx, transform, view.mirrored);
      if (rig) renderer(ctx, evaluatedRig ?? evaluateRig(variant, overrides), drawAsset);
      else for (const {selection, pose} of parts) drawAsset(ctx, selection, pose);
    } finally {
      ctx.restore();
    }
  }
  return {
    createActor,
    getActor: id => actors.has(id) ? copyActorData(actors.get(id).state) : undefined,
    getWorldPosition(id, placement, overrides) {
      const actor = actors.get(id);
      if (!actor || !placement) return;
      const state = {...actor.state, ...overrides};
      if (!actorIsVisible(state, placement)) return;
      const scale = placement.scale ?? 1;
      const [x, y] = rotateActorPoint([state.x * scale, state.y * scale], placement.rotation ?? 0);
      return [placement.x + x, placement.y + y];
    },
    updateActor,
    removeActor: id => actors.delete(id),
    snapshot: () => Array.from(actors.values(), actor => copyActorData(actor.state)),
    reset: list => { actors = list === undefined ? new Map(initial) : compileList(list); },
    setView: (id, view) => updateActor(id, {view}),
    getView: id => requireActor(id).state.view,
    getAvailableViews: id => {
      const {available} = requireActor(id);
      return actorViews.filter(view => available.has(view));
    },
    resolveViewAsset: (id, view = requireActor(id).state.view) => {
      const actor = requireActor(id);
      if (view === actor.state.view) return copyActorData(actor.view);
      if (!actor.available.has(view)) return undefined;
      return copyActorData(compileActor(registry, {...actor.state, view}, 'actor ' + id, characterRenderers).view);
    },
    setFacingDirection: (id, facingDirection) => updateActor(id, {facingDirection}),
    flipActor: (id, axis = 'x') => {
      if (!['x', 'y'].includes(axis)) actorError('flip axis', 'expected x or y');
      const key = axis === 'x' ? 'flipX' : 'flipY';
      return updateActor(id, {[key]: !requireActor(id).state[key]});
    },
    attachObject,
    detachObject,
    getAssetIds: () => [...new Set(Array.from(actors.values(), actor => [...actor.assetIds]).flat())],
    getMotionProfile: id => {
      const {available, state, rig} = requireActor(id);
      return {
        views: [...available.keys()],
        poses: [...new Set([...available.values()].flatMap(art => art.poses))],
        gestures: rig ? [...characterGestureNames] :
          [...new Set([...available.values()].flatMap(art => art.asset.properties?.gesture?.values ?? []))],
        category: rig ? 'characters' : registry.get(state.asset).category,
        topOrientation: available.get('top')?.asset?.orientation,
        ...(rig && {rig: rig.proportions, evaluatePose: rig.evaluate,
          supportsIndependentPose: ['stick', 'rounded', 'diagnostic'].includes(state.rig.renderer ?? defaultCharacterRenderer) &&
            !Object.keys(state.rig.joints ?? {}).length && !Object.keys(state.rig.limits ?? {}).length})
      };
    },
    evaluateRig: (id, overrides, time) => evaluateRig(renderVariant(requireActor(id), overrides), overrides, time),
    getArtwork(id, overrides) {
      const {view, state, available} = renderVariant(requireActor(id), overrides);
      return {...copyActorData(view), anchors: copyActorData(available.get(state.view).anchors ?? {})};
    },
    getRenderAssets: (id, overrides) => {
      const {assetIds, parts} = renderVariant(requireActor(id), overrides);
      return {ids: [...assetIds], selections: parts.map(({selection}) => copyActorData(selection))};
    },
    getAssetSelections: () => {
      const selections = new Map();
      for (const {parts} of actors.values()) {
        for (const {selection} of parts) selections.set(JSON.stringify(selection), selection);
      }
      return Array.from(selections.values(), copyActorData);
    },
    renderActor,
    render: ctx => { for (const id of actors.keys()) renderActor(ctx, id); }
  };
}
