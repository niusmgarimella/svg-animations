import {generate, validate} from './generate.mjs';
import {loadAssetRegistry, svgMarkup, svgProperties} from './engine/asset-registry.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {testSceneEngine} from './test-scene-engine.mjs';
import {testActorEngine} from './test-actor-engine.mjs';
import {testMotionEngine} from './test-motion-engine.mjs';
import {testTimelineEngine} from './test-timeline-engine.mjs';
import {testCameraEngine} from './test-camera-engine.mjs';
import {testAnimationEngine} from './test-animation-engine.mjs';
import {testCharacterRig} from './test-character-rig.mjs';
import {testStickCharacter} from './test-stick-character.mjs';
import {testRoundedCharacter} from './test-rounded-character.mjs';
import {testAnimationStudio} from './test-animation-studio.mjs';
import {testProjectShowcase} from './test-project-showcase.mjs';
import {testInteractionEngine} from './test-interaction-engine.mjs';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'road-safety-test-'));
try {
  for (const name of ['wrong-way', 'free-left', 'friendship', 'roadside-pickup']) {
    const file = `stories/${name}.json`;
    const story = JSON.parse(fs.readFileSync(file));
    validate(story);
    assert.throws(() => validate({...story, template: '../bad'}));
    assert.throws(() => validate({...story, narration: []}));

    const out = generate(file, path.join(work, name + '.html'));
    const html = fs.readFileSync(out, 'utf8');
    const script = embeddedScript(html);
    new vm.Script(script);
    assert.ok(html.includes('width="1080" height="1920"'));
    if (name === 'roadside-pickup') await testPngExport(story, html);
    else assert.ok(!html.includes('data:image/png;base64,'));
    console.log('PASS', name);
  }
  await testVehicleLibrary();
  console.log('PASS vehicle library');
  await testSvgLibrary();
  console.log('PASS SVG library and hybrid export');
  await testRedLight();
  console.log('PASS red-light signal phases, clearance and choreography');
  testReducePollution();
  console.log('PASS pollution scene timing and standalone export');
  await testSaveMoney();
  console.log('PASS savings scene timing, calculations, assets, and playback');
  const appearance = 'stories/Machiavelli-Appearance-vs-Reality.json';
  const story = JSON.parse(fs.readFileSync(appearance, 'utf8'));
  const boundaries = [0, 8, 16, 28, 40, 50, 57, 60];
  assert.deepEqual(validate(story).scenes.map(([start]) => start), boundaries.slice(0, -1));
  assert.deepEqual(story.subtitles.map(([, end]) => end), boundaries.slice(1));
  const html = fs.readFileSync(generate(appearance, path.join(work, 'appearance.html')), 'utf8');
  new vm.Script(embeddedScript(html));
  assert.match(html, /max="6000"/);
  console.log('PASS appearance scene timing and standalone script');
  await testSceneEngine(work);
  console.log('PASS scene engine boundaries, rendering, transitions, seeking, and validation');
  await testActorEngine(work);
  console.log('PASS actor state, directional artwork, attachments, and standalone scene integration');
  await testMotionEngine(work);
  console.log('PASS motion types, paths, views, conflicts, repetition, jump projection and landing, and standalone seeking');
  await testTimelineEngine(work);
  console.log('PASS timeline scheduling, events, transport, synced audio, standalone demo, and existing stories');
  await testCameraEngine(work);
  console.log('PASS camera transforms, tracking, constraints, deterministic seeks, overlays, and standalone demos');
  await testAnimationEngine(work);
  console.log('PASS animation lifecycle, engine coordination, asset cleanup, audio, transport and capture');
  await testCharacterRig(work);
  console.log('PASS character rigs, projections, poses, attachments, scheduling, seeks and standalone rendering');
  testStickCharacter(work);
  console.log('PASS Stick renderer, appearance, views, choreography and offline preview');
  testRoundedCharacter(work);
  console.log('PASS Rounded renderer, shared motions, expressions, presets, and comparison preview');
  testInteractionEngine(work);
  console.log('PASS interaction phases, attachment transforms, constraints, shared poses, vehicle seats and offline demo');
  await testAnimationStudio(work);
  console.log('PASS Animation Studio state, shared choreography, screen layers, and standalone export');
  testProjectShowcase(work);
  console.log('PASS showcase generation, inventory, local paths, and offline bundle');
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}

