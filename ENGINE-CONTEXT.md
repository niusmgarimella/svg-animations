# Animation engine context

## Project showcase

[index.html](index.html) is the local entry point for the engine and shared-module inventory, characters, rig, motions, camera, timeline, interactions, assets, audio, stories, JSON Playground, and documentation. Build it with `npm run showcase`. The generator reads the asset manifests through the registry, the exported motion and character lists, and the local story and export directories. New registered artwork and story JSON appear on regeneration. Generate a story with `node generate.mjs stories/my-story.json` to add its standalone player to the library.

The motion, camera, timeline, and JSON playgrounds use `compileAnimationStory` and `createAnimationEngine`, with the existing cache and Canvas asset renderer. Camera and timeline action markers seek to the compiled schedule’s start times. The character library opens the existing preview and its `?inspect=rig` mode reuses packets from `ActorEngine.evaluateRig` to expose joint positions, rotations, bones, anchors, and proportions. The Audio section uses the browser scene audio adapter and waits for user input.

The dashboard works from a file URL with the checkout present. It embeds the story JSON, stock SVG templates, and runtime. PNGs, character previews, and standalone story exports resolve to local paths. The JSON Playground is silent and dashboard playback is capped at 4096 pixels per dimension. Animation Studio uses the shared browser audio adapter. Legacy template edits require the Node generator.

### Animation Studio

