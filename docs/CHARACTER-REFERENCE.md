# Actors and character rigs

Use registered sprite actors or articulated characters for reusable scene participants. Check anatomy, poses, expressions and anchors in [Character Preview](../assets/character-preview.html).

## Actor Engine

Add a definition to the story's `actors` array and place it in a layer using `{"actor":"pedestrian","x":540,"y":800,"scale":4}`.

```json
{
  "id": "pedestrian",
  "asset": "woman",
  "view": "front",
  "facingDirection": "up",
  "appearance": {"clothing": "#427884", "skin": "#bb805f"},
  "pose": "stride-left",
  "expression": "happy",
  "attachments": [
    {"id": "bag", "asset": "shopping-bag", "anchor": "hand", "x": -2, "scale": 0.55}
  ]
}
```

| Field | Shape and rules |
| --- | --- |
| `id`, `asset`, `rig` | Supply a unique lowercase actor ID and one of a registered PNG or SVG asset ID and an opt-in [Character Rig](#character-rig) definition. IDs can contain digits, hyphens and underscores after the first character. |
| `x`, `y`, `rotation`, `scale`, `opacity`, `visible`, `flipX`, `flipY` | Default to `0, 0, 0, 1, 1, true, false, false`. Rotation is clockwise in radians. Scale is positive and opacity is between zero and one. A scene-layer transform is applied around the actor's own coordinate system. |
| `view`, `facingDirection` | View selects artwork. Facing direction is independent state for motion and defaults to `up`. Supported headings are `up`, `up-right`, `right`, `down-right`, `down`, `down-left`, `left`, and `up-left`. |
| `appearance`, `pose` | Appearance uses registered SVG properties such as clothing, skin, hair, and gesture. Set poses through the separate `pose` field. The requested pose is retained when a view uses its compatible default. |
| `expression` | Optional expression asset ID or `{asset, config?, anchor?, …transform}`. Use `null` to clear it. Built-in expressions are front-view artwork. Back and top views suppress expressions. |
| `attachments` | Optional array of `{id, asset, config?, anchor?, …transform}`. IDs are unique within each actor. Positions are offsets from the actor origin or a named anchor in the selected artwork. A named attachment is hidden in views where its anchor is unavailable. Props inherit the actor's rotation, scale, opacity, visibility, and mirroring. |

The view identifiers are `front`, `back`, `left`, `right`, `top`, `front-left`, `front-right`, `back-left`, and `back-right`. `man` and `woman` ship with all nine views. Other artwork uses its manifest profile or its native view. Directional legacy artwork defaults to `top` and fixed artwork defaults to `front`.

Register `actorViews` as a manifest profile name or as `{default, views}` on an asset. Each view can reuse the base asset with SVG `config` or name another registered `asset` of the same category. Align variant render sizes and origins in the manifest. Use `anchors` to map names to local `[x, y]` coordinates and `poses` to narrow a view's allowed pose choices. For mirrored artwork, mark the source `mirrorable: true` and use `{mirrorOf: "left"}` for the opposite side. Mirror aliases inherit the source anchors and pose choices.

Import `createActorEngine(configs, {registry, drawAsset})` from [engine/core/actor-engine.js](../engine/core/actor-engine.js). The registry resolves manifest IDs. The synchronous `drawAsset(ctx, selection, pose)` callback draws a preloaded sprite and preserves Canvas state. The standalone exporter supplies both through the existing asset pipeline.

| Methods | Behavior |
| --- | --- |
| `createActor`, `getActor`, `updateActor`, `removeActor` | Manage actors by ID. Updates replace supplied fields and validate the resulting actor before committing. Returned actor definitions are copies. |
| `setView`, `getView`, `getAvailableViews`, `resolveViewAsset` | Select or inspect registered artwork. An unavailable view lookup returns `undefined`. A resolved view returns `{selection, mirrored}`. |
| `setFacingDirection`, `flipActor` | Set direction or toggle a manual flip on the `x` or `y` axis. Neither method changes the stored rotation or view. |
| `attachObject`, `detachObject` | Add a prop definition or remove a prop by attachment ID. |
| `snapshot()`, `reset(snapshot?)` | Take or restore a state snapshot. With no argument, reset restores the initial definitions. Callers can use snapshots for seeking and replay. |
| `getAssetIds()`, `getAssetSelections()` | List referenced registry IDs and configured selections needed to draw the current state. Prepare new selections before rendering after programmatic appearance or view changes. |
| `renderActor(ctx, id, placement?)`, `render(ctx)` | Draw one actor or all actors in insertion order. Rendering reads the current state without advancing it. |
| `getWorldPosition(id, placement, overrides?)` | Return a visible actor's world-space ground anchor after scene placement translation, rotation, and scale. The camera uses this with evaluated motion overrides. |

## Character Rig

The four [character modules](../engine/characters/) separate forward kinematics, proportions, pose sampling, and rendering. The common skeleton has 22 joints, from the root through the pelvis, spine, chest, neck and head, plus shoulders, elbows, wrists, hands, hips, knees, ankles and feet on both sides. It evaluates parent-relative rotations in radians. Anatomical coordinates use lateral X, downward Y, and forward Z. Orthographic view projection produces screen coordinates and depth order for front, back, left, right, top, and all four diagonal views. The exported frame also identifies visible joints and ground contacts.

### Actor settings and attachments

```json
{
  "id": "runner",
  "rig": {
    "preset": "adult-woman", "build": "athletic",
    "proportions": {"forearm": 16},
    "limits": {"rightElbow": {"pitch": [0, 2.4]}},
    "joints": {"head": {"yaw": 0.1}}
  },
  "view": "right",
  "appearance": {"clothing": "#409a95", "trousers": "#3e536f"},
  "attachments": [{"id": "bag", "asset": "shopping-bag", "anchor": "right-hand", "scale": 0.45}]
}
```

The default preset is `adult-man`. Age and body presets are `adult-man`, `adult-woman`, `boy`, `girl`, `teenager`, `elderly-man`, and `elderly-woman`. The `slim`, `average`, `broad`, and `athletic` builds can be combined with a preset or selected directly as adult body presets. Proportion keys are `pelvis`, `spine`, `chest`, `neck`, `head`, `shoulderWidth`, `hipWidth`, `upperArm`, `forearm`, `hand`, `thigh`, `shin`, and `foot`. Positive lengths use actor-local units. `limits` accepts per-joint `[min,max]` ranges for pitch, yaw and roll. `joints` supplies fixed overrides on top of the sampled pose. Use camel-case names such as `leftShoulder` and `rightAnkle`.

The body's authored `x` and `y` locate its ground anchor. Attachments reuse existing PNG and SVG slots with the anchors `head`, `neck`, `chest`, `back`, `left-hand`, `right-hand`, `waist`, `left-foot`, and `right-foot`. Their offsets, orientation, and depth follow the joint's projected transform. Hidden anchors suppress their attachment in the affected view. Rig appearance has `skin`, `clothing`, `hair`, `trousers`, `shoes`, and `accent` colors, plus the existing `none`, `wave`, and `stop` gesture values.

### Motion and rendering

Use the shared rig poses for articulation, then author world travel through Motion Engine paths. New compatible side-view locomotion resolves through the [independent motion providers](MOTION-REFERENCE.md#independent-motion-providers). For original gait tuning see the [legacy motion settings](MOTION-REFERENCE.md#legacy-rig-gait-settings).

Named poses are `standing`, `walking`, `walking-in-place`, `running`, `running-in-place`, `sprinting`, `jump-vertical`, `jump-forward`, `jump-backward`, `sitting`, `standing-up`, `waving`, `pointing`, `bending`, `kneeling`, `crouching`, `clapping`, `nodding`, `shaking-head`, `turning`, `falling`, `stride-left`, and `stride-right`. Set an initial `pose` on the actor or schedule a rig-only Timeline action such as `{"id":"nod","type":"pose","actor":"runner","duration":1,"params":{"to":"nodding"}}`. A named pose changes joints in place. Use the existing jump action to add world travel or elevation. Gesture and head channels have independent scheduling, so a wave or nod can play over an active gait.

Use `rig.variant: "walking-backward"` on a walk to keep the authored view and play the backward gait. Author the destination behind the actor. `waving-both` is an arm-channel pose that can play during a gait. `dancing` is a body-channel pose for in-place dance motion. Use `stand` to blend up from a held crouch, sit, or fall.

| API | Behavior |
| --- | --- |
| `createCharacterRig(settings).evaluate(pose?, view?)` | Evaluate a skeleton pose expressed as `{joints, grounded?}`. Results contain model positions, projected positions and angles, sorted segments, anchors, and ground-contact IDs. |
| `getCharacterProportions(preset?, build?, overrides?, height?)`, `getCharacterHeight(proportions)` | Resolve the shared dimensions for a body and read its nominal standing height. |
| `sampleCharacterPose(name, seconds?, options?)`, `mixCharacterPoses(a, b, weight)` | Sample poses or interpolate local joint angles. `options.progress` provides normalized phase for one-shot pose samples. |
| `ActorEngine.evaluateRig(id, overrides?)` | Return a renderer packet with the evaluated skeleton, view, appearance, proportions, and resolved attachments. |
| `characterRenderers[name](ctx, packet, drawAttachment)` | Register a trusted renderer through Actor or Animation Engine options and select it with `rig.renderer`. The packet includes visibility, projected depth, expression, and timestamp. Call `drawAttachment(ctx, selection, pose)` for existing artwork. Standalone JSON provides `rounded`, `diagnostic`, and `stick`. New rig declarations default to Rounded. |

Animation Engine evaluates rigs at the same timestamp as the Timeline and Camera and exposes a `rigs` map on opted-in frames. The Scene Engine draws through Actor Engine under the same camera transform as sprites. The exporter includes the character modules only when a story declares a rig. Browser seeking, replay, and frame capture use the same pose evaluation as playback.

Ground normalization aligns the lowest eligible joint vertically. Standing and gait use feet and ankles. Kneeling adds knees, and falling can use other joints. Motion Engine jumps suppress contact reports while airborne. The gait reduces horizontal drift during side-view stance. Foot sliding can still occur during blends, at extreme travel speeds, with authored stride lengths that differ from travel speed, and in depth views where model-space travel projects differently from Canvas position. The rig uses no persistent world-space foot locks or mesh skinning. Existing SVG bodies keep their existing assets, poses, and views.

A rig-only `pose` action can target joint angles directly, for example `"to": {"joints": {"spine": {"pitch": -0.55}}, "support": "knees"}`. The action blends from the sampled body pose to the authored target and holds the target at completion. Omitted angles default to zero in the target. Optional `support` values of `knees` and `body` add knee or full-body contacts for ground normalization.

`npm test` verifies joint limits, interpolation, body presets, all nine projections, scheduling, attachments, and deterministic frame evaluation. All 17 existing story exports and all three MCP tests passed. Chrome verified a standalone scene with both rigged and Classic SVG actors, including attachment playback, pixel-identical seeks, frame capture, replay, and pause.

## Stick Characters

Use `rig.renderer: "stick"` on an actor in a `scene-engine` story. The renderer reads projected joints, visibility, segment depth, and resolved attachments from the common rig. It uses the same eleven presets and nine views, including front, back, left, right, top, and the four diagonal views. Timeline actions, actor transforms, camera framing, and frame capture work through the existing engines.

```json
{
  "id": "walker",
  "rig": {
    "renderer": "stick", "preset": "adult-woman", "build": "athletic",
    "height": 104, "proportions": {"shoulderWidth": 28}
  },
  "view": "front-right",
  "appearance": {
    "bodyColor": "#244d52", "headColor": "#db9e78", "lineWidth": 3.5,
    "showJoints": true, "jointColor": "#a65b37", "showEyes": true,
    "face": "happy", "hairStyle": "bun", "hair": "#47352f",
    "clothingStyle": "jacket", "clothing": "#c66453"
  },
  "attachments": [
    {"id": "bag", "asset": "shopping-bag", "anchor": "right-hand", "y": 8, "scale": 0.66}
  ]
}
```

| Setting | Values and effect |
| --- | --- |
| `rig.height`, `rig.proportions` | Nominal standing height in actor-local units. Height scales all dimensions after applying shared proportion overrides. `scale` continues to place the resulting actor in the scene. |
| `bodyColor`, `headColor`, `jointColor` | `#RRGGBB` colours for the stroke, head and hands, and optional joint markers. `skin` can supply the head colour. |
| `lineWidth`, `headSize` | Line width from 0.25 to 20 actor-local units, default 2.75. Head radius multiplier from 0.5 to 2, default 1. |
| `showJoints`, `showEyes` | Booleans. Joint markers default to off and eyes default to on. Back and top views suppress front-facing facial details. |
| `face` | `neutral`, `happy`, `sad`, `surprised`, or `determined`. Actor `expression` can also use existing registered expression artwork. |
| `hairStyle`, `hair` | `none`, `short`, `sweep`, or `bun`, plus an optional colour. |
| `clothingStyle`, `clothing`, `trousers`, `shoes` | Choose `none`, `shirt`, or `jacket` for a simple torso accent. The colour fields adjust the accents, legs, and feet. |

Use `character-glasses`, `character-cap`, or `helmet` at `head`, `character-backpack` at `back`, and `character-walking-stick`, `shopping-bag`, or `mobile-phone` at a hand anchor. Props accept the same offsets, scale, opacity, and rotation as other attachments. The renderer depth-sorts props alongside body parts. Glasses and facial artwork are hidden in rear and top views.

Use the [shared poses and motion settings](#character-rig) for standing, walking and running in place, sprinting, directional jumps, sitting, standing up, waving, bending, kneeling, crouching, pointing, clapping, nodding, turning, and falling. The renderer has no motion clock of its own.

The shared `thinking` and `hammering` poses work with rig actors through a Timeline `pose` action. Hammering drives the right arm. Attach the tool to `right-hand` and use `params.rig.cycleDuration` to set the swing timing. [Ship of Theseus](../stories/ship-of-theseus.json)

The shared `scratch-head` and `tasting` poses animate the right arm. Attach a prop to `right-hand` for tasting and use `params.rig.cycleDuration` to set the lift and return timing. [Paradox of Choice](../stories/paradox-of-choice.json)

Open [Character Preview](../assets/character-preview.html) for preset, style, view, colour, line width, expression, accessory, height, proportion, pose, speed, and joint controls. Regenerate it with `node scripts/generate-character-preview.mjs`. Build [the demo story](../stories/stick-character-demo.json) with `node generate.mjs stories/stick-character-demo.json`. Both pages work offline.

The Phase 7 prerequisite and all 18 story export checks passed. Chrome verified the preview controls, accessory loading, demo playback, pixel-identical seeks, camera views, captions, and frame capture. The demo selected the local Indian English voice Rishi. Audible output was not assessed. Props use joint attachment and depth sorting. Walk cycles do not lock a foot or walking stick to a world point.

## Rounded Characters

[Rounded](../engine/characters/renderers/rounded.js) is the default renderer for actors declared with `rig`. Use `rig.renderer: "rounded"` to make the choice explicit. The Canvas renderer draws overlapping ellipses from the evaluated rig, with projected near and far depth and optional shading. It reuses all nine rig views, common proportions, attachments, and the same Motion and Timeline actions as Stick. Actors that supply an `asset` continue to use Classic PNG or SVG artwork.

```json
{
  "id": "teacher",
  "rig": {"appearancePreset": "teacher", "height": 106, "proportions": {"shoulderWidth": 27}},
  "view": "front-right",
  "expression": "happy",
  "appearance": {
    "skin": "#bd8264", "hair": "#473134", "hairStyle": "curly",
    "eyeColor": "#375968", "clothing": "#866c9e", "clothingStyle": "jacket",
    "trousers": "#354d66", "shoes": "#293649", "headSize": 1.08,
    "bodyWidth": 1.1, "limbThickness": 1.15, "outlineColor": "#263646",
    "outlineWidth": 0.55, "shading": true, "blink": true
  }
}
```

### Appearance presets

| Group | `rig.appearancePreset` values |
| --- | --- |
| General | `man`, `woman`, `boy`, `girl`, `teenager`, `elderly-man`, `elderly-woman` |
| Education | `student`, `teacher` |
| Professional | `doctor`, `nurse`, `engineer`, `office-worker` |
| Public service | `police-officer`, `traffic-police-officer`, `firefighter` |
| Transportation | `driver`, `rider`, `delivery-person` |
| Sports | `runner`, `athlete`, `cyclist` |
| Accessibility | `wheelchair-user`, `person-with-walking-stick` |

Presets reuse the common body dimensions and can add clothing, hair, and accessory defaults. Explicit `rig.preset`, `rig.build`, `appearance` fields, and `pose` override their corresponding defaults. An explicit `attachments` array replaces the preset props, and `[]` clears them. Wheelchair and cyclist presets supply appearance only. Wheelchair propulsion, wheel motion, and pedalling are separate interactions for future work.

| Property | Description |
| --- | --- |
| `skin`, `hair`, `eyeColor`, `clothing`, `trousers`, `shoes`, `outlineColor`, `accent` | `#RRGGBB` colours. Grey hair has a grey default and accepts a custom colour. |
| `hairStyle` | `bald`, `short`, `long`, `curly`, `ponytail`, `bun`, or `grey`. |
| `clothingStyle` | `none`, `shirt`, `jacket`, `uniform`, `coat`, or `sport`. |
| `headSize`, `bodyWidth`, `limbThickness` | Visual multipliers. Head and body accept 0.5–2, and limb thickness accepts 0.4–2.5. Shoulder width is `rig.proportions.shoulderWidth`, and `rig.height` scales the entire skeleton. |
| `outlineWidth`, `shading`, `showJoints` | Outline thickness of 0–5 actor units, default 0.45. The booleans enable highlights and joint markers. |
| `blink`, `showEyes` | Booleans that default to true. Blinking samples story time and an actor-specific phase. Rear and top views hide facial features. |

### Expressions and accessories

The procedural expressions are `neutral`, `happy`, `sad`, `angry`, `worried`, `surprised`, `confused`, `scared`, `laughing`, `crying`, and `sleeping`. Set `expression` in the actor definition, with an Actor Engine update, or in an existing motion's `initial`, `final`, or `keyframes` state. For example, a `wave` action can set `"initial":{"expression":"happy"}` and `"final":{"expression":"neutral"}`. An explicit `{"asset":"happy"}` uses the registered SVG expression.

Glasses, sunglasses, caps, helmets, and police caps attach at `head`. Backpacks use `back`. Handbags, watches, walking sticks, mobile phones, books, umbrellas, briefcases, and other handheld assets use a hand anchor and optional offsets. The registered IDs are listed in [the manifest](../assets/manifest.json). Props inherit joint position and rotation and sort by depth with the body. Glasses and face overlays follow the face's visibility.

Open the [comparison preview](../assets/character-preview.html) to place Rounded and Stick at the same pose and timestamp. The Classic mode uses compatible registered artwork and sprite poses. Build the [39-second demo](../stories/rounded-character-demo.json) with `node generate.mjs stories/rounded-character-demo.json`. It schedules shared gait and jump cycles, gestures, posture changes, falling, expressions, camera tracking, and transitions. Rounded uses projected 2D shapes and reuses evaluated skeleton coordinates and registered prop assets. It requires no colour- or pose-specific body images.

Phase 7 and 8 prerequisite checks passed, along with the Rounded suite, all 19 story exports, and all three MCP tests. Chrome verified comparison playback, Classic artwork in the preview, accessory loading, matching skeletons, pixel-identical seeks, expression changes, and capture. The browser selected the Indian English voice Rishi. Audible output was not assessed.

[Actor tests](../test-actor-engine.mjs) · [Rig tests](../test-character-rig.mjs) · [Stick tests](../test-stick-character.mjs) · [Rounded tests](../test-rounded-character.mjs)
