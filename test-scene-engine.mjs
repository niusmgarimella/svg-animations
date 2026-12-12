import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createSceneEngine, validateSceneConfig} from './engine/core/scene-engine.js';
import {generate, validate} from './generate.mjs';

const solid = color => ({type: 'solid', color});
const place = (asset, overrides = {}) => ({asset, x: 30, y: 50, ...overrides});

function recordingCanvas() {
  const calls = [];
  const states = [];
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save() {
      states.push([this.globalAlpha, this.globalCompositeOperation, this.fillStyle]);
    },
    restore() {
      [this.globalAlpha, this.globalCompositeOperation, this.fillStyle] = states.pop();
    },
    setTransform(...args) { calls.push(['transform', ...args]); },
    fillRect(...args) { calls.push(['fill', this.fillStyle, this.globalAlpha, ...args]); },
    drawImage(image, ...args) { calls.push(['image', this.globalAlpha, ...args]); },
    createLinearGradient(...args) {
      calls.push(['gradient', ...args]);
      return {addColorStop: (...stop) => calls.push(['stop', ...stop])};
    }
  };
  return {calls, ctx};
}

function fixture() {
  return {
    resolution: {width: 200, height: 100},
    assets: {png: 'blue-car', svg: 'signal-red'},
    scenes: [
      {
        id: 'first', start: 0, end: 2, background: solid('#112233'),
        layers: [
          {zIndex: 4, elements: [
            place('svg', {x: -20, scale: 2, rotation: Math.PI / 2, opacity: 0.5}),
            place('svg', {opacity: 0}), place('png', {visible: false})
          ]},
          {zIndex: -2, elements: [place('png')]},
          {zIndex: 4, elements: [place('png', {y: 80})]}
        ]
      },
      {
        id: 'second', start: 2, end: 4, layers: [],
        background: {
          type: 'linear-gradient', from: [0.25, 0], to: [1, 0.5],
          stops: [[0, '#112233'], [0.4, '#556677'], [1, '#8899aa']]
        },
        transition: {type: 'crossfade', duration: 1}
      },
      {
        id: 'third', start: 4, end: 6, layers: [], background: solid('#223344'),
        transition: {type: 'fade', duration: 1}
      },
      {
        id: 'fourth', start: 6, end: 8, layers: [], background: solid('#334455'),
        transition: {type: 'slide', duration: 2, direction: 'left'}
      },
      {
        id: 'last', start: 8, end: 8.125, layers: [], background: solid('#445566'),
        transition: {type: 'cut'}
      }
    ]
  };
}