async function testSaveMoney() {
  const file = 'stories/Save-Money-By-Spending-It.json';
  const story = JSON.parse(fs.readFileSync(file, 'utf8'));
  const scenes = [[0, 8], [8, 16], [16, 28], [28, 40], [40, 50]];
  assert.deepEqual(validate(story).subtitles.map(([a, b]) => [a, b]), scenes);
  assert.throws(() => validate({...story, assets: {}}), /required savings artwork/);
  assert.throws(() => validate({...story, takeaways: []}), /Five savings takeaways/);
  const out = generate(file, path.join(work, 'Save-Money-By-Spending-It.html'));
  const html = fs.readFileSync(out, 'utf8');
  assert.match(html, /width="1080" height="1920"/);
  assert.match(html, /id="seek"[^>]+max="6000"/);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);

  const props = Array.from(html.matchAll(/<symbol id="([^"]+)"[^>]*>(.*?)<\/symbol>/gs), ([, id, body]) => ({
    id,
    querySelectorAll: () => Array.from(body.matchAll(/<path ([^>]+)\/>/g), ([, attributes]) => ({
      getAttribute: name => new RegExp('(?:^| )' + name + '="([^"]+)"').exec(attributes)?.[1] ?? null
    }))
  }));
  assert.equal(props.length, 7);
  const context = mockCanvas();
  context.globalAlpha = 1;
  const labels = [];
  const assets = [];
  let record = true;
  context.fillText = (text, x, y) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    if (record) labels.push(text);
  };
  let now = 0, frame;
  const elements = {
    c: {width: 1080, height: 1920, getContext: () => context},
    pp: {}, rp: {}, snd: {}, seek: {}, tm: {}, hint: {style: {}, setAttribute() {}}
  };
  const spoken = [];
  let utteranceActive = false;
  const speechSynthesis = {
    getVoices: () => [{name: 'Rishi', lang: 'en-IN'}],
    cancel() { utteranceActive = false; },
    speak(line) {
      assert.equal(utteranceActive, false);
      utteranceActive = true;
      spoken.push(line);
    },
    resume() {},
    pause() {}
  };
  const browser = vm.createContext({
    window: {speechSynthesis}, speechSynthesis,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    document: {getElementById: id => elements[id], querySelectorAll: () => props},
    Image: class { async decode() { assets.push(this.src); } },
    Path2D: class { constructor(d) { assert.match(d, /^M/); } },
    addEventListener() {},
    requestAnimationFrame(callback) { frame = callback; },
    cancelAnimationFrame() { frame = undefined; },
    performance: {now: () => now}
  });
  vm.runInContext(embeddedScript(html), browser);
  await new Promise(setImmediate);
  assert.equal(new Set(assets).size, Object.keys(story.assets).length);
  assert.equal(elements.pp.disabled, false);
  const seekTo = time => {
    labels.length = 0;
    elements.seek.value = Math.round(time * 100);
    elements.seek.oninput();
    return [...labels];
  };
  for (const [time, expected] of [
    [7, ['I saved ₹700!']],
    [15, ['Another ₹500']],
    [24, ['₹2,000', '₹1,200', '₹800 saved · 40% less']],
    [38, ['Total ₹145.20', 'Total ₹117.28', 'LED pays back the ₹70 extra in about 43 days']],
    [48, ['Running costs']],
    [55.4, story.takeaways.slice(0, 4)],
    [60, ['SAVE MONEY BY SPENDING IT', '#SmartSpending   #SaveMoney']]
  ]) {
    const drawn = seekTo(time);
    for (const label of expected) assert.ok(drawn.includes(label), label);
  }
  assert.ok(seekTo(55.4).join(' ').includes(story.takeaways[4]));
  const reference = seekTo(24);
  for (const time of [7.99, 8, 15.99, 16, 27.99, 28, 39.99, 40, 49.99, 50, 56.5, 56.85]) seekTo(time);
  assert.deepEqual(seekTo(24), reference);

  record = false;
  elements.rp.onclick();
  assert.equal(elements.seek.value, 0);
  for (let i = 1; i <= 1200; i++) {
    now = 50 * i;
    frame(now);
  }
  assert.equal(elements.tm.textContent, '1:00 / 1:00');
  assert.equal(frame, undefined);
  assert.deepEqual(spoken.map(({text}) => text), story.narration.map(([, , text]) => text));
  assert.ok(spoken.every(line => line.voice.name === 'Rishi'));
  elements.rp.onclick();
  elements.pp.onclick();
  assert.equal(frame, undefined);
  elements.snd.onclick();
  assert.match(elements.snd.textContent, /Sound off/);
}

