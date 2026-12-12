import {svgProperties} from '../../assets/svg/components.js';
import {drawCaptionBox, drawCaptions} from '../shared/typography.js';
import {createActorEngine} from './actor-engine.js';
import {cameraActionTypes, createCameraEngine, usesCamera} from './camera-engine.js';
import {createMotionEngine} from './motion-engine.js';
import {createSceneEngine} from './scene-engine.js';
import {createTimelineClock, createTimelineEngine} from './timeline-engine.js';
import {interactionActionTypes, usesInteractions} from '../interactions/interaction-registry.js';
import {createInteractionEngine} from '../extensions/interaction-engine.js';

const animationDefaultVoice = {lang: 'en-IN', gender: 'male'};
const animationStoryFields = ['template', 'title', 'resolution', 'assets', 'actors', 'motions',
  'scenes', 'voice', 'narration', 'narrationAudio', 'subtitles', 'profile', 'timeline', 'camera', 'playback', 'interaction'];
const animationEvents = ['loading-started', 'loading-progress', 'ready', 'play', 'pause', 'resume',
  'stop', 'seek', 'frame-rendered', 'scene-changed', 'action-start', 'action-complete',
  'animation-complete', 'error', 'destroyed'];

function animationError(path, message) {
  throw new Error(path + ': ' + message);
}

function animationNumber(value, path, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) animationError(path, 'invalid number');
  return value;
}

function animationObject(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) animationError(path, 'expected an object');
  for (const key of Object.keys(value)) {
    if (fields && !fields.includes(key)) animationError(path === 'story' ? key : path + '.' + key,
      path === 'story' ? 'unknown scene story field' : 'unknown field');
  }
}

const animationText = value => typeof value === 'string' && value.trim() && value.length <= 250;
const animationCopy = value => typeof structuredClone === 'function' ? structuredClone(value) :
  JSON.parse(JSON.stringify(value));
const animationCanvas = () => typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) :
  document.createElement('canvas');

export function animationFrameTime(index, frameRate = 30) {
  if (!Number.isSafeInteger(index) || index < 0) animationError('frameIndex', 'expected a nonnegative safe integer');
  animationNumber(frameRate, 'frameRate', Number.MIN_VALUE);
  return animationNumber(index / frameRate, 'frame time');
}

function animationCues(story, duration, timeline) {
  for (const [field, type] of [['narration', 'narration'], ['subtitles', 'subtitle']]) {
    if (story[field] === undefined) continue;
    if (timeline?.hasActions(type)) animationError(field, 'choose either top-level cues or timeline actions');
    if (!Array.isArray(story[field])) animationError(field, 'expected an array');
    let previousEnd = 0;
    for (const [index, cue] of story[field].entries()) {
      if (!Array.isArray(cue) || cue.length !== 3 || !Number.isFinite(cue[0]) || !Number.isFinite(cue[1]) ||
        cue[0] < previousEnd || cue[1] <= cue[0] || cue[1] > duration || !animationText(cue[2])) {
        animationError(field + '[' + index + ']', 'expected [start, end, text] in order within the duration');
      }
      previousEnd = cue[1];
    }
  }
}

function animationRequirements(story, scenes, actors, movement) {
  const aliases = new Set(), cast = new Set();
  for (const scene of scenes) for (const layer of scene.layers) for (const element of layer.elements) {
    if (element.visible === false || element.opacity === 0) continue;
    if (element.actor !== undefined) cast.add(element.actor);
    else aliases.add(element.asset);
  }
  const slots = Object.fromEntries([...aliases].map(alias => [alias, story.assets[alias]]));
  const knownIds = new Set(Object.values(story.assets ?? {}).map(selection =>
    typeof selection === 'string' ? selection : selection.id));
  for (const id of actors?.getAssetIds() ?? []) knownIds.add(id);
  for (const id of movement?.getAssetRequirements().ids ?? []) knownIds.add(id);
  for (const actor of cast) {
    for (const selection of actors.getRenderAssets(actor).selections) slots[JSON.stringify(selection)] = selection;
  }
  for (const selection of movement?.getAssetRequirements(cast).selections ?? []) {
    slots[JSON.stringify(selection)] = selection;
  }
  return {slots, ids: [...knownIds]};
}

