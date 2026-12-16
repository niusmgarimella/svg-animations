# Animation engine index

Start with [the story-authoring workflow](docs/STORY-AUTHORING.md) for a new animation. Open the reference for the capability you are using. Each reference links its supported settings, examples, source and tests.

## Production data flow

Story idea → story JSON → local Node exporter → standalone HTML → Canvas and browser audio.

[`generate.mjs`](generate.mjs) validates the story, resolves manifest assets and bundles the required player, engines and artwork. The [scene player](engine/scene-player.js) connects a compiled `scene-engine` story to transport controls. Animation owns the playback clock. Timeline resolves action times. Motion and Interaction evaluate actor state. Camera composes the world view. Scene draws backgrounds, world layers and fixed overlays. Fixed templates use the same packaging pipeline and their existing Javascript players. [Story schema](docs/STORY-SCHEMA.md#json-schema) · [Fixed templates](docs/LEGACY-TEMPLATES.md#templates)

## Engine inventory

| Component | Responsibilities | Reference | Working story |
| --- | --- | --- | --- |
| Scene | Contiguous scenes, ordered layers, backgrounds, cuts, fades, crossfades and slides | [Scene layouts and API](docs/SCENE-REFERENCE.md) | [Scene demo](stories/scene-engine-demo.json) |
| Actor | Reusable characters, vehicles and props, view variants, mirroring, appearances and attachments | [Actor Engine](docs/CHARACTER-REFERENCE.md#actor-engine) | [Rounded characters](stories/rounded-character-demo.json) |
| Motion | Time-based transforms, paths, locomotion and pose channels | [Motion Engine](docs/MOTION-REFERENCE.md#motion-engine) | [Motion demo](stories/motion-engine-demo.json) |
| Independent motion | Walking V09, Running V01, Sprinting V01 and Jumping V01 through the registry and rig adapter | [Provider settings](docs/MOTION-REFERENCE.md#independent-motion-providers) | [Provider resolution](stories/default-motion-provider-demo.json) |
| Motion transitions | Pose and gait-phase blending across compatible adjacent clips | [Motion transitions](docs/TRANSITION-REFERENCE.md#motion-transitions) | [Cuts and blends](stories/motion-transition-demo.json) |
| Timeline | Action scheduling, dependencies, grouping, repetition and timed cues | [Timeline actions](docs/TIMELINE-REFERENCE.md#actions-and-scheduling) | [Timeline demo](stories/timeline-engine-demo.json) |
| Camera | Pans, zooms, tracking, cuts and framing with fixed screen overlays | [Camera settings](docs/CAMERA-REFERENCE.md#settings-and-actions) | [Camera demo](stories/camera-engine-demo.json) |
| Animation | Compilation, preloading, playback transport, audio integration and frame capture | [Playback and lifecycle](docs/ANIMATION-REFERENCE.md#animation-engine) | [Animation demo](stories/animation-engine-demo.json) |
| Interaction | Timed actor and prop contact, ownership, carry, seating and vehicle controls | [Interaction actions](docs/INTERACTION-REFERENCE.md#interaction-engine) | [Interaction demo](stories/interaction-engine-demo.json) |
| Character Rig | Shared skeleton, poses and anchors for Stick, Rounded and the diagnostic renderer | [Articulated characters](docs/CHARACTER-REFERENCE.md#character-rig) | [Stick demo](stories/stick-character-demo.json) |
| Video export | Offline frame capture, optional recorded audio mixing, and FFprobe verification | [Video Export](docs/VIDEO-EXPORT-REFERENCE.md) | [Animation demo](stories/animation-engine-demo.json) |
| Audio analysis | Local WAV and MP3 duration, narration fit, waveform buckets and audio activity intervals | [Audio Analysis](docs/AUDIO-ANALYSIS-REFERENCE.md) | [Dichotomy of Control](stories/dichotomy-of-control.json) |
| Speech recognition | Local English and Telugu transcription, model timestamps, silence checks and cue candidates | [Speech Recognition](docs/SPEECH-RECOGNITION-REFERENCE.md) | [Dichotomy of Control](stories/dichotomy-of-control.json) |
| Transcript alignment | Offline English and Telugu script matching, timing validation and cue candidates | [Transcript Alignment](docs/TRANSCRIPT-ALIGNMENT-REFERENCE.md) | — |
| Studio Audio Timeline | Local external-audio preview, waveform and report tracks, cue review and JSON export | [Studio Audio Timeline](docs/STUDIO-AUDIO-TIMELINE-REFERENCE.md) | [Animation Studio](index.html#studio) |
| Story synchronization | Offline planning for mapped scene and action timing, approved cues and compile-checked story output | [Story Synchronization](docs/STORY-SYNCHRONIZATION-REFERENCE.md) | [Animation Studio](index.html#studio) |
| Asset pipeline | Asset selection, manifest validation, preloading, caching and rendering | [Asset reference](docs/ASSET-REFERENCE.md) | [PNG and SVG roadside pickup](stories/roadside-pickup-svg.json) |

## Authoring and verification

[Local token analytics](analytics/README.md) tracks new authoring operations separately from story JSON and playback.

[Animation Studio](index.html#studio) edits and previews story JSON using the shared compiler and browser audio. The [showcase](index.html) also exposes the silent JSON Playground, engines, assets, previews and story inventory. [Studio reference](docs/STUDIO-REFERENCE.md)

```sh
node generate.mjs stories/NEW.json
npm test
node --test tests/*.test.mjs
npm --prefix mcp-server test
npm run showcase
```

Generate only the story you are delivering. The project suite validates and builds test exports in temporary directories. Visual playback runs offline. Browser speech depends on the installed device voices and their local or network support. [Validation and context measurements](docs/VALIDATION-REFERENCE.md) · [MCP setup](mcp-server/README.md)
