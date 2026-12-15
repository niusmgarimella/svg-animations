# Playback and lifecycle reference

## Animation Engine

[The Animation Engine](../engine/core/animation-engine.js) owns story compilation, readiness, the playback lifecycle, frame rendering, and cue dispatch. Both the exporter and browser use `compileAnimationStory(story, options)` to validate story JSON and assemble the existing engines. Scene handles backgrounds, layers, and transitions. Actor resolves visible variants, Motion evaluates actor overrides, Timeline schedules actions and owns the clock, and Camera supplies world transforms. Scene stories without a Timeline use the existing Timeline transport clock directly. The fixed templates keep their entry points and controls.

Author a complete story with the [scene schema](STORY-SCHEMA.md#json-schema), [timeline actions](TIMELINE-REFERENCE.md#timeline-engine), and optional [camera settings](CAMERA-REFERENCE.md#camera-engine). `playback.frameRate` is a positive number for frame indexing and stepping. `playback.volume` is in `[0, 1]` and `playback.muted` is a boolean. The demo opts into the extra volume, loop, stop, and step controls by including `playback`. The browser still renders normal playback on animation frames and evaluates the clock's current time.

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

Capture produces a still Canvas image. The [Video Export Engine](VIDEO-EXPORT-REFERENCE.md) uses this API for silent MP4 and WebM encoding. Capturing both dimensions at a different aspect ratio stretches the image. Scene transitions composite at the authored scene resolution before an output resize. The existing running-track profile keeps its authored visual sampling rate and projection. A standalone export contains the assets and modules selected for that story. Use a programmatic host with a suitable registry and adapters to switch between stories with different requirements.

Build the [race demo](../stories/animation-engine-demo.json) with `node generate.mjs stories/animation-engine-demo.json`. The regression suite passed initialization, lifecycle, asset cleanup, transport, deterministic evaluation, coordinate and capture checks, and export checks for all 17 stories. The MCP suite passed all three tests. Chrome verified readiness, pixel-identical seeks, stationary captions, frame stepping and capture, playback controls, the crossfade, and the end card. Speech cue dispatch selected the Indian English voice Rishi. Audible output was not assessed.

[Animation Engine tests](../test-animation-engine.mjs)
