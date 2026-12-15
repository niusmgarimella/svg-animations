# Motion and locomotion

Schedule grounded travel, transforms and poses on declared actors. Start with independent locomotion for new side-view characters.

## Independent motion providers

Omit `rig.provider` or set it to `"auto"` on a motion. Use `params.rig` on a Timeline action. Automatic mode selects independent motion for compatible Stick, Rounded and diagnostic rigs in the `left` or `right` view. It can select legacy for sprite actors, other views or rigs, authored joint rotations or limits, legacy tuning, and overlapping legacy arm or head actions. Explicit `"independent"` reports an incompatibility as a validation error. Explicit `"legacy"` uses the original implementation and its tuning. Sprint has one provider, Sprinting V01. Invalid values and options that the resolved provider cannot use are validation errors.

Independent providers own a complete pose, including arms and head. The adapter scales provider geometry uniformly to the rig's combined thigh and shin length. Existing standalone HTML files carry their original player. If you manually regenerate a story with an omitted selector, the current default applies.

```json
{
  "id": "sprint",
  "type": "sprint",
  "actor": "runner",
  "start": 10,
  "duration": 5,
  "params": {"to": [845, 423], "rig": {"speed": 1}}
}
```

| Motion | Provider | Native timing | Options under `rig` |
| --- | --- | --- | --- |
| `walk` | Walking V09 | 1.4 s cycle | `speed` |
| `run` | Running V01 | 0.88 s cycle | `speed` |
| `sprint` | Sprinting V01 | 0.64 s cycle | `speed` |
| `jump` | Jumping V01 | 2.2 s action | `mode` (`forward` or `vertical`), `height`, `distance` |

Locomotion samples clip-local elapsed seconds multiplied by positive `speed` (default 1). Keep the resulting sample time finite. The clip holds its last sampled pose when it ends. Use `autoFace: false` to hold an authored side view on a path whose tangent would select an unsupported view. Authored repeats, reverse actions and ping-pong follow the existing scheduling rules. At a reversed endpoint the provider samples the start of its native action.

## Independent jump settings

Jumping maps the full clip to its native action duration, including preparation and recovery. It holds the standing pose after the action. Use side projection.

```json
{
  "id": "forward-jump",
  "actor": "jumper",
  "type": "jump",
  "start": 15,
  "duration": 4,
  "rig": {"mode": "forward", "height": 65, "distance": 260}
}
```

Mode defaults to `forward`. The nonnegative `height` defaults to 65 provider units. Supply either `rig.height` or the clip-level `height`. `rig.distance` is nonnegative. The adapter normalizes elevation to rig units and the renderer applies actor and layer scale. A jump reports its actor-scaled `elevation` with a neutral `visual` transform because lift is already in the local pose. Motion Engine drives the world position from flight progress. An authored path, destination, displacement, or position track controls the ground travel. Otherwise a forward jump creates a side-facing position track of `distance` world units (default 260). Vertical mode contributes zero ground travel and requires stationary position tracks. Independent jumps use native take-off, landing and recovery poses.

## Motion Engine

