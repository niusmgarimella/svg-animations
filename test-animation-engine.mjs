import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {animationFrameTime, compileAnimationStory, createAnimationEngine} from './engine/core/animation-engine.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generate, validate} from './generate.mjs';

const base = {
  template: 'scene-engine', title: 'Animation lifecycle', resolution: {width: 640, height: 360},
  scenes: [{id: 'start', start: 0, end: 2, background: {type: 'solid', color: '#142533'}, layers: []}]
};
const readStory = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function recordingCanvas() {
  const calls = [];
  const context = new Proxy({
    globalAlpha: 1,
    setTransform: (...args) => calls.push(['matrix', ...args]),
    transform: (...args) => calls.push(['camera', ...args]),
    fillText: (label, x, y) => calls.push(['text', label, x, y]),
    fillRect: (...args) => calls.push(['rect', ...args]),
    createLinearGradient: () => ({addColorStop() {}}),
    measureText: text => ({width: text.length * 8})
  }, {get: (target, key) => target[key] ?? (key === 'canvas' ? undefined : () => {})});
  return {getContext: () => context, calls};
}

function exercisePlayback(story, registry) {
  const canvas = recordingCanvas(), events = [], audioCalls = [];
  let now = 0, request, canceled = 0;
  const audio = Object.fromEntries(['initialize', 'play', 'pause', 'stop', 'speak', 'cancelSpeech', 'music',
    'sound', 'setVolume', 'destroy'].map(type => [type, (...args) => audioCalls.push([type, ...args])]));
  const engine = createAnimationEngine(story, {
    registry, audio, context: canvas.getContext('2d'), createCanvas: recordingCanvas,
    now: () => now, drawAsset() {},
    requestFrame(callback) {
      assert.equal(request, undefined, 'a duplicate playback frame was queued');
      request = callback;
      return 0;
    },
    cancelFrame() { request = undefined; canceled++; }
  });
  const at = seconds => {
    const callback = request;
    request = undefined;
    now = seconds;
    callback?.(seconds * 1000);
  };
  for (const event of ['loading-started', 'ready', 'play', 'resume', 'pause', 'stop', 'seek', 'frame-rendered',
    'scene-changed', 'action-start', 'action-complete', 'animation-complete', 'destroyed']) {
    const handler = payload => events.push(payload);
    engine.subscribe(event, handler);
    engine.subscribe(event, handler);
  }
  assert.equal(engine.getState().status, 'idle');
  assert.throws(() => engine.play(), /expected ready animation/);
  engine.initialize();
  assert.equal(engine.getState().status, 'ready');
  assert.deepEqual(events.slice(0, 4).map(event => event.type), ['loading-started', 'ready', 'scene-changed', 'frame-rendered']);
  assert.equal(audioCalls[0][0], 'initialize');
  assert.equal(audioCalls[1][1], .78);
  assert.equal(engine.getDuration(), 24);

  const stable = engine.evaluate(12);
  assert.equal(stable.scene.sceneId, 'race');
  assert.ok(stable.camera.zoom > 1);
  assert.ok(stable.actors.get('leela').elevation > 100);
  assert.equal(stable.captions[5][2], 'Leela clears the hurdle.');
  assert.equal(engine.evaluate(4.3).actors.get('leela').x, 535);
  assert.ok(engine.evaluate(6).actors.get('leela').elevation > 80);
  const captureCount = events.length, audioCount = audioCalls.length;
  const half = engine.captureFrame({frameIndex: 360, width: 720});
  assert.deepEqual([half.width, half.height], [720, 405]);
  assert.ok(half.calls.some(([kind, a]) => kind === 'matrix' && a === .5));
  assert.ok(half.calls.some(([kind]) => kind === 'camera'));
  assert.deepEqual(engine.captureFrame({time: 12, width: 720}).calls, half.calls);
  const portrait = engine.captureFrame({time: 19.25, width: 540, height: 960});
  assert.deepEqual([portrait.width, portrait.height], [540, 960]);
  assert.equal(engine.frameTime(360), 12);
  assert.equal(animationFrameTime(48, 24), 2);
  assert.throws(() => engine.captureFrame({time: 0, frameIndex: 0}), /choose time or frameIndex/);
  assert.equal(engine.getCurrentTime(), 0);
  assert.equal(events.length, captureCount);
  assert.equal(audioCalls.length, audioCount);

  engine.play();
  engine.play();
  at(1.4);
  assert.ok(audioCalls.some(([type, text]) => type === 'speak' && text === 'Leela walks to the start.'));
  assert.ok(audioCalls.some(([type, cue]) => type === 'music' && cue?.id === 'music'));
  assert.equal(events.filter(event => event.type === 'play').length, 1);
  engine.pause();
  assert.equal(engine.getState().status, 'paused');
  assert.equal(request, undefined);
  engine.setPlaybackSpeed(2);
  engine.resume();
  at(1.9);
  assert.equal(engine.getCurrentTime(), 2.4);
  const afterResume = audioCalls.filter(([type]) => type === 'speak').length;
  engine.seek(7.95);
  at(1.95);
  assert.ok(audioCalls.some(([type, effect]) => type === 'sound' && effect === 'ding'));
  assert.equal(audioCalls.filter(([type]) => type === 'speak').length, afterResume);
  assert.ok(events.some(event => event.type === 'action-start' && event.action.id === 'start-cue'));
  const starts = events.filter(event => event.type === 'action-start').length;
  engine.seek(12);
  assert.deepEqual(engine.evaluate(), stable);
  engine.backward(5);
  engine.forward(5);
  assert.deepEqual(engine.evaluate(), stable);
  assert.equal(events.filter(event => event.type === 'action-start').length, starts);
  engine.step(1);
  assert.equal(engine.getState().status, 'paused');
  assert.equal(engine.getCurrentTime(), 361 / 30);
  engine.mute();
  engine.setVolume(.4);
  assert.deepEqual(audioCalls.at(-1), ['setVolume', 0]);
  engine.unmute();
  assert.deepEqual(audioCalls.at(-1), ['setVolume', .4]);

  engine.restart();
  assert.equal(engine.getCurrentTime(), 0);
  assert.equal(engine.getState().status, 'playing');
  const boot = engine.getCurrentTime();
  engine.setLoop(true);
  at(now + (24.5 - boot) / 2);
  assert.equal(engine.getState().status, 'playing');
  assert.equal(engine.getCurrentTime(), .5);
  assert.equal(events.filter(event => event.type === 'animation-complete').length, 1);
  engine.setLoop(false);
  at(now + 12);
  assert.equal(engine.getState().status, 'completed');
  assert.equal(engine.getProgress(), 1);
  assert.equal(events.filter(event => event.type === 'animation-complete').length, 2);
  engine.replay();
  assert.equal(engine.getCurrentTime(), 0);
  engine.stop();
  assert.equal(engine.getState().status, 'stopped');
  assert.equal(request, undefined);
  assert.ok(canceled > 0);
  engine.destroy();
  engine.destroy();
  assert.equal(engine.getState().status, 'destroyed');
  assert.equal(events.filter(event => event.type === 'destroyed').length, 1);
  assert.throws(() => engine.play(), /destroyed/);
  assert.throws(() => engine.subscribe('play', () => {}), /destroyed/);
  assert.deepEqual(audioCalls.at(-1), ['destroy']);
}

