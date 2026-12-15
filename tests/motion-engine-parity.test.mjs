import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {JumpingEngine, JUMP_CONFIG} from '../engine/motions/jumping-engine.js';
import {RunningEngine, RUN_CONFIG} from '../engine/motions/running-engine.js';
import {SprintingEngine, SPRINT_CONFIG} from '../engine/motions/sprinting-engine.js';
import {WalkingEngine, WALK_CONFIG} from '../engine/motions/walking-engine.js';

// Captured from the four original engines before any utility extraction.
const baseline = JSON.parse(
  gunzipSync(readFileSync(new URL('./fixtures/independent-motion-baseline.json.gz', import.meta.url))),
  (_, value) => value?.$negativeZero === true ? -0 : value
);

for (const [name, Engine, config] of [
  ['walking', WalkingEngine, WALK_CONFIG],
  ['running', RunningEngine, RUN_CONFIG],
  ['sprinting', SprintingEngine, SPRINT_CONFIG],
  ['jumping', JumpingEngine, JUMP_CONFIG]
]) {
  test(`${name} matches the pre-refactor baseline exactly`, t => {
    assert.deepEqual(config, baseline[name].config);
    assert.ok(Object.isFrozen(config));

    let frameCount = 0;
    for (const [caseIndex, {options, duration, keyframes, fixed, samples}] of baseline[name].cases.entries()) {
      const engine = new Engine(options);
      const actualDuration = name === 'jumping' ? engine.getDuration() : engine.getCycleDuration();
      assert.equal(actualDuration, duration);
      assert.deepEqual(engine.getKeyframes(), keyframes);

      // Each public keyframe call supplies fresh data, including the angle arrays.
      const exposed = engine.getKeyframes();
      exposed[0].a[0] = 999;
      exposed[0].b[0] = 999;
      exposed[0].arm = 999;
      if ('lift' in exposed[0]) exposed[0].lift = 999;
      assert.deepEqual(engine.getKeyframes(), keyframes);

      for (const [index, expected] of fixed.entries()) {
        assert.deepEqual(engine.getPose(index), expected, `case ${caseIndex}, fixed pose ${index}`);
      }
      for (const [time, expected] of samples) {
        assert.deepEqual(engine.sample(time), expected, `case ${caseIndex}, time ${Object.is(time, -0) ? '-0' : time}`);
      }
      frameCount += fixed.length + samples.length;
    }
    t.diagnostic(`${frameCount} complete frames matched exactly. Maximum numeric difference 0.`);
  });
}
