import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import vm from 'node:vm';
import {test} from 'node:test';
import {buildVideoCaptureHost} from '../generate.mjs';
import {animationFrameTime} from '../engine/core/animation-engine.js';
import {builderReadPng} from '../assets/static-artwork.js';
import {registerAsset} from '../scripts/register-asset.mjs';
import {openVideoCapture} from '../engine/video/frame-capture.mjs';
import {exportVideo} from '../engine/video/video-engine.mjs';
import {checkVideoEncoder, findVideoBrowser, findVideoTools, startVideoEncoder, videoEncoderArgs} from '../engine/video/video-encoder.mjs';
import {parseVideoArgs, resolveVideoOptions, videoFitLayout, videoFrameCount,
  videoOutputFormat, videoStoryHasAudio} from '../engine/video/video-options.mjs';

const source = new URL('./fixtures/video-export-story.json', import.meta.url);
const minimalStory = {template: 'scene-engine', title: 'Plain sky', resolution: {width: 320, height: 180}, scenes: [
  {id: 'opening', start: 0, end: .2, background: {type: 'solid', color: '#ABCDEF'}, layers: []}
]};

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-engine-test-'));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  return dir;
}

function fixtures(t) {
  const dir = workspace(t);
  const assets = path.join(dir, 'assets');
  fs.mkdirSync(path.join(assets, 'vehicles'), {recursive: true});
  for (const file of ['manifest.json', 'vehicles/manifest.json', 'blue-car.png']) {
    fs.copyFileSync(new URL('../assets/' + file, import.meta.url), path.join(assets, file));
  }
  const packageFile = path.join(dir, 'sign.asset.json');
  fs.writeFileSync(packageFile, JSON.stringify({
    version: 1, asset: {id: 'video-test-sign', name: 'Test sign', description: '', category: 'custom', format: 'svg',
      width: 32, height: 32, renderWidth: 32, renderHeight: 32, orientation: 'fixed',
      anchor: {x: 16, y: 16}, interactionAnchors: {}},
    artwork: {encoding: 'svg', data: '<svg width="32" height="32"><rect width="32" height="32" fill="#DFC52A"/></svg>'}
  }));
  registerAsset(packageFile, {assetDirectory: assets});
  return {dir, assets, story: JSON.parse(fs.readFileSync(source))};
}

function fakeTool(dir, name, source) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, '#!' + process.execPath + '\n' + source, {mode: 0o755});
  return file;
}

function withRealBrowser(t) {
  if (process.env.VIDEO_BROWSER_TEST !== '1') {
    t.skip('Set VIDEO_BROWSER_TEST=1 to launch local Chromium.');
    return undefined;
  }
  const browser = findVideoBrowser();
  if (!browser) t.skip('Chromium is unavailable.');
  return browser;
}

test('VIDEO-01 CLI options, presets and dimension limits', () => {
  assert.deepEqual(parseVideoArgs(['--help']), {help: true});
  assert.deepEqual(parseVideoArgs(['story.json', '--width', '640', '-o', 'file with spaces.webm', '--keep-frames']),
    {story: 'story.json', width: '640', output: 'file with spaces.webm', keepFrames: true});
  for (const args of [[], ['story.txt'], ['a.json', 'b.json'], ['a.json', '--fps'], ['a.json', '--unknown'],
    ['a.json', '-o', 'a.mp4', '--output', 'b.mp4']]) assert.throws(() => parseVideoArgs(args));
  const authored = {width: 3000, height: 4000, duration: 60};
  const defaults = resolveVideoOptions({}, authored);
  assert.deepEqual([defaults.width, defaults.height, defaults.fps, defaults.quality, defaults.format, defaults.fit],
    [1080, 1440, 30, 'high', 'mp4', 'contain']);
  const presets = {hd: [1280, 720], 'full-hd': [1920, 1080], '4k': [3840, 2160], square: [1080, 1080], vertical: [1080, 1920]};
  for (const [preset, size] of Object.entries(presets)) {
    const {width, height} = resolveVideoOptions({preset}, authored);
    assert.deepEqual([width, height], size);
  }
  assert.equal(resolveVideoOptions({height: 480}, authored).width, 360);
  for (const fps of [24, 25, 30, 50, 60]) assert.equal(resolveVideoOptions({fps}, authored).fps, fps);
  for (const settings of [
    {width: 641}, {height: 8192}, {width: 0, height: 480}, {width: '.5'}, {fps: 29.97}, {fps: 120},
    {format: 'mov'}, {fit: 'warp'}, {start: 15, end: 14}, {end: 61}, {preset: 'square', width: 300}
  ]) assert.throws(() => resolveVideoOptions(settings, authored));
  assert.equal(videoOutputFormat('/tmp/test with space.WEBM'), 'webm');
  for (const invalid of ['', 'movie.mkv', 'movie.webm\n', 'folder/.mp4']) assert.throws(() => videoOutputFormat(invalid));
  assert.throws(() => videoOutputFormat('out.webm', 'mp4'), /must match/);
});