function testRendering() {
  const config = fixture();
  const output = recordingCanvas();
  const buffer = recordingCanvas();
  const surface = {getContext: kind => {
    assert.equal(kind, '2d');
    return buffer.ctx;
  }};
  let surfaces = 0;
  const engine = createSceneEngine(config, {
    createCanvas: () => { surfaces++; return surface; },
    drawAsset: (ctx, alias, pose) => {
      (ctx === output.ctx ? output.calls : buffer.calls).push(['asset', alias, pose]);
    }
  });

  assert.deepEqual([engine.width, engine.height, engine.duration], [200, 100, 8.125]);
  for (const [time, id] of [[-1, 'first'], [0, 'first'], [1.999, 'first'], [2, 'second'],
    [4, 'third'], [6, 'fourth'], [8, 'last'], [8.125, 'last'], [20, 'last']]) {
    assert.equal(engine.getFrame(time).sceneId, id);
  }
  assert.deepEqual(engine.getFrame(2), {
    time: 2, sceneIndex: 1, sceneId: 'second', previousSceneIndex: 0,
    transition: 'crossfade', progress: 0
  });
  assert.equal(engine.getFrame(3).previousSceneIndex, null);
  assert.equal(engine.getFrame(8).transition, 'cut');
  assert.equal(engine.getFrame(20).time, 8.125);
  assert.throws(() => engine.getFrame(NaN), /time: expected finite/);

  function frame(time) {
    output.calls.length = 0;
    buffer.calls.length = 0;
    engine.render(output.ctx, time);
    return {output: output.calls.slice(1), buffer: buffer.calls.slice()};
  }

  output.ctx.globalAlpha = 0.3;
  output.ctx.globalCompositeOperation = 'multiply';
  const initial = frame(0);
  assert.deepEqual(initial.output, [
    ['fill', '#112233', 1, 0, 0, 200, 100],
    ['asset', 'png', {x: 30, y: 50, scale: 1, rotation: 0, opacity: 1}],
    ['asset', 'svg', {x: -20, y: 50, scale: 2, rotation: Math.PI / 2, opacity: 0.5}],
    ['asset', 'png', {x: 30, y: 80, scale: 1, rotation: 0, opacity: 1}]
  ]);
  assert.equal(output.ctx.globalAlpha, 0.3);
  assert.equal(output.ctx.globalCompositeOperation, 'multiply');
  assert.equal(surfaces, 0);
  assert.equal(config.scenes[0].layers[0].zIndex, 4);
  assert.deepEqual(frame(2), initial);

  const blend = frame(2.5);
  assert.deepEqual(blend.output, [...initial.output, ['image', 0.5, 0, 0]]);
  assert.deepEqual(blend.buffer.slice(0, 4), [
    ['gradient', 50, 0, 200, 50], ['stop', 0, '#112233'],
    ['stop', 0.4, '#556677'], ['stop', 1, '#8899aa']
  ]);
  assert.equal(blend.buffer.at(-1)[2], 1);
  assert.deepEqual([surface.width, surface.height], [200, 100]);
  assert.deepEqual(frame(4.25).output.at(-1), ['fill', '#000000', 0.5, 0, 0, 200, 100]);
  assert.equal(frame(4.5).output.at(-1)[2], 1);
  assert.equal(frame(4.75).output[0][1], '#223344');
  assert.deepEqual(frame(6.5).output, [['image', 1, -50, -0], ['image', 1, 150, 0]]);
  assert.equal(surfaces, 1);
  assert.deepEqual(frame(8.125).output, [['fill', '#445566', 1, 0, 0, 200, 100]]);
  assert.deepEqual(frame(2.5).output, blend.output);
  assert.deepEqual(frame(0), initial);
  config.scenes[0].layers.length = 0;
  assert.deepEqual(frame(0), initial);

  for (const [direction, offsets] of [
    ['right', [[100, -0], [-100, 0]]],
    ['up', [[-0, -50], [0, 50]]],
    ['down', [[-0, 50], [0, -50]]]
  ]) {
    const variant = fixture();
    variant.scenes[3].transition.direction = direction;
    const slide = createSceneEngine(variant, {drawAsset() {}, createCanvas: () => surface});
    output.calls.length = 0;
    slide.render(output.ctx, 7);
    assert.deepEqual(output.calls.slice(1).map(call => call.slice(2)), offsets);
  }
}

function testValidation() {
  for (const [change, error] of [
    [config => { config.resolution.height = 0; }, /resolution.height/],
    [config => { config.scenes = []; }, /scenes: expected a nonempty/],
    [config => { config.assets = null; }, /assets: expected an object/],
    [config => { config.assets.svg = {id: 'signal-red', config: null}; }, /assets.svg.config/],
    [config => { config.scenes[0].start = 1; }, /scenes\[0\].start/],
    [config => { config.scenes[0].end = 0; }, /scenes\[0\].end/],
    [config => { config.scenes[1].start = 2.1; }, /scenes\[1\].start/],
    [config => { config.scenes[1].start = 1.9; }, /scenes\[1\].start/],
    [config => { config.scenes[1].id = 'first'; }, /scenes\[1\].id/],
    [config => { config.scenes[0].transition = {type: 'fade', duration: 1}; }, /first scene/],
    [config => { config.scenes[1].transition.duration = 3; }, /transition.duration/],
    [config => { config.scenes[1].transition.type = 'dissolve'; }, /transition.type/],
    [config => { config.scenes[3].transition.direction = 'center'; }, /transition.direction/],
    [config => { config.scenes[0].background.color = 'transparent'; }, /background.color/],
    [config => { config.scenes[1].background.to = [0.25, 0]; }, /background.to/],
    [config => { config.scenes[1].background.stops[2][0] = 0.3; }, /stops\[2\]\[0\]/],
    [config => { config.scenes[0].layers[0].zIndex = '0'; }, /zIndex/],
    [config => { config.scenes[0].layers[0].elements[0].asset = 'missing'; }, /elements\[0\].asset/],
    [config => { config.scenes[0].layers[0].elements[0].rotation = Infinity; }, /rotation/],
    [config => { config.scenes[0].layers[0].elements[0].opacity = -1; }, /opacity/],
    [config => { config.scenes[0].layers[0].elements[0].scale = 0; }, /scale/],
    [config => { config.scenes[0].layers[0].elements[0].visible = 1; }, /visible/]
  ]) {
    const config = fixture();
    change(config);
    assert.throws(() => validateSceneConfig(config), error);
  }
  assert.throws(() => createSceneEngine(fixture()), /drawAsset/);
}

