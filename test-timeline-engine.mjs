import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createActorEngine} from './engine/core/actor-engine.js';
import {createSceneEngine} from './engine/core/scene-engine.js';
import {createTimelineClock, createTimelineEngine} from './engine/core/timeline-engine.js';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {generate, validate} from './generate.mjs';

const text = (id, duration = 1, fields = {}) => ({
  id, type: 'text', duration, params: {text: id, x: 0, y: 0}, ...fields
});
const move = (id, fields = {}) => ({
  id, actor: 'runner', type: 'move', duration: 2, params: {to: [100, 0]}, ...fields
});
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-8, `${value} != ${expected}`);

function testScheduling(actors) {
  const actions = [
    {id: 'finish', type: 'text', start: 3, delay: .1, duration: .5, dependsOn: ['back'],
      params: {text: 'Finish', x: 0, y: 0}},
    {id: 'journey', type: 'sequence', start: .1, actions: [
      text('first', .2),
      {id: 'together', type: 'parallel', actions: [
        move('travel', {duration: 1.5}), text('overlay', 1, {delay: .3})
      ]},
      text('back', 1, {dependsOn: ['overlay'], repeat: 1})
    ]}
  ];
  const create = () => createTimelineEngine({duration: 8, actions}, {actors});
  const original = create();
  const timing = (engine, id) => engine.getSchedule().filter(item => item.id === id).map(({start, end}) => [start, end]);
  assert.deepEqual(timing(original, 'travel'), [[.3, 1.8]]);
  assert.deepEqual(timing(original, 'overlay'), [[.6, 1.6]]);
  assert.deepEqual(timing(original, 'back'), [[1.8, 2.8], [2.8, 3.8]]);
  assert.deepEqual(timing(original, 'finish'), [[3.9, 4.4]]);
  assert.deepEqual(original.evaluate(.7).overlays.map(action => action.id), ['overlay']);
  actions[1].actions[0].duration = .5;
  assert.deepEqual(timing(create(), 'finish'), [[4.2, 4.7]]);
  assert.deepEqual(timing(original, 'finish'), [[3.9, 4.4]]);
  assert.deepEqual(createTimelineEngine({duration: 3, actions: [
    {id: 'future', type: 'parallel', start: 0.5, actions: [text('dependent', .25, {dependsOn: ['outside']})]},
    text('outside', 1)
  ]}).getSchedule().find(action => action.id === 'dependent').start, 1);

  const nested = createTimelineEngine({duration: 6, actions: [
    {id: 'repeat-group', type: 'sequence', repeat: 1, direction: 'ping-pong', actions: [
      move('out', {duration: 1, params: {to: [120, 0]}}),
      move('further', {duration: 1, params: {to: [200, 0]}})
    ]},
    move('after', {dependsOn: ['repeat-group'], duration: 1})
  ]}, {actors});
  for (const [time, x] of [[0, 0], [.5, 60], [1, 120], [1.5, 160], [2, 200], [2.5, 160], [3, 120], [3.5, 60], [4, 0], [5, 100], [6, 100]]) {
    near(nested.evaluate(time).actors.get('runner').x, x);
  }

  const fade = move('fade', {type: 'fade', params: {to: .2}});
  const run = move('run', {type: 'run', params: {to: [100, 0], autoFace: false}});
  const wave = move('wave', {type: 'wave', duration: 1, start: .5, params: {}});
  const compatible = createTimelineEngine({duration: 3, actions: [fade, wave, run]}, {actors});
  const pose = compatible.evaluate(.75).actors.get('runner');
  near(pose.x, 37.5);
  near(pose.opacity, .7);
  assert.match(pose.pose, /stride/);
  assert.equal(pose.gesture, 'wave');
  assert.equal(compatible.evaluate(2.5).actors.get('runner').gesture, 'none');

  const overlap = createTimelineEngine({duration: 5, actions: [
    move('base', {duration: 4}),
    move('override', {start: 1, duration: 1, priority: 2, params: {to: [200, 0]}})
  ]}, {actors});
  near(overlap.evaluate(1.5).actors.get('runner').x, 112.5);
  near(overlap.evaluate(2.5).actors.get('runner').x, 62.5);
  near(overlap.evaluate(5).actors.get('runner').x, 100);

  const extension = createTimelineEngine({duration: 2, actions: [
    {id: 'zoom', type: 'custom', duration: 1, direction: 'reverse', params: {amount: 2}}
  ]}, {actionTypes: {custom: {validate: params => assert.equal(params.amount, 2)}}});
  assert.equal(extension.evaluate(.25).extensions[0].progress, .75);
  assert.equal(extension.evaluate(1).extensions.length, 0);
}