function testReducePollution() {
  const file = 'stories/reduce-pollution.json';
  const story = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(validate(story).subtitles.map(([start, end]) => [start, end]),
    [[0, 10], [10, 20], [20, 30], [30, 40], [40, 55]]);
  assert.throws(() => validate({...story, subtitles: [[0, 10, 'Opening caption']]}), /Subtitles/);
  const narration = story.narration.map(entry => [...entry]);
  narration[5][1] = 61;
  assert.throws(() => validate({...story, narration}), /narration/);
  const out = generate(file, path.join(work, 'Reduce-Pollution.html'));
  const html = fs.readFileSync(out, 'utf8');
  assert.match(html, /width="1920" height="1080"/);
  assert.match(html, /id="seek"[^>]+max="6000"/);
  assert.equal((html.match(/data:image\/png;base64,/g) ?? []).length, 5);
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)=/i);
  new vm.Script(embeddedScript(html));
}

async function testRedLight() {
  const out = generate('stories/red-light-violation.json',path.join(work,'red-light.html'));
  const html = fs.readFileSync(out,'utf8');
  assert.equal((html.match(/data:image\/png;base64,/g)||[]).length,4);
  const canvas=mockCanvas();
  const drawnText=[];
  canvas.fillText=text=>drawnText.push(text);
  const elements={pp:{},rp:{},snd:{},seek:{},tm:{},hint:{style:{},setAttribute(){}},
    c:{getContext:()=>canvas}};
  const browser=vm.createContext({
    window:{},document:{getElementById:id=>elements[id]},addEventListener(){},
    Image:class{async decode(){}}
  });
  const script=embeddedScript(html).replace(/\n}\);\s*$/,
    '\nglobalThis.intersection = {intersectionState,render};\n});');
  vm.runInContext(script,browser);
  await new Promise(setImmediate);
  const {intersectionState,render}=browser.intersection;
  const dims={leadCar:[64,104],whiteCar:[64,104],motorcycle:[30,64],rickshaw:[49,76]};
  function bounds({x,y,slot,rotation}){
    const [w,h]=dims[slot];
    const sine=Math.abs(Math.sin(rotation)), cosine=Math.abs(Math.cos(rotation));
    return {x,y,dx:(w*cosine+h*sine)/2,dy:(w*sine+h*cosine)/2};
  }
  function overlap(a,b){
    return Math.abs(a.x-b.x)<a.dx+b.dx && Math.abs(a.y-b.y)<a.dy+b.dy;
  }
  for(const [from,to,corrected] of [[0,15,false],[22,25,true]]){
    for(let i=0;i<=Math.round((to-from)*100);i++){
      const time=from+i/100;
      const state=intersectionState(time,corrected);
      const {phase,vehicles,eastbound,westbound,following,pedestrian}=state;
      assert.ok(!(phase.main==='green'&&phase.cross!=='red'));
      if(phase.main==='green')assert.ok(!phase.walk&&pedestrian.x>104);
      if(pedestrian.moving)assert.ok(phase.walk);
      const boxes=[...vehicles,eastbound,westbound,following].map(bounds);
      for(const [index,box] of boxes.entries()){
        assert.ok(!overlap(box,{...pedestrian,dx:10,dy:10}),`Pedestrian overlap at ${time}s`);
        assert.ok(boxes.slice(index+1).every(other=>!overlap(box,other)),`Vehicle overlap at ${time}s`);
      }
    }
  }
  const initial=intersectionState(0,false), violation=intersectionState(10,false);
  assert.ok(initial.vehicles.every(vehicle=>vehicle.y>154));
  assert.equal(violation.phase.main,'red');
  assert.ok(bounds(violation.rider).y-bounds(violation.rider).dy<154);
  const nearMiss=intersectionState(12.25,false);
  assert.ok(nearMiss.rider.brake&&nearMiss.eastbound.brake);
  assert.deepEqual(intersectionState(15,false).pedestrian,nearMiss.pedestrian);
  assert.equal(intersectionState(22,true).rider.y,initial.rider.y);
  assert.equal(intersectionState(24,true).phase.main,'red');
  assert.ok(intersectionState(25,true).vehicles.every((vehicle,i)=>vehicle.y<initial.vehicles[i].y));
  render(29);
  for(const label of ['SAVE A FEW SECONDS?', "RISK SOMEONE'S LIFE?", 'STOP. WAIT. LIVE.']){
    assert.ok(drawnText.includes(label));
  }
}