function animationOverlays(ctx, overlays, width, height) {
  for (const {params, type, progress, direction} of overlays) {
    ctx.save();
    try {
      if (type === 'effect') {
        const phase = direction === 'reverse' ? 1 - progress : progress;
        ctx.globalAlpha *= (params.opacity ?? .25) * (1 - phase);
        ctx.fillStyle = params.color;
        ctx.fillRect(...(params.rect ?? [0, 0, width, height]));
      } else {
        const size = params.size ?? 48;
        const maxWidth = params.maxWidth ?? width * .9;
        ctx.font = '800 ' + size + 'px system-ui,sans-serif';
        if (params.background) {
          const boxWidth = Math.min(maxWidth, ctx.measureText(params.text).width) + size;
          drawCaptionBox(ctx, params.x - boxWidth / 2, params.y - size * .8,
            boxWidth, size * 1.6, size * .2, params.background);
        }
        ctx.fillStyle = params.color ?? '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(params.text, params.x, params.y, maxWidth);
      }
    } finally {
      ctx.restore();
    }
  }
}

// Node export uses this same compilation path without a canvas or decoded artwork.
export function compileAnimationStory(story, {
  registry = new Map(), profiles = {}, characterRenderers, drawAsset, createCanvas = animationCanvas, now, onAdvance
} = {}) {
  animationObject(story, 'story', animationStoryFields);
  if (story.narrationAudio !== undefined &&
      (typeof story.narrationAudio !== 'string' || !/^[a-z0-9][a-z0-9-]*\.wav$/.test(story.narrationAudio))) {
    animationError('narrationAudio', 'expected a local .wav filename from assets/audio');
  }
  story = animationCopy(story);
  if (story.template !== 'scene-engine') animationError('template', 'expected scene-engine');
  if (!animationText(story.title)) throw Error('Invalid title');
  if (story.profile !== undefined && (typeof story.profile !== 'string' || !Object.hasOwn(profiles, story.profile))) {
    animationError('profile', 'unknown scene rendering profile');
  }
  if (story.timeline !== undefined && story.motions !== undefined) {
    animationError('timeline', 'schedule motion actions inside timeline.actions');
  }
  if (story.timeline !== undefined && story.profile !== undefined) {
    animationError('timeline', 'rendering profiles are not supported');
  }
  if (typeof usesCamera !== 'function' && (story.camera !== undefined ||
    Array.isArray(story.scenes) && story.scenes.some(scene => scene?.camera !== undefined))) {
    animationError('camera', 'this export does not include the Camera Engine');
  }
  const hasCamera = typeof usesCamera === 'function' && usesCamera(story);
  const hasInteractions = typeof usesInteractions === 'function' && usesInteractions(story);
  if (hasCamera && story.profile !== undefined) animationError('camera', 'rendering profiles supply their own projection');
  if (hasInteractions && story.profile !== undefined) animationError('interaction', 'rendering profiles supply their own choreography');
  const voice = story.voice === undefined ? animationDefaultVoice : story.voice;
  if (!['en-IN', 'en-US', 'en-GB', 'te-IN'].includes(voice?.lang) || !['male', 'female'].includes(voice?.gender)) {
    throw Error('Invalid voice');
  }
  if (voice.name !== undefined && (typeof voice.name !== 'string' || !voice.name.trim() || voice.name.length > 150)) {
    animationError('voice.name', 'expected a local browser voice name');
  }
  if (voice.rate !== undefined) animationNumber(voice.rate, 'voice.rate', .25, 3);
  const playback = story.playback === undefined ? {} : story.playback;
  animationObject(playback, 'playback', ['frameRate', 'volume', 'muted']);
  const frameRate = animationNumber(playback.frameRate === undefined ? 30 : playback.frameRate, 'playback.frameRate', Number.MIN_VALUE);
  const volume = animationNumber(playback.volume === undefined ? 1 : playback.volume, 'playback.volume', 0, 1);
  const muted = playback.muted === undefined ? false : playback.muted;
  if (typeof muted !== 'boolean') animationError('playback.muted', 'expected a boolean');
  if (story.actors !== undefined && !Array.isArray(story.actors)) animationError('actors', 'expected an array');
  const rigActors = (story.actors ?? []).filter(actor => actor?.rig !== undefined).map(actor => actor.id);
  if (story.profile !== undefined && rigActors.length) animationError('profile', 'this profile requires sprite actors');
  const assets = story.assets === undefined ? {} : story.assets;
  animationObject(assets, 'assets');
  for (const [alias, choice] of Object.entries(assets)) {
    const path = 'assets.' + alias;
    const selection = typeof choice === 'string' ? {id: choice} : choice;
    animationObject(selection, path, ['id', 'config']);
    const {id, config} = selection;
    const asset = registry.get(id);
    if (!asset) animationError(path, 'Unknown asset: ' + id);
    if (asset.format === 'svg') {
      try { svgProperties(asset, config); } catch (error) { animationError(path, error.message); }
    } else if (config !== undefined) animationError(path, 'PNG configuration is unsupported: ' + id);
  }

  const assetRenderer = (ctx, alias, pose) => drawAsset?.(ctx, alias, pose);
  if (story.actors?.length && typeof createActorEngine !== 'function') animationError('actors', 'this export does not include the Actor Engine');
  if (story.timeline !== undefined && typeof createTimelineEngine !== 'function') {
    animationError('timeline', 'this export does not include Timeline scheduling');
  }
  if (story.motions?.length && typeof createMotionEngine !== 'function') {
    animationError('motions', 'this export does not include the Motion Engine');
  }
  const actors = story.actors?.length ? createActorEngine(story.actors, {
    registry, characterRenderers, drawAsset: (ctx, selection, pose) => assetRenderer(ctx, JSON.stringify(selection), pose)
  }) : undefined;
  const timeline = story.timeline === undefined ? undefined : createTimelineEngine(story.timeline, {
    actors, story, onAdvance, now, actionTypes: {
      ...(hasCamera && cameraActionTypes(actors)), ...(hasInteractions && interactionActionTypes())
    },
    validateScenes: false
  });
  const scenes = timeline ? timeline.scenes : story.scenes;
  let camera, profile, interaction;
  const scene = createSceneEngine({...story, scenes}, {
    createCanvas,
    drawAsset: (ctx, alias, pose) => (profile?.drawAsset ?? assetRenderer)(ctx, alias, pose),
    drawActor: actors && ((ctx, id, pose, frame, sceneId) => {
      if (profile) return profile.drawActor(ctx, id, pose);
      const sample = frame.scene.sceneId === sceneId ? frame : (frame.outgoingInteraction ?? frame);
      const patch = sample.actors.get(id);
      const rig = sample.rigs?.get(id) ?? (sample === frame ? undefined : actors.evaluateRig(id, patch, frame.time));
      actors.renderActor(ctx, id, pose, patch, rig);
    }),
    orderElements: hasInteractions ? (layout, frame) => interaction.orderElements(layout,
      (layout.id === frame.scene.sceneId ? frame.interaction : frame.outgoingInteraction) ?? frame.interaction) : undefined,
    beforeLayers: story.profile === undefined ? undefined : (ctx, time, sceneId) => profile?.drawGround(ctx, time, sceneId),
    afterLayers: (timeline || hasInteractions) && ((ctx, time, sceneId, frame) => {
      animationOverlays(ctx, frame.worldOverlays, scene.width, scene.height);
      if (interaction?.drawAnchors) interaction.drawAnchors(ctx,
        (sceneId === frame.scene.sceneId ? frame.interaction : frame.outgoingInteraction) ?? frame.interaction);
    }),
    cameraTransform: hasCamera ? (ctx, time, sceneId, frame) => {
      camera.applyTransform(ctx, frame.scene.sceneId === sceneId ? frame.camera : frame.outgoingCamera);
    } : undefined
  });
  const {duration, width, height} = scene;
  if (timeline && timeline.duration !== duration) animationError('timeline.duration', 'must match the last scene end');
  animationCues(story, duration, timeline);

  const motion = story.motions !== undefined && (!Array.isArray(story.motions) || story.motions.length)
    ? createMotionEngine(story.motions, {duration, actors}) : undefined;
  if (story.profile !== undefined) profile = profiles[story.profile](story, actors, assetRenderer);
  const sampleActors = timeline?.evaluateActors ?? motion?.evaluate;
  if (hasInteractions) interaction = createInteractionEngine(story.interaction, {
    actors, registry, scenes, schedule: timeline?.getSchedule(), sampleActors
  });
  if (hasCamera) camera = createCameraEngine(story.camera, {
    resolution: story.resolution, scenes, schedule: timeline?.getSchedule(), actors,
    sampleActors: interaction ? (time, sceneId) => interaction.evaluate(time, {sceneId}).actors : sampleActors
  });

  const requirements = animationRequirements(story, scenes, actors, timeline ?? motion);
  for (const selection of interaction?.getAssetRequirements() ?? []) {
    requirements.slots[JSON.stringify(selection)] = selection;
    if (!requirements.ids.includes(selection.id)) requirements.ids.push(selection.id);
  }
  const clock = timeline?.clock ?? createTimelineClock(duration, {now, onAdvance});
  const defaultNarration = story.narration ?? [];
  const defaultCaptions = Object.freeze((story.subtitles ?? defaultNarration).map(cue => Object.freeze([...cue])));
  const timelineCaptions = timeline?.hasActions('subtitle') ||
    (story.subtitles === undefined && timeline?.hasActions('narration'));
  const captionScale = Math.min(width, height) / 540;
  const empty = Object.freeze([]);

  function evaluate(time = clock.time) {
    time = animationNumber(time, 'time', -Infinity);
    if (profile?.frameRate) time = Math.floor(time * profile.frameRate + 1e-8) / profile.frameRate;
    const frame = scene.getFrame(time);
    time = frame.time;
    const schedule = timeline?.evaluate(time);
    const authoredActors = schedule?.actors ?? motion?.evaluate(time) ?? new Map();
    const previousId = scenes[frame.previousSceneIndex]?.id;
    const interactions = interaction?.evaluate(time, {sceneId: frame.sceneId, actorStates: authoredActors});
    const outgoing = previousId && interaction?.evaluate(time, {sceneId: previousId, actorStates: authoredActors});
    const actorStates = interactions?.actors ?? authoredActors;
    const worldOverlays = [], screenOverlays = [];
    for (const overlay of schedule?.overlays ?? empty) {
      (overlay.params.space === 'world' ? worldOverlays : screenOverlays).push(overlay);
    }
    const cue = schedule?.subtitle ?? (!timeline?.hasActions('subtitle') ? schedule?.narration : undefined);
    return {
      time, scene: frame, actors: actorStates,
      ...(rigActors.length && {rigs: new Map(rigActors.map(id =>
        [id, interactions?.rigs.get(id) ?? actors.evaluateRig(id, actorStates.get(id), time)]))}),
      ...(interactions && {interaction: interactions, outgoingInteraction: outgoing}),
      camera: camera?.evaluate(time, {sceneId: frame.sceneId, actorStates}),
      outgoingCamera: camera && frame.previousSceneIndex !== null ? camera.evaluate(time, {
        sceneId: previousId, actorStates: outgoing?.actors ?? actorStates
      }) : undefined,
      worldOverlays, screenOverlays, extensions: schedule?.extensions ?? empty,
      captions: timelineCaptions ? (cue ? [[cue.start, cue.end, cue.params.text]] : empty) : defaultCaptions,
      narration: schedule?.narration, music: schedule?.music
    };
  }

  function render(ctx, frame, outputWidth = width, outputHeight = height) {
    profile?.prepare(frame.time, frame.actors);
    const scaleX = outputWidth / width, scaleY = outputHeight / height;
    scene.render(ctx, frame.time, {frame: frame.scene, state: frame, scaleX, scaleY});
    ctx.save();
    try {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      profile?.drawOverlay(ctx);
      animationOverlays(ctx, frame.screenOverlays, width, height);
      ctx.scale(captionScale, captionScale);
      drawCaptions(ctx, frame.time, frame.captions, width / captionScale, height / captionScale);
    } finally {
      ctx.restore();
    }
  }

  return {actors, motion, timeline, camera, interaction, scene, clock, requirements, voice, frameRate, muted, volume,
    defaultNarration, evaluate, render};
}