test('frame count follows the exclusive end and fit preserves authored geometry', () => {
  assert.equal(videoFrameCount(.30000000000000004, 30), 9);
  assert.equal(videoFrameCount(.301, 30), 10);
  assert.equal(videoFrameCount(.00001, 60), 1);
  const trim = resolveVideoOptions({start: .41, end: .91, fps: 24}, {width: 320, height: 180, duration: 1});
  const times = Array.from({length: trim.frames}, (_, index) => trim.start + animationFrameTime(index, trim.fps));
  assert.equal(times.length, 12);
  assert.equal(times[4], .41 + 4 / 24);
  assert.ok(times.at(-1) < trim.end);
  const contain = videoFitLayout(320, 180, 240, 240, 'contain');
  assert.deepEqual(contain, {captureWidth: 240, captureHeight: 135, x: 0, y: 52.5, width: 240, height: 135});
  const cover = videoFitLayout(320, 180, 240, 240, 'cover');
  assert.equal(cover.y, 0);
  assert.ok(cover.x < 0 && Math.abs(cover.width / cover.height - 320 / 180) < 1e-9);
  assert.deepEqual(videoFitLayout(320, 180, 240, 240, 'stretch'),
    {captureWidth: 240, captureHeight: 240, x: 0, y: 0, width: 240, height: 240});
  assert.equal(videoFitLayout(9000, 12, 4096, 4096, 'cover').captureWidth, 4096);
  assert(videoStoryHasAudio({timeline: {actions: [{type: 'parallel', actions: [{type: 'music'}]}]}}));
  assert(!videoStoryHasAudio({subtitles: [[0, 1, 'Caption']]}));
});

test('encoder arguments, missing tools and missing codec errors', async t => {
  const mp4 = videoEncoderArgs({format: 'mp4', fps: 30, quality: 'high'}, '/tmp/mp4 file.mp4');
  assert.equal(mp4.at(-1), '/tmp/mp4 file.mp4');
  assert.ok(['libx264', '+faststart', '-an', 'yuv420p', 'image2pipe', 'pipe:0'].every(value => mp4.includes(value)));
  const webm = videoEncoderArgs({format: 'webm', fps: 60, quality: 'medium'}, '/tmp/webm file.webm');
  assert.ok(['libvpx-vp9', '33', '60', 'webm', '-an'].every(value => webm.includes(value)));
  assert.throws(() => findVideoTools({PATH: '', CHROME_BIN: '/missing-chrome'}),
    /Chromium.*FFmpeg.*FFprobe/);
  const dir = workspace(t);
  const ffmpeg = fakeTool(dir, 'ffmpeg', "console.log(' V..... libx264  H.264');");
  await assert.rejects(() => checkVideoEncoder({ffmpeg, ffprobe: ffmpeg}, 'webm'), /lacks the libvpx-vp9 encoder/);
});