async function testSvgLibrary() {
  const registry = loadAssetRegistry();
  const groups = {
    environment: 'house house-front apartment office-building shop hospital school restaurant petrol-station bus-stop tree-large tree-small bush street-light bench dustbin wooden-ship-frame ship-mast ship-sail wooden-dock ocean-surface display-panel shop-door destination-flag walking-road farm-mountain-ridge farm-plot farm-soil-cracks graphic-circle',
    traffic: 'signal-red signal-yellow signal-green no-parking no-stopping no-entry one-way speed-limit no-horn pedestrian-crossing school-zone parking-sign pickup-area traffic-cone barricade',
    characters: 'man woman elderly-man elderly-woman school-boy school-girl office-worker traffic-police delivery-person friend-waving pedestrian wheelchair-person',
    expressions: 'happy neutral angry frustrated worried shocked sad confused relaxed sleepy',
    objects: 'mobile-phone helmet character-glasses character-cap character-backpack character-walking-stick character-sunglasses character-police-cap character-handbag character-book character-umbrella character-briefcase character-wheelchair seat-belt water-puddle pothole garbage-bag shopping-bag wrist-watch wooden-plank hammer wooden-plank-stack ice-cream-cone gold-coin painting-easel paintbrush paint-palette office-desk office-chair desktop-computer salary-envelope savings-jar wall-calendar calendar-page wall-clock office-document canvas-cover garden-pot garden-seed garden-watering-can garden-water-stream garden-sprout garden-young-plant garden-bloom garden-broken-stem garden-stem-tip garden-wilted-plant garden-sun farm-well farm-bucket'
  };
  const vectors = [...registry.values()].filter(asset=>asset.format==='svg');
  const customAnchors = {
    'destination-flag': {x:29,y:194}, 'walking-road': {x:1200,y:7},
    'garden-pot': {x:60,y:34}, 'garden-watering-can': {x:57,y:26}, 'garden-water-stream': {x:60,y:7},
    'garden-sprout': {x:60,y:106}, 'garden-young-plant': {x:60,y:106}, 'garden-bloom': {x:60,y:106},
    'farm-mountain-ridge': {x:360,y:240}, 'farm-plot': {x:360,y:140}, 'farm-soil-cracks': {x:360,y:140},
    'farm-well': {x:60,y:110}, 'farm-bucket': {x:60,y:27},
    'garden-broken-stem': {x:60,y:106}, 'garden-stem-tip': {x:60,y:88}, 'garden-wilted-plant': {x:60,y:106}
  };
  for(const [category,ids] of Object.entries(groups)){
    assert.deepEqual(vectors.filter(asset=>asset.category===category).map(asset=>asset.id).sort(),ids.split(' ').sort());
  }
  for(const asset of vectors){
    assert.deepEqual(asset.anchor,customAnchors[asset.id] ?? {x:asset.width/2,y:asset.height/2});
    assert.ok(asset.renderWidth>0 && asset.renderHeight>0);
    assert.ok(['up','fixed'].includes(asset.orientation));
    const markup=svgMarkup(asset,asset.implementation,svgProperties(asset));
    assert.match(markup,new RegExp(`^<svg[^>]+viewBox="0 0 ${asset.width} ${asset.height}">.+</svg>$`,'s'));
    assert.doesNotMatch(markup,/<(?:image|script|foreignObject)|\b(?:href|src)=|undefined|NaN/);
  }
  const input='stories/roadside-pickup-svg.json', file=path.join(work,'svg.html');
  const html=fs.readFileSync(generate(input,file),'utf8');
  const script=embeddedScript(html);
  assert.ok(html.includes('"characters/character":function character'));
  assert.equal((html.match(/"characters\/character":function/g)||[]).length,1);
  assert.ok(!html.includes('function building(') && !html.includes('function object('));
  assert.equal((html.match(/data:image\/png;base64,/g)||[]).length,5);
  assert.doesNotMatch(html,/\b(?:src|href)="(?:assets\/|https?:\/\/)/);
  const images=[], transforms=[];
  const ctx=mockCanvas();
  ctx.globalAlpha=1;
  for(const name of ['translate','rotate','scale','drawImage']){
    ctx[name]=(...args)=>transforms.push([name,...args]);
  }
  const elements={pp:{},rp:{},snd:{},seek:{},tm:{},hint:{style:{},setAttribute(){}},
    c:{getContext:()=>ctx}};
  const browser=vm.createContext({
    window:{},document:{getElementById:id=>elements[id]},addEventListener(){},
    Image:class {constructor(){images.push(this);} async decode(){}}
  });
  vm.runInContext(script,browser);
  await new Promise(setImmediate);
  assert.equal(typeof elements.pp.onclick,'function');
  assert.equal(images.length,12); // five PNGs and seven SVG configurations
  const prepare=vm.runInContext('createAssetCache',browser);
  const templates=vm.runInContext('SVG_TEMPLATES',browser);
  const asset=registry.get('friend-waving'), cache=prepare({[asset.id]:asset},templates);
  const first=cache(asset.id,{clothing:'#3355FF',pose:'stride-left'});
  const repeated=cache(asset.id,{pose:'stride-left',clothing:'#3355ff'});
  assert.equal(first,repeated);
  assert.notEqual(first,cache(asset.id,{pose:'stride-right',clothing:'#3355ff'}));
  assert.match(decodeURIComponent((await first).image.src),/#3355ff/);
  assert.throws(()=>cache(asset.id,{pose:'invalid'}),/Invalid SVG property/);
  const draw=vm.runInContext('drawAssetSprite',browser);
  transforms.length=0;
  assert.ok(draw(ctx,await first,{x:20,y:30,rotation:Math.PI/4,scale:1.4,opacity:.7}));
  assert.deepEqual(transforms.slice(0,3),[['translate',20,30],['rotate',Math.PI/4],['scale',1.4,1.4]]);
  const story=JSON.parse(fs.readFileSync(input));
  const invalidFile=path.join(work,'invalid-svg.json');
  fs.writeFileSync(invalidFile,JSON.stringify({...story,assets:{friend:{id:'friend-waving',config:{clothing:'red'}}}}));
  assert.throws(()=>generate(invalidFile,file),/Invalid SVG property: clothing/);
}

async function testVehicleLibrary() {
  const manifest = JSON.parse(fs.readFileSync('assets/vehicles/manifest.json'));
  const groups = [
    [256, 512, 'car-blue car-red car-white car-yellow car-green car-black suv ambulance police-car'],
    [128, 256, 'motorcycle-blue motorcycle-red motorcycle-orange motorcycle-black scooter bicycle'],
    [256, 384, 'auto-rickshaw'],
    [256, 768, 'city-bus school-bus fire-engine truck']
  ];
  assert.equal(Object.keys(manifest).length, 20);
  for (const [width, height, ids] of groups) {
    for (const id of ids.split(' ')) {
      const asset = manifest[id];
      assert.deepEqual([asset.id, asset.file, asset.width, asset.height, asset.orientation],
        [id, id + '.png', width, height, 'up']);
      const png = fs.readFileSync('assets/vehicles/' + asset.file);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [width, height, 6]);
      assert.ok(Math.abs(asset.renderWidth / asset.renderHeight - width / height) < 1e-8);
      assert.deepEqual(asset.anchor, {x: width / 2, y: height / 2});
      const {x, y, width: bodyWidth, height: bodyHeight} = asset.collision;
      assert.ok(x >= -asset.renderWidth / 2 && x + bodyWidth <= asset.renderWidth / 2);
      assert.ok(y >= -asset.renderHeight / 2 && y + bodyHeight <= asset.renderHeight / 2);
      for (const [lx, ly] of Object.values(asset.lights).flat()) {
        assert.ok(lx >= x && lx <= x + bodyWidth && ly >= y && ly <= y + bodyHeight);
      }
    }
  }

  const file = 'stories/roadside-pickup-vehicles.json';
  const story = JSON.parse(fs.readFileSync(file));
  const out = path.join(work, 'vehicle-story.html');
  const html = fs.readFileSync(generate(file, out), 'utf8');
  const embedded = html.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g);
  assert.equal(embedded.length, 5);
  assert.equal(new Set(embedded).size, 5);
  assert.ok(!html.includes(fs.readFileSync('assets/vehicles/fire-engine.png').toString('base64')));
  new vm.Script(embeddedScript(html));

  const input = path.join(work, 'vehicle-dedup.json');
  fs.writeFileSync(input, JSON.stringify({...story, assets: {leadCar:'car-blue', trafficCar:'car-blue'}}));
  const dedupScript = embeddedScript(fs.readFileSync(generate(input, out), 'utf8'));
  assert.equal(dedupScript.match(/data:image\/png;base64,/g).length, 1);
  const images = [], draws = [];
  const context = mockCanvas();
  context.globalAlpha = 1;
  context.drawImage = image => draws.push(image);
  const elements = {pp:{}, rp:{}, snd:{}, seek:{}, tm:{}, c:{getContext:()=>context},
    hint:{style:{}, setAttribute(){}}};
  const browser = vm.createContext({
    window:{},
    document:{getElementById:id=>elements[id]},
    addEventListener(){},
    Image:class{
      constructor(){ images.push(this); }
      async decode(){}
    }
  });
  vm.runInContext(dedupScript, browser);
  await new Promise(setImmediate);
  assert.equal(images.length, 1);
  assert.ok(draws.length >= 2 && draws.every(image=>image===images[0]));

  const calls = [], renderer = vm.runInContext('drawVehicleSprite', browser);
  const ctx = mockCanvas();
  for (const method of ['translate','rotate','scale','drawImage','arc']) {
    ctx[method] = (...args) => calls.push([method, ...args]);
  }
  ctx.globalAlpha = 1;
  const model = manifest['police-car'];
  assert.ok(renderer(ctx, {image:images[0], model}, {
    x:40,y:70,rotation:Math.PI/2,scale:1.5,opacity:.5,
    brake:true,indicator:'left',headlights:true,emergency:true
  }));
  assert.deepEqual(calls.slice(0,3), [['translate',40,70],['rotate',Math.PI/2],['scale',1.5,1.5]]);
  assert.deepEqual(calls[3], ['drawImage',images[0],-model.renderWidth/2,-model.renderHeight/2,
    model.renderWidth,model.renderHeight]);
  assert.equal(calls.filter(([method])=>method==='arc').length, 10);
  assert.equal(renderer(ctx, undefined, {}), false);
}