function testValidation(actors) {
  const create = actions => createTimelineEngine({duration: 5, actions}, {actors});
  for (const [actions, error] of [
    [[text('same'), text('same')], /duplicate action ID/],
    [[move('motion', {actor: 'missing'})], /unknown actor missing/],
    [[text('needs', 1, {dependsOn: ['nothing']})], /missing dependency nothing/],
    [[text('a', 1, {dependsOn: ['b']}), text('b', 1, {dependsOn: ['a']})], /circular dependency/],
    [[{id: 'group', type: 'parallel', dependsOn: ['child'], actions: [text('child')]}], /circular dependency/],
    [[text('negative', -1)], /invalid seconds/],
    [[text('zero', 0)], /positive duration/],
    [[text('late', 2, {start: 4})], /beyond timeline/],
    [[text('nan', 1, {start: NaN})], /invalid seconds/],
    [[text('infinite', 1, {delay: Infinity})], /invalid seconds/],
    [[text('camera', 1, {type: 'camera'})], /unsupported action camera/],
    [[text('a', 1, {repeat: 'infinite'}), text('b', 1, {dependsOn: ['a']})], /has no completion/],
    [[move('one'), move('two', {start: 1})], /two: overlaps one on runner.x/],
    [[move('vehicle-wave', {actor: 'car', type: 'wave', params: {}})], /no wave gesture/],
    [[move('missing-end', {type: 'run', params: {duration: 4}})], /use the timeline action fields/],
    [[move('unknown-param', {params: {code: 'alert(1)'}})], /action unknown-param.params.code: unknown field/],
    [[{id: 'repeating', type: 'sequence', repeat: 1, actions: [text('nested')]},
      text('external', 1, {dependsOn: ['nested']})], /crossing repeated/],
    [[{id: 'speech-one', type: 'narration', duration: 2, params: {text: 'One'}},
      {id: 'speech-two', type: 'narration', duration: 2, start: 1, params: {text: 'Two'}}], /overlaps speech-one/]
  ]) assert.throws(() => create(actions), error);
  assert.throws(() => createTimelineEngine({duration: 5, speed: 0, actions: []}), /positive finite rate/);
}

function testPlayback(actors) {
  let now = 0;
  const engine = createTimelineEngine({duration: 3.5, actions: [
    move('loop', {duration: 1, loop: true, direction: 'ping-pong'})
  ]}, {actors, now: () => now});
  const {clock} = engine;
  const events = [];
  for (const type of ['action-start', 'action-complete', 'timeline-complete']) {
    engine.on(type, ({time, action}) => events.push([type, time, action?.cycle]));
  }
  const direct = engine.evaluate(2.5);
  clock.seek(3.5);
  assert.deepEqual(events, []);
  clock.restart();
  clock.tick(now = .5);
  near(clock.time, .5);
  near(engine.evaluate().actors.get('runner').x, 50);
  assert.deepEqual(events, [['action-start', 0, 0]]);
  clock.pause();
  clock.tick(now = 4);
  near(clock.time, .5);
  clock.setSpeed(2);
  clock.resume();
  clock.tick(now = 4.5);
  near(clock.time, 1.5);
  assert.deepEqual(events.slice(1), [['action-complete', 1, 0], ['action-start', 1, 1]]);
  clock.seek(2.5);
  assert.deepEqual(engine.evaluate(), direct);
  clock.seek(.25);
  clock.tick(now = 5.625);
  assert.deepEqual(engine.evaluate(), direct);
  clock.tick(now = 6.125);
  assert.equal(clock.playing, false);
  assert.deepEqual(events.at(-1), ['timeline-complete', 3.5, undefined]);
  assert.equal(events.some(([type, , cycle]) => type === 'action-complete' && cycle === 3), false);
  assert.deepEqual(engine.evaluate(2.5), direct);
  clock.stop();
  assert.equal(clock.time, 0);
  events.length = 0;
  clock.seek(1);
  clock.play();
  clock.tick(now = 6.25);
  assert.deepEqual(events, []);
  const copied = engine.getSchedule();
  copied[0].params.to[0] = 900;
  assert.equal(engine.evaluate(2.5).actors.get('runner').x, 50);

  now = 0;
  const cycleTimes = [];
  const looping = createTimelineClock(1, {loop: true, now: () => now,
    onAdvance: (a, b, includeStart, complete) => cycleTimes.push([a, b, includeStart, complete])});
  looping.play();
  looping.tick(now = 2.25);
  assert.deepEqual(cycleTimes, [[0, 1, true, true], [0, 1, true, true], [0, .25, true, false]]);
  looping.setSpeed(.5);
  looping.tick(now = 2.75);
  assert.equal(looping.time, .5);
}

