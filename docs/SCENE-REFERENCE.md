# Scene layouts and rendering

Compose backgrounds, assets and actors in ordered layers. Use the [top-level story fields](STORY-SCHEMA.md#json-schema) for scene times and global options. The [scene demo](../stories/scene-engine-demo.json) includes a minimal opening and all layout transitions.

## Layout fields

| Field | Shape and rules |
| --- | --- |
| `background` | `{type: "solid", color}` or `{type: "linear-gradient", from, to, stops}`. Gradient endpoints are distinct `[x, y]` pairs normalized to the frame. Provide at least two `[offset, color]` stops in ascending or equal offset order. Offsets are in `[0, 1]`. Colors use opaque `#RRGGBB` values. Backgrounds default to screen space. A `space: "world"` background transforms with the scene, with optional `matte` color for the uncovered viewport. |
| `layers` | Required array of `{zIndex, elements, space?}`. World layers are the default. Screen layers paint fixed artwork after world layers and accept asset elements only. Within each space, finite `zIndex` sorts back to front and equal values retain array order. An empty array is valid. |
| `elements` | Array of `{asset, x, y, scale?, rotation?, opacity?, visible?}` or the same fields with `actor` in place of `asset`. Use a declared alias or actor ID. Finite `x` and `y` place the manifest anchor or actor coordinate system in Canvas pixels from the upper-left. Positive uniform `scale` defaults to 1. Clockwise `rotation` is in radians and defaults to 0. `opacity` is in `[0, 1]` and defaults to 1. `visible` defaults to true. |
| `transition` | Optional `{type: "cut"}`, `{type: "fade", duration}`, `{type: "crossfade", duration}`, or `{type: "slide", duration, direction}`. The default and first-scene transition is a cut. |

A boundary selects the incoming scene. The exact final time holds the last scene. Transitions run from the incoming scene's start, and each duration must fit within that scene. Fade passes through black. Crossfade blends the two complete frames. Slide pushes the outgoing frame in the named direction while bringing in the incoming frame from the opposite edge. Directions are `left`, `right`, `up`, and `down`.

## Scene Engine API

Import the following from [engine/core/scene-engine.js](../engine/core/scene-engine.js). The core consumes `resolution`, `assets`, and `scenes`. The exporter also validates story metadata, cue times, manifest IDs, and SVG properties.

| Method | Behavior |
| --- | --- |
| `validateSceneConfig(config)` | Returns the configuration or throws an error naming the invalid field. |
| `createSceneEngine(config, {drawAsset, drawActor, beforeLayers, createCanvas} = {})` | Validates and takes a snapshot of the scene definitions. Returns `width`, `height`, `duration`, `getFrame`, and `render`. Supply `drawAsset(ctx, alias, pose)` for asset layers and `drawActor(ctx, id, pose)` for actor layers. Both poses contain `x`, `y`, `scale`, `rotation`, and `opacity`. The optional `beforeLayers(ctx, time, sceneId)` paints after the scene background and before its sorted layers. The default `createCanvas()` makes a browser canvas. An injected canvas factory supports compositing in tests and other hosts. |
| `engine.getFrame(time)` | Returns `{time, sceneIndex, sceneId, previousSceneIndex, transition, progress}`. Finite input seconds are clamped to the story range. A steady frame reports `previousSceneIndex: null`, `transition: "cut"`, and `progress: 1`. |
| `engine.render(ctx, time)` | Paints a frame into an unclipped 2D context sized to the configured resolution and returns the same metadata as `getFrame`. Crossfade and slide reuse one lazily allocated scratch canvas. |

For camera hosts, `cameraTransform(ctx, time, sceneId)` applies the world transform inside a saved Canvas context. `afterLayers(ctx, time, sceneId)` can paint world effects before the context is restored and transitions are composited.

`generate.mjs` builds the standalone export. `engine/asset-registry.mjs` resolves manifest content. `engine/asset-loader.js` preloads and caches images and configured SVG variants. `engine/asset-renderer.js` draws PNG and SVG sprites using their manifest anchors. The `scene-engine` template maps to [engine/scene-player.js](../engine/scene-player.js), which connects the [Animation Engine](ANIMATION-REFERENCE.md#animation-engine) with browser controls and audio.

[Scene tests](../test-scene-engine.mjs)