async function exerciseAssets(registry) {
  const story = structuredClone(base);
  story.assets = {bench: 'bench', unused: 'car-blue'};
  story.actors = [{id: 'offscreen', asset: 'man'}];
  story.scenes[0].layers.push({zIndex: 0, elements: [{asset: 'bench', x: 120, y: 80}]});
  let pendingLoad, loadedBatches = 0, disposeCount = 0;
  const progress = [];
  const engine = createAnimationEngine(story, {
    registry,
    loadAssets(requirements, options) {
      assert.deepEqual(requirements.slots, {bench: 'bench'});
      assert.deepEqual(new Set(requirements.ids), new Set(['bench', 'car-blue', 'man']));
      loadedBatches++;
      return new Promise((resolve, reject) => { pendingLoad = {resolve, reject, ...options}; });
    }
  });
  const detach = engine.subscribe('loading-progress', detail => progress.push(detail));
  const first = engine.initialize();
  assert.equal(engine.initialize(), first);
  assert.equal(engine.getState().status, 'loading');
  assert.throws(() => engine.seek(1), /expected ready/);
  pendingLoad.onProgress({loaded: 1, total: 1, id: 'bench'});
  pendingLoad.resolve({drawAsset() {}, dispose: () => disposeCount++});
  await first;
  assert.equal(engine.getState().status, 'ready');
  assert.equal(progress.length, 1);
  assert.equal(detach(), true);

  let failures = 0;
  engine.subscribe('error', () => failures++);
  const failed = engine.loadStory(story);
  assert.equal(disposeCount, 1);
  pendingLoad.reject(Error('Image decode failed'));
  await assert.rejects(failed, /Image decode failed/);
  assert.equal(engine.getState().status, 'error');
  assert.equal(failures, 1);

  const stale = engine.loadStory(story);
  const staleLoad = pendingLoad;
  await engine.loadStory(base);
  assert.equal(staleLoad.signal.aborted, true);
  staleLoad.resolve({drawAsset() {}, dispose: () => disposeCount++});
  await stale;
  assert.equal(engine.getState().status, 'ready');
  assert.equal(disposeCount, 2);

  const destroyedWhileLoading = engine.loadStory(story);
  const finalLoad = pendingLoad;
  engine.destroy();
  assert.equal(finalLoad.signal.aborted, true);
  finalLoad.resolve({drawAsset() {}, dispose: () => disposeCount++});
  await destroyedWhileLoading;
  assert.equal(engine.getState().status, 'destroyed');
  assert.equal(disposeCount, 3);
  assert.equal(loadedBatches, 4);
}

