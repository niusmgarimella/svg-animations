# Scene story schema

Use this contract for a `scene-engine` JSON file passed to the production exporter. Add optional capabilities only when the story needs them.

## JSON schema

### Core fields

| Field | Shape and rules |
| --- | --- |
| `template` | Required. Use `"scene-engine"`. |
| `title` | Required. Nonblank text up to 250 characters. |
| `resolution` | Required `{width, height}` in Canvas pixels. Both must be positive integers within the target browser's Canvas limits. |
| `actors` | Optional array of [actor definitions](CHARACTER-REFERENCE.md#actor-engine). |
| `motions` | Optional array of [motion definitions](MOTION-REFERENCE.md#motion-engine). Times are absolute story seconds. |
| `timeline` | Optional [Timeline Engine configuration](TIMELINE-REFERENCE.md#timeline-engine) for declarative action scheduling and playback. Use in place of `motions` and `profile`. |
| `scenes` | Required nonempty array of `{id, start, end, background, layers, transition?}`. See [scene layouts and transitions](SCENE-REFERENCE.md). IDs are unique and use lowercase letters, digits, and hyphens. Times are in seconds, begin at zero, and must be contiguous with positive lengths. The last end time is the total duration. With [Timeline scene actions](TIMELINE-REFERENCE.md#scene-scheduling), the schedule supplies scene timing. |

### Optional settings and cues

| Field | Shape and rules |
| --- | --- |
| `assets` | Optional map of lowercase aliases to a manifest ID or `{id, config}`. Aliases may include digits and hyphens. SVG `config` uses the properties in [the asset manifest](../assets/manifest.json). PNG IDs come from [the main manifest](../assets/manifest.json) or [the vehicle manifest](../assets/vehicles/manifest.json). |
| `interaction` | Optional actor landmark overrides and debug settings for [interaction actions](INTERACTION-REFERENCE.md#anchors-and-evaluation). |
| `camera` | Optional global [Camera Engine configuration](CAMERA-REFERENCE.md#camera-engine). A scene may also supply `camera` settings. |
| `playback` | Optional `{frameRate?, volume?, muted?}`. Defaults to 30 frames per second, volume 1, and sound enabled. Frame rate sets capture and frame-step defaults. Timeline settings still control initial speed and looping. |
| `narration`, `subtitles` | Optional arrays of `[start, end, text]` in seconds. Cues in each array are ordered, non-overlapping, and contained in the story duration. Text is nonblank and up to 250 characters. If subtitles are omitted, the player uses narration as captions. An empty subtitles array disables the captions. |
| `narrationAudio` | Optional local `.wav` filename in `assets/audio/`. The exporter embeds the recording and the standalone player follows the animation clock through seeking, pause, and speed changes. Align the recording to the story from second zero and declare the corresponding narration cues for captions and browser speech fallback. |
| `voice` | Optional `{lang, gender, name?, rate?}`. Defaults to `{"lang":"en-IN","gender":"male"}`. Languages are `en-IN`, `en-US`, `en-GB`, and `te-IN`. Gender can be `male` or `female`. The browser uses the named local voice when available. `rate` sets the speech multiplier from .25 to 3 and defaults to 1. |
| `profile` | Optional name of an exporter-registered rendering profile. `"running-track"` is used by [Consistency Beats Sudden Hard Work](../stories/consistency-beats-hard-work.json). |

### Minimal scene story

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

For a second scene, see [the validated scene demo](../stories/scene-engine-demo.json). [Compiler source](../engine/core/animation-engine.js) · [Compiler tests](../test-animation-engine.mjs)
