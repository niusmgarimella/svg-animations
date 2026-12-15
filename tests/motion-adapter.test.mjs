import assert from 'node:assert/strict';
import test from 'node:test';
import {createCharacterRig} from '../engine/characters/character-rig.js';
import {adaptMotionPose, projectIndependentMotion} from '../engine/motions/motion-adapter.js';
import {independentMotionRegistry} from '../engine/motions/motion-registry.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `Expected ${a} near ${b}`);
const length = ([x, y], [a, b]) => Math.hypot(x - a, y - b);

test('the adapter normalizes every provider point and preserves relative geometry', () => {
  const rig = createCharacterRig({preset: 'adult-woman', build: 'athletic'});
  for (const {name, duration, legLength} of independentMotionRegistry.list()) {
    const engine = independentMotionRegistry.create(name);
    const scale = (rig.proportions.thigh + rig.proportions.shin) / legLength;
    for (let i = 0; i <= 60; i++) {
      const frame = engine.sample(duration * i / 60);
      const before = structuredClone(frame);
      const pose = adaptMotionPose(frame, {proportions: rig.proportions, legLength});
      const right = projectIndependentMotion(rig.evaluate({}, 'right'), pose);
      assert.equal(pose.hip[0], 0);
      assert.equal(pose.phase, frame.poseLabel);
      assert.equal(pose.keyframeIndex, frame.keyframeIndex);
      near(Math.max(...pose.legs.flatMap(([, ankle, toe]) => [ankle[1], toe[1]])), -pose.elevation);
      const segments = [
        [[frame.hip.x, frame.hip.y], frame.torso[1], 'pelvis', 'chest'],
        [frame.torso[1], [frame.head.x, frame.head.y], 'chest', 'head']
      ];
      for (const [index, side] of ['right', 'left'].entries()) {
        const leg = frame.legs[index], arm = frame.arms[index];
        segments.push(
          [leg[0], leg[1], side + 'Hip', side + 'Knee'],
          [leg[1], leg[2], side + 'Knee', side + 'Ankle'],
          [leg[2], leg[3], side + 'Ankle', side + 'Foot'],
          [arm[0], arm[1], side + 'Shoulder', side + 'Elbow'],
          [arm[1], arm[2], side + 'Elbow', side + 'Wrist']
        );
      }
      for (const [from, to, fromId, toId] of segments) {
        const a = right.joints[fromId], b = right.joints[toId];
        near(b.x - a.x, (to[0] - from[0]) * scale);
        near(b.y - a.y, (to[1] - from[1]) * scale);
      }
      assert.ok(Object.values(right.joints).every(({x, y, angle, depth}) => [x, y, angle, depth].every(Number.isFinite)));
      assert.ok(right.joints.rightWrist.depth < right.joints.leftWrist.depth);
      assert.deepEqual(frame, before);
    }
  }
});

test('side mirroring preserves foreground depth, anchors, and appearance dimensions', () => {
  const rig = createCharacterRig({height: 115});
  const frame = independentMotionRegistry.create('sprint').getPose(2);
  const pose = adaptMotionPose(frame, {proportions: rig.proportions, legLength: 102});
  const rightReference = rig.evaluate({}, 'right');
  const rightBefore = structuredClone(rightReference);
  const right = projectIndependentMotion(rightReference, pose);
  const left = projectIndependentMotion(rig.evaluate({}, 'left'), pose);
  const pairs = ['pelvis', 'chest', 'head', 'leftShoulder', 'rightKnee', 'leftFoot', 'rightWrist'];
  for (const id of pairs) {
    const opposite = id.startsWith('left') ? 'right' + id.slice(4) : id.startsWith('right') ? 'left' + id.slice(5) : id;
    near(left.joints[opposite].x, -right.joints[id].x);
    near(left.joints[opposite].y, right.joints[id].y);
    near(left.joints[opposite].depth, right.joints[id].depth);
  }
  assert.equal(right.proportions, rig.proportions);
  assert.equal(right.anchors['left-hand'].x, right.joints.leftHand.x);
  assert.equal(left.anchors.head.x, left.joints.head.x);
  assert.deepEqual(rightReference, rightBefore);
  assert.throws(() => projectIndependentMotion(rig.evaluate({}, 'front'), pose), /left or right/);
});

test('rig height changes local scale and jump lift appears once without preview travel', () => {
  const rig = createCharacterRig({height: 95});
  const larger = createCharacterRig({height: 190});
  const forward = independentMotionRegistry.create('jump', {mode: 'forward', height: 65, distance: 260});
  const vertical = independentMotionRegistry.create('jump', {mode: 'vertical', height: 65, distance: 0});
  const level = independentMotionRegistry.create('jump', {mode: 'vertical', height: 0});
  const options = {proportions: rig.proportions, legLength: 102};
  const peak = adaptMotionPose(forward.sample(.95), options);
  const still = adaptMotionPose(level.sample(.95), options);
  const bigger = adaptMotionPose(forward.sample(.95), {...options, proportions: larger.proportions});
  assert.deepEqual(peak, adaptMotionPose(vertical.sample(.95), options));
  near(still.hip[1] - peak.hip[1], peak.elevation);
  near(length(bigger.arms[0][0], bigger.arms[0][1]), 2 * length(peak.arms[0][0], peak.arms[0][1]));
  near(bigger.elevation, 2 * peak.elevation);
  near(mathFloor(peak), -peak.elevation);
  near(mathFloor(still), 0);
  assert.deepEqual(projectIndependentMotion(rig.evaluate({}, 'right'), peak).groundContact, []);
});

function mathFloor(pose) {
  return Math.max(...pose.legs.flatMap(([, ankle, toe]) => [ankle[1], toe[1]]));
}