export async function testAnimationEngine(work) {
  const registry = loadAssetRegistry();
  const source = 'stories/animation-engine-demo.json';
  const story = readStory(source);
  assert.equal(validate(story, registry), story);
  exercisePlayback(story, registry);
  await exerciseAssets(registry);
  assert.throws(() => compileAnimationStory({...base, scenes: []}), /scenes.*nonempty/);
  assert.throws(() => compileAnimationStory({...base, playback: {volume: 2}}), /playback.volume/);
  assert.throws(() => compileAnimationStory({...base, assets: {car: 'unavailable'}}, {registry}), /assets.car: Unknown asset/);
  const missing = structuredClone(story);
  missing.timeline.actions[1].dependsOn = ['nonexistent'];
  assert.throws(() => compileAnimationStory(missing, {registry}), /missing dependency nonexistent/);
  const staticStory = path.join(work, 'metadata-only.json');
  fs.writeFileSync(staticStory, JSON.stringify({...base, assets: {tree: 'tree-large', car: 'car-blue'}}));
  const staticHtml = fs.readFileSync(generate(staticStory, path.join(work, 'metadata-only.html')), 'utf8');
  assert.doesNotMatch(staticHtml, /data:image\/png;base64|function createActorEngine|function createCameraEngine|function createMotionEngine/);
  const html = fs.readFileSync(generate(source, path.join(work, 'animation-demo.html')), 'utf8');
  assert.equal(html.match(/function createAnimationEngine\(/g).length, 1);
  assert.equal(html.match(/function createTimelineClock\(/g).length, 1);
  assert.match(html, /id="previous-frame"/);
  assert.match(html, /id="volume"/);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  new vm.Script(html.split('<script>').at(-1).split('</script>')[0]);
}