function testDemo(story, actors) {
  const timeline = createTimelineEngine(story.timeline, {actors, story});
  const renderScene = createSceneEngine({...story, scenes: timeline.scenes}, {drawActor() {}, drawAsset() {}});
  const at = time => timeline.evaluate(time);
  assert.equal(at(.5).actors.get('maya').visible, undefined);
  assert.equal(at(.75).actors.get('maya').visible, true);
  assert.equal(at(16.3).actors.get('maya').visible, false);
  assert.ok(at(2).actors.get('maya').x > 280);
  assert.ok(at(2).actors.get('arun').x > 160);
  assert.ok(at(2).actors.get('car').x < 1300);
  assert.equal(at(4.2).actors.get('maya').gesture, 'wave');
  assert.equal(at(7.1).actors.get('maya').x, 755);
  assert.notEqual(at(6.35).actors.get('maya').pose, at(6.55).actors.get('maya').pose);
  assert.equal(at(9).actors.get('maya').x, 755);
  assert.ok(at(9).actors.get('maya').elevation > 100);
  assert.ok(at(11).actors.get('maya').x > 755);
  const landing = at(12.1).actors.get('maya');
  assert.equal(landing.elevation, 0);
  assert.ok(landing.visual.scaleY < 1);
  assert.equal(at(15.65).actors.get('arun').x, 365);
  assert.equal(at(11).narration.params.text, 'Jump forward and land.');
  assert.equal(renderScene.getFrame(16.8).transition, 'crossfade');
  assert.equal(renderScene.getFrame(21).sceneId, 'end-card');
  assert.equal(at(21).overlays[0].params.text, 'Practice in a safe space');
  assert.ok(timeline.getAssetRequirements().selections.some(selection => selection.config.gesture === 'wave'));
}