test('invalid stories, existing outputs and dependency preflight do not create staging files', async t => {
  const dir = workspace(t), input = path.join(dir, 'story.json'), output = path.join(dir, 'out.mp4');
  await assert.rejects(() => exportVideo(input, {output}), /Cannot read story/);
  fs.writeFileSync(input, '{');
  await assert.rejects(() => exportVideo(input, {output}), /Invalid story JSON/);
  fs.writeFileSync(input, JSON.stringify({...minimalStory, template: 'friendship'}));
  await assert.rejects(() => exportVideo(input, {output}), /requires a Scene Engine story/);
  fs.writeFileSync(input, JSON.stringify(minimalStory));
  fs.writeFileSync(output, 'existing');
  await assert.rejects(() => exportVideo(input, {output}), /already exists/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'existing');
  await assert.rejects(() => exportVideo(input, {output: path.join(dir, 'out.avi')}), /Output must be/);
  await assert.rejects(() => exportVideo(input, {output, overwrite: true}, {env: {PATH: '', CHROME_BIN: '/missing'}}), /Missing video tools/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['out.mp4', 'story.json']);
  const cmd = spawnSync(process.execPath, ['generate-video.mjs', '--help'], {encoding: 'utf8'});
  assert.equal(cmd.status, 0);
  assert.match(cmd.stdout, /--overwrite/);
});

test('cancellation terminates an active encoder process', async t => {
  const dir = workspace(t);
  const ffmpeg = fakeTool(dir, 'encoder', 'process.stdin.resume(); setInterval(() => {}, 1000);');
  const controller = new AbortController();
  const encoder = startVideoEncoder(ffmpeg, {format: 'mp4', fps: 30, quality: 'high'},
    path.join(dir, 'capture.mp4'), {signal: controller.signal});
  await encoder.frame(Buffer.of(1, 2, 3));
  controller.abort(Error('test interrupted'));
  await assert.rejects(() => encoder.finish(), /test interrupted/);
  await encoder.close();
  assert.deepEqual(fs.readdirSync(dir), ['encoder']);
});

test('capture bundle loads built-in and registered assets without playback or audio adapters', t => {
  const {assets, story} = fixtures(t);
  const result = buildVideoCaptureHost(story, {assetDirectory: assets});
  const script = result.html.match(/<script>([\s\S]*)<\/script>/)[1];
  new vm.Script(script);
  assert.match(script, /videoHostEngine\.captureFrame/);
  assert.match(script, /data:image\/svg\+xml/);
  assert.match(script, /data:image\/png;base64,/);
  assert.doesNotMatch(script, /createBrowserSceneAudio|speechSynthesis|EMBEDDED_NARRATION/);
  assert.equal(result.duration, 1.25);
  assert.throws(() => buildVideoCaptureHost({...story, assets: {sign: 'not-registered'}}, {assetDirectory: assets}), /Unknown asset/);
  assert.throws(() => buildVideoCaptureHost({...minimalStory, profile: 'missing'}), /profile/i);
});

test('offline Chromium frames match Animation Engine renderFrame across motion, camera and crossfade', async t => {
  const browser = withRealBrowser(t);
  if (!browser) return;
  const {dir, assets, story} = fixtures(t);
  const host = buildVideoCaptureHost(story, {assetDirectory: assets});
  const instrumented = host.html.replace('</script>', `
    const originalVideoCapture = videoCapture.frame;
    videoCapture.frame = function(index, fps, start, width, height, layout) {
      if (index >= 0) return originalVideoCapture(index, fps, start, width, height, layout);
      const reference = document.createElement('canvas');
      reference.width = width;
      reference.height = height;
      const context = reference.getContext('2d', {alpha: false});
      videoHostEngine.renderFrame(start + (-index - 1) / fps, {context, width, height});
      return reference.toDataURL('image/png');
    };
    </script>`);
  const capture = await openVideoCapture(browser, path.join(dir, 'profile'), instrumented);
  try {
    assert.equal(capture.duration, 1.25);
    const options = resolveVideoOptions({fps: 24}, host);
    const layout = videoFitLayout(host.width, host.height, options.width, options.height, options.fit);
    const started = performance.now();
    const hashes = new Set();
    for (const index of [2, 11, 18, 26, 2]) {
      const frame = await capture.frame(index, options, layout);
      const reference = await capture.frame(-index - 1, options, layout);
      assert.deepEqual(frame, reference, 'index ' + index);
      const {width, height} = builderReadPng(frame);
      assert.deepEqual([width, height], [320, 180]);
      hashes.add(createHash('sha256').update(frame).digest('hex'));
    }
    assert.equal(hashes.size, 4);
    const square = resolveVideoOptions({width: 200, height: 200, fps: 24}, host);
    for (const fit of ['contain', 'cover', 'stretch']) {
      const frame = await capture.frame(18, square, videoFitLayout(320, 180, 200, 200, fit));
      assert.deepEqual([builderReadPng(frame).width, builderReadPng(frame).height], [200, 200]);
      hashes.add(createHash('sha256').update(frame).digest('hex'));
    }
    assert.equal(hashes.size, 7);
    t.diagnostic('13 low-resolution Chromium captures including reference and fit comparisons in ' +
      ((performance.now() - started) / 1000).toFixed(3) + ' s.');
  } finally {
    await capture.close();
  }
});

