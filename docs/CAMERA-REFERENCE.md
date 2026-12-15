# Camera reference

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

Timed modes accept `params.easing` from [Motion Engine](MOTION-REFERENCE.md#motion-engine). Tracking offsets and dead-zone half-widths are in world units. The dead zone is measured from the acquisition position in each axis. Use consecutive follow cues with a blend for smooth target changes. Reverse tracking eases back to the start pose while sampling actors at the current time. Track a prop by declaring it as an actor. Hidden or absent targets are omitted, and a cue uses its starting composition when none are visible. When an actor appears in several visible layers, its highest drawn placement is used.

### Rendering and public API

Scene Engine saves Canvas state, applies the camera before world layers and world overlays, and restores it before compositing. Scene transitions composite each scene with its own view. The outgoing view samples its scene at its end during the transition. A world background can contain road or walkway geometry and fills the nominal world rectangle. Its optional `matte` covers uncovered screen pixels and defaults to black. Screen backgrounds, subtitles, titles, end cards, and controls retain their viewport positions. Camera evaluation never edits actor positions, paths, collision coordinates, or scene geometry.

Import the following from [engine/core/camera-engine.js](../engine/core/camera-engine.js).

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

[Camera tests](../test-camera-engine.mjs)
