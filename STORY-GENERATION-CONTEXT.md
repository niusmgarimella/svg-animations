# Animation Project story generation context

Use this file with the idea brief and [AGENTS.md](AGENTS.md) to prepare original road-safety, educational or narrative animations. The brief controls requirements. Verify the specific IDs and settings needed if the checkout has changed.

## Standard animation workflow

Story concept → Story JSON → Validation → Studio preview → HTML or video generation. Codex story authoring uses online AI when requested. Hand authoring and the project validation, editing and export tools can run locally.

1. Read the specified file in `Ideas/`. Choose the closest example from [Story references](#story-references) and reuse registered assets and existing engines.
2. Register the output path with [Token Analytics](#token-analytics) before writing the story. Save the operation ID.
3. Write `stories/NEW.json` as `scene-engine` JSON.
4. Run the [JSON-only validator](#json-only-validation) and correct errors. Check timing, placement, motion and assets.
5. Finish the analytics operation after validation, report the JSON path and validation status, and stop. The user previews, corrects and exports the story.

During routine authoring, do not run `generate.mjs`, generate HTML, test standalone playback, rebuild the showcase, refresh the dashboard or run the full regression suite. Preserve existing engines, motion providers, registered assets, completed stories and exports. New functionality, dependencies, external APIs and uploads require approval.

### Default Codex prompt

> Generate only the story JSON from Ideas/NEW-STORY.txt using the existing Animation Studio workflow. Reuse existing engines and assets. Validate the JSON, track available token usage and stop. Do not generate HTML.

### JSON-only validation

Run from the project root with the actual story filename. This uses the Studio import parser and shared compiler and writes no files.

```sh
node --input-type=module - stories/NEW.json <<'NODE'
import { readFileSync } from 'node:fs';
import { studioParseStory } from './scripts/showcase/studio-model.js';
import { compileAnimationStory } from './engine/core/animation-engine.js';
import { loadAssetRegistry } from './engine/asset-registry.mjs';
import { createRunningTrackProfile } from './engine/running-track.js';

const file = process.argv[2];
const registry = loadAssetRegistry();
const profiles = { 'running-track': createRunningTrackProfile };
studioParseStory(readFileSync(file, 'utf8'), story =>
  compileAnimationStory(story, { registry, profiles }));
console.log(`Studio-compatible JSON: ${file}`);
NODE
```

Compilation checks schema and references. Review decoding, staging, contact and voice timing in Studio.

## Architecture

| Location | Purpose |
| --- | --- |
| `Ideas/`, `stories/`, `exports/`, `videos/` | Briefs, editable scene JSON, standalone HTML and optional videos |
| `engine/core/`, `engine/extensions/` | Six core engines and Interaction |
| `engine/characters/`, `engine/motions/`, `engine/interactions/`, `engine/shared/` | Rigs and renderers, providers and adapters, contact handlers, browser utilities |
| `assets/`, `previews/` | Artwork registry, templates, vehicle PNGs, local WAVs, custom artwork and previews |
| `index.html`, `scripts/showcase/` | Studio, JSON Playground, Asset Builder, Video Export settings and showcase |
| `generate.mjs`, `generate-video.mjs`, `engine/video/` | HTML bundler and separate offline video capture and encoding |
| `analyze-audio.mjs`, `transcribe-audio.mjs`, `align-transcript.mjs`, `synchronize-story.mjs`, `engine/audio/`, `engine/media/` | Offline analysis, recognition, alignment, synchronization and shared media tools |
| `analytics/`, `scripts/analytics/`, `mcp-server/`, `docs/` | Usage accounting, read-only MCP lookup and references |
| `Upgrade/`, `tests/`, `test*.mjs`, `reports/` | Upgrade briefs, regressions and implementation reports |

| Engine | Capabilities |
| --- | --- |
| Scene | Solid/gradient backgrounds, world and screen layers, cut/fade/crossfade/slide |
| Actor and Character Rig | PNG and Classic SVG sprites, Rounded/Stick/diagnostic rigs, views, expressions, poses, attachments |
| Motion and Motion Transition | Paths, transforms, posture, vehicle travel, independent gaits and adjacent pose blends |
| Timeline | Scheduling, groups, dependencies, repeats, cues and overlay tracks |
| Camera | Framing, lens, keyframes, pan, zoom, rotation, tracking and shake |
| Interaction | Anchor alignment, contact, ownership, handoffs, seating, vehicle and environment actions |
| Animation and assets | Shared compiler, decode/cache, Canvas compositing, transport, speech, synth audio and frame capture |
| Video Export | Deterministic MP4/WebM via local Chromium, FFmpeg and FFprobe, with optional external narration and mixing |
| Phase 12 audio and synchronization | Local media reports, approved cues and story retiming. See [Phase 12 architecture](#phase-12-architecture). |

The fixed templates are `wrong-way`, `free-left`, `friendship`, `roadside-pickup`, `red-light-violation`, `reduce-pollution`, `save-money` and `machiavelli-appearance-vs-reality`. They remain reference material for new Scene Engine stories. [Engine index](ENGINE-CONTEXT.md) · [Fixed templates](docs/LEGACY-TEMPLATES.md)

## Characters

- Define each actor with a unique ID and either a registered `asset` or a `rig`. Actor and scene placement transforms compose. A rig’s origin is its ground anchor. Positive `rotation` is clockwise.
- Set `rig.renderer` to `rounded` (default), `stick` or `diagnostic`. Body presets are `adult-man`, `adult-woman`, `boy`, `girl`, `teenager`, `elderly-man` and `elderly-woman`. Use `rig.build` for `slim`, `average`, `broad` or `athletic`. Tune with `rig.height`, proportions, limits and camel-case joint overrides such as `rightElbow`.
- Rounded `rig.appearancePreset` IDs are `man`, `woman`, `boy`, `girl`, `teenager`, `elderly-man`, `elderly-woman`, `student`, `teacher`, `doctor`, `nurse`, `engineer`, `office-worker`, `police-officer`, `traffic-police-officer`, `firefighter`, `driver`, `rider`, `delivery-person`, `runner`, `athlete`, `cyclist`, `wheelchair-user` and `person-with-walking-stick`. A preset may supply an accessory. Explicit `attachments: []` clears preset props.
- Rounded colors include `skin`, `clothing`, `hair`, `trousers` and `shoes`. Stick uses controls such as `bodyColor`, `headColor`, `lineWidth` and `showJoints`. Classic SVG uses the asset's registered appearance options. Preserve clothing and proportions across scenes.
- Views are `front`, `back`, `left`, `right`, `top`, `front-left`, `front-right`, `back-left` and `back-right`. Rigs and the Classic `man` and `woman` assets supply all nine. Other sprites use their manifest profile or native view. Directional PNGs default to top. `facingDirection` is a separate eight-direction compass heading.
- Rounded procedural expressions are `neutral`, `happy`, `sad`, `angry`, `worried`, `surprised`, `confused`, `scared`, `laughing`, `crying` and `sleeping`. Stick face settings include `neutral`, `happy`, `sad`, `surprised` and `determined`. SVG expression IDs are `happy`, `neutral`, `angry`, `frustrated`, `worried`, `shocked`, `sad`, `confused`, `relaxed` and `sleepy`. Use `expression: {"asset":"happy"}` to select artwork explicitly. Rear and top views suppress facial artwork.
- Rig anchors are `head`, `neck`, `chest`, `back`, `left-hand`, `right-hand`, `waist`, `left-foot` and `right-foot`. Attachments follow visible anchors and accept offsets and scale. [Character reference](docs/CHARACTER-REFERENCE.md)

## Registered assets

Scene aliases select an exact ID or a configured SVG such as `{"id":"tree-large","config":{"color":"#84A673"}}`. Actors and attachments use registered IDs. Verify dimensions, anchors, orientation, views and properties for selected assets in the [main manifest](assets/manifest.json) or [vehicle manifest](assets/vehicles/manifest.json).

| Category | SVG IDs |
| --- | --- |
| Classic characters | `man`, `woman`, `elderly-man`, `elderly-woman`, `school-boy`, `school-girl`, `office-worker`, `traffic-police`, `delivery-person`, `friend-waving`, `pedestrian`, `wheelchair-person` |
| Traffic | `signal-red`, `signal-yellow`, `signal-green`, `no-parking`, `no-stopping`, `no-entry`, `one-way`, `speed-limit`, `no-horn`, `pedestrian-crossing`, `school-zone`, `parking-sign`, `pickup-area`, `traffic-cone`, `barricade` |
| Places and scenery | `house-front`, `house`, `apartment`, `office-building`, `shop`, `shop-door`, `hospital`, `school`, `restaurant`, `petrol-station`, `tree-large`, `tree-small`, `bush`, `bus-stop`, `street-light`, `bench`, `dustbin`, `walking-road`, `destination-flag`, `display-panel`, `graphic-circle` |
| Office, home and food | `office-desk`, `office-chair`, `desktop-computer`, `office-document`, `salary-envelope`, `savings-jar`, `calendar-page`, `wall-calendar`, `wall-clock`, `gold-coin`, `ice-cream-cone`, `painting-easel`, `paintbrush`, `paint-palette`, `canvas-cover` |
| Gardening and farming | `garden-pot`, `garden-seed`, `garden-watering-can`, `garden-water-stream`, `garden-sprout`, `garden-young-plant`, `garden-bloom`, `garden-broken-stem`, `garden-stem-tip`, `garden-wilted-plant`, `garden-sun`, `farm-well`, `farm-bucket`, `farm-plot`, `farm-soil-cracks`, `farm-mountain-ridge` |
| Ship and tools | `wooden-ship-frame`, `ship-mast`, `ship-sail`, `wooden-dock`, `ocean-surface`, `wooden-plank`, `wooden-plank-stack`, `hammer` |
| Accessories and street props | `character-glasses`, `character-cap`, `character-backpack`, `character-walking-stick`, `character-sunglasses`, `character-police-cap`, `character-handbag`, `character-book`, `character-umbrella`, `character-briefcase`, `character-wheelchair`, `mobile-phone`, `helmet`, `wrist-watch`, `seat-belt`, `shopping-bag`, `garbage-bag`, `water-puddle`, `pothole` |

- **PNG vehicles:** `car-blue`, `car-red`, `car-white`, `car-yellow`, `car-green`, `car-black`, `suv`, `motorcycle-blue`, `motorcycle-red`, `motorcycle-orange`, `motorcycle-black`, `scooter`, `bicycle`, `auto-rickshaw`, `city-bus`, `school-bus`, `ambulance`, `police-car`, `fire-engine` and `truck`. All face up natively. Legacy PNGs are directional `blue-car` and fixed `pickup-bay`. `car-blue` and `blue-car` are distinct.
- **Common SVG controls:** `graphic-circle` supports `color` and `trim`. `display-panel` supports these plus `panelWidth`, `panelHeight`, `panelRows` and `panelStyle`. Signals accept `state` values `red`, `yellow` and `green`. `pedestrian-crossing` is sign artwork. Use existing shapes for road geometry when no registered artwork matches, and keep narration consistent with substituted objects.
- **Narration WAVs:** `dichotomy-of-control.wav`, `faster-is-slower-paradox.wav`, `just-one-more-paradox-passion.wav`, `paradox-of-control.wav` and `paradox-of-time-saving.wav`. Use a recording only when it matches the story and its timebase. Use browser speech with authored cues otherwise.
- **Custom artwork:** Asset Builder prepares SVG/PNG packages for local Node registration in the same registry. Use installed IDs. Static SVGs and PNGs have no template configuration. [Assets](docs/ASSET-REFERENCE.md) · [Asset Builder](docs/ASSET-BUILDER-REFERENCE.md)

## Motion and choreography

| Action | Auto on a compatible side-view rig | Tuning in `params.rig` |
| --- | --- | --- |
| `walk` | Walking V09, 1.4 s cycle | `speed` |
| `run` | Running V01, 0.88 s cycle | `speed` |
| `sprint` | Sprinting V01, 0.64 s cycle | `speed` |
| `jump` | Jumping V01, 2.2 s action | `mode` (`forward` or `vertical`), `height`, `distance` |

- `rig.provider` accepts `auto` (default), `independent` or `legacy` where supported. Use `left` or `right` view for independent motion and `autoFace: false` to hold a chosen view. Auto falls back to supported legacy behavior for incompatible views or tuning. Explicit `independent` rejects incompatible clips. For legacy backward walking use `rig.variant: "walking-backward"` and travel behind the actor.
- Speed sets cadence. Positions and duration set world travel. A forward jump can use `distance` without a path. A vertical jump requires stationary ground coordinates. Joint overrides or overlapping legacy gestures can affect provider compatibility.
- Transform actions are `move`, `rotate`, `scale`, `flip`, `fade`, `appear` and `disappear`. Vehicle clips are `drive`, `accelerate`, `decelerate`, `brake`, `reverse`, `turn` and `stop`. Travel supports `from`/`to` points, normalized `keyframes: [{at,state}]`, and paths of type `linear`, `quadratic`, `cubic`, `circular`, `waypoints`, `zigzag` or `custom`. Standard easing choices include `linear`, `ease-in`, `ease-out` and `ease-in-out`. `initial` and `final` are state patches.
- Use `sit`, `stand`, `wave`, `dance` and rig-only `pose`. Common pose targets include `standing`, `sitting`, `crouching`, `kneeling`, `bending`, `pointing`, `thinking`, `hammering`, `nodding`, `shaking-head`, `waving-both` and `clapping`. A custom pose can use `params.to: {"joints":{"spine":{"pitch":-0.25}}}`.
- Use `params.transition` on an eligible incoming clip. Example value `{"duration":0.35,"easing":"smoothstep"}`. Supported pairs are stand → walk, walk → run, run → sprint, sprint → run, run → walk, walk → stand, run → jump preparation, and grounded jump recovery → walk. Use adjacent forward clips on the same side-view rig, with matching view and mirroring. Blends preserve timing and travel, with no foot locking. [Motion details](docs/MOTION-REFERENCE.md) · [Transitions](docs/TRANSITION-REFERENCE.md)

### Timeline, camera and interaction

- Actions use unique `id`, `type`, `start`, `duration`, `params` and `actor` where needed. Groups use child `actions` with local offsets. `dependsOn` waits for finite prerequisites, `delay` adds time and `repeat` counts extra cycles. Avoid equal-priority writes to the same channel. Cuts, camera resets and instant attachment operations use zero duration.
- Timeline `text` takes `{text,x,y,size?,color?,background?,maxWidth?,space?}` using centered coordinates and screen space by default. `effect` supports a fading rectangular flash. `narration` and `subtitle` take `params.text`. `sound` takes `params.effect` from `honk`, `screech`, `thud`, `rewind`, `ding`, `kick`, `hat` and `boom`. `music` uses `notes` (MIDI numbers or null rests), `beat` and optional `volume`.
- Camera supports center, lens, bounds and zoom limits. Camera keyframe `at` is global story time or scene-relative time in a scene. Use `type: "camera"` with `params.mode` of `pan`, `zoom`, `rotate`, `shake`, `focus`, `follow`, `frame`, `cut` or `reset`. Use `to` for pan or zoom, `target` for focus or follow, and `targets` for framing. Keep each camera action within one scene. Use placements and layers to compose split screens.
- Interaction actions use `type: "interaction"` with `params.kind`, `target` and optional hand, anchors, offsets, phases or attachment settings. Place each participant in each affected scene. Add missing local points with `interaction.anchors` as `[x,y]` or `[x,y,rotation]`. Kinds include `reach`, `grab`, `pick-up`, `carry`, `put-down`, `attach`, `detach`, `hand-over`, `throw`, `catch`, `handshake`, `shared-carry`, `enter-vehicle`, `exit-vehicle`, `mount-bicycle`, `hold-steering-wheel`, `load-vehicle`, `sit-on-chair`, `sit-on-bench`, `lean-on-wall`, `press-button`, `place-on-table`, `climb-step`, `stack` and `connect-tow`. Author inverse changes explicitly and review contact, ownership and release in Studio. [Timeline](docs/TIMELINE-REFERENCE.md) · [Camera](docs/CAMERA-REFERENCE.md#settings-and-actions) · [Exact interaction IDs](engine/interactions/interaction-registry.js) · [Interaction parameters](docs/INTERACTION-REFERENCE.md)

## Scene Engine JSON schema

| Field | Authoring contract |
| --- | --- |
| `template`, `title`, `resolution`, `scenes` | Required. Use `"scene-engine"`, a nonblank title up to 250 characters, positive integer `{width,height}`, and at least one scene. Coordinates are Canvas pixels from the upper left, time is in seconds and angles are in radians. |
| `scenes[]` | Unique ID using lowercase letters, digits and hyphens, contiguous `start`/`end` from zero, `background` and `layers`. Solid uses `color`. A gradient uses normalized `from`, `to` and ordered `stops`. An incoming `transition` has `type`, duration for animation, and direction for slide. |
| `layers[]` | `zIndex` and `elements` of `{asset,x,y}` or `{actor,x,y}` with optional `scale`, `rotation`, `opacity` and `visible`. Asset-only layers can set `space: "screen"`. |
| `assets`, `actors` | Alias references use an ID or `{id,config}`. Define actors once and reference their IDs in placements and choreography. |
| `timeline`, `motions` | Use one. Timeline `duration` matches the final scene end. Alternatively, Timeline `scene` actions schedule layouts with `params.scene` and a first cut at zero. Top-level motions use absolute times and motion fields directly on clips. |
| `narration`, `subtitles`, `voice`, `narrationAudio` | Use ordered, non-overlapping `[start,end,text]` cues (250 characters max) or Timeline cues for each track. Omitted subtitles follow narration by default. `[]` disables captions. Voice defaults to `en-IN` and `male`. `lang` is `en-IN`, `en-US`, `en-GB` or `te-IN`; `gender` is `male` or `female`. Optional local voice `name` and `rate` (.25–3). `narrationAudio` is a local `.wav` basename using lowercase letters, digits and hyphens, with matching cues. |
| `playback`, `camera`, `interaction`, `profile` | `playback` accepts `frameRate`, `volume` (0–1) and `muted`. Use `running-track` only with its existing sprite-based pattern. It excludes Timeline, Camera, Interaction and rigs. |

[Story schema](docs/STORY-SCHEMA.md#json-schema) · [Scene layers and transitions](docs/SCENE-REFERENCE.md#layout-fields)

### Minimal examples

**Background only**

```json
{
  "template":"scene-engine","title":"Color Study","resolution":{"width":1280,"height":720},
  "scenes":[{"id":"opening","start":0,"end":3,"background":{"type":"solid","color":"#19334A"},"layers":[]}]
}
```

**Rounded side-view walker with implicit captions**

```json
{
  "template":"scene-engine","title":"Park Walk","resolution":{"width":1280,"height":720},
  "assets":{"park-tree":"tree-large"},
  "actors":[{"id":"walker","view":"right","x":220,"y":530,"rig":{"renderer":"rounded","preset":"adult-man"}}],
  "scenes":[{"id":"park","start":0,"end":5,"background":{"type":"solid","color":"#DBE9CE"},
    "layers":[{"zIndex":0,"elements":[{"asset":"park-tree","x":980,"y":375},{"actor":"walker","x":0,"y":0}]}]}],
  "narration":[[0.5,3,"Take a moment to enjoy the walk."]],
  "timeline":{"duration":5,"actions":[{"id":"walk","type":"walk","actor":"walker","start":0,"duration":4,
    "params":{"to":[760,530],"autoFace":false,"rig":{"speed":1}}}]}
}
```

## Studio and manual exports

1. Open [Animation Studio](index.html#studio) locally and import the saved JSON. Review the full duration and seek to choreography boundaries.
2. Inspect scenes, placements, actors, actions, providers, camera, audio and transitions. Drag or resize independently timed top-level clips. Use the inspector for grouped or dependent clips. Preview and editing run locally. Drafts use browser storage and session undo/redo.
3. Use **Export** to download corrected JSON. Edit advanced joint maps, paths and anchors in JSON. Imported profiles and top-level motions retain choreography. Studio is Scene Engine only with a 4096 px preview limit per side. The JSON Playground is silent.

### Asset Builder

[Asset Builder](index.html#asset-builder) searches and filters registered artwork, previews configurable SVG templates, imports local static SVG or PNG and edits render size, orientation and default/named anchors. It accepts up to 16 MiB and 8192 px per side, with a 16 megapixel PNG cap. Active SVG content and external references are rejected. Download the registration package and explicitly run `node scripts/register-asset.mjs my-asset.asset.json` to install a unique ID in the main manifest and write artwork under `assets/custom/svg/` or `assets/custom/png/`. Template snapshots become static SVG. Reuse installed IDs. [Asset Builder reference](docs/ASSET-BUILDER-REFERENCE.md)

### Manual HTML and video export

`node generate.mjs stories/NEW.json` is the standard manual HTML command. Its full syntax, `node generate.mjs <story.json> [output.html]`, embeds the necessary artwork and any declared story WAV in a standalone player. The default is `exports/<story-name>.html` (legacy `Reduce-Pollution.html` exception). For validation alone use the JSON-only command above.

[Video Export](index.html#video-export) generates a terminal command from saved showcase stories. **External audio** configures local files, review reports, mix options and an optional measured narration duration for warnings. The CLI opens and validates the actual files. Save the edited story first. Use `npm run showcase` separately when the saved-story inventory needs refreshing.

## External voice-over workflow

Story concept → Story JSON → External voice-over → Audio analysis → Speech recognition → Transcript alignment → Studio review → Story synchronization → Video export.

Use the JSON-first workflow for the story. Record or obtain a matching WAV or MP3 separately. Local recording needs no AI, and online voice services are external to the project. The Phase 12 pipeline runs entirely offline after tools and any required model are installed. Saved compatible reports can be reused without inference.

### Phase 12 architecture

| Phase | Implementation and data flow |
| --- | --- |
| 12.1 Audio Analysis | `audio-analysis-engine.mjs` reuses shared FFprobe utilities to read WAV/MP3 format, codec, sample rate, channels, optional bitrate, file size and actual duration from decoded samples. Optional story input checks narration fit. Reports include SHA-256 of the original recording. |
| 12.2 Waveform and Silence Detection | `audio-features.mjs` shares an FFmpeg decode for normalized min/max/peak/RMS waveform buckets and silence detection. Reports show leading, internal and trailing silence and complementary activity, which can include noise or music. Limit 100,000 buckets. |
| 12.3 Local Speech Recognition and Timestamps | `speech-recognition-engine.mjs` and the whisper.cpp provider prepare temporary 16 kHz mono PCM and return text, segment timings, optional timed provider tokens and cue candidates. Supports English (`en`), Telugu (`te`) and detection (`auto`). Telugu and detection require a multilingual model. Tokens may be subwords. |
| 12.4 Transcript Alignment | `transcript-alignment-engine.mjs` aligns English, Telugu or mixed script to recognition text with Unicode sequence matching. Uses valid token or segment boundary evidence. Reports ambiguity, similarity, unmatched material and optional exact-match cue candidates. No additional model or acoustic forced alignment. |
| 12.5 Studio Audio Timeline | `scripts/showcase/audio-timeline*.js` loads local WAV/MP3 and validated Phase 12.1–12.4 JSON. Shows a zoomable waveform, silence, activity, scenes and cues. External preview uses the recording as clock, plays it alone and stops at the shorter duration. Add, move, resize or edit cues at millisecond precision, undo/redo and approve narration and subtitles separately. Download version 1 Audio Timeline JSON with approved cue tuples and review metadata. Working media and cues are session-only. |
| 12.6 Scene and Subtitle Synchronization | `story-synchronization-engine.js` compiles a separate candidate from approved cues. Strategies are `subtitle-only`, `narration-only`, `proportional`, `scene-based` with explicit mapping and locks, and `manual` with explicit boundaries. Supported scene, motion, camera, transition and interaction timing is retimed while preserving path geometry and providers. Approved cues stay in audio time. Studio can plan, preview, apply with undo/redo and download a separate story. |
| 12.7 Video Export with Audio | `engine/video/video-engine.mjs` captures deterministic Animation Engine frames and streams PNGs to FFmpeg. `video-audio.mjs` mixes optional local narration, music and effects or uses the story WAV as narration. MP4 uses H.264/AAC and WebM uses VP9/Opus. Silent export is default. |
| 12.8 Audio and Video Stabilization | Full-animation narration preflight, duration policies and configurable trims, offsets, fades, gains, bitrate, music loops and ducking. Recording identity propagates through review. `engine/video/video-multiplex.mjs` copies compatible video packets and adds or replaces audio with provenance checks. Studio surfaces configuration and review warnings. FFprobe verifies staged output before publication. |

Audio modules are under `engine/audio/` unless a different path is shown. Hashes identify the original bytes, so re-encoding changes them. Studio hashes via Web Crypto up to 64 MiB and caps reports at 48 MiB. Legacy reports without hashes remain reviewable with an identity warning. Known hash conflicts block approval or validation. Replacing media clears approvals, and editing a cue withdraws its approval. Synchronization retains any original `narrationAudio` reference. Check that WAV separately for HTML. Scene mappings are manual. Nonuniform retiming can reject interactions and repeating or reversed groups when their schedule cannot be preserved. [Local workflow](docs/PHASE-12-LOCAL-WORKFLOW.md) · [Audio Timeline](docs/STUDIO-AUDIO-TIMELINE-REFERENCE.md) · [Synchronization](docs/STORY-SYNCHRONIZATION-REFERENCE.md)

### Local CLI for audio and synchronization

Use Node.js and FFprobe for base analysis, FFmpeg for waveform, silence and speech preparation. Set `FFPROBE_BIN` and `FFMPEG_BIN` to override tool discovery. Real recognition needs a separately installed `whisper-cli` and local GGML model via flags or `WHISPER_BIN` and `WHISPER_MODEL`. Saved-report alignment can use Node alone.

| Script and positional inputs | Options |
| --- | --- |
| `analyze-audio.mjs <audio.wav\|audio.mp3> [story.json]` | `--waveform`, `--resolution <1–1000>` buckets/s (default 50), `--silence`, `--silence-threshold <dB>` (default −35), `--min-silence-duration <s>` (default 0.3). Setting a feature parameter enables that feature. |
| `transcribe-audio.mjs <audio.wav\|audio.mp3>` | `-l/--language <en\|te\|auto>` (default auto), `-m/--model <file>`, `--whisper-bin <file>`, `--word-timestamps`, `--cues`, `--waveform`, `--no-silence-check`, `--timeout <s>` (default 600). |
| `align-transcript.mjs <script.txt\|script.json> [transcription.json]` | `--audio <wav\|mp3>` checks a supplied report against media or transcribes if the report is omitted. `-l/--language <auto\|en\|te>`, `--segmentation <sentence\|paragraph>` for TXT (default sentence), `--token-similarity <0.5–1>` (default 0.8), `--segment-similarity <0.5–1>` (default 0.7), `--cues`. Direct recognition accepts `-m/--model`, `--whisper-bin`, `--timeout`. JSON script is a list of strings or objects with `text` and optional `id`. |
| `synchronize-story.mjs <story.json> <audio-timeline.json>` | `--strategy <subtitle-only\|narration-only\|proportional\|scene-based\|manual>`, `--config <json>` for mappings, locks or manual boundaries, `--target-duration <s>` for proportional/scene-based, `--narration`, `--subtitles`, `--allow-partial-narration`, `--plan-only`, `--report <new.json>`. |

Each supports `-o/--output <new.json>` and `-h/--help`. Analysis, transcription and alignment print JSON by default. Synchronization defaults to plan-only without `--output`. It prints the plan unless `--report` is supplied and writes a new story only after validation. Example uses Telugu. Select `en` for English.

```sh
node analyze-audio.mjs voice.wav stories/NEW.json --waveform --silence -o analysis.json
node transcribe-audio.mjs voice.wav --language te --model models/ggml-small.bin --word-timestamps -o transcription.json
node align-transcript.mjs narration.txt transcription.json --language te --cues -o alignment.json
# Import audio and reports in Studio. Review and approve cues, then download audio-timeline.json.
node synchronize-story.mjs stories/NEW.json audio-timeline.json --strategy proportional --narration --subtitles -o synchronized.json --report sync.json
```

## Video Export Engine CLI

Frame export needs Chrome/Chromium, FFmpeg and FFprobe. Multiplex-only needs only the media tools. Override browser discovery with `CHROME_BIN`. Frame encoding uses `libx264` or `libvpx-vp9`, audio uses `aac` or `libopus`, and ducking requires `sidechaincompress`. Video export supports Scene Engine stories.

`node generate-video.mjs <story.json> [options]` or `node generate-video.mjs --mux-video <existing.mp4|webm> [story.json] --output <new-video> [audio options]`.

| Group | Arguments and behavior |
| --- | --- |
| Capture and output | `-o/--output <file>`, `--format <mp4\|webm>`, `--preset <hd\|full-hd\|4k\|vertical\|square>`, `--width`/`--height` (even 2–4096, infer missing side), `--fps <24\|25\|30\|50\|60>`, `--quality <low\|medium\|high>`, `--fit <contain\|cover\|stretch>`, `--start <s>`, `--end <s>` (exclusive), `--keep-frames`, `--overwrite`, `-h/--help`. Defaults to MP4 or the output extension, high quality, 30 FPS, contain within Full HD without upscaling, full range and `videos/<story-name>.<format>`. |
| Tracks and mix | `--narration <wav\|mp3>` or `--story-narration` for `narrationAudio`. `--music` and `--effects` accept WAV/MP3. For each track (`narration`, `music`, `effects`), set `--<track>-gain <0..2>` (defaults 1/0.25/0.5), `--<track>-offset <s>` (nonnegative story time of selected source start), `--<track>-trim-start <s>` and `--<track>-trim-end <s>` (source timestamps), `--<track>-fade-in <s>` and `--<track>-fade-out <s>`. `--loop-music` loops the complete recording. `--duck-music` requires narration and music. Mix is peak-limited 48 kHz stereo. `--audio-bitrate <kbps>` accepts AAC 32–320 (default 192) or Opus 32–256 (default 128). |
| Duration protection | Default `--audio-policy match-video` pads short narration and rejects overrun against the full animation before Chromium starts. `strict-match` requires the effective narration end within 0.050 s and still protects overrun beyond one output sample. `explicit-trim` or `--allow-audio-trim` approves full-story truncation. Source trims and offsets affect the fit check and leave cue timing as authored. A selected partial video range can omit audio that fits the full story. Audio speed stays unchanged. |
| Review and provenance | `--audio-timeline <json>` and `--sync-report <json>` check the reviewed timings, story and narration when supplied. `--provenance <new.json>` saves video SHA-256, story fingerprint and render range. For reuse, `--video-provenance <json>` verifies the source. `--replace-audio` authorizes replacing an existing stream. `--acknowledge-unverified-video` allows association with a full-range story video when provenance is missing. Supplied mismatches are rejected. Partial story videos need matching provenance. |

```sh
node generate-video.mjs synchronized.json --narration voice.wav --audio-timeline audio-timeline.json --sync-report sync.json -o narrated.mp4 --provenance render.json
node generate-video.mjs synchronized.json --narration voice.wav --music bed.mp3 --music-gain 0.2 --loop-music --duck-music -o mixed.webm
node generate-video.mjs --mux-video narrated.mp4 synchronized.json --video-provenance render.json --replace-audio --narration replacement.wav -o revised.mp4
```

Multiplex-only needs compatible zero-based H.264 MP4 or VP9 WebM and a different destination. It copies existing video packets. Supply a story JSON when validating review reports. Confirm replacement audio fits the burned-in captions. FFprobe checks container, stream codec, frame count, pixel format, size, FPS and duration, plus audio codec, stream count, start alignment, sample rate, channels and decoded sample count. AAC/Opus padding can affect container timing. Files publish after verification. [Video reference](docs/VIDEO-EXPORT-REFERENCE.md) · The recorded Phase 12.8 test run used saved or mocked recognition evidence and skipped real Whisper integration. [Phase 12.8 validation record](docs/PHASE-12.8-VALIDATION.md)

## Token Analytics

For JSON-only authoring, substitute the idea path in the [default Codex prompt](#default-codex-prompt). Register the story path, write JSON, run the [validator](#json-only-validation) and finish in the dedicated story turn.

Initialize with `npm run analytics -- init` only on a checkout without a store. Initialization reserves historical stories. Usage is separate from the story JSON and recorded in `analytics/token-usage.json`.

**Local VS Code Codex:** use one dedicated story turn and run registration and finish in that turn. For a revision, register with `start --type revision --story STORY_ID --vscode`.

```sh
npm run analytics -- start stories/NEW.json --vscode
# Author and validate the story.
npm run analytics -- finish OPERATION_ID --vscode
```

Finish records authoring success. A local worker waits up to 90 seconds for turn completion, verifies the session, markers and response/turn totals against the thread counter difference, then records the baseline, hashed session and usage and closes atomically. The final reply can precede collection. Retry after the turn with `npm run analytics -- collect-vscode OPERATION_ID` to preview, then add `--confirm`. Use `--file /path/outside/project/rollout.jsonl` when the original log cannot be located from the active session.

**CLI or measured fallback:** register and finish without `--vscode`. Pipe one dedicated `codex exec --json` stream to `npm run analytics -- collect OPERATION_ID`, or use a measured operation total or verified before/after cumulative pair. Examples below preview the import. Add `--confirm` to persist.

```sh
npm run analytics -- import measured.json --operation OPERATION_ID --scope operation
npm run analytics -- import after.json --operation OPERATION_ID --scope cumulative --baseline before.json --reference COUNTER_EPOCH
npm run analytics -- review
```

Use matching session and epoch references, `--partial` for incomplete data and `--unassigned` for unclear ownership. Review before using `resolve RECORD_ID --operation OPERATION_ID` or `--dismiss`. Use `finish OPERATION_ID --final` after confirming complete manual or CLI usage and resolving conflicts. Verified VS Code usage closes automatically. Leave unavailable or ambiguous evidence pending. Keep raw logs external. Cached input and reasoning are included in input and output respectively. Avoid estimates and duplicate imports. Record failed or abandoned attempts with `finish OPERATION_ID --outcome failed|abandoned`. Use `start --type engine-development` outside story totals. `move STORY_ID stories/RENAMED.json` preserves attribution after a file move. `report --format md|json|csv` prints sanitized data. For Markdown, `--write` saves a new report. `refresh` explicitly rebuilds the showcase. The complete syntax is available through `node scripts/token-analytics.mjs --help`. [Analytics reference](analytics/README.md)

## Story references

All filenames below are under `stories/`. Use one matching example as a starting point.

| Category | Reference files |
| --- | --- |
| Road safety and public awareness | `dont-block-junction.json` for top-down left-hand traffic and a replay. `red-light-violation.json`, `wrong-way.json`, `free-left.json`, `friendship.json`, `roadside-pickup.json`, `roadside-pickup-vehicles.json`, `roadside-pickup-svg.json`, `reduce-pollution.json` for fixed-template precedents. |
| Education, finance and behaviour | `numbers-and-addition.json` for staged counting and answer timing. `debt-cycle.json`, `less-price-more-peace.json`, `Save-Money-By-Spending-It.json`, `only-planning-no-action.json`, `playing-with-kids-in-park.json`. |
| Narrative and philosophy | `dichotomy-of-control.json`, `ship-of-theseus.json`, `paradox-of-choice.json`, `paradox-of-control.json`, `paradox-of-perfection.json`, `paradox-of-time-saving.json`, `Faster-Is-Slower-Paradox.json`, `Just-One-More-Paradox.json`, `Just-One-More-Paradox-Passion.json`, `Machiavelli-Appearance-vs-Reality.json`. |
| Character movement and sport | `rounded-character-demo.json`, `stick-character-demo.json`, `motion-engine-demo.json`, `jump-motion-demo.json`, `consistency-wins-stick.json`, `consistency-beats-hard-work.json` (running-track profile). |
| Engine and Studio examples | `scene-engine-demo.json`, `animation-engine-demo.json`, `animation-studio-demo.json`, `camera-engine-demo.json`, `timeline-engine-demo.json`, `interaction-engine-demo.json`, `default-motion-provider-demo.json`, `independent-motion-integration-demo.json`, `studio-motion-integration-demo.json`, `motion-transition-demo.json`, `final-regression-demo.json`. |

## Defaults and quality checks

- Follow the idea's duration, orientation and voice. When unspecified, use 1920 × 1080 landscape or 1080 × 1920 portrait at 30 FPS, English captions and an Indian English male voice.
- Establish the situation within five seconds. Make the sequence understandable without sound. Use readable screen-safe overlays, calm camera movement, consistent scale and meaningful expressions. Time appearances and highlights with the cues. Keep effects below speech. Follow the brief for end cards, with concise copy over a dark base and high-contrast text.
- For Indian road scenes use top-down artwork, left-hand traffic and synchronized signal phases. Verify vehicle headings, acceleration and braking, spacing, stop lines and crossover clearance across motion intervals.
- Use native PNG scale and anchor metadata and compatible rig cadence. Review contacts and camera framing at both transition ends. Browser speech timing and voices depend on the device. After a seek, speech resumes at the next cue. A local WAV can follow the seek position. [Visual and audio checks](docs/STORY-AUTHORING.md#visual-and-audio-checks)

## Limitations and context budget

- JSON schedules authored behaviour. Automatic traffic, collision avoidance, foot locking, free-form graphics, arbitrary SVG template code, custom JavaScript paths, unregistered assets and custom audio tracks are outside the story schema. A `custom` path is a list of supported geometric segments. Use registered artwork and supported overlays.
- Some appearances supply props or equipment only. Wheelchair propulsion and bicycle pedalling are separate from rig appearance. Studio preserves complex imported fields for editing in JSON. Video captures visuals and burned-in captions. Browser speech and synthesized Timeline sounds or music need recorded stems to appear in the video mix. Fixed-template stories use their existing players.
- Start with this guide, `AGENTS.md`, the idea and one matching story. Use documentation sections for details instead of loading the entire engine index. Ask MCP only for missing facts such as an exact asset's size, anchor, view or properties. Prefer filtered or paginated metadata and targeted examples.
- Leave raw SVG, Base64, exported HTML, full manifests, older reports, source bundles and unrelated stories out of routine context. Inspect source and tests for implementation work or when a targeted validation reveals a mismatch. Document-size estimates are planning aids. Use only measured counters in Token Analytics. [Validation and context guidance](docs/VALIDATION-REFERENCE.md) · [MCP tool index](mcp-server/README.md)