test('failed verification and cancellation remove staging after actual browser capture', async t => {
  const browser = withRealBrowser(t);
  if (!browser) return;
  const dir = workspace(t), input = path.join(dir, 'story.json'), outputFolder = path.join(dir, 'output');
  const output = path.join(outputFolder, 'retain.mp4');
  fs.writeFileSync(input, JSON.stringify(minimalStory));
  fs.mkdirSync(outputFolder);
  fs.writeFileSync(output, 'previous output');
  const ffmpeg = fakeTool(dir, 'fake-ffmpeg', `
    if (process.argv.includes('-encoders')) console.log(' V..... libx264  H.264');
    else { process.stdin.resume(); process.stdin.on('end', () => import('node:fs').then(fs =>
      fs.writeFileSync(process.argv.at(-1), 'not a video'))); }
  `);
  const ffprobe = fakeTool(dir, 'fake-ffprobe', 'console.log(JSON.stringify({streams: [], format: {}}));');
  const env = {CHROME_BIN: browser, FFMPEG_BIN: ffmpeg, FFPROBE_BIN: ffprobe};
  const options = {output, overwrite: true, fps: 24};
  await assert.rejects(() => exportVideo(input, options, {env}), /FFprobe could not verify/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'previous output');
  assert.deepEqual(fs.readdirSync(outputFolder), ['retain.mp4']);

  const controller = new AbortController();
  let files;
  try {
    await assert.rejects(() => exportVideo(input, {...options, keepFrames: true}, {
      env, signal: controller.signal, onProgress(event) {
        if (event.frameDirectory) files = event.frameDirectory;
        if (event.stage === 'rendering' && event.framesRendered === 1) controller.abort(Error('test interrupted'));
      }
    }), /test interrupted/);
    assert.equal(fs.readFileSync(output, 'utf8'), 'previous output');
    assert.deepEqual(fs.readdirSync(outputFolder), ['retain.mp4']);
    assert.deepEqual(fs.readdirSync(files), ['frame-1.png']);
    assert.equal(builderReadPng(fs.readFileSync(path.join(files, 'frame-1.png'))).width, 320);
  } finally {
    if (files) fs.rmSync(files, {recursive: true, force: true});
  }
});

for (const format of ['mp4', 'webm']) test('renders and verifies real ' + format.toUpperCase() + ' with Chrome and FFmpeg', async t => {
  if (!withRealBrowser(t)) return;
  let tools;
  try {
    tools = findVideoTools();
    await checkVideoEncoder(tools, format);
  } catch (error) {
    t.skip(error.message);
    return;
  }
  const {dir, assets} = fixtures(t);
  const output = path.join(dir, 'video.' + format);
  const result = await exportVideo(source, {output, width: 320, height: 180, fps: 24}, {assetDirectory: assets});
  assert.equal(result.metadata.codec, format === 'mp4' ? 'h264' : 'vp9');
  assert.deepEqual([result.metadata.width, result.metadata.height, result.metadata.fps, result.metadata.frames], [320, 180, 24, 30]);
  assert.ok(Math.abs(result.metadata.duration - 1.25) < 1 / 24);
  assert.equal(fs.statSync(output).size, result.metadata.size);
  if (format === 'mp4') {
    const bytes = fs.readFileSync(output);
    assert.ok(bytes.indexOf('moov') >= 0 && bytes.indexOf('moov') < bytes.indexOf('mdat'));
  }
  t.diagnostic(JSON.stringify({file: output, ...result.metadata, renderSeconds: result.renderSeconds}));
});
