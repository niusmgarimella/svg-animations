import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createActorEngine} from './engine/core/actor-engine.js';
import {loadAssetRegistry, svgMarkup, svgProperties} from './engine/asset-registry.mjs';
import {generate, validate} from './generate.mjs';

const person = {
  id: 'walker', asset: 'man', view: 'front', x: 10, y: 20, scale: 2, rotation: 0.3, opacity: 0.6,
  appearance: {clothing: '#AA5533', skin: '#C89F83', hair: '#392017'},
  pose: 'stride-left', expression: 'happy',
  attachments: [{id: 'bag', asset: 'shopping-bag', anchor: 'hand', x: 2, scale: 0.7}]
};
const car = {id: 'car', asset: 'car-blue', view: 'top', x: 200};
const phone = {id: 'phone', asset: 'mobile-phone', x: 30};

function recordingContext() {
  const saved = [], calls = [];
  const ctx = {
    globalAlpha: 0.8,
    save() { saved.push(this.globalAlpha); calls.push(['save']); },
    restore() { this.globalAlpha = saved.pop(); calls.push(['restore']); },
    translate: (...args) => calls.push(['translate', ...args]),
    rotate: value => calls.push(['rotate', value]),
    scale: (...args) => calls.push(['scale', ...args])
  };
  return {ctx, calls, saved};
}

function testActorState(registry) {
  const {ctx, calls, saved} = recordingContext();
  const actors = createActorEngine([person, car, phone], {
    registry,
    drawAsset: (ctx, selection, pose) => calls.push(['sprite', selection.id, pose, ctx.globalAlpha])
  });
  assert.equal(actors.getActor('none'), undefined);
  assert.deepEqual(actors.getAvailableViews('walker'), ['front', 'back', 'left', 'right', 'top',
    'front-left', 'front-right', 'back-left', 'back-right']);
  assert.deepEqual(actors.getAvailableViews('car'), ['top']);
  assert.deepEqual(actors.getAvailableViews('phone'), ['front']);
  assert.equal(actors.resolveViewAsset('car', 'front'), undefined);
  assert.throws(() => actors.setView('car', 'front'), /has no artwork for front/);

  actors.renderActor(ctx, 'walker');
  assert.deepEqual(calls.slice(0, 4), [['save'], ['translate', 10, 20], ['rotate', 0.3], ['scale', 2, 2]]);
  assert.deepEqual(calls.filter(([type]) => type === 'sprite').map(([, name]) => name), ['man', 'happy', 'shopping-bag']);
  const initialFrame = [...calls];
  assert.equal(calls.find(([, id]) => id === 'shopping-bag')[2].x, -5.2);
  assert.equal(calls.find(([, id]) => id === 'shopping-bag')[2].y, 4.5);
  assert.equal(ctx.globalAlpha, 0.8);
  assert.equal(saved.length, 0);

  const snapshot = actors.snapshot();
  actors.setFacingDirection('walker', 'up-right');
  actors.setView('walker', 'right');
  assert.equal(actors.getView('walker'), 'right');
  assert.equal(actors.getActor('walker').rotation, 0.3);
  assert.equal(actors.getActor('walker').facingDirection, 'up-right');
  const right = actors.resolveViewAsset('walker');
  assert.equal(right.mirrored, true);
  assert.deepEqual(right.selection.config, {
    clothing: '#aa5533', hair: '#392017', pose: 'stride-left', skin: '#c89f83', view: 'left'
  });
  assert.equal(actors.resolveViewAsset('walker', 'top').selection.config.pose, 'stride-left');
  assert.equal(actors.getView('walker'), 'right');
  calls.length = 0;
  actors.renderActor(ctx, 'walker');
  assert.ok(calls.some(call => call[0] === 'scale' && call[1] === -2 && call[2] === 2));
  assert.deepEqual(calls.filter(([type]) => type === 'sprite').map(([, name]) => name), ['man', 'shopping-bag']);
  assert.equal(calls.find(([, id]) => id === 'shopping-bag')[2].x, -2.5);
  actors.flipActor('walker');
  actors.flipActor('walker', 'y');
  calls.length = 0;
  actors.renderActor(ctx, 'walker');
  assert.ok(calls.some(call => call[0] === 'scale' && call[1] === 2 && call[2] === -2));
  for (const view of ['top', 'back', 'back-left', 'back-right', 'front-left', 'front-right']) {
    actors.setView('walker', view);
    assert.ok(!actors.getAssetSelections().some(({id}) => id === 'happy'));
  }
  actors.setView('walker', 'front');
  assert.ok(actors.getAssetSelections().some(({id}) => id === 'happy'));

  assert.equal(actors.detachObject('walker', 'no-such-prop'), false);
  assert.equal(actors.detachObject('walker', 'bag'), true);
  actors.attachObject('walker', {id: 'helmet', asset: 'helmet', x: 10});
  assert.equal(actors.getActor('walker').attachments[0].asset, 'helmet');
  assert.throws(() => actors.attachObject('walker', {id: 'helmet', asset: 'helmet'}), /duplicate attachment ID/);
  const detached = actors.getActor('walker');
  detached.attachments.length = 0;
  assert.equal(actors.getActor('walker').attachments.length, 1);
  assert.equal(actors.removeActor('walker'), true);
  assert.equal(actors.removeActor('walker'), false);
  assert.equal(actors.createActor(person).id, 'walker');
  assert.throws(() => actors.createActor(person), /duplicate actor ID/);
  actors.reset(snapshot);
  calls.length = 0;
  actors.renderActor(ctx, 'walker');
  assert.deepEqual(calls, initialFrame);
  actors.updateActor('walker', {visible: false});
  calls.length = 0;
  actors.render(ctx);
  assert.deepEqual(calls.filter(([type]) => type === 'sprite').map(([, name]) => name), ['car-blue', 'mobile-phone']);
  actors.reset();
  assert.deepEqual(actors.snapshot(), snapshot);
  assert.throws(() => actors.reset([person, person]), /duplicate actor ID/);
  assert.deepEqual(actors.snapshot(), snapshot);

  const failed = createActorEngine([person], {registry, drawAsset() { throw Error('draw failed'); }});
  assert.throws(() => failed.renderActor(ctx, 'walker'), /draw failed/);
  assert.equal(saved.length, 0);
  assert.equal(ctx.globalAlpha, 0.8);
}

