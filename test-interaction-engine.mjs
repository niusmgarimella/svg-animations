import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {generate} from './generate.mjs';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {compileAnimationStory} from './engine/core/animation-engine.js';
import {interactionTypes} from './engine/interactions/interaction-registry.js';

const registry = loadAssetRegistry();
const cast = [
  {id: 'ada', rig: {renderer: 'rounded', height: 108}, x: 155, y: 295, view: 'front-right'},
  {id: 'ben', rig: {renderer: 'stick', height: 82}, x: 340, y: 295, view: 'front-left'},
  {id: 'cy', rig: {renderer: 'stick'}, x: 400, y: 295, view: 'front-left'},
  {id: 'classic', asset: 'woman', x: 505, y: 290, view: 'front'},
  {id: 'bag', asset: 'shopping-bag', x: 230, y: 260},
  {id: 'box', asset: 'character-briefcase', x: 300, y: 300},
  {id: 'part', asset: 'character-book', x: 280, y: 265},
  {id: 'bench', asset: 'bench', x: 450, y: 330},
  {id: 'car', asset: 'car-blue', x: 535, y: 330},
  {id: 'car-two', asset: 'car-red', x: 640, y: 380},
  {id: 'bike', asset: 'bicycle', x: 600, y: 330},
  {id: 'motorcycle', asset: 'motorcycle-blue', x: 580, y: 365}
];
const anchors = {
  bench: {'door-handle': [25, -25], 'table-surface': [15, -15], button: [18, -10], 'wall-contact': [0, -45], 'stair-step': [0, -11]},
  box: {'attachment-point': [-7, 3]}
};
const action = (kind, actor, target, start, duration, params = {}, fields = {}) =>
  ({id: kind + '-' + actor + '-' + target, type: 'interaction', actor, start, duration, params: {kind, target, ...params}, ...fields});
const create = (actions, {debugAnchors = false, ...changes} = {}) => compileAnimationStory({
  title: 'Interaction tests', template: 'scene-engine', resolution: {width: 800, height: 480},
  actors: cast, interaction: {anchors, debugAnchors},
  scenes: [{id: 'stage', start: 0, end: 12, background: {type: 'solid', color: '#eeeeee'},
    layers: [{zIndex: 0, elements: cast.map(({id}) => ({actor: id, x: 0, y: 0}))}]}],
  timeline: {duration: 12, actions}, ...changes
}, {registry});
const owner = (frame, child) => frame.interaction.attachments.get(child)?.parent;
const near = (a, b) => assert.ok(Math.abs(a - b) < .00001, `${a} differs from ${b}`);
const holdBag = action('attach', 'ada', 'bag', 0, 0, {sourceAnchor: 'right-hand'});
const placeBen = action('sit-in-passenger-seat', 'ben', 'car', 0, 1);

function testCoinJourney() {
  const story = JSON.parse(fs.readFileSync('stories/Just-One-More-Paradox.json', 'utf8'));
  const animation = compileAnimationStory(story, {registry});
  const {evaluate, interaction, scene} = animation;
  assert.deepEqual([scene.width, scene.height, scene.duration], [1080, 1920, 40]);

  const initialScale = evaluate(0).actors.get('pack').scale;
  for (const [index, load] of [1.2, 1.5, 1.9, 2.4, 2.8].entries()) {
    const number = index + 1;
    const coin = 'coin-' + number;
    const contact = story.timeline.actions.find(({id}) => id === 'pick-up-' + number).start;
    const storage = story.timeline.actions.find(({id}) => id === 'store-' + number).start;
    const before = evaluate(contact - .00001);
    const held = evaluate(contact);
    assert.equal(owner(before, coin), undefined);
    assert.equal(owner(held, coin), 'traveler');
    near(before.actors.get(coin).x, held.actors.get(coin).x);
    near(before.actors.get(coin).y, held.actors.get(coin).y);

    const hand = interaction.getAnchor('traveler', 'right-hand', storage - .001);
    const opening = interaction.getAnchor('pack', 'opening', storage - .001);
    assert.ok(Math.hypot(hand.x - opening.x, hand.y - opening.y) < 8);
    assert.equal(owner(evaluate(storage), coin), 'pack');
    assert.equal(evaluate(storage).actors.get(coin).visible, false);
    const burden = evaluate(storage + .46);
    assert.equal(owner(burden, 'pack'), 'traveler');
    near(burden.actors.get('pack').scale, initialScale * load);
  }
  const collapse = evaluate(35);
  for (const coin of ['coin-1', 'coin-2', 'coin-4']) {
    assert.equal(owner(collapse, coin), undefined);
    assert.equal(collapse.actors.get(coin).visible, true);
    near(collapse.actors.get(coin).scale, 1);
    assert.ok(Math.abs(collapse.actors.get(coin).y - 1114) < .001);
  }
  assert.ok(collapse.rigs.get('traveler').skeleton.groundContact.includes('leftHand'));
  assert.ok(evaluate(37.7).camera.zoom < collapse.camera.zoom);
  evaluate(40);
  assert.deepEqual(evaluate(35), collapse);

  const invalid = structuredClone(story);
  invalid.timeline.actions.find(({id}) => id === 'collapse').params.to.joints.unknown = {pitch: 1};
  assert.throws(() => compileAnimationStory(invalid, {registry}), /invalid rotation for joint unknown/);
}