async function testStandalone(work, story) {
  const fixture = structuredClone(story);
  fixture.timeline.actions.push({
    id: 'caption-test', type: 'subtitle', start: .85, duration: 2.8, params: {text: 'Walking together'}
  });
  const source = path.join(work, 'timeline.json');
  fs.writeFileSync(source, JSON.stringify(fixture));
  const html = fs.readFileSync(generate(source, path.join(work, 'timeline.html')), 'utf8');
  assert.match(html, /width="1440" height="810"/);
  assert.match(html, /id="seek"[^>]+max="2100"/);
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  const labels = [], images = [], spoken = [], notes = [], levels = [];
  const context = () => new Proxy({
    globalAlpha: 1, measureText: value => ({width: value.length * 9}),
    createLinearGradient: () => ({addColorStop() {}}),
    fillText: value => labels.push(value), drawImage: image => images.push(image.src)
  }, {get: (target, key) => target[key] ?? (() => {})});
  const options = [];
  const elements = {
    c: {getContext: context}, pp: {}, rp: {}, snd: {}, tm: {}, seek: {},
    hint: {style: {}, setAttribute() {}}, speed: {append: option => options.push(option)}
  };
  const speechSynthesis = {
    getVoices: () => [{name: 'Rishi', lang: 'en-IN'}], cancel() {}, resume() {}, pause() {},
    speak: cue => spoken.push(cue)
  };
  const param = values => ({
    setTargetAtTime: value => values.push(value), setValueAtTime: value => values.push(value),
    exponentialRampToValueAtTime() {}
  });
  const connectable = {connect(node) { return node; }, disconnect() {}};
  const oscillator = () => ({...connectable, start() {}, stop() {}, frequency: param(notes)});
  class AudioContext {
    currentTime = 0;
    sampleRate = 4;
    state = 'running';
    destination = {};
    createGain() { return {...connectable, gain: param(levels)}; }
    createBiquadFilter() { return {...connectable, frequency: param([])}; }
    createOscillator() { return oscillator(); }
    createBuffer() { return {getChannelData: () => new Float32Array(8)}; }
    suspend() { this.state = 'suspended'; }
    resume() { this.state = 'running'; }
    close() { this.state = 'closed'; }
  }
  let now = 0, frame;
  const browser = vm.createContext({
    structuredClone, window: {speechSynthesis, AudioContext}, speechSynthesis,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    document: {getElementById: id => elements[id], createElement: () => ({getContext: context})},
    Image: class {async decode() {}},
    addEventListener() {}, performance: {now: () => now},
    requestAnimationFrame: callback => { frame = callback; }, cancelAnimationFrame: () => { frame = undefined; }
  });
  vm.runInContext(html.split('<script>')[1].split('</script>')[0], browser);
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  assert.ok(images.some(source => source?.startsWith('data:image/png;base64,')));
  assert.ok(images.some(source => source?.startsWith('data:image/svg+xml;charset=')));
  assert.ok(options.some(option => option.value === 2));
  elements.pp.onclick();
  frame(now = 100);
  assert.ok(notes.some(note => Math.abs(note - 130.81) < .01));
  assert.ok(levels.some(level => level > 0));
  frame(now = 950);
  assert.equal(spoken[0].text, 'Two walkers set off together.');
  labels.length = 0;
  frame(now = 1250);
  assert.ok(labels.includes('Walking together'));

  elements.speed.value = 2;
  elements.speed.onchange();
  frame(now = 1750);
  assert.equal(elements.seek.value, 225);
  elements.pp.onclick();
  assert.equal(frame, undefined);
  elements.seek.value = 1200;
  elements.seek.oninput();
  assert.equal(elements.seek.value, 1200);
  assert.equal(spoken.length, 1);
  elements.rp.onclick();
  frame(now = 2225);
  assert.equal(spoken[1].rate, 2.1);
  elements.seek.value = 1190;
  elements.seek.oninput();
  frame(now = 2300);
  assert.ok(notes.includes(784));
  elements.snd.onclick();
  assert.equal(elements.snd.textContent, '🔇 Sound off');
  elements.seek.value = 2100;
  labels.length = 0;
  elements.seek.oninput();
  assert.equal(frame, undefined);
  assert.equal(elements.tm.textContent, '0:21 / 0:21');
  assert.ok(labels.includes('Practice in a safe space'));
}

export async function testTimelineEngine(work) {
  const registry = loadAssetRegistry();
  const actors = createActorEngine([
    {id: 'runner', asset: 'woman', view: 'front'}, {id: 'car', asset: 'car-blue'}
  ], {registry});
  testScheduling(actors);
  testValidation(actors);
  testPlayback(actors);

  const story = JSON.parse(fs.readFileSync('stories/timeline-engine-demo.json', 'utf8'));
  assert.equal(validate(story, registry), story);
  const actorsForDemo = createActorEngine(story.actors, {registry});
  testDemo(story, actorsForDemo);
  await testStandalone(work, story);

  for (const file of fs.readdirSync('stories').filter(name => name.endsWith('.json'))) {
    const output = generate(path.join('stories', file), path.join(work, 'compatibility-' + file + '.html'));
    const html = fs.readFileSync(output, 'utf8');
    new vm.Script(html.split('<script>').at(-1).split('</script>')[0]);
  }
}