function testValidationAndArtwork(registry) {
  for (const [patch, message] of [
    [{asset: 'missing'}, /asset: unknown asset/],
    [{view: 'three-quarter'}, /view: unknown view/],
    [{facingDirection: 'front'}, /facingDirection/],
    [{pose: 'run'}, /no view supports pose/],
    [{appearance: {clothing: 'purple'}}, /Invalid SVG property/],
    [{appearance: {pose: 'standing'}}, /use the actor pose field/],
    [{expression: 'helmet'}, /expected an expression asset/],
    [{attachments: [{id: 'thing', asset: 'helmet', anchor: 'foot'}]}, /unknown anchor/],
    [{attachments: [{id: 'face', asset: 'happy'}]}, /actor expression field/],
    [{opacity: 1.2}, /opacity/], [{rotation: Infinity}, /rotation/], [{x: null}, /\.x/],
    [{flipY: 'yes'}, /flipY/]
  ]) assert.throws(() => createActorEngine([{...person, ...patch}], {registry}), message);
  const badRegistry = new Map(registry);
  const asset = registry.get('man');
  badRegistry.set('man', {...asset, actorViews: {
    default: 'right', views: {left: {}, right: {mirrorOf: 'left'}}
  }});
  assert.throws(() => createActorEngine([{id: 'p', asset: 'man'}], {registry: badRegistry}), /explicitly mirrorable/);

  const distinctRegistry = new Map(registry);
  distinctRegistry.set('man', {...asset, actorViews: {default: 'front', views: {
    front: {asset: 'man-front', config: {view: 'front'}, poses: ['standing']},
    top: {}
  }}});
  distinctRegistry.set('man-front', {...asset, id: 'man-front', defaults: {...asset.defaults, clothing: '#123456'}});
  const distinct = createActorEngine([{...person, attachments: [], view: 'top'}], {registry: distinctRegistry});
  assert.equal(distinct.resolveViewAsset('walker', 'front').selection.id, 'man-front');
  assert.equal(distinct.resolveViewAsset('walker', 'front').selection.config.clothing, '#aa5533');
  assert.equal(distinct.resolveViewAsset('walker', 'front').selection.config.pose, undefined);
  distinct.setView('walker', 'front');
  assert.equal(distinct.getActor('walker').pose, 'stride-left');
  assert.ok(distinct.getAssetIds().includes('man-front'));

  for (const id of ['man', 'woman']) {
    const actor = createActorEngine([{id, asset: id, appearance: person.appearance}], {registry});
    const asset = registry.get(id);
    const art = view => {
      const {selection} = actor.resolveViewAsset(id, view);
      return svgMarkup(asset, asset.implementation, svgProperties(asset, selection.config));
    };
    const [front, back, left, top, diagonal] = ['front', 'back', 'left', 'top', 'front-left'].map(art);
    assert.equal(new Set([front, back, left, top, diagonal]).size, 5);
    for (const markup of [front, back, left, top, diagonal]) {
      assert.match(markup, /#aa5533/);
      assert.match(markup, /#c89f83/);
      assert.doesNotMatch(markup, /undefined|NaN/);
    }
    assert.equal(art('left'), art('right'));
  }
}

async function testActorExport(work) {
  const story = {
    template: 'scene-engine', title: 'Actors in Canvas', resolution: {width: 540, height: 960},
    actors: [person, car, {...person, id: 'leaving', view: 'back-right'}],
    scenes: [
      {id: 'opening', start: 0, end: 2, background: {type: 'solid', color: '#112233'},
        layers: [{zIndex: 0, elements: [{actor: 'car', x: 0, y: 0}, {actor: 'walker', x: 90, y: 90}]}]},
      {id: 'reverse', start: 2, end: 4, background: {type: 'solid', color: '#112233'},
        layers: [{zIndex: 0, elements: [{actor: 'leaving', x: 90, y: 90}]}]}
    ]
  };
  assert.throws(() => validate({...story, actors: [person]}), /\.actor: expected a declared actor ID/);
  const input = path.join(work, 'actor-fixture.json');
  fs.writeFileSync(input, JSON.stringify(story));
  const html = fs.readFileSync(generate(input, path.join(work, 'actor-fixture.html')), 'utf8');
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.equal(html.match(/"characters\/character":function/g).length, 1);
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]+(?:src|href)=/);
  const images = [], draws = [];
  const {ctx} = recordingContext();
  const canvas = new Proxy({...ctx, drawImage: image => draws.push(image.src)}, {
    get: (target, key) => target[key] ?? (() => {})
  });
  const elements = {c: {getContext: () => canvas}, pp: {}, rp: {}, snd: {}, seek: {}, tm: {},
    hint: {style: {}, setAttribute() {}}};
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document: {getElementById: id => elements[id]}, window: {}, addEventListener() {},
    performance: {now: () => 0},
    Image: class { async decode() { images.push(this.src); } }
  });
  await new Promise(setImmediate);
  assert.equal(elements.pp.disabled, false);
  assert.equal(images.length, 5);
  assert.equal(draws.length, 4);
  assert.ok(draws[0].startsWith('data:image/png'));
  const first = draws.slice();
  draws.length = 0;
  elements.seek.value = '250';
  elements.seek.oninput();
  assert.equal(draws.length, 2);
  draws.length = 0;
  elements.seek.value = '0';
  elements.seek.oninput();
  assert.deepEqual(draws, first);
}

export async function testActorEngine(work) {
  const registry = loadAssetRegistry();
  testActorState(registry);
  testValidationAndArtwork(registry);
  await testActorExport(work);
}