export function testInteractionEngine(work) {
  testCoinJourney();
  const demoPath = 'stories/interaction-engine-demo.json';
  const source = JSON.parse(fs.readFileSync(demoPath, 'utf8'));
  const animation = compileAnimationStory(source, {registry});
  const {evaluate} = animation;
  assert.equal(owner(evaluate(1), 'bag'), undefined);
  assert.equal(owner(evaluate(4), 'bag'), 'maya');
  assert.equal(owner(evaluate(8), 'bag'), 'arun');
  assert.equal(owner(evaluate(11), 'bag'), undefined);
  assert.equal(owner(evaluate(12.8), 'bag'), 'maya');
  assert.equal(owner(evaluate(16.1), 'bag'), undefined);
  assert.equal(owner(evaluate(18.6), 'arun'), 'bench');
  assert.equal(owner(evaluate(20.2), 'maya'), 'sedan');
  assert.equal(evaluate(20.2).actors.get('maya').visible, false);
  assert.ok(evaluate(22).actors.get('maya').x > evaluate(20.2).actors.get('maya').x);
  assert.equal(evaluate(24.6).actors.get('maya').visible, true);
  assert.equal(owner(evaluate(24.6), 'maya'), undefined);
  const traveled = evaluate(11.4);
  evaluate(1);
  evaluate(25);
  assert.deepEqual(evaluate(11.4), traveled);
  for (let time = 0; time <= 26; time += .1) {
    const frame = evaluate(time);
    for (const {x, y, rotation, scale} of frame.actors.values()) assert.ok([x, y, rotation, scale].every(Number.isFinite));
  }
  const into = path.join(work, 'interaction-engine-demo.html');
  generate(demoPath, into);
  for (const file of [into, 'exports/interaction-engine-demo.html']) {
    const html = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(html, /<script[^>]+src=|\bfetch\(/);
    const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
    new vm.Script(script);
    assert.deepEqual(JSON.parse(script.match(/^const STORY=(.*);$/m)[1]), source);
  }

  const transfer = create([
    holdBag,
    action('change-anchor', 'ada', 'bag', 1, 0, {sourceAnchor: 'both-hands', attachment: {keepWorld: true}}),
    action('transfer-attachment', 'ada', 'bag', 2, 0,
      {participants: [{actor: 'ben', role: 'receiver'}], receiverAnchor: 'left-hand', attachment: {depth: 2}}),
    action('detach', 'ben', 'bag', 3, 0)
  ], {debugAnchors: true});
  assert.equal(transfer.evaluate(0).interaction.attachments.get('bag').anchor, 'right-hand');
  const midpoint = transfer.evaluate(1).interaction.anchors.get('ada');
  near(midpoint.get('both-hands').x, (midpoint.get('left-hand').x + midpoint.get('right-hand').x) / 2);
  near(transfer.evaluate(1).actors.get('bag').x, transfer.evaluate(.999).actors.get('bag').x);
  assert.equal(owner(transfer.evaluate(2), 'bag'), 'ben');
  assert.equal(transfer.evaluate(2).interaction.attachments.get('bag').depth, 2);
  assert.equal(owner(transfer.evaluate(3), 'bag'), undefined);
  near(transfer.evaluate(3).actors.get('bag').y, transfer.evaluate(2.999).actors.get('bag').y);

  const nested = create([
    action('attach', 'car', 'box', 0, 0, {sourceAnchor: 'cargo-area'}),
    action('attach', 'box', 'bag', 0, 0, {sourceAnchor: 'attachment-point', attachment: {depth: -1}}),
    action('attach', 'box', 'part', 0, 0, {sourceAnchor: 'bottom', attachment: {inheritMovement: false, scaleMode: 'world', inheritRotation: false}}),
    {id: 'shift', type: 'move', actor: 'car', start: 1, duration: 2, params: {to: [610, 330]}},
    {id: 'turn-car', type: 'rotate', actor: 'car', start: 1, duration: 2, params: {to: Math.PI / 2}},
    {id: 'grow-car', type: 'scale', actor: 'car', start: 1, duration: 2, params: {to: 2}},
    {id: 'fade-car', type: 'fade', actor: 'car', start: 1, duration: 2, params: {to: .4}},
    action('detach', 'box', 'bag', 4, 0)
  ]);
  const before = nested.evaluate(1), after = nested.evaluate(3), detached = nested.evaluate(4);
  assert.notEqual(before.actors.get('bag').x, after.actors.get('bag').x);
  near(after.actors.get('bag').scale, 2);
  near(after.actors.get('bag').rotation, Math.PI / 2);
  near(after.actors.get('bag').opacity, .4);
  near(before.actors.get('part').x, after.actors.get('part').x);
  near(before.actors.get('part').scale, after.actors.get('part').scale);
  near(before.actors.get('part').rotation, after.actors.get('part').rotation);
  near(after.actors.get('bag').x, detached.actors.get('bag').x);
  near(after.actors.get('bag').scale, detached.actors.get('bag').scale);
  assert.equal(owner(detached, 'bag'), undefined);
  const layers = nested.interaction.orderElements(nested.timeline.scenes[0], after.interaction);
  assert.equal(layers[0].actor, 'bag');

  const withRoles = create([
    action('enter-vehicle', 'ada', 'car', 0, 2, {participants: [{actor: 'ben', role: 'passenger'}]}),
    action('exit-vehicle', 'ben', 'car', 3, 1),
    action('sit-in-passenger-seat', 'cy', 'car', 4.2, 1)
  ]);
  assert.equal(withRoles.evaluate(2).interaction.attachments.get('ben').anchor, 'passenger-seat');
  assert.equal(withRoles.evaluate(2).interaction.attachments.get('ada').anchor, 'driver-seat');
  assert.equal(withRoles.evaluate(5.4).interaction.attachments.get('cy').anchor, 'passenger-seat');
  assert.throws(() => create([placeBen, action('sit-in-passenger-seat', 'cy', 'car', 2, 1, {}, {id: 'second'})]), /seat already occupied/);

  const phases = create([
    action('pick-up', 'ada', 'bag', 1, 3, {phases: {approaching: 1, reaching: 1, contact: 1, aligning: 0, engaged: 0, recovering: 0}}),
    action('reach', 'ben', 'box', 1, 4, {cancelAt: 1.5}),
    action('wave-toward', 'ben', 'ada', 2, 1, {interrupts: ['reach-ben-box']})
  ]);
  const phase = (time, id) => phases.evaluate(time).interaction.actions.find(action => action.kind === id).phase;
  assert.equal(phase(.5, 'pick-up'), 'pending');
  assert.equal(phase(1.5, 'pick-up'), 'approaching');
  assert.equal(phase(2.5, 'pick-up'), 'reaching');
  assert.equal(phase(3.3, 'pick-up'), 'contact');
  assert.equal(phase(4, 'pick-up'), 'completed');
  assert.equal(phase(2, 'reach'), 'cancelled');
  const cancelled = create([action('pick-up', 'ada', 'bag', 1, 4, {cancelAt: 1})]);
  assert.equal(owner(cancelled.evaluate(5), 'bag'), undefined);
  const committed = create([action('pick-up', 'ada', 'bag', 1, 4, {cancelAt: 3})]);
  assert.equal(owner(committed.evaluate(5), 'bag'), 'ada');
  const interruptedFlight = create([holdBag, action('throw', 'ada', 'bag', 1, 5,
    {trajectory: {to: [650, 180], height: 65}, cancelAt: 4})]);
  assert.ok(interruptedFlight.evaluate(5).actors.get('bag').x < 650);
  near(interruptedFlight.evaluate(5).actors.get('bag').x, interruptedFlight.evaluate(8).actors.get('bag').x);

  const pair = create([action('handshake', 'ada', 'ben', 1, 2)]);
  const contactA = pair.interaction.getAnchor('ada', 'right-hand', 2.2);
  const contactB = pair.interaction.getAnchor('ben', 'right-hand', 2.2);
  near(contactA.x, contactB.x);
  near(contactA.y, contactB.y);

  const sideCast = cast.map(actor => actor.id === 'ada' ? {...actor, view: 'right'} : actor);
  const approach = {id: 'approach-ben', type: 'walk', actor: 'ada', start: 0, duration: 2, params: {to: [220, 295]}};
  const greet = action('greet', 'ada', 'ben', 2.25, 2);
  const departure = {...approach, id: 'depart', start: 5, params: {to: [315, 295]}};
  const greeting = create([approach, greet, departure], {actors: sideCast});
  const beforeGreeting = greeting.evaluate(2.1);
  assert.ok(beforeGreeting.actors.get('ada').rigBody.motionPose);
  const waved = greeting.evaluate(4);
  assert.equal(waved.rigs.get('ada').view, 'front-right');
  assert.equal(waved.actors.get('ada').rigBody?.motionPose, undefined);
  assert.ok(waved.actors.get('ada').rigArms.joints.rightElbow);
  assert.equal(greeting.evaluate(5.5).rigs.get('ada').view, 'right');
  assert.ok(greeting.evaluate(5.5).actors.get('ada').rigBody.motionPose);
  assert.deepEqual(greeting.evaluate(4), waved);

  const jump = {id: 'jump-greeting', type: 'jump', actor: 'ada', start: 2, duration: 4,
    params: {rig: {mode: 'vertical'}}};
  const airborneTime = 2 + 4 * .98 / 2.2;
  const airborne = create([jump, action('greet', 'ada', 'ben', 1.5, 3)], {actors: sideCast}).evaluate(airborneTime);
  const jumpOnly = create([jump], {actors: sideCast}).evaluate(airborneTime);
  assert.equal(airborne.actors.get('ada').rigBody?.motionPose, undefined);
  near(airborne.actors.get('ada').elevation, jumpOnly.actors.get('ada').elevation);
  near(airborne.actors.get('ada').visual.y, -jumpOnly.actors.get('ada').elevation);

  const transitions = create([holdBag], {scenes: [
    {id: 'first', start: 0, end: 5, background: {type: 'solid', color: '#ffffff'}, layers: [{zIndex: 0,
      elements: cast.map(({id}) => ({actor: id, x: 0, y: 0}))}]},
    {id: 'second', start: 5, end: 12, background: {type: 'solid', color: '#eeeeee'},
      transition: {type: 'crossfade', duration: 1}, layers: [{zIndex: 0,
        elements: cast.map(({id}) => ({actor: id, x: id === 'ada' ? 70 : 0, y: 0}))}]}
  ]});
  const crossfade = transitions.evaluate(5.5);
  assert.equal(crossfade.scene.transition, 'crossfade');
  assert.equal(crossfade.outgoingInteraction.attachments.get('bag').parent, 'ada');
  near(crossfade.actors.get('bag').x - crossfade.outgoingInteraction.actors.get('bag').x, 70);

  const rejected = [
    [[action('attach', 'box', 'bag', 0, 0), action('attach', 'bag', 'box', 1, 0, {}, {id: 'cycle'})], /circular attachment/],
    [[holdBag, action('attach', 'box', 'bag', 1, 0, {}, {id: 'second'})], /already attached/],
    [[action('pick-up', 'classic', 'bag', 1, 1)], /unsupported articulated.*Classic/],
    [[action('reach', 'ada', 'missing', 1, 1)], /unknown actor/],
    [[action('enter-vehicle', 'ada', 'bike', 1, 1)], /does not support anchor driver-seat/],
    [[action('reach', 'ada', 'bag', 1, 1, {phases: {engaged: 2}})], /phase seconds/],
    [[action('hand-over', 'ada', 'bag', 1, 1)], /one receiver/],
    [[action('greet', 'ada', 'ben', 1, 1, {participants: [{actor: 'cy', role: 'driver'}]})], /incompatible/],
    [[action('reach', 'ada', 'bag', 1, 1, {callback: 'alert()'})], /unknown field/],
    [[action('reach', 'ada', 'bag', 1, 3), action('pick-up', 'ada', 'box', 2, 1)], /conflicts with reach/],
    [[action('reach', 'ada', 'bag', 1, 1, {}, {direction: 'reverse'})], /forward only/]
  ];
  for (const [actions, reason] of rejected) assert.throws(() => create(actions), reason);

  const check = (actions, time = 2.5) => create(actions).evaluate(time);
  const item = (kind, params = {}) => action(kind, 'ada', 'bag', 1, 1, params);
  const person = kind => action(kind, 'ada', 'ben', 1, 1);
  const bench = (kind, params = {}) => action(kind, 'ada', 'bench', 1, 1, params);
  const simple = ['reach', 'grab', 'pick-up', 'push', 'pull', 'use-object'];
  for (const kind of simple) check([item(kind)]);
  for (const kind of ['greet', 'wave-toward', 'handshake', 'high-five', 'hug', 'hold-hands', 'walk-together', 'assist']) check([person(kind)]);
  for (const kind of ['hold', 'carry', 'put-down', 'drop']) check([holdBag, item(kind)]);
  const dropped = create([holdBag, item('drop')]);
  assert.ok(dropped.evaluate(2.2).actors.get('bag').y > dropped.evaluate(1).actors.get('bag').y);
  assert.equal(owner(check([holdBag, action('receive', 'ben', 'bag', 1, 1, {participants: [{actor: 'ada', role: 'holder'}]})]), 'bag'), 'ben');
  assert.equal(owner(check([holdBag, item('shared-carry', {participants: [{actor: 'ben', role: 'helper'}]})]), 'bag'), 'ada');
  for (const kind of ['lean-on-wall', 'press-button', 'climb-step', 'sit-on-chair', 'sit-on-bench']) check([bench(kind)]);
  assert.equal(check([bench('press-button')]).interaction.objectStates.get('bench').button, 'pressed');
  const door = check([bench('open-door', {part: 'part', angle: .9})]);
  near(door.actors.get('part').rotation, .9);
  assert.equal(check([bench('open-door'), action('close-door', 'ada', 'bench', 2.1, 1)], 3.2)
    .interaction.objectStates.get('bench').door, 'closed');
  for (const kind of ['place-on-surface', 'place-on-table']) {
    assert.equal(owner(check([holdBag, bench(kind, {item: 'bag'})]), 'bag'), 'bench');
  }
  assert.equal(owner(check([holdBag, bench('place-on-table', {item: 'bag'}),
    action('pick-from-table', 'ada', 'bench', 2.1, 1, {item: 'bag'})], 3.2), 'bag'), 'ada');
  for (const kind of ['approach-vehicle', 'open-vehicle-door', 'close-vehicle-door', 'sit-in-driver-seat']) {
    check([action(kind, 'ada', 'car', 1, 1)]);
  }
  const driver = action('sit-in-driver-seat', 'ada', 'car', 0, 1, {attachment: {hideOccupant: false}});
  const bicycle = action('mount-bicycle', 'ada', 'bike', 0, 1);
  assert.ok(check([driver, action('hold-steering-wheel', 'ada', 'car', 1, 2)], 2).rigs.get('ada').skeleton.joints.rightElbow);
  const handlebar = create([bicycle, action('hold-handlebar', 'ada', 'bike', 1, 2)], {debugAnchors: true});
  const handleFrame = handlebar.evaluate(2);
  assert.notDeepEqual(handleFrame.rigs.get('ada').skeleton.joints.rightElbow.rotation,
    handlebar.evaluate(.95).rigs.get('ada').skeleton.joints.rightElbow.rotation);
  assert.equal(owner(check([bicycle, action('dismount-bicycle', 'ada', 'bike', 1, 1)]), 'ada'), undefined);
  assert.equal(owner(check([action('mount-motorcycle', 'ada', 'motorcycle', 0, 1),
    action('dismount-motorcycle', 'ada', 'motorcycle', 1.1, 1)]), 'ada'), undefined);
  for (const [load, unload] of [['load-vehicle', 'unload-vehicle'], ['load-cargo', 'unload-cargo']]) {
    const actions = [action(load, 'ada', 'car', .2, 1, {item: 'bag'}), action(unload, 'ada', 'car', 1.5, 1, {item: 'bag'})];
    assert.equal(owner(check(actions, 1.4), 'bag'), 'car');
    assert.equal(owner(check(actions, 2.6), 'bag'), 'ada');
  }
  for (const kind of ['stack', 'place-inside']) assert.equal(owner(check([action(kind, 'box', 'bag', 1, 0)]), 'bag'), 'box');
  const tow = action('connect-tow', 'car', 'car-two', 1, 0);
  assert.equal(owner(check([tow]), 'car-two'), 'car');
  assert.equal(owner(check([tow, action('disconnect-tow', 'car', 'car-two', 2, 0)]), 'car-two'), undefined);
  assert.equal(new Set(interactionTypes).size, interactionTypes.length);
}