function embeddedScript(html) {
  return html.split('<script>')[1].split('</script>')[0];
}

async function testPngExport(story, html) {
  const dataUrl = name => 'data:image/png;base64,' + fs.readFileSync(`assets/${name}.png`).toString('base64');
  const car = dataUrl('blue-car'), bay = dataUrl('pickup-bay');
  function exportVariant(assets) {
    const file = path.join(work, 'pickup-variant.json');
    fs.writeFileSync(file, JSON.stringify({...story, assets}));
    return fs.readFileSync(generate(file, path.join(work, 'pickup-variant.html')), 'utf8');
  }
  assert.ok(html.includes(car) && html.includes(bay));
  assert.ok(!/assets\/|blue-car\.png|pickup-bay\.png|<(?:script|link)\s[^>]*(?:src|href)=/.test(html));
  const carOnly = exportVariant({leadCar: 'blue-car'});
  assert.ok(carOnly.includes(car) && !carOnly.includes(bay));
  assert.throws(() => exportVariant({leadCar: 'missing'}), /Unknown asset/);
  assert.throws(() => exportVariant({leadCar: 'pickup-bay'}), /Invalid orientation/);

  const canvas = mockCanvas();
  const draws = [], labels = [];
  canvas.drawImage = image => draws.push(image.src);
  canvas.fillText = text => labels.push(text);
  const controls = {pp: {}, rp: {}, seek: {}, snd: {}};
  const hint = {style: {}, textContent: 'Click Play', setAttribute() {}};
  const elements = {...controls, hint, tm: {}, c: {getContext: () => canvas}};
  const decoders = new Map();
  const browser = vm.createContext({
    window: {},
    document: {getElementById: id => elements[id]},
    Image: class {
      decode() {
        return new Promise((resolve, reject) => decoders.set(this.src, {resolve, reject}));
      }
    },
    addEventListener() {}
  });
  vm.runInContext(embeddedScript(html), browser);
  assert.ok(Object.values(controls).every(control => control.disabled));
  assert.equal(controls.pp.onclick, undefined);
  assert.deepEqual(draws, []);
  decoders.get(car).resolve();
  await new Promise(setImmediate);
  assert.ok(controls.pp.disabled);
  decoders.get(bay).reject(new Error('Decode failed'));
  await new Promise(setImmediate);
  assert.ok(Object.values(controls).every(control => !control.disabled));
  assert.equal(typeof controls.pp.onclick, 'function');
  assert.deepEqual(draws, [car]);
  assert.ok(labels.includes('PICKUP ONLY'));
  assert.match(hint.textContent, /Canvas artwork/);

  const canvasOnly = exportVariant(undefined);
  assert.ok(!canvasOnly.includes('data:image/png;base64,'));
  testPickup(embeddedScript(canvasOnly));
}