export function createAnimationEngine(initialStory, options = {}) {
  const {context, createCanvas = animationCanvas, audio = {}, loadAssets,
    requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
    cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis)} = options;
  const listeners = new Map();
  let status = 'idle', story = initialStory, compiled, artwork, abort, pending, scheduled, version = 0;
  let audioStarted = false, muted = false, volume = 1, spokenCue, previousScene, failure;
  let lastAdvance, completions = 0, detachActions = [], advancing = false;
  const readyStates = ['ready', 'playing', 'paused', 'stopped', 'completed'];

  function getState() {
    const clock = compiled?.clock;
    return {status, ready: readyStates.includes(status), time: clock?.time ?? 0, duration: compiled?.scene.duration ?? 0,
      speed: clock?.speed ?? 1, loop: clock?.looping ?? false, muted, volume, error: failure};
  }

  function emit(type, detail = {}) {
    const event = {type, ...detail};
    for (const listener of [...listeners.get(type) ?? []]) {
      if (status === 'destroyed' && type !== 'destroyed') break;
      try { listener(event); } catch (error) { options.onSubscriberError?.(error); }
    }
  }

  function subscribe(type, listener) {
    if (status === 'destroyed') animationError('animation', 'destroyed');
    if (!animationEvents.includes(type) || typeof listener !== 'function') animationError('subscription', 'invalid event or listener');
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(listener);
    return () => unsubscribe(type, listener);
  }

  function unsubscribe(type, listener) {
    return listeners.get(type)?.delete(listener) ?? false;
  }

  function requireReady() {
    if (!readyStates.includes(status)) animationError('animation', 'expected ready animation, current state is ' + status);
    return compiled;
  }

  function cancelLoop() {
    if (scheduled) cancelFrame?.(scheduled.id);
    scheduled = undefined;
  }

  function cancelSpeech() {
    spokenCue = undefined;
    audio.cancelSpeech?.();
  }

  function stopAudio() {
    if (!audioStarted) return;
    audioStarted = false;
    spokenCue = undefined;
    audio.stop?.();
  }

  function release() {
    version++;
    cancelLoop();
    abort?.abort();
    abort = undefined;
    compiled?.clock.stop();
    for (const detach of detachActions) detach();
    detachActions = [];
    stopAudio();
    artwork?.dispose?.();
    artwork = undefined;
    compiled = undefined;
    previousScene = undefined;
    lastAdvance = undefined;
  }

  function fail(error) {
    release();
    status = 'error';
    failure = error;
    emit('error', {error});
  }

  function notifyFrame(frame) {
    const token = version;
    if (frame.scene.sceneId !== previousScene) {
      const previous = previousScene;
      previousScene = frame.scene.sceneId;
      emit('scene-changed', {sceneId: previousScene, previousSceneId: previous, time: frame.time});
    }
    if (sameLoad(token)) emit('frame-rendered', {frame, state: getState()});
  }

  function sameLoad(token) { return token === version && status !== 'destroyed'; }

  function loadStory(next) {
    if (status === 'destroyed') animationError('animation', 'destroyed');
    release();
    const token = version;
    story = next;
    failure = undefined;
    status = 'validating';
    function finish(loaded) {
      if (!sameLoad(token)) {
        loaded?.dispose?.();
        return getState();
      }
      artwork = loaded;
      abort = undefined;
      if (Object.keys(compiled.requirements.slots).length && !artwork?.drawAsset && !options.drawAsset) {
        animationError('assets', 'provide an asset loader or renderer');
      }
      const frame = compiled.evaluate(0);
      if (context) compiled.render(context, frame);
      status = 'ready';
      emit('ready', {state: getState()});
      if (sameLoad(token)) notifyFrame(frame);
      return getState();
    }
    function rejected(error) {
      if (!sameLoad(token)) return getState();
      fail(error);
      throw error;
    }
    try {
      compiled = compileAnimationStory(story, {...options, now: options.now, createCanvas,
        drawAsset: (ctx, slot, pose) => (artwork?.drawAsset ?? options.drawAsset)?.(ctx, slot, pose),
        onAdvance(from, to, includeStart, finished, events = []) {
          lastAdvance = {from, to, includeStart, finished, events};
          if (finished) completions++;
        }
      });
      const {timeline, requirements, voice} = compiled;
      volume = compiled.volume;
      muted = compiled.muted;
      if (timeline) for (const type of ['action-start', 'action-complete']) {
        detachActions.push(timeline.on(type, detail => emit(type, detail)));
      }
      const total = Object.keys(requirements.slots).length;
      status = 'loading';
      emit('loading-started', {loaded: 0, total});
      if (!sameLoad(token)) return Promise.resolve(getState());
      audio.initialize?.({voice, enabled: Boolean(timeline?.hasActions('music') || timeline?.hasActions('sound'))});
      audio.setVolume?.(muted ? 0 : volume);
      if (total && loadAssets) {
        abort = typeof AbortController === 'function' ? new AbortController() : undefined;
        const result = loadAssets(animationCopy(requirements), {
          signal: abort?.signal,
          onProgress: detail => { if (sameLoad(token)) emit('loading-progress', detail); }
        });
        pending = Promise.resolve(result).then(finish).catch(rejected);
      } else pending = Promise.resolve(finish());
    } catch (error) {
      pending = Promise.reject(error).catch(rejected);
    }
    return pending;
  }

  function initialize() {
    if (status === 'destroyed') animationError('animation', 'destroyed');
    return status === 'idle' ? loadStory(story) : pending ?? Promise.resolve(getState());
  }

  function draw(time = compiled.clock.time, target = context, width, height) {
    const frame = compiled.evaluate(time);
    if (target) compiled.render(target, frame, width, height);
    return frame;
  }

  function synchronize(segment, frame) {
    if (!segment || !audioStarted) return;
    const {from, to, includeStart, finished, events} = segment;
    if (includeStart || finished) cancelSpeech();
    if (finished) {
      audio.music?.(undefined, to);
      return;
    }
    const {timeline, defaultNarration, clock} = compiled;
    // A profiled scene may quantize its pictures. Audio keeps the clock timestamp.
    const cues = frame.time === to ? frame : timeline?.getAudioCues(to);
    const narration = cues?.narration;
    if (timeline?.hasActions('narration')) {
      if (spokenCue && spokenCue !== narration?.instance) cancelSpeech();
      if (!muted && volume > 0 && narration && to < narration.start + .45 && events.some(event =>
        event.type === 'action-start' && event.action.instance === narration.instance)) {
        audio.speak?.(narration.params.text, clock.speed);
        spokenCue = narration.instance;
      }
    } else {
      for (const [start, end, text] of defaultNarration) {
        if (from < end && to >= end) cancelSpeech();
        if (!muted && volume > 0 && (from < start || includeStart && from === start) &&
          to >= start && to < Math.min(end, start + .45)) audio.speak?.(text, clock.speed);
      }
    }
    if (!muted && volume > 0) for (const {type, action} of events) {
      if (type === 'action-start' && action.type === 'sound' &&
        to < Math.min(action.end, action.start + .18)) audio.sound?.(action.params.effect);
    }
    audio.music?.(cues?.music, to);
  }

  function tick(stamp) {
    if (status !== 'playing' || advancing) return getState();
    const token = version;
    const {clock, scene} = compiled;
    lastAdvance = undefined;
    completions = 0;
    advancing = true;
    try {
      clock.tick(stamp);
      if (!sameLoad(token) || status !== 'playing') return getState();
      const frame = draw();
      synchronize(lastAdvance, frame);
      if (!clock.playing) {
        status = 'completed';
        stopAudio();
        cancelLoop();
      }
      notifyFrame(frame);
      for (let i = 0; i < completions && sameLoad(token); i++) {
        emit('animation-complete', {time: scene.duration, loop: clock.looping});
      }
    } catch (error) {
      if (sameLoad(token)) fail(error);
    } finally {
      advancing = false;
    }
    return getState();
  }

  function queueFrame() {
    if (!requestFrame || status !== 'playing' || scheduled) return;
    const token = version;
    const request = {};
    scheduled = request;
    request.id = requestFrame(stamp => {
      if (!sameLoad(token) || scheduled !== request) return;
      scheduled = undefined;
      tick(stamp / 1000);
      queueFrame();
    });
  }

  function play() {
    const {clock} = requireReady();
    if (status === 'playing') return getState();
    const resume = status === 'paused';
    const wasEnd = clock.time === compiled.scene.duration;
    clock.play();
    status = 'playing';
    audioStarted = true;
    audio.play?.();
    if (wasEnd) notifyFrame(draw());
    emit(resume && !wasEnd ? 'resume' : 'play', {state: getState()});
    queueFrame();
    return getState();
  }

  function pause() {
    const {clock} = requireReady();
    if (status !== 'playing') return getState();
    clock.pause();
    cancelLoop();
    audio.pause?.();
    status = 'paused';
    emit('pause', {state: getState()});
    return getState();
  }

  function stop() {
    const {clock} = requireReady();
    if (status === 'stopped') return getState();
    clock.stop();
    cancelLoop();
    stopAudio();
    status = 'stopped';
    const token = version;
    const frame = draw();
    emit('stop', {state: getState()});
    if (sameLoad(token)) notifyFrame(frame);
    return getState();
  }

  function seek(time) {
    const {clock} = requireReady();
    const wasPlaying = status === 'playing';
    clock.seek(time);
    stopAudio();
    if (wasPlaying && clock.playing) {
      audioStarted = true;
      audio.play?.();
    } else if (wasPlaying || clock.time === compiled.scene.duration || status === 'completed' || status === 'stopped') {
      status = 'paused';
      cancelLoop();
    }
    const token = version;
    const frame = draw();
    emit('seek', {time: clock.time, state: getState()});
    if (sameLoad(token)) notifyFrame(frame);
    return getState();
  }

  function setVolume(level) {
    requireReady();
    volume = animationNumber(level, 'volume', 0, 1);
    if (!volume && audioStarted) cancelSpeech();
    audio.setVolume?.(muted ? 0 : volume);
    return volume;
  }

  function setMuted(value) {
    requireReady();
    if (muted === value) return muted;
    muted = value;
    if (muted && audioStarted) cancelSpeech();
    audio.setVolume?.(muted ? 0 : volume);
    return muted;
  }

  function frameTime(index, frameRate = requireReady().frameRate) {
    return animationFrameTime(index, frameRate);
  }

  function captureFrame({time, frameIndex, frameRate, width, height, canvas} = {}) {
    const {scene} = requireReady();
    if (time !== undefined && frameIndex !== undefined) animationError('capture', 'choose time or frameIndex');
    const sampleTime = frameIndex === undefined ? time : frameTime(frameIndex, frameRate);
    width = width ?? (height === undefined ? scene.width : Math.round(height * scene.width / scene.height));
    height = height ?? Math.round(width * scene.height / scene.width);
    if (![width, height].every(size => Number.isSafeInteger(size) && size > 0)) {
      animationError('capture', 'expected positive integer output dimensions');
    }
    const output = canvas ?? createCanvas();
    if (context && (output === context.canvas || output?.getContext?.('2d') === context)) {
      animationError('capture', 'use a separate canvas for capture');
    }
    output.width = width;
    output.height = height;
    const target = output.getContext('2d');
    if (!target) animationError('capture', 'Canvas 2D context is unavailable');
    draw(sampleTime, target, width, height);
    return output;
  }

  function destroy() {
    if (status === 'destroyed') return;
    release();
    audio.destroy?.();
    story = undefined;
    pending = undefined;
    failure = undefined;
    status = 'destroyed';
    emit('destroyed');
    listeners.clear();
  }

  function restart() {
    stop();
    return play();
  }

  return {
    initialize, loadStory, validate(next = story) { compileAnimationStory(next, options); return next; },
    play, pause, resume: play, stop, restart, replay: restart, seek, tick,
    forward: (seconds = 1) => seek(requireReady().clock.time + animationNumber(seconds, 'seconds', 0)),
    backward: (seconds = 1) => seek(requireReady().clock.time - animationNumber(seconds, 'seconds', 0)),
    step(frames = 1, frameRate = requireReady().frameRate) {
      const {clock} = requireReady();
      if (clock.playing) pause();
      if (!Number.isSafeInteger(frames)) animationError('frames', 'expected an integer');
      return seek(frameTime(Math.max(0, Math.round(clock.time * frameRate) + frames), frameRate));
    },
    setPlaybackSpeed(rate) {
      const {clock} = requireReady();
      if (clock.speed === rate) return rate;
      clock.setSpeed(rate);
      if (audioStarted) cancelSpeech();
      return rate;
    },
    setLoop: value => requireReady().clock.setLoop(value),
    setVolume, mute: () => setMuted(true), unmute: () => setMuted(false),
    evaluate: time => requireReady().evaluate(time),
    renderFrame(time, {context: target = context, width, height} = {}) {
      requireReady();
      return draw(time, target, width, height);
    },
    captureFrame, frameTime, getState,
    getDuration: () => getState().duration,
    getCurrentTime: () => getState().time,
    getProgress: () => compiled ? compiled.clock.time / compiled.scene.duration : 0,
    subscribe, unsubscribe, destroy
  };
}