Declare clips in a story’s `motions` array or in [Timeline actions](TIMELINE-REFERENCE.md#timeline-engine). Motion coordinates are in actor units and are composed with the actor's placement in a scene layer. The player runs motion evaluation before the Scene Engine paints, then passes the result to the Actor Engine as render-time overrides.

```json
{
  "id": "walk-there-and-back",
  "actor": "pedestrian",
  "type": "walk",
  "start": 0,
  "duration": 3,
  "from": [790, 1060],
  "to": [310, 1060],
  "autoFace": "directional",
  "repeat": 1,
  "pingPong": true
}
```

| Field | Shape and rules |
| --- | --- |
| `id`, `actor`, `type` | Required motion ID, declared actor ID, and motion type. Motion IDs are unique and accept lowercase letters, digits, hyphens, and underscores. |
| `start`, `duration` | Required start in story seconds and positive duration of one cycle. Evaluation is bounded by the story length. |
| `from`, `to` | Position motions use `[x, y]`. Rotate and in-place turn use radians. Scale and fade use numeric values. Flip, appear, and disappear use booleans. Omitted starts use the actor state resolved at that motion's start. A positional motion can use a path or position keyframes. |
| `initial`, `final` | Optional actor-state patches. Initial supplies starting values and holds channels the motion leaves free. Final overrides the sampled state at natural completion. An infinite or truncated motion has no natural completion within the story. |
| `keyframes` | Optional ordered `[{at, state}]` with distinct progress values in `[0, 1]`. Numeric channels interpolate independently. Discrete channels change at their keyframes. |
| `easing` | `linear`, `ease-in`, `ease-out`, `ease-in-out`, `bounce`, `elastic`, or `step`. Acceleration defaults to quadratic ease-in. Deceleration, braking, and stop default to quadratic ease-out. Other motions default to linear. |
| `repeat`, `loop`, `pingPong` | Repeat counts extra cycles and defaults to zero. Use `"infinite"` or `loop: true` with repeat omitted to repeat until story end. `pingPong: true` reverses every other cycle. A cycle boundary starts the next cycle. |
| `autoFace` | `true` uses the actor's starting perspective, `"directional"` resolves a directional view, `"top"` requests top-down artwork, and `false` disables automatic facing. Walk, run, and vehicle travel default to automatic facing. An unavailable automatically requested view retains the starting view. An unavailable explicit view is a validation error. |
| `axis`, `height`, `rate` | Flip uses axis `"x"` by default and also accepts `"y"`. Legacy jumps default to a height of 40 units. Sit and stand use a 12-unit posture offset when seated art is unavailable. Legacy `rate` sets walk/run steps or dance sways per second. Legacy walk defaults to 2 and run to 4. |

State patches and keyframes accept `x`, `y`, `rotation`, `scale`, `opacity`, `visible`, `flipX`, `flipY`, `view`, `facingDirection`, `pose`, `gesture`, and `expression`. Pose, gesture, view and expression values use the Actor Engine's rules. Use `expression: null` to clear an expression.

| Motion types | Behavior |
| --- | --- |
| `move`, `rotate`, `scale`, `flip`, `fade`, `appear`, `disappear` | Transform and visibility channels. By default, appear shows at start, disappear hides at completion, and flip toggles at completion. |
| `walk`, `run`, `sprint`, `jump`, `sit`, `stand`, `wave`, `dance` | Walk, run, sprint and jump select independent providers automatically for compatible rigs. Legacy walk and run cycle compatible stride sprites. Jump evaluates ground travel and elevation independently. Sit and stand use a registered seated pose or interpolate a posture offset and scale. Wave selects an existing gesture. Dance sways the actor and cycles compatible stride sprites. |
| `drive`, `accelerate`, `decelerate`, `brake`, `reverse`, `turn`, `stop`, `path` | Travel to a point or along a path. Turn can also interpolate rotation in place. Reverse keeps top-down vehicles facing opposite their travel direction. Stop holds position when no target is supplied. |

| Path type | Required path fields |
| --- | --- |
| `linear` | `from`, `to` points. |
| `quadratic` | `from`, `control`, `to` points. |
| `cubic` | `from`, `control1`, `control2`, `to` points. |
| `circular` | `center`, positive `radius`, `startAngle`, `endAngle` in radians, measured clockwise from the right in Canvas coordinates. |
| `waypoints` | `points` array. Travel is distributed by segment length. |
| `zigzag` | `from`, `to`, positive `amplitude`, and an integer `teeth` from 1 to 1000. |
| `custom` | `segments` array of connected paths from the rows above. Each segment receives an equal share of the cycle. |

Import from [engine/core/motion-engine.js](../engine/core/motion-engine.js).

| Method | Behavior |
| --- | --- |
| `createMotionEngine(motions, {duration, actors})` | Validates and compiles motions against an Actor Engine. |
| `validateMotionConfig(motions, options)` | Returns the configuration or throws a validation error. |
| `engine.evaluate(time)` | Returns a map of actor IDs to state patches. It reads absolute time without advancing or mutating actor state. Compatible channels combine. The latest start wins within a channel, with JSON order breaking ties. Completed motions hold their terminal channels. |
| `engine.getAssetRequirements()` | Returns the registry IDs and configured sprite selections used to preload candidate views, poses, gestures, and expressions. |
| `easeMotion(name, progress)`, `sampleMotionPath(path, progress)` | Sample easing or geometry independently at progress clamped to `[0, 1]`. |

## Jumps

The following fields describe legacy sprite and rig trajectories. For Jumping V01 use [independent jump settings](#independent-jump-settings).

```json
{
  "id": "hop-back",
  "actor": "pedestrian",
  "type": "jump",
  "start": 1,
  "duration": 1.8,
  "height": 120,
  "displacement": [-180, 0],
  "projection": "side",
  "takeoffPose": "stride-left",
  "landingPose": "stride-right",
  "landing": {"duration": 0.25, "squash": 0.25, "stretch": 0.12}
}
```

| Jump field | Behavior |
| --- | --- |
| `duration`, `height` | Duration is the total time per jump, including any landing recovery. Height is the peak elevation in actor units and defaults to 40. The elevation arc uses elapsed flight time. Easing controls ground travel. |
| `displacement` | Optional signed ground-plane `[dx, dy]`, defaulting to `[0, 0]` for a jump in place. Choose the sign relative to the actor's facing for forward and backward jumps. Use both axes for a diagonal jump. An optional `from` sets the launch position. Use a `to` point, path, or positional keyframes as an alternative to `displacement`. Jumping preserves the facing direction by default. |
| `projection` | `"side"` lifts the sprite straight up. `"top"` leaves its screen anchor at the ground point and scales it by `1 + 0.001 × elevation`. Projection defaults to top for top-down artwork and side otherwise. Use `{axis: [dx, dy], scale?}` for a custom perspective. The axis specifies screen offset per unit of elevation, and the optional nonnegative scale coefficient defaults to zero. |
| `takeoffPose`, `landingPose` | Optional registered poses. The takeoff pose applies during the first 15% of flight. The landing pose starts at contact and holds through recovery and after the final jump until another motion changes it. |
| `landing` | Optional `{duration?, squash?, stretch?}` for compression and rebound at zero elevation, around the sprite anchor. Recovery defaults to the shorter of 0.24 seconds or one fifth of the cycle. Compression defaults to 0.22 and must be in `[0, 1)`. Rebound defaults to 0.12 and must be nonnegative. A landing pose on its own reserves recovery time without deformation. |

Use `repeat` for additional jumps, `loop` for bounded continuous repetition, and `pingPong` to alternate the direction of ground travel on repeated moving jumps. Each cycle takes off, follows its own height arc, and lands. An in-place jump leaves the ground position available to other motion channels. At rest the elevation and visual offset return to zero.

`evaluate(time)` exposes jump height as `elevation` and the projected rendering transform as `visual` with `x`, `y`, `scaleX`, and `scaleY`. The Actor Engine applies these only when it draws. Motion `x` and `y` remain ground-plane values. See the [five-scene jump demo](../stories/jump-motion-demo.json).

## Legacy rig gait settings

Legacy rig poses drive joints while Motion Engine supplies paths, ground travel, and jump elevation. `sit`, `stand`, and `wave` use the shared pose library. A rig walk or run with no destination stays in place. `params.rig` accepts `variant`, `speed`, `strideLength`, `armSwing`, `kneeBend`, `elbowBend`, `bodyLean`, and `cycleDuration`. The gait controls change the skeleton phase and pose. Motion path, duration and easing determine world speed. Existing `rate` can set gait cadence, and jump actions retain their takeoff pose, landing pose, and recovery settings.

The legacy walking and running gait uses a stance phase with a backward foot sweep and a swing phase with knee flexion and forward reach. The view projects the same model-space motion for Stick and Rounded. With `strideLength` omitted, straight travel with linear or quadratic easing derives the stance sweep from distance, cadence, and the actor's starting scale. Reach is bounded by leg length and cadence can increase up to twice the preferred rate for fast travel. An explicit `strideLength` sets the fore-aft sweep in rig units and retains the authored cadence. Curved and segmented paths use the time-based gait. In-place variants also use the time-based gait.

## Provider registry and adapter

[Motion Registry](../engine/motions/motion-registry.js) exposes `register(name, factory, metadata?)`, `has(name)`, `get(name)`, `create(name, options?)`, and `list()`. Motion Engine creates a provider per compiled clip. [Motion Adapter](../engine/motions/motion-adapter.js) uses `adaptMotionPose(frame, {proportions, legLength})` to normalize around the hip X coordinate and the foot support line. Actor Engine uses `projectIndependentMotion(skeleton, pose)` to update the existing skeleton packet, with joint names, attachment anchors and near/far depth for each side view. Left-facing projection mirrors once. The existing renderers draw the packet with the actor's appearance.

Call `getMotionProviders()` on the compiled Motion Engine or Timeline Engine to read the provider selected for each motion instance. Each record provides the motion ID, actor, type, requested and resolved providers, engine version, native duration, compatibility and any fallback reason. Timeline records also provide `actionId`. Legacy version and native duration are `null` because legacy motion uses several implementations with different timing.

The [default-provider demo story](../stories/default-motion-provider-demo.json) covers omitted selectors, explicit selections and a view-based fallback. Its [standalone export](../exports/default-motion-provider-demo.html) embeds the provider registry, adapter, four engines and shared utilities locally. Build it with `node generate.mjs stories/default-motion-provider-demo.json`.

## Shared utilities for independent motion engines

Walking V09, Running V01, Sprinting V01, and Jumping V01 live under `engine/motions/` and import the utilities under `engine/motions/shared/`. Each engine owns its keyframes, timing, configuration defaults, posture, arm parameters, lift rules, phase names, and public frame format. Running and Sprinting interpolate lift from their keyframes. Jumping uses the trajectory utility for lift and horizontal position. The [independent provider integration](#independent-motion-providers) reuses these engines through the Motion Registry.

| File | Exports and responsibilities |
| --- | --- |
| `motion-math.js` | `degToRad(degrees)`, `lerp(a, b, t)`, `smoothstep(t)`, and `clamp(value, min, max)`. Smoothstep evaluates its polynomial on the supplied input. |
| `motion-kinematics.js` | `calculateLeg(options)` returns hip-relative knee, ankle, and toe offsets as `{x, y, ax, ay, tx, ty}`. `calculateArm(options)` returns `{shoulder, elbow, wrist}` points. Leg and shoulder angles are in degrees. The elbow offset is in radians. Both functions use `degToRad` and accept explicit limb lengths. |
| `motion-keyframes.js` | `createMirroredCycle(base)` appends poses with swapped legs and negated arm angles, retaining lift and pose references with the original shallow ownership. `sampleCyclicKeyframes(poses, time, cycleDuration, options?)` returns `{index, nextKeyframeIndex, interpolation, a, b}`. Walking enables `wrapNegative` for signed playback times. `sampleTimedKeyframes(poses, time, duration, options?)` returns the same fields plus the bounded `time` for nonuniform jump keyframes. Both samplers accept `fixedIndex` for direct pose selection and use the original smoothstep interpolation. Treat sampled keyframes as read-only. The engines' public `getKeyframes()` methods return fresh copies. |
| `motion-ground.js` | `calculateHipY({groundY, legs, lift, groundOffset})` aligns the lowest ankle or toe to the ground with the selected lift and a default offset of four. |
| `motion-trajectory.js` | `calculateParabolicTrajectory({time, takeoffTime, airborneDuration, height, distance, centerX})` uses `clamp` and returns `{flight, lift, x}`. Jumping supplies zero distance for vertical mode. |

The preview builders follow each engine's local imports and inline each dependency once. The generated HTML runs directly from a file URL. Regression tests execute the embedded scripts and exercise their Canvas drawing and playback controls. The [parity suite](../tests/motion-engine-parity.test.mjs) compares complete public frames with the pre-refactor fixture at fixed poses, exact keyframes, intermediate times, cycle boundaries, multiple cycles, and forward and vertical jump phases. It requires exact numeric and metadata equality, including signed zero.

[Motion tests](../test-motion-engine.mjs) · [Independent integration tests](../tests/central-motion-integration.test.mjs) · [Adapter tests](../tests/motion-adapter.test.mjs)