async function testStandalone(work) {
  const source = 'stories/scene-engine-demo.json';
  const story = JSON.parse(fs.readFileSync(source, 'utf8'));
  assert.equal(story.template, 'scene-engine');
  assert.throws(() => validate({...story, template: 'scene-player'}), /Invalid template or title/);
  const out = path.join(work, 'scene-engine.html');
  const build = file => fs.readFileSync(generate(file, out), 'utf8');
  const html = build(source);
  assert.match(html, /width="1080" height="1920"/);
  assert.match(html, /aspect-ratio:1080\/1920/);
  assert.match(html, /max="2000"/);
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.ok(!/<(?:script|link)\s[^>]*(?:src|href)=/.test(html));
  assert.throws(() => validate({...story, assets: {...story.assets, car: 'missing'}}), /assets.car: Unknown asset/);
  assert.throws(() => validate({...story, assets: {...story.assets, car: {id: 'blue-car', config: {}}}}), /PNG configuration/);
  assert.throws(() => validate({...story, assets: {...story.assets, green: {id: 'signal-red', config: {state: 'purple'}}}}),
    /assets.green: Invalid SVG property/);
  assert.throws(() => validate({...story, subtitles: [[0, 10, 'One'], [5, 6, 'Two']]}), /subtitles\[1\]/);
  assert.throws(() => validate({...story, duration: 21}), /duration: unknown scene story field/);

  const calls = [];
  function context() {
    const gradient = {addColorStop() {}};
    return new Proxy({
      globalAlpha: 1,
      measureText: text => ({width: text.length * 9}),
      createLinearGradient: () => gradient,
      fillText: text => calls.push(['caption', text]),
      drawImage: image => calls.push(['image', image.src?.slice(0, 28) ?? 'buffer'])
    }, {get: (target, key) => target[key] ?? (() => {})});
  }
  const main = context();
  const elements = {
    pp: {}, rp: {}, seek: {}, snd: {}, tm: {}, c: {getContext: () => main},
    hint: {style: {}, setAttribute() {}}
  };
  const spoken = [];
  const voice = {name: 'Rishi', lang: 'en-IN'};
  const speechSynthesis = {
    getVoices: () => [voice], cancel() {}, pause() {}, resume() {},
    speak: cue => spoken.push(cue)
  };
  let frame, now = 0;
  const browser = {
    window: {speechSynthesis}, speechSynthesis,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    document: {getElementById: id => elements[id], createElement: () => ({getContext: context})},
    Image: class {async decode() {}},
    addEventListener() {}, performance: {now: () => now},
    requestAnimationFrame: callback => { frame = callback; }, cancelAnimationFrame: () => { frame = undefined; }
  };
  const script = html.split('<script>')[1].split('</script>')[0];
  vm.runInNewContext(script, browser);
  assert.equal(elements.pp.disabled, true);
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  assert.ok(calls.some(([, source]) => source === 'data:image/png;base64,iVBORw'));
  assert.ok(calls.some(([, source]) => source === 'data:image/svg+xml;charset=u'));

  const {pp, rp, seek, snd, tm} = elements;
  pp.onclick();
  frame(now = 350);
  assert.equal(spoken[0].voice, voice);
  assert.equal(spoken[0].text, story.narration[0][2]);
  pp.onclick();
  assert.equal(frame, undefined);
  seek.value = '1340';
  calls.length = 0;
  seek.oninput();
  assert.equal(calls.filter(([kind]) => kind === 'caption').map(([, line]) => line).join(' '),
    story.subtitles[3][2]);
  assert.equal(tm.textContent, '0:13 / 0:20');
  snd.onclick();
  rp.onclick();
  frame(now = 700);
  assert.equal(seek.value, 35);
  assert.equal(spoken.length, 1);
  assert.deepEqual(calls.at(-1), ['caption', story.subtitles[0][2]]);

  const variant = path.join(work, 'landscape.json');
  const {resolution, scenes} = fixture();
  fs.writeFileSync(variant, JSON.stringify({
    template: 'scene-engine', title: 'Landscape', resolution,
    scenes: [{...scenes[4], start: 0}]
  }));
  const landscape = build(variant);
  assert.match(landscape, /aspect-ratio:200\/100/);
  assert.match(landscape, /width="200" height="100"/);
  assert.match(landscape, /max="813"/);
  assert.ok(!landscape.includes('data:image/png;base64,'));
  const landscapeElements = {
    pp: {}, rp: {}, seek: {}, snd: {}, tm: {}, c: {getContext: () => main}
  };
  vm.runInNewContext(landscape.split('<script>')[1].split('</script>')[0], {
    ...browser, document: {getElementById: id => landscapeElements[id]}
  });
  landscapeElements.seek.value = '813';
  landscapeElements.seek.oninput();
  assert.equal(landscapeElements.seek.value, 813);
  assert.equal(landscapeElements.tm.textContent, '0:08 / 0:08');
}

export async function testSceneEngine(work) {
  testRendering();
  testValidation();
  await testStandalone(work);
}
