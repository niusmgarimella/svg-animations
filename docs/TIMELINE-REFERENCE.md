# Timeline reference

## Timeline Engine

Use `"template": "scene-engine"` with `timeline: {duration, actions, speed?, loop?}`. Times are seconds. `duration` is positive and sets the playback range. `speed` is a positive factor and defaults to 1. `loop: true` restarts playback after every completion. The browser export embeds [Timeline Engine](../engine/core/timeline-engine.js), hands resolved scene times to Scene Engine, and uses Motion Engine for actor poses and transforms. Actor Engine draws the registered artwork through the shared asset loader and renderer. The Timeline Engine owns the transport clock, and the shared controls supply browser animation-frame timestamps. Visual evaluation samples the current frame directly and leaves actor definitions unchanged.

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

### Action types

| Action type | Parameters and behavior |
| --- | --- |
| `sequence`, `parallel` | Nested groups. A sequence defaults to placing children end to end. A parallel group defaults to concurrent children. Explicit starts override these defaults. |
| [Motion types](MOTION-REFERENCE.md#motion-engine) | Use the Motion Engine's `from`, `to`, `path`, `initial`, `final`, `keyframes`, `easing`, `autoFace`, `axis`, `height`, `rate` and the [independent jump](MOTION-REFERENCE.md#independent-jump-settings) or [legacy jump](MOTION-REFERENCE.md#jumps) parameters as applicable. The action fields supply timing, repetition, direction, and actor ID. `appear` and `disappear` use actor visibility. Set a stationary `to` for running in place. Independent jumping supplies its own recovery. A legacy jump can set its landing configuration. |
| `scene` | `{scene, transition?, direction?}`. Reference a scene layout ID. Use `cut` (default), `fade`, `crossfade`, or `slide`. A slide takes a direction in `left`, `right`, `up`, `down`. The action duration is the transition duration. |
| `camera` | Select `params.mode` and its parameters from the [Camera Engine action table](CAMERA-REFERENCE.md#camera-engine). |
| `narration`, `subtitle` | `{text}` up to 250 characters. Timeline narration doubles as captions when subtitle actions and the legacy `subtitles` array are both omitted. One legacy cue array per track remains available if that track has no Timeline actions. |
| `sound` | `{effect}` from `honk`, `screech`, `thud`, `rewind`, `ding`, `kick`, `hat`, `boom`. The cue triggers the existing effect at its start. The built-in effect supplies its sound envelope. |
| `music` | `{notes, beat, volume?}`. Supply 1–128 MIDI notes from 24 to 96 or `null` rests. `beat` is the time per note, at least 0.05 seconds. `volume` is between 0 and 0.15 and defaults to 0.04. Notes cycle for the duration of the action. |
| `text` | `{text, x, y, size?, color?, background?, maxWidth?, space?}`. `x` and `y` center the label in pixels. Default size is 48 pixels, color is white, and maximum width is 90% of the frame. Color and optional banner background use `#RRGGBB`. Text ending at story duration remains visible on the final frame. Use `space: "world"` to transform the label with the scene. Default space is `screen`. |
| `effect` | `{color, opacity?, rect?, space?}` paints a flash from the chosen opacity down to zero. Color is `#RRGGBB`, opacity is 0–1, and the default is 0.25. Reverse direction fades in. `rect: [x, y, width, height]` defaults to the whole nominal Canvas. Default space is `screen`. |

### Scene scheduling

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

Motion and visibility scheduling use actor IDs and channels regardless of rendering style. For sprite actors, walk and run require two stride poses, and a wave holds the supplied artwork gesture. Rig actors use the [joint pose channels](CHARACTER-REFERENCE.md#character-rig). A programmatic host can register a trusted action type through `actionTypes: {name: {validate(params, path), instant?(params)}}` and consume active occurrences with normalized progress in `evaluate().extensions`. The Camera Engine registers its action type through this interface. Custom audio file tracks remain future work.

Run `node generate.mjs stories/timeline-engine-demo.json` and `npm test`. The regression suite passed scheduling, priority conflicts, nested repeats, cue synchronization, event boundaries, transport, deterministic seeks, and export checks for all 15 current stories. Chrome verified local asset loading, play, pause, replay, mute, speed control, deterministic Canvas frames, the crossfade, and the end card. Chrome selected the local `en-IN` voice Rishi for the narration cue. The tests checked speech dispatch and audio scheduling. Audible output was not assessed.

[Timeline tests](../test-timeline-engine.mjs)
