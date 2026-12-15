import assert from 'node:assert/strict';
import test from 'node:test';
import {MotionRegistry, independentMotionRegistry} from '../engine/motions/motion-registry.js';
import {WalkingEngine} from '../engine/motions/walking-engine.js';
import {RunningEngine} from '../engine/motions/running-engine.js';
import {SprintingEngine} from '../engine/motions/sprinting-engine.js';
import {JumpingEngine} from '../engine/motions/jumping-engine.js';

test('registry resolves factories, isolates metadata lists and reports duplicate or unknown names', () => {
  const registry = new MotionRegistry();
  const views = ['right'];
  assert.equal(registry.register('test', options => ({...options}), {version: 'V01', views}), registry);
  views.push('left');
  assert.equal(registry.has('test'), true);
  assert.equal(registry.has('other'), false);
  assert.equal(registry.get('other'), undefined);
  assert.deepEqual(registry.get('test').views, ['right']);
  assert.deepEqual(registry.create('test', {mode: 'vertical'}), {mode: 'vertical'});
  assert.throws(() => registry.register('test', () => ({})), /already registered/);
  assert.throws(() => registry.register('invalid name', () => ({})), /Invalid motion provider name/);
  assert.throws(() => registry.register('other', {}), /factory/);
  assert.throws(() => registry.create('missing'), /Unknown motion provider/);
  registry.list().pop();
  assert.equal(registry.list().length, 1);
});

test('built-in metadata describes the native providers and their capabilities', () => {
  assert.deepEqual(independentMotionRegistry.list().map(({name}) => name), ['walk', 'run', 'sprint', 'jump']);
  for (const [name, Engine, version, category, duration] of [
    ['walk', WalkingEngine, 'V09', 'locomotion', 1.4],
    ['run', RunningEngine, 'V01', 'locomotion', .88],
    ['sprint', SprintingEngine, 'V01', 'locomotion', .64],
    ['jump', JumpingEngine, 'V01', 'action', 2.2]
  ]) {
    const metadata = independentMotionRegistry.get(name);
    assert.equal(metadata.version, version);
    assert.equal(metadata.category, category);
    assert.equal(metadata.duration, duration);
    assert.equal(metadata.cyclic, category === 'locomotion');
    assert.deepEqual(metadata.views, ['left', 'right']);
    assert.ok(metadata.capabilities.includes('joint-coordinates'));
    assert.ok(Object.isFrozen(metadata));
    assert.ok(independentMotionRegistry.create(name) instanceof Engine);
  }
  assert.deepEqual(independentMotionRegistry.get('jump').configuration, ['mode', 'height', 'distance']);
  assert.deepEqual(independentMotionRegistry.get('walk').configuration, ['speed']);
});

test('provider instances keep independent settings for each compiled action', () => {
  const forward = independentMotionRegistry.create('jump', {mode: 'forward', height: 40, distance: 90});
  const vertical = independentMotionRegistry.create('jump', {mode: 'vertical', height: 120, distance: 200});
  assert.notEqual(forward, vertical);
  assert.ok(Math.abs(forward.sample(.95).lift - 40) < 1e-12);
  assert.ok(Math.abs(vertical.sample(.95).lift - 120) < 1e-12);
  assert.equal(forward.sample(1.65).distance, 90);
  assert.equal(vertical.sample(1.65).distance, 0);
  assert.notEqual(independentMotionRegistry.create('walk'), independentMotionRegistry.create('walk'));
});