[Animation Studio](index.html#studio) stores the story schema directly. The dashboard model handles editing history, stable IDs, scene and actor placements, and import. The Timeline Engine resolves the timeline, including dependencies, groups, and repeats. Each valid edit reloads the Animation Engine after a short debounce and keeps the current preview time where possible. The studio reuses artwork decodes for successive edits. See [the demo](stories/animation-studio-demo.json) for three articulated actors, independent actions, a simultaneous wave, and camera framing.

Use the Export panel to download validated JSON and get the local Node command for standalone HTML. The editor preserves imported fields. Top-level clips with independently authored starts can be dragged. Use the inspector for timing inside groups or after dependencies. Existing custom joint poses, complex paths, and custom interaction anchors retain their JSON values and require source editing for advanced changes. A project with top-level legacy motions or a rendering profile keeps its original choreography.

The project and MCP regression suites passed. The project suite checks the generated snapshot, inventory, local paths, and embedded JavaScript. Local Chrome checks covered desktop and mobile navigation, all 23 motion actions, camera and timeline seeking, rig inspection, PNG and SVG rendering, story links, JSON validation, clipboard fallback, JSON download, and standalone playback.

The dependency-free Node.js exporter builds standalone HTML with a Canvas player. The existing templates own their choreography and expose fixed timings and artwork slots. For a sequence of static layouts with transitions, use `scene-engine` and work from [the demo story](stories/scene-engine-demo.json). The [template index](AGENTS.md#templates) lists the other entry points.

## Build a scene story

1. Choose portrait `1080 × 1920` or landscape `1920 × 1080`. Enter the dimensions in `resolution`.
2. Define the ordered scenes, asset placements, and any captions and narration in a new file under `stories/`.
3. Run `node generate.mjs stories/scene-engine-demo.json`, substituting your story path, then run `npm test`. The default export is `exports/<story-name>.html`.
4. Open the standalone HTML and check playback, seeking, replay, artwork, captions, and the selected device voice.

This story needs only the Canvas background.

```json
{
  "template": "scene-engine",
  "title": "Color Study",
  "resolution": {"width": 1920, "height": 1080},
  "scenes": [
    {
      "id": "opening",
      "start": 0,
      "end": 5,
      "background": {"type": "solid", "color": "#19334a"},
      "layers": []
    }
  ]
}
```

## JSON schema

| Field | Shape and rules |
| --- | --- |
| `template` | Required. Use `"scene-engine"`. |
| `title` | Required. Nonblank text up to 250 characters. |
| `resolution` | Required `{width, height}` in Canvas pixels. Both must be positive integers within the target browser's Canvas limits. |
| `assets` | Optional map of lowercase aliases to a manifest ID or `{id, config}`. Aliases may include digits and hyphens. SVG `config` uses the properties in [the asset manifest](assets/manifest.json). PNG IDs come from [the main manifest](assets/manifest.json) or [the vehicle manifest](assets/vehicles/manifest.json). |
| `actors` | Optional array of [actor definitions](#actor-engine). |
| `motions` | Optional array of [motion definitions](#motion-engine). Times are absolute story seconds. |
| `timeline` | Optional [Timeline Engine configuration](#timeline-engine) for declarative action scheduling and playback. Use in place of `motions` and `profile`. |
| `camera` | Optional global [Camera Engine configuration](#camera-engine). A scene may also supply `camera` settings. |
| `playback` | Optional `{frameRate?, volume?, muted?}`. Defaults to 30 frames per second, volume 1, and sound enabled. Frame rate sets capture and frame-step defaults. Timeline settings still control initial speed and looping. |
| `scenes` | Required nonempty array of `{id, start, end, background, layers, transition?}`. IDs are unique and use lowercase letters, digits, and hyphens. Times are in seconds, begin at zero, and must be contiguous with positive lengths. The last end time is the total duration. |
| `background` | `{type: "solid", color}` or `{type: "linear-gradient", from, to, stops}`. Gradient endpoints are distinct `[x, y]` pairs normalized to the frame. Provide at least two `[offset, color]` stops in ascending or equal offset order. Offsets are in `[0, 1]`. Colors use opaque `#RRGGBB` values. Backgrounds default to screen space. A `space: "world"` background transforms with the scene, with optional `matte` color for the uncovered viewport. |
| `layers` | Required array of `{zIndex, elements, space?}`. World layers are the default. Screen layers paint fixed artwork after world layers and accept asset elements only. Within each space, finite `zIndex` sorts back to front and equal values retain array order. An empty array is valid. |
| `elements` | Array of `{asset, x, y, scale?, rotation?, opacity?, visible?}` or the same fields with `actor` in place of `asset`. Use a declared alias or actor ID. Finite `x` and `y` place the manifest anchor or actor coordinate system in Canvas pixels from the upper-left. Positive uniform `scale` defaults to 1. Clockwise `rotation` is in radians and defaults to 0. `opacity` is in `[0, 1]` and defaults to 1. `visible` defaults to true. |
| `transition` | Optional `{type: "cut"}`, `{type: "fade", duration}`, `{type: "crossfade", duration}`, or `{type: "slide", duration, direction}`. The default and first-scene transition is a cut. |
| `narration`, `subtitles` | Optional arrays of `[start, end, text]` in seconds. Cues in each array are ordered, non-overlapping, and contained in the story duration. Text is nonblank and up to 250 characters. If subtitles are omitted, the player uses narration as captions. An empty subtitles array disables the captions. |
| `narrationAudio` | Optional local `.wav` filename in `assets/audio/`. The exporter embeds the recording and the standalone player follows the animation clock through seeking, pause, and speed changes. Align the recording to the story from second zero and declare the corresponding narration cues for captions and browser speech fallback. |
| `voice` | Optional `{lang, gender, name?, rate?}`. Defaults to `{"lang":"en-IN","gender":"male"}`. Languages are `en-IN`, `en-US`, `en-GB`, and `te-IN`. Gender can be `male` or `female`. The browser uses the named local voice when available. `rate` sets the speech multiplier from .25 to 3 and defaults to 1. |
| `profile` | Optional name of an exporter-registered rendering profile. `"running-track"` is used by [Consistency Beats Sudden Hard Work](stories/consistency-beats-hard-work.json). |

A boundary selects the incoming scene. The exact final time holds the last scene. Transitions run from the incoming scene's start, and each duration must fit within that scene. Fade passes through black. Crossfade blends the two complete frames. Slide pushes the outgoing frame in the named direction while bringing in the incoming frame from the opposite edge. Directions are `left`, `right`, `up`, and `down`.

## Scene Engine API

Import the following from [engine/core/scene-engine.js](engine/core/scene-engine.js). The core consumes `resolution`, `assets`, and `scenes`. The exporter also validates story metadata, cue times, manifest IDs, and SVG properties.

| Method | Behavior |
| --- | --- |
| `validateSceneConfig(config)` | Returns the configuration or throws an error naming the invalid field. |
| `createSceneEngine(config, {drawAsset, drawActor, beforeLayers, createCanvas} = {})` | Validates and takes a snapshot of the scene definitions. Returns `width`, `height`, `duration`, `getFrame`, and `render`. Supply `drawAsset(ctx, alias, pose)` for asset layers and `drawActor(ctx, id, pose)` for actor layers. Both poses contain `x`, `y`, `scale`, `rotation`, and `opacity`. The optional `beforeLayers(ctx, time, sceneId)` paints after the scene background and before its sorted layers. The default `createCanvas()` makes a browser canvas. An injected canvas factory supports compositing in tests and other hosts. |
| `engine.getFrame(time)` | Returns `{time, sceneIndex, sceneId, previousSceneIndex, transition, progress}`. Finite input seconds are clamped to the story range. A steady frame reports `previousSceneIndex: null`, `transition: "cut"`, and `progress: 1`. |
| `engine.render(ctx, time)` | Paints a frame into an unclipped 2D context sized to the configured resolution and returns the same metadata as `getFrame`. Crossfade and slide reuse one lazily allocated scratch canvas. |

For camera hosts, `cameraTransform(ctx, time, sceneId)` applies the world transform inside a saved Canvas context. `afterLayers(ctx, time, sceneId)` can paint world effects before the context is restored and transitions are composited.

`generate.mjs` builds the standalone export. `engine/asset-registry.mjs` resolves manifest content. `engine/asset-loader.js` preloads and caches images and configured SVG variants. `engine/asset-renderer.js` draws PNG and SVG sprites using their manifest anchors. The `scene-engine` template maps to [engine/scene-player.js](engine/scene-player.js), which connects the [Animation Engine](#animation-engine) with browser controls and audio.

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

Import `createActorEngine(configs, {registry, drawAsset})` from [engine/core/actor-engine.js](engine/core/actor-engine.js). The registry resolves manifest IDs. The synchronous `drawAsset(ctx, selection, pose)` callback draws a preloaded sprite and preserves Canvas state. The standalone exporter supplies both through the existing asset pipeline.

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

## Motion Engine

Declare motions at the top level of a scene story. Motion coordinates are in actor units and are composed with the actor's placement in a scene layer. The player runs motion evaluation before the Scene Engine paints, then passes the result to the Actor Engine as render-time overrides.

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
| `axis`, `height`, `rate` | Flip uses axis `"x"` by default and also accepts `"y"`. Jump height defaults to 40 units. Sit and stand use a 12-unit posture offset when seated art is unavailable. Rate sets walk/run steps or dance sways per second. Walk defaults to 2 and run to 4. |

State patches and keyframes accept `x`, `y`, `rotation`, `scale`, `opacity`, `visible`, `flipX`, `flipY`, `view`, `facingDirection`, `pose`, `gesture`, and `expression`. Pose, gesture, view and expression values use the Actor Engine's rules. Use `expression: null` to clear an expression.

| Motion types | Behavior |
| --- | --- |
| `move`, `rotate`, `scale`, `flip`, `fade`, `appear`, `disappear` | Transform and visibility channels. By default, appear shows at start, disappear hides at completion, and flip toggles at completion. |
| `walk`, `run`, `jump`, `sit`, `stand`, `wave`, `dance` | Walk and run cycle compatible stride sprites. Jump evaluates ground travel and elevation independently. Sit and stand use a registered seated pose or interpolate a posture offset and scale. Wave selects an existing gesture. Dance sways the actor and cycles compatible stride sprites. |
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

Import from [engine/core/motion-engine.js](engine/core/motion-engine.js).

| Method | Behavior |
| --- | --- |
| `createMotionEngine(motions, {duration, actors})` | Validates and compiles motions against an Actor Engine. |
| `validateMotionConfig(motions, options)` | Returns the configuration or throws a validation error. |
| `engine.evaluate(time)` | Returns a map of actor IDs to state patches. It reads absolute time without advancing or mutating actor state. Compatible channels combine. The latest start wins within a channel, with JSON order breaking ties. Completed motions hold their terminal channels. |
| `engine.getAssetRequirements()` | Returns the registry IDs and configured sprite selections used to preload candidate views, poses, gestures, and expressions. |
| `easeMotion(name, progress)`, `sampleMotionPath(path, progress)` | Sample easing or geometry independently at progress clamped to `[0, 1]`. |

### Jumps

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

`evaluate(time)` exposes jump height as `elevation` and the projected rendering transform as `visual` with `x`, `y`, `scaleX`, and `scaleY`. The Actor Engine applies these only when it draws. Motion `x` and `y` remain ground-plane values. See the [five-scene jump demo](stories/jump-motion-demo.json).

## Timeline Engine

Use `"template": "scene-engine"` with `timeline: {duration, actions, speed?, loop?}`. Times are seconds. `duration` is positive and sets the playback range. `speed` is a positive factor and defaults to 1. `loop: true` restarts playback after every completion. The browser export embeds [Timeline Engine](engine/core/timeline-engine.js), hands resolved scene times to Scene Engine, and uses Motion Engine for actor poses and transforms. Actor Engine draws the registered artwork through the shared asset loader and renderer. The Timeline Engine owns the transport clock, and the shared controls supply browser animation-frame timestamps. Visual evaluation samples the current frame directly and leaves actor definitions unchanged.

### Actions and scheduling

| Field | Shape and rules |
| --- | --- |
| `id`, `type` | Required. IDs are globally unique across all nesting levels and use lowercase letters, digits, hyphens, and underscores. An ID starts with a letter or digit. See the type table below. |
| `actor` | Declared actor ID, required for motion types. |
| `start` | Optional absolute start at the root or offset from the parent cycle's start inside a group. An omitted start is zero except in a sequence, where it follows the preceding sibling's full repeated span. |
| `duration` | Duration of one cycle. Positive for leaf actions except instantaneous actions such as scene cuts and camera cuts or resets, which use zero. A group defaults to the latest child end and may specify a longer duration to hold space before the next action. |
| `delay` | Optional nonnegative delay added after applying the start and dependency rules. |
| `dependsOn` | Optional array of action IDs. The scheduler uses the latest of the requested start and all prerequisite ends, then adds the delay. Dependencies can refer forward in JSON. Finite repeats contribute their full duration. Target a group ID when a dependency crosses a repeated or reversed group. |
| `repeat`, `loop` | `repeat` counts additional cycles from 0 to 9999 and defaults to zero. A root action can use `repeat: "infinite"` or `loop: true` with no explicit repeat to play until timeline end. A truncated cycle emits no completion. Target a finite action for completion dependencies. A timeline supports up to 10,000 action definitions and expanded occurrences each. |
| `direction` | `forward` by default, `reverse`, or `ping-pong` to alternate from forward. A reversed group mirrors child timing. Repeated motion occurrences reuse the first occurrence's seed. Specify motion starts explicitly for a sequence that first plays backwards and needs a specific path endpoint. Narration and effects audio play forward at their scheduled positions. |
| `priority` | Optional finite number, default zero. Higher values win active motion channels and narration, subtitle, or music tracks. Higher-priority visual overlays paint last. Set priority on the leaf action that writes the channel. |
| `params`, `actions` | `params` contains type-specific data. `actions` is a nonempty child array for a group. |

| Action type | Parameters and behavior |
| --- | --- |
| `sequence`, `parallel` | Nested groups. A sequence defaults to placing children end to end. A parallel group defaults to concurrent children. Explicit starts override these defaults. |
| [Motion types](#motion-engine) | Use the Motion Engine's `from`, `to`, `path`, `initial`, `final`, `keyframes`, `easing`, `autoFace`, `axis`, `height`, `rate` and [jump parameters](#jumps) as applicable. The action fields supply timing, repetition, direction, and actor ID. `appear` and `disappear` use actor visibility. Set a stationary `to` for running in place. Use a jump's landing configuration for recovery. |
| `scene` | `{scene, transition?, direction?}`. Reference a scene layout ID. Use `cut` (default), `fade`, `crossfade`, or `slide`. A slide takes a direction in `left`, `right`, `up`, `down`. The action duration is the transition duration. |
| `camera` | Select `params.mode` and its parameters from the [Camera Engine action table](#camera-engine). |
| `narration`, `subtitle` | `{text}` up to 250 characters. Timeline narration doubles as captions when subtitle actions and the legacy `subtitles` array are both omitted. One legacy cue array per track remains available if that track has no Timeline actions. |
| `sound` | `{effect}` from `honk`, `screech`, `thud`, `rewind`, `ding`, `kick`, `hat`, `boom`. The cue triggers the existing effect at its start. The built-in effect supplies its sound envelope. |
| `music` | `{notes, beat, volume?}`. Supply 1–128 MIDI notes from 24 to 96 or `null` rests. `beat` is the time per note, at least 0.05 seconds. `volume` is between 0 and 0.15 and defaults to 0.04. Notes cycle for the duration of the action. |
| `text` | `{text, x, y, size?, color?, background?, maxWidth?, space?}`. `x` and `y` center the label in pixels. Default size is 48 pixels, color is white, and maximum width is 90% of the frame. Color and optional banner background use `#RRGGBB`. Text ending at story duration remains visible on the final frame. Use `space: "world"` to transform the label with the scene. Default space is `screen`. |
| `effect` | `{color, opacity?, rect?, space?}` paints a flash from the chosen opacity down to zero. Color is `#RRGGBB`, opacity is 0–1, and the default is 0.25. Reverse direction fades in. `rect: [x, y, width, height]` defaults to the whole nominal Canvas. Default space is `screen`. |

When using scene actions, write `scenes` as layouts with `id`, `background`, `layers`, and optional `camera`. Schedule one forward occurrence per layout, with the first cut at zero. The next scene action starts the incoming scene and ends the outgoing scene. The final scene holds through `timeline.duration`. With no scene actions, use the regular scene fields and match the last scene end to the timeline duration.

This minimal story holds a second label after the first completes. Changing the first label's duration moves the second automatically.

```json
{
  "template": "scene-engine",
  "title": "Timing Study",
  "resolution": {"width": 1440, "height": 810},
  "scenes": [{"id": "opening", "background": {"type": "solid", "color": "#19334a"}, "layers": []}],
  "timeline": {
    "duration": 5,
    "actions": [
      {"id": "open", "type": "scene", "duration": 0, "params": {"scene": "opening"}},
      {"id": "first", "type": "text", "duration": 2, "params": {"text": "Ready", "x": 720, "y": 405}},
      {"id": "second", "type": "text", "duration": 2, "dependsOn": ["first"], "delay": 0.5,
        "params": {"text": "Go", "x": 720, "y": 405}}
    ]
  }
}
```

### Public API and event behavior

| Method | Behavior |
| --- | --- |
| `createTimelineEngine(config, {actors, story, now, onAdvance, actionTypes} = {})` | Validate and compile a timeline. Pass the Actor Engine for motion actions and the Scene Engine story configuration for scene validation. The optional time source `now()` returns monotonic seconds and defaults to `performance.now() / 1000`. |
| `timeline.evaluate(time = clock.time)` | Return `{time, actors, narration, subtitle, music, overlays, extensions}`. The actor map holds render-time overrides. Cues use half-open action intervals. Evaluating is independent of the transport and emits no events. |
| `timeline.getSchedule()`, `timeline.scenes` | Return snapshots of resolved action occurrences and the Scene Engine configuration's scene array. Entries include `id`, `instance`, `start`, `end`, `naturalEnd`, `duration`, `cycle`, `direction`, `priority` and type-specific data. `end` is clipped to the story. |
| `timeline.getAssetRequirements()`, `timeline.hasActions(type)`, `timeline.getAudioCues(time?)` | Return preload requirements from Motion Engine, check whether a track exists, and sample narration and music without evaluating motion. |
| `timeline.evaluateActors(time)` | Return motion overrides at a timestamp without evaluating audio or overlays. Camera tracking uses it for nearby samples. |
| `clock.play()`, `clock.pause()`, `clock.resume()`, `clock.stop()`, `clock.restart()` | Start, hold the last presented time, resume, reset to a stopped zero, or reset and play. Playing from the end restarts at zero. |
| `clock.seek(time)`, `clock.setSpeed(rate)`, `clock.tick(now?)` | Seek directly in either direction, set a positive playback multiplier, or advance from a supplied host timestamp. Seeking clamps to the timeline. Seeking to the end pauses. Rate changes take effect from the last presented frame. The clock exposes read-only `time`, `playing`, and `speed`. |
| `timeline.on(event, listener)` | Subscribe to `action-start`, `action-complete`, or `timeline-complete` and receive an unsubscribe function. Action events pass `{time, action}`. Completion of the whole timeline passes `{time}` at each natural end. |
| `createTimelineClock(duration, options)` | Create the transport alone. `options` accepts `speed`, `loop`, `now`, and `onAdvance`. The Timeline Engine also accepts `onAdvance(from, to, includeStart, finished, events)`. |

Forward playback emits events for crossed boundaries, including across dropped frames. At a shared boundary natural completions precede new starts, with nested group completions after their children. A zero-duration cut emits start and completion together. Pause and resume do not repeat events. Seek emits no events and does not fire events at its exact destination on resume. Stop, restart, and whole-timeline wraps rearm events at zero for the next advance. Evaluation does not replay previous frames. Completed motion channels retain their terminal values until another action takes over.

Validation reports missing or duplicate IDs, bad actor references, dependency cycles, missing prerequisites, invalid or overflowing timings, unsupported actions, and incompatible active overlaps. Equal-priority motion writes to the same actor channel fail. Compatible writes such as run plus wave or movement plus fade compose independently. Equal-priority overlapping narration, subtitle, or music actions also fail. For motion, active writes override completed values and the most recently completed write supplies a channel when it has no active writer.

### Integration and limitations

The generator validates the schedule before export and preloads the variants Motion Engine requests. The player samples the same clock for artwork, subtitle text, transitions, and audio cues. A seek updates the image and caption immediately. Speech starts at the next reached cue, and the synthesized score resumes at its current note on playback. Native spoken audio depends on device voices and best-effort speech timing. Sound effects have fixed envelopes. The note track uses a local Web Audio oscillator.

Motion and visibility scheduling use actor IDs and channels regardless of rendering style. For sprite actors, walk and run require two stride poses, and a wave holds the supplied artwork gesture. Rig actors use the [joint pose channels](#character-rig). A programmatic host can register a trusted action type through `actionTypes: {name: {validate(params, path), instant?(params)}}` and consume active occurrences with normalized progress in `evaluate().extensions`. The Camera Engine registers its action type through this interface. Custom audio file tracks remain future work.

Run `node generate.mjs stories/timeline-engine-demo.json` and `npm test`. The regression suite passed scheduling, priority conflicts, nested repeats, cue synchronization, event boundaries, transport, deterministic seeks, and export checks for all 15 current stories. Chrome verified local asset loading, play, pause, replay, mute, speed control, deterministic Canvas frames, the crossfade, and the end card. Chrome selected the local `en-IN` voice Rishi for the narration cue. The tests checked speech dispatch and audio scheduling. Audible output was not assessed.

## Camera Engine

Add optional `camera` settings to a `scene-engine` story or one of its scenes. Use `timeline.actions` for camera cues. The generator validates the Camera Engine settings against resolved scenes and scheduled actions, then embeds the engine in the standalone page. The player gives the camera the current actor and motion overrides and asks for additional timestamps only when tracking features need them. The shared Timeline clock drives playback, seeking, replay, and speed.

### Settings and actions

| Setting | Meaning |
| --- | --- |
| `x`, `y` | World point at the center of the view. Defaults to half the viewport width and height. World coordinates increase to the right and down. |
| `zoom`, `rotation` | Positive lens multiplier (default 1) and camera rotation in radians (default 0). Positive rotation of the camera rotates the rendered world counterclockwise. |
| `minZoom`, `maxZoom` | Positive lens limits. Defaults are 0.05 and 20. Zoom is clamped before the world bounds are applied. |
| `bounds` | Optional `{minX, minY, maxX, maxY}` in world pixels. Clamp the center using the rotated viewport at the selected zoom. If the view is wider than the bounds on an axis, center that axis. |
| `keyframes` | Optional strictly increasing `[{at, x?, y?, zoom?, rotation?, easing?}]`. Each keyframe supplies at least one pose field and interpolates from the previous key for that field. Global `at` is in story seconds. Scene keyframes use elapsed scene seconds. A scene keyframe list supplies the local tracks and uses its inherited defaults as the initial pose. Without a local list, explicit scene pose fields override the corresponding global tracks. |

Camera actions use `{"id":"…","type":"camera","duration":2,"params":{"mode":"…"}}` with the regular Timeline scheduling fields. Schedule each occurrence inside one resolved scene. Pan, zoom, rotation, and tracking hold their ending composition until another action changes their channels or the next scene begins. Compatible channels combine, including follow with shake or pan with zoom. Equal-priority active actions on the same channel fail validation. Higher priority wins active conflicts. Cuts and resets interrupt earlier actions on their affected channels, and simultaneous cuts writing the same channel fail. Repeated occurrences reuse the first seed within their scene.

| `params.mode` | Parameters and channels |
| --- | --- |
| `pan` | `to: [x, y]` moves the position channel on either or both axes. |
| `zoom` | Positive `to` controls the lens channel. A smaller value zooms out. |
| `rotate` | `to` in radians controls rotation. |
| `shake` | Optional `amount: [x, y]` in world units, `rotation` amplitude in radians, `frequency` in cycles per second, and numeric `seed`. The deterministic shake starts and ends at zero strength. |
| `focus` | `target` actor ID and optional world `offset: [x,y]`. Move toward the actor's anchor sampled at the start of the shot. |
| `follow` | `target` actor ID, optional `offset`, `blend`, `deadZone`, `lookAhead`, and `smoothing`. Blend is the number of seconds to ease into the track and defaults to the shorter of 0.4 seconds and the cue. A look-ahead distance extends the center along sampled movement. Smoothing uses the current position and a sample up to the requested number of seconds earlier. |
| `frame` | `targets` lists two or more distinct actor IDs. Supports follow's tracking options and optional nonnegative `padding` in world units (default 48). Fits visible anchors in the rotated view and controls position and zoom. |
| `cut` | Zero duration and at least one of `x`, `y`, `zoom`, `rotation`. Unspecified pose channels keep their current values. |
| `reset` | Zero duration. Clear the current camera actions and return to the selected scene's resolved static defaults, including its inherited constraints. |

Timed modes accept `params.easing` from [Motion Engine](#motion-engine). Tracking offsets and dead-zone half-widths are in world units. The dead zone is measured from the acquisition position in each axis. Use consecutive follow cues with a blend for smooth target changes. Reverse tracking eases back to the start pose while sampling actors at the current time. Track a prop by declaring it as an actor. Hidden or absent targets are omitted, and a cue uses its starting composition when none are visible. When an actor appears in several visible layers, its highest drawn placement is used.

### Rendering and public API

Scene Engine saves Canvas state, applies the camera before world layers and world overlays, and restores it before compositing. Scene transitions composite each scene with its own view. The outgoing view samples its scene at its end during the transition. A world background can contain road or walkway geometry and fills the nominal world rectangle. Its optional `matte` covers uncovered screen pixels and defaults to black. Screen backgrounds, subtitles, titles, end cards, and controls retain their viewport positions. Camera evaluation never edits actor positions, paths, collision coordinates, or scene geometry.

Import the following from [engine/core/camera-engine.js](engine/core/camera-engine.js).

| Method | Behavior |
| --- | --- |
| `createCameraEngine(config, {resolution, scenes, schedule?, actors?, sampleActors?})` | Compile a camera from global settings and resolved scenes. For Timeline integration, register `cameraActionTypes(actors)` as `actionTypes` and pass `timeline.getSchedule()` and `timeline.evaluateActors`. |
| `validateCamera(config, options)` | Return the configuration or report invalid coordinates, zoom, rotation, boundaries, keyframes, targets, action modes, durations, or conflicts. |
| `evaluate(time?, {sceneId?, actorStates?}?)`, `getCameraState(...)` | Read a snapshot containing `x`, `y`, `zoom`, `rotation`, `viewport`, `bounds`, `constraints`, `tracking`, and `shake`. Pass the already-evaluated actor overrides for the current time to reuse them. |
| `getTransform(state?)`, `applyTransform(ctx, state?)` | Return a Canvas matrix `[a,b,c,d,e,f]` or multiply the current Canvas transform by it. Call inside a saved Canvas context. |
| `worldToScreen([x,y], state?)`, `screenToWorld([x,y], state?)` | Convert between world and viewport pixels. With no state these use the camera at time zero. |
| `reset(sceneId?)` | Return a snapshot of the selected scene's static camera defaults. For a reset during playback, schedule a zero-duration reset cue. |

Example of a zoom and tracking cue scheduled after a previous action ends.

```json
{
  "id": "tracking-shot", "type": "parallel", "dependsOn": ["establish"],
  "actions": [
    {"id": "follow-maya", "type": "camera", "duration": 3,
      "params": {"mode": "follow", "target": "maya", "lookAhead": 30, "offset": [0, -35]}},
    {"id": "close-up", "type": "camera", "duration": 2,
      "params": {"mode": "zoom", "to": 2, "easing": "ease-in-out"}}
  ]
}
```

### Limits and verification

Framing uses actor anchors and authored padding. Lens bounds take precedence over fitting, and near actors may need additional padding. The renderer projects a flat 2D world. Running-track stories keep their existing perspective profile. Full sprite-bounds framing and parallax remain future work. Standalone HTML uses the browser's local speech support.

Build with `node generate.mjs stories/camera-engine-demo.json`. `npm test` passed the camera unit and integration checks for portrait and landscape, camera motion and constraints, actor tracking, deterministic frame sampling, screen and world overlays, and standalone export for all 16 stories. Chrome verified the 28-second demo's world framing, fixed subtitles, pixel-identical seeks, transition, end card, and playback controls. Chrome selected the local Indian English voice Rishi. Audible output was not assessed.

## Animation Engine

[The Animation Engine](engine/core/animation-engine.js) owns story compilation, readiness, the playback lifecycle, frame rendering, and cue dispatch. Both the exporter and browser use `compileAnimationStory(story, options)` to validate story JSON and assemble the existing engines. Scene handles backgrounds, layers, and transitions. Actor resolves visible variants, Motion evaluates actor overrides, Timeline schedules actions and owns the clock, and Camera supplies world transforms. Scene stories without a Timeline use the existing Timeline transport clock directly. The fixed templates keep their entry points and controls.

Author a complete story with the [scene schema](#json-schema), [timeline actions](#timeline-engine), and optional [camera settings](#camera-engine). `playback.frameRate` is a positive number for frame indexing and stepping. `playback.volume` is in `[0, 1]` and `playback.muted` is a boolean. The demo opts into the extra volume, loop, stop, and step controls by including `playback`. The browser still renders normal playback on animation frames and evaluates the clock's current time.

### Readiness and assets

The compiler resolves assets through the supplied registry, validates declared references, and gathers sprite variants for visible scene placements and their scheduled motion. The exporter embeds PNG data and SVG implementations for used artwork, with manifest metadata for declarations that still need validation. The asset loader caches pending and finished decodes by ID and resolved configuration. Progress counts required slots. Decoded images belong to the active story and are released on reload, failure, or destroy. A failed required decode leaves the scene player in `error` and shows the failed asset slot. Legacy templates retain their existing Canvas fallback.

The public states are `idle`, `validating`, `loading`, `ready`, `playing`, `paused`, `stopped`, `completed`, `error`, and `destroyed`. Initialization compiles, preloads, initializes the audio adapter, and prepares the first frame. `loadStory` supersedes an earlier load, cancels pending work when supported, and discards late responses. Asset or initialization errors reject the load promise and emit `error`. Playback requires a ready story. Stop resets to zero. Pause holds the last presented time. End-of-story playback completes or wraps according to the loop setting. A seek to the end pauses without emitting a natural completion. Destroy cancels playback, releases assets and audio, and clears subscriptions.

### Rendering and audio

At a timestamp, the engine resolves the scene, samples timeline and motion state, and evaluates the current and outgoing camera views. Scene Engine draws the world, including world-space overlays, before restoring Canvas state and compositing the transition. The Animation Engine draws screen overlays and captions afterward. Playback dispatches audio cues and then notifies frame subscribers. Direct evaluation and capture have no playback side effects.

The browser backend reuses the speech voice selector, built-in sound effects, and Web Audio transport. The engine dispatches narration and sound on reached cues and samples the current synthesized music note. After a seek, music resumes at the current position and speech starts at the next reached cue. Speed changes affect future utterances and set the same clock rate for visual playback and music. Native speech cannot be repositioned within an utterance. Changing speed cancels the current utterance. Voice availability and support for utterance pause, rate, and volume depend on the device. Web Audio uses a master gain, starts after a playback gesture, and closes on stop, reload, completion, and destroy.

### Public API

| Method | Behavior |
| --- | --- |
| `createAnimationEngine(story, options)` | Return an idle engine. Options include `registry`, `profiles`, `context`, `drawAsset`, `loadAssets`, `createCanvas`, `audio`, `now`, `requestFrame`, and `cancelFrame`. The host supplies optional Canvas, asset, and audio adapters. |
| `initialize()`, `loadStory(story)`, `validate(story?)` | Await initial or replacement readiness, or validate a story without playing it. The engine uses one compiled plan per load. |
| `play()`, `pause()`, `resume()`, `stop()`, `restart()`, `replay()` | Control transport. Replay and restart begin from zero. One animation-frame request is outstanding during automatic playback. A host without a frame scheduler can call `tick(nowSeconds)`. |
| `seek(seconds)`, `forward(seconds=1)`, `backward(seconds=1)`, `step(frames=1, frameRate?)` | Clamp to the story range. Frame stepping pauses playback and uses the nearest frame index at the current time. Seek and stepping update the preview without dispatching skipped cues. |
| `setPlaybackSpeed(rate)`, `setLoop(boolean)`, `setVolume(level)`, `mute()`, `unmute()` | Set speed, looping, volume, or mute while preserving the current timestamp. Mute preserves the chosen volume. |
| `evaluate(time?)` | Return scene transition metadata, actor motion overrides, camera views, overlays, captions, and active Timeline audio cues. Defaults to the current playback time. |
| `renderFrame(time?, {context?, width?, height?}?)` | Draw one frame and return its evaluated state. Output sizes scale authored Canvas coordinates. Clock, audio, and playback notifications remain idle during direct rendering. |
| `captureFrame({time?, frameIndex?, frameRate?, width?, height?, canvas?})` | Return a Canvas containing one image. Supply seconds or a zero-based frame index. `frameTime(index, fps?)` converts an index to seconds. Providing one output dimension preserves the story aspect ratio. Providing both scales to the requested dimensions. |
| `getState()`, `getDuration()`, `getCurrentTime()`, `getProgress()` | Read lifecycle and transport metadata. Progress is a fraction from 0 to 1. |
| `subscribe(type, listener)`, `unsubscribe(type, listener)`, `destroy()` | Manage subscriptions and release the engine. Subscribe returns an unsubscribe function. |

Events are `loading-started`, `loading-progress`, `ready`, `play`, `pause`, `resume`, `stop`, `seek`, `frame-rendered`, `scene-changed`, `action-start`, `action-complete`, `animation-complete`, `error`, and `destroyed`. Action events come from Timeline. Seek emits `seek` and a new frame, with `scene-changed` when the scene ID changes. Natural completion is emitted on each playback wrap or final end.

For a programmatic host, `loadAssets(requirements, {signal, onProgress})` returns `{drawAsset(ctx, slot, pose), dispose?}` or a promise for that object. A host with prepared artwork can supply `drawAsset` directly. The audio adapter accepts `initialize({voice, enabled})`, `play`, `pause`, `stop`, `setVolume`, `speak`, `cancelSpeech`, `sound`, `music`, and `destroy` hooks as needed. `requestFrame` callbacks use browser-style milliseconds. The injected `now` and manual `tick` use monotonic seconds.

```js
const engine = createAnimationEngine(story, {
  registry, loadAssets,
  context: previewCanvas.getContext('2d'),
  createCanvas: () => document.createElement('canvas')
});
await engine.initialize();
const still = engine.captureFrame({frameIndex: 360, frameRate: 30, width: 720});
```

### Limits and verification

Capture produces a still Canvas image. Video encoding and audio capture remain future work. Capturing both dimensions at a different aspect ratio stretches the image. Scene transitions composite at the authored scene resolution before an output resize. The existing running-track profile keeps its authored visual sampling rate and projection. A standalone export contains the assets and modules selected for that story. Use a programmatic host with a suitable registry and adapters to switch between stories with different requirements.

Build the [race demo](stories/animation-engine-demo.json) with `node generate.mjs stories/animation-engine-demo.json`. The regression suite passed initialization, lifecycle, asset cleanup, transport, deterministic evaluation, coordinate and capture checks, and export checks for all 17 stories. The MCP suite passed all three tests. Chrome verified readiness, pixel-identical seeks, stationary captions, frame stepping and capture, playback controls, the crossfade, and the end card. Speech cue dispatch selected the Indian English voice Rishi. Audible output was not assessed.

## Character Rig

The four [character modules](engine/characters/) separate forward kinematics, proportions, pose sampling, and rendering. The common skeleton has 22 joints, from the root through the pelvis, spine, chest, neck and head, plus shoulders, elbows, wrists, hands, hips, knees, ankles and feet on both sides. It evaluates parent-relative rotations in radians. Anatomical coordinates use lateral X, downward Y, and forward Z. Orthographic view projection produces screen coordinates and depth order for front, back, left, right, top, and all four diagonal views. The exported frame also identifies visible joints and ground contacts.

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

Existing `walk`, `run`, `jump`, `sit`, `stand`, and `wave` actions drive rig joints and still use Motion Engine for paths, ground travel, and jump elevation. A rig walk or run with no destination stays in place. `params.rig` accepts `variant`, `speed`, `strideLength`, `armSwing`, `kneeBend`, `elbowBend`, `bodyLean`, and `cycleDuration`. The gait controls change the skeleton phase and pose. Motion path, duration and easing determine world speed. Existing `rate` can set gait cadence, and jump actions retain their takeoff pose, landing pose, and recovery settings.

Walking, running, and sprinting share a stance phase with a backward foot sweep and a swing phase with knee flexion and forward reach. The view projects the same model-space motion for Stick and Rounded. With `strideLength` omitted, straight travel with linear or quadratic easing derives the stance sweep from distance, cadence, and the actor's starting scale. Reach is bounded by leg length and cadence can increase up to twice the preferred rate for fast travel. An explicit `strideLength` sets the fore-aft sweep in rig units and retains the authored cadence. Curved and segmented paths use the time-based gait. In-place variants also use the time-based gait.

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

The shared `thinking` and `hammering` poses work with rig actors through a Timeline `pose` action. Hammering drives the right arm. Attach the tool to `right-hand` and use `params.rig.cycleDuration` to set the swing timing. [Ship of Theseus](stories/ship-of-theseus.json)

The shared `scratch-head` and `tasting` poses animate the right arm. Attach a prop to `right-hand` for tasting and use `params.rig.cycleDuration` to set the lift and return timing. [Paradox of Choice](stories/paradox-of-choice.json)

Open [Character Preview](assets/character-preview.html) for preset, style, view, colour, line width, expression, accessory, height, proportion, pose, speed, and joint controls. Regenerate it with `node scripts/generate-character-preview.mjs`. Build [the demo story](stories/stick-character-demo.json) with `node generate.mjs stories/stick-character-demo.json`. Both pages work offline.

The Phase 7 prerequisite and all 18 story export checks passed. Chrome verified the preview controls, accessory loading, demo playback, pixel-identical seeks, camera views, captions, and frame capture. The demo selected the local Indian English voice Rishi. Audible output was not assessed. Props use joint attachment and depth sorting. Walk cycles do not lock a foot or walking stick to a world point.

## Rounded Characters

[Rounded](engine/characters/renderers/rounded.js) is the default renderer for actors declared with `rig`. Use `rig.renderer: "rounded"` to make the choice explicit. The Canvas renderer draws overlapping ellipses from the evaluated rig, with projected near and far depth and optional shading. It reuses all nine rig views, common proportions, attachments, and the same Motion and Timeline actions as Stick. Actors that supply an `asset` continue to use Classic PNG or SVG artwork.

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

Glasses, sunglasses, caps, helmets, and police caps attach at `head`. Backpacks use `back`. Handbags, watches, walking sticks, mobile phones, books, umbrellas, briefcases, and other handheld assets use a hand anchor and optional offsets. The registered IDs are listed in [the manifest](assets/manifest.json). Props inherit joint position and rotation and sort by depth with the body. Glasses and face overlays follow the face's visibility.

Open the [comparison preview](assets/character-preview.html) to place Rounded and Stick at the same pose and timestamp. The Classic mode uses compatible registered artwork and sprite poses. Build the [39-second demo](stories/rounded-character-demo.json) with `node generate.mjs stories/rounded-character-demo.json`. It schedules shared gait and jump cycles, gestures, posture changes, falling, expressions, camera tracking, and transitions. Rounded uses projected 2D shapes and reuses evaluated skeleton coordinates and registered prop assets. It requires no colour- or pose-specific body images.

Phase 7 and 8 prerequisite checks passed, along with the Rounded suite, all 19 story exports, and all three MCP tests. Chrome verified comparison playback, Classic artwork in the preview, accessory loading, matching skeletons, pixel-identical seeks, expression changes, and capture. The browser selected the Indian English voice Rishi. Audible output was not assessed.

## Interaction Engine

The Interaction Engine is an extension of the existing six core engines. The Timeline Engine resolves action times and dependencies. The Interaction Engine samples authored Motion Engine state, applies interaction phases and Character Rig poses, and resolves actor-to-actor attachments before the Scene Engine draws with the Camera Engine. The Animation Engine coordinates the same evaluation in previews and standalone exports. Stick and Rounded use the same joint packets and handlers. Classic SVG supports available sprite gestures and compatible landmarks.

Add `"type": "interaction"` actions to `timeline.actions`. Use the existing scheduling fields, including `id`, `actor`, `start`, `duration`, `dependsOn`, `delay`, and forward repeats. Use seconds. Every actor referenced by an interaction needs one visible placement declaration in each scene it is active in. Hide an actor through its actor state when it still needs a placement. Reserve zero duration for immediate relationship operations such as attach, detach, stack, and connect tow. Author inverse changes explicitly and use the usual seek controls to review earlier timestamps.

```json
{
  "id": "lift-bag",
  "type": "interaction",
  "actor": "maya",
  "start": 1,
  "duration": 2.2,
  "params": {
    "kind": "pick-up",
    "target": "bag",
    "hand": "left",
    "targetAnchor": "grip",
    "childAnchor": "grip",
    "attachment": {"depth": 0.05}
  }
}
```

| Parameters | Meaning |
| --- | --- |
| `kind`, `target` | Registered action name and target actor ID. Cast objects, environmental landmarks, and vehicles as actors even when they stay still. |
| `item` | Separate cargo or tabletop actor for load, unload, place, and pick-from-table actions. |
| `participants` | Optional `{actor, role, anchor?, offset?}` records. Handover needs a receiver and receive identifies the holder. Shared carry uses helper participants and a single owner. Vehicle entry can assign extra driver or passenger participants to independent seat anchors. |
| `hand`, `sourceAnchor`, `targetAnchor`, `receiverAnchor`, `childAnchor` | Left, right, or both hands and optional named contact points. For generic attach and change-anchor, `sourceAnchor` selects the parent anchor and `childAnchor` the point on the attached object. |
| `offset`, `approachOffset`, `distance` | Optional two-number vectors. Alignment offsets use target anchor space. Approach offsets use world pixels. Push, pull, and drop distances use world pixels. Exit and stand distances use the vehicle or seat actor’s local space. |
| `phases`, `cancelAt`, `interrupts` | Override phase seconds, cancel at an action-relative second, or interrupt one or more named active interactions when the new action starts. Explicit phase lengths consume their share of the duration and remaining handler phases divide the time by their default weights. |
| `attachment` | Local `offset`, extra `rotation` in radians, `scaleMode` of `inherit`, `world`, or `animated`, `inheritMovement`, `inheritRotation`, `inheritVisibility`, `hideOccupant`, `keepWorld`, and `depth` relative to the parent layer. Attachment offsets rotate and scale with the anchor by default. `animated` applies the child's authored scale changes relative to its scale at attachment time. |
| `trajectory` | Throws require a world-space `to: [x, y]` and can set `height` and Motion Engine `easing`. Catch with a separate action that takes ownership at contact. |
| `state`, `part`, `angle` | State actions expose a named object state. Doors and buttons can drive the local rotation of a separate artwork actor. That actor can be attached to a hinge or other authored point. |

Handlers use the phases they need from approaching, aligning, reaching, contact, engaged, releasing, and recovering. The evaluated status is pending before start, completed at the end, or cancelled after an interruption or cancel point. Committed changes survive cancellation. Attachments resolve to one owner, including shared carries. Vehicles and seats reject overlapping occupancy of the same seat. Detachment preserves world position, angle, and scale by default. Future authored motion on a detached actor contributes its displacement relative to the release sample. Attached actors follow their parent and suspend independent positional motion while linked.

### Handler families

- Character and object actions include reach, grab, pickup, hold, carry, drop, put down, push, pull, handover, receive, throw, catch, use, and surface placement.
- Shared character actions include greetings, directed waves, handshakes, high fives, hugs, holding hands, walking together, assisting, and shared carrying. For coordinated walking, schedule the leader’s walk through the Motion Engine.
- Vehicle actions include approaches, door states, entry and exit, driver and passenger seating, bicycle and motorcycle mounting and dismounting, wheel and handlebar grips, and cargo loading and unloading.
- Environmental actions include door and button states, chair or bench seating, standing, leaning, table placement and pickup, and stair-step alignment. Register or select suitable artwork and author its contact points.
- Generic actions handle attachment, detachment, transfer, anchor changes, stacks, containers, cargo, and paired tow points.

The [showcase](index.html#interactions) lists the exact handler IDs. The [demo story](stories/interaction-engine-demo.json) uses a pickup, carry, handover, throw and catch, put-down, handshake, bench seat, and vehicle entry and exit.

### Anchors and evaluation

Use `interaction.anchors` to map actor IDs to named local `[x, y]` or `[x, y, rotation]` points. Asset manifest entries can also declare local `interactionAnchors`. Rig anchors cover the head, chest, back, hands, waist, and feet. `both-hands` resolves their midpoint. Sprite edges come from artwork dimensions. Registered objects, vehicles, and the bench supply selected additional landmarks. Define any extra attachment points, chair or table surfaces, doorways, step, wall, or ground contact for the asset in use. The compiler reports unavailable anchors.

Set `interaction.debugAnchors: true` for the world-space overlay. The compiled animation exposes `interaction.evaluate(seconds)` and `interaction.getAnchor(actor, name, seconds)`. Evaluation returns the actor and rig maps, statuses, resolved attachment descriptors, and object states. Standalone player seeking uses the same evaluation. Boundary samples freeze committed transforms and ownership, and each frame derives its active poses and paths from the requested time. Timeline start and completion events retain their event semantics. Interaction cancellation is exposed through the evaluated status.

### Limits and verification

Interaction actions run forward. Render profiles and legacy templates keep their own choreography. A timeline can schedule up to 512 expanded interaction instances. Compatible motions can play while an actor carries a prop or follows a vehicle, and authored overlaps that claim the same interaction channel are rejected. Classic actor sprites offer their existing poses and gestures. Articulated contact requires Stick, Rounded, or another compatible rig renderer.

Static PNGs retain their original body artwork when their door state changes. Use a hinged artwork actor for visible door rotation. The grip solver adjusts shoulders and elbows within the existing rig limits. Unreachable targets use the closest sampled reach. Body alignment uses authored offsets and shared poses. Seating does not simulate bicycle pedals or vehicle interiors. Throws, drops, exits, and towing use scripted paths and relationships. Collision response, rigid bodies, and full-body inverse kinematics are outside this phase.

The project and MCP regression suites passed. The project suite covers the 59 registered handlers, including direct and backward seeking, transform inheritance, ownership and seat conflicts, role and anchor validation, interruption, and standalone generation. Local Chrome verification covered the standalone demo and showcase, including pixel-identical repeat seeks, vehicle visibility, playback controls, and validation in the JSON Playground. Generate the demo and refresh the showcase from the project root.

```sh
node generate.mjs stories/interaction-engine-demo.json
npm run showcase
npm test
```

## Maritime SVG assets

Compose a ship from `wooden-ship-frame`, `ship-mast`, `ship-sail`, and individually addressable `wooden-plank` actors. `wooden-dock`, `ocean-surface`, `hammer`, and `wooden-plank-stack` serve as environment and prop assets. The plank accepts `plankWidth` (30–208), `plankHeight` (12–60), `plankRotation` (degrees), `color`, `trim`, and `weathering` (0–1). Plank and hammer provide a local `grip` anchor. Define the hull slots as named anchors on each ship actor. [Asset manifest](assets/manifest.json)

## Shop and food SVG assets

Use `ice-cream-cone` with `color` for the scoop and `trim` for the cone. Its local `grip` anchor connects the cone to a rig hand. `display-panel` supports configurable width, height, colours, and shelf rows. Set `panelStyle` to `thought` for a thought bubble. Pair `shop-door` with the existing `shop` storefront for a visible entrance. [Asset manifest](assets/manifest.json)

## Limits

The [running-track profile](engine/running-track.js) paints the running surface with `beforeLayers` and projects the three lanes, scenery, and actors through a camera keyed to story time. It uses Motion Engine positions and jump elevations, derives planted strides from travel distance and the configured rate, and uses the Actor Engine's front and side SVG head artwork. The red actor's rotation channel controls the exhaustion pose and breathing. The profile samples visuals at 30 fps using the shared player clock.

Sprite motion uses whole-sprite transforms and registered pose artwork, including stride and wave artwork and a transform-based sit/stand fallback. Rig actors use articulated limb poses. Vehicle lights and traffic simulation require template code. Bézier and circular paths use parametric progress. The standalone player uses fixed-resolution Canvas output with a responsive preview. Visual playback works offline.