function mockCanvas() {
  const gradient = {addColorStop() {}};
  return new Proxy({
    measureText: text => ({width: text.length * 10}),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient
  }, {get: (target, key) => target[key] ?? (() => {})});
}

function testPickup(script) {
  const labels = [];
  const canvas = mockCanvas();
  canvas.fillText = text => labels.push(text);
  const elements = {c: {getContext: () => canvas}, hint: {style: {}},
    pp: {}, rp: {}, seek: {}, tm: {}, snd: {}};
  let now = 0;
  let pending;
  const spoken = [];
  let speaking = false;
  const speechSynthesis = {
    getVoices: () => [{name: 'Daniel', lang: 'en-GB'}, {name: 'Rishi', lang: 'en-IN'}],
    cancel() { speaking = false; },
    speak(utterance) {
      assert.equal(speaking, false);
      speaking = true;
      spoken.push(utterance);
    },
    resume() {},
    pause() {}
  };
  const browser = vm.createContext({
    window: {speechSynthesis},
    speechSynthesis,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    document: {getElementById: id => elements[id]},
    addEventListener() {},
    performance: {now: () => now},
    requestAnimationFrame: callback => { pending = callback; },
    cancelAnimationFrame: () => { pending = null; }
  });
  vm.runInContext(script, browser);
  const run = code => vm.runInContext(code, browser);

  assert.ok(run(`
    Array.from({length: 2001}, (_,i) => traffic(false, i / 100))
      .every(({lead, followers}) => [lead, ...followers].slice(1)
        .every((vehicle, i) => {
          const previous = i ? followers[i - 1] : lead;
          return vehicle.y - previous.y >= hlen(vehicle) + hlen(previous) + 24.99;
        }))
  `));
  assert.ok(run(`
    Array.from({length: 301}, (_,i) => traffic(true, DECISION + i / 100))
      .every(({lead, followers}) => followers.every(vehicle =>
        Math.abs(vehicle.x - lead.x) > 78 ||
        Math.abs(vehicle.y - lead.y) > hlen(vehicle) + 65))
  `));
  assert.equal(run('traffic(false, 16).lead.y'), run('STOP'));
  assert.equal(run('traffic(true, 7.9).lead.x'), run('BAY'));
  assert.ok(run('traffic(false, 18).followers.filter(v => v.blocked).length > traffic(false, 10).followers.filter(v => v.blocked).length'));
  assert.ok(run('traffic(true, 7.9).followers.every(v => !v.blocked && !v.brk)'));

  for (const [time, expected] of [
    [1, 'EVERYONE HAS SOMEWHERE TO GO.'], [6, "IT'S JUST ONE MINUTE!"],
    [11, 'YOUR CONVENIENCE. THEIR DELAY.'], [16, 'THE ROAD DOES NOT BELONG TO YOU ALONE.'],
    [20.75, '◀◀ REWIND'], [23, 'SAME PICKUP. BETTER DECISION.'],
    [29, "EVERYONE'S INCONVENIENCE."]
  ]) {
    labels.length = 0;
    run(`render(${time})`);
    assert.ok(labels.includes(expected));
    if (time === 16) assert.ok(labels.some(label => label.startsWith('WAITING:')));
    if (time === 23) assert.ok(labels.every(label => !label.startsWith('VEHICLES BLOCKED:')));
  }
  elements.pp.onclick();
  for (let i = 1; i <= 600; i++) {
    now = 50 * i;
    pending(now);
  }
  assert.equal(run('t'), 30);
  assert.equal(run('playing'), false);
  assert.equal(elements.tm.textContent, '0:30 / 0:30');
  assert.equal(spoken.length, 6);
  assert.equal(spoken[0].voice.name, 'Rishi');
  assert.equal(speaking, false);

  elements.rp.onclick();
  assert.equal(elements.seek.value, 0);
  elements.pp.onclick();
  assert.equal(pending, null);
  elements.snd.onclick();
  assert.equal(run('muted'), true);
  elements.seek.value = 2260;
  elements.seek.oninput();
  assert.equal(run('t'), 22.6);
}
