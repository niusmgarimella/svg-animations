# Animation Project story generation context

Use this reference with the story idea to draft original road-safety, educational, or narrative animations. The idea defines the required action, timing, message, and voice. In the local checkout, read `AGENTS.md` before editing and verify any project details that have changed since this reference was uploaded.

## Mandatory JSON-first workflow

**Story idea → Codex authors and validates story JSON → user previews in Animation Studio → user makes visual corrections → user runs the Node exporter → standalone HTML.**

### Codex responsibilities

1. Read the specified `Ideas/` file. Load only the relevant references and reuse existing engines, characters, assets and motion providers.
2. Register the new story path with Token Analytics before authoring. Use `start --vscode` for a dedicated local VS Code Codex story turn. Save the operation ID.
3. Save Studio-compatible `scene-engine` JSON under `stories/`. Run the [JSON-only validator](#json-only-validation), correct any validation errors and repeat the check until it passes.
4. Record the authoring outcome after validation. Use `finish --vscode` in the same local VS Code turn to queue collection and finalization. For other clients, collect measured usage with the scoped CLI or manual workflow. Leave unavailable or incomplete measurements pending.
5. Report the generated JSON path and validation status, then stop.

During normal story generation, do not execute `node generate.mjs`, generate or regenerate standalone HTML, run `npm run showcase`, automatically refresh the Token Analytics Dashboard, or validate HTML playback. The targeted JSON check is sufficient for ordinary authoring. Do not run the entire regression suite unnecessarily, modify existing engines, assets or completed stories, introduce functionality without user approval, or fabricate usage. HTML generation requires an explicit user request or a manual user command. These rules take precedence over older authoring and export instructions in linked references.

### JSON-only validation

Run from the project root with the actual story filename. This calls the same import parser and compiler as Animation Studio and writes no files.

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

### Default Codex prompt

> Generate only the story JSON from Ideas/NEW-STORY.txt using the existing Animation Studio workflow. Reuse existing engines and assets. Validate the JSON, track available token usage and stop. Do not generate HTML.

## Architecture and engines

| Project location | Purpose |
| --- | --- |
| `Ideas/`, `stories/`, `exports/` | Story briefs, editable source, and generated players. |
| `generate.mjs`, `engine/` | Compiler entry point, shared runtime and browser player, fixed-template players, and independent providers in `engine/motions/`. |
| `assets/manifest.json`, `assets/vehicles/manifest.json` | Registered artwork, SVG configuration, dimensions, orientation, and anchors. `assets/audio/` holds local narration WAVs. |
| `index.html#studio`, `scripts/showcase/` | Local Studio and showcase. Studio can import a new JSON file from the checkout directly. |
| `analytics/`, `mcp-server/`, `docs/` | Local usage database and guide, optional read-only project lookup, and capability references. |

| Engine or subsystem | What story authors can use |
| --- | --- |
| Scene | Solid or linear-gradient backgrounds, ordered world and screen layers, and incoming cut, fade, crossfade, or slide transitions. |
| Actor and Character Rig | Sprites and articulated Stick, Rounded, and diagnostic characters. Views, appearances, expressions, joint poses, and named attachments. |
| Motion | Actor transforms, paths, locomotion, posture and gesture clips, and vehicle travel. The independent provider registry and rig adapter handle supported gaits. |
| Timeline | Action timing, dependencies, groups, repeats, and cues for scenes, motion, interactions, camera, captions, text, effects, and audio. |
| Camera | Centers, lens settings, keyframes, pans, zooms, rotation, tracking, framing, shakes, cuts, and resets. Captions and screen-space graphics stay fixed. |
| Interaction | Anchored contact and ownership for reaching, grabbing, carrying, handovers, seating, vehicle entry and exit, and environmental interactions. |
| Animation and asset pipeline | Shared compilation, asset caching, Canvas rendering, transport, audio synchronization, and frame capture. The exporter embeds the assets and runtime the selected story uses. |

Existing fixed templates include `wrong-way`, `free-left`, `friendship`, `roadside-pickup`, `red-light-violation`, `reduce-pollution`, `save-money`, and `machiavelli-appearance-vs-reality`. Use their reference stories for matching choreography, timing, and asset choices. Studio's importer accepts `scene-engine` JSON. [Fixed templates](docs/LEGACY-TEMPLATES.md#templates) · [Engine index](ENGINE-CONTEXT.md)

## Characters and reusable artwork

- Rig presets include `adult-man`, `adult-woman`, `boy`, `girl`, `teenager`, `elderly-man`, and `elderly-woman`. Builds include `slim`, `average`, `broad`, and `athletic`. Set `rig.renderer` to `stick` or `rounded`. Rounded appearance presets include `student`, `teacher`, `office-worker`, `driver`, `runner`, and `delivery-person`.
- Classic SVG sprite IDs include `man`, `woman`, `school-boy`, `school-girl`, `office-worker`, and `traffic-police`. The reusable expressions include `happy`, `worried`, `frustrated`, `sad`, and `relaxed`. Rig anchors include `head`, `right-hand`, `left-hand`, and `waist`.
- Vehicle PNGs include `car-blue`, `car-red`, `suv`, `motorcycle-orange`, `scooter`, `bicycle`, `auto-rickshaw`, and `city-bus`. Vehicle library artwork faces up natively. Check the manifest for the actual asset's direction and anchor.
- Useful SVGs include `house-front`, `office-building`, `walking-road`, `pedestrian-crossing`, `signal-red`, `tree-large`, `bench`, `office-desk`, `office-chair`, `desktop-computer`, `office-document`, `wrist-watch`, and `display-panel`.
- Gardening and farming assets include `garden-seed`, `garden-pot`, `garden-watering-can`, `garden-water-stream`, `garden-sprout`, `garden-young-plant`, `garden-bloom`, `garden-wilted-plant`, `garden-sun`, `farm-well`, `farm-bucket`, `farm-plot`, `farm-soil-cracks`, `farm-mountain-ridge`, and `graphic-circle`.

This is a shortlist. For a selected asset, verify its exact ID, allowed properties, views, render size, and anchors in the relevant manifest. A scene alias can configure an asset once for placement. Actors and attachments use registered IDs. [Asset reference](docs/ASSET-REFERENCE.md) · [Character reference](docs/CHARACTER-REFERENCE.md)

## Actions and motion providers

- Transforms use `move`, `rotate`, `scale`, `flip`, `fade`, `appear`, and `disappear`. Travel can use `to: [x, y]`, position keyframes, or a linear, quadratic, cubic, circular, waypoints, zigzag, or custom path. Vehicle actions include `drive`, `accelerate`, `decelerate`, `brake`, `reverse`, `turn`, and `stop`.
- Use `sit`, `stand`, `wave`, `dance`, or a rig-only `pose` action. A pose can target a name such as `bending`, `pointing`, `nodding`, or `kneeling`, or a joint map such as `{"to":{"joints":{"spine":{"pitch":-0.55}}}}`. Check channel compatibility when actions overlap.
- Timeline actions have unique `id` values and use `type`, `start`, `duration`, `params`, and `actor` where applicable. `sequence` and `parallel` contain child actions. Use `dependsOn` and `delay` for relative cues, and `repeat` for additional cycles. Groups use offsets relative to the parent. Keep action windows within the story and avoid equal-priority writes to the same channel.
- For contact, cast the participants and target props as actors in each active scene. Use `type: "interaction"` with `params.kind` and `params.target`. Examples include `pick-up`, `handshake`, `enter-vehicle`, `exit-vehicle`, `attach`, and `detach`. Use `interaction.anchors` for missing local contact points. During manual Studio review, seek to contact and release to verify ownership and placement.
- Add `params.transition` to an eligible incoming motion for a pose blend, for example `{"duration":0.35,"easing":"smoothstep"}`. Compatible pairs use adjacent forward clips on the same side-view rig with consistent view and mirroring. The blend preserves authored timing and travel.

| Action | Auto provider on a compatible side-view rig | Tuning in `params.rig` |
| --- | --- | --- |
| `walk` | Walking V09, 1.4 s native cycle | `speed` |
| `run` | Running V01, 0.88 s native cycle | `speed` |
| `sprint` | Sprinting V01, 0.64 s native cycle | `speed` |
| `jump` | Jumping V01, 2.2 s native action | `mode` (`forward` or `vertical`), `height`, `distance` |

Omit `params.rig.provider` for Auto. Start new rigs facing `left` or `right` for independent locomotion. Auto may resolve legacy for incompatible views, rigs or tuning where supported. Explicit `independent` rejects incompatibilities. Backward walking uses the legacy gait. Cyclic `speed` changes cadence. Authored positions and clip duration govern ground travel. A vertical jump needs stationary ground coordinates. [Motion](docs/MOTION-REFERENCE.md) · [Timeline](docs/TIMELINE-REFERENCE.md) · [Transitions](docs/TRANSITION-REFERENCE.md) · [Interactions](docs/INTERACTION-REFERENCE.md)

## Story JSON

A `scene-engine` story requires `template`, `title`, `resolution`, and `scenes`. Use 1920 × 1080 for landscape or 1080 × 1920 for portrait unless the idea specifies otherwise. Times are seconds, placement coordinates are Canvas pixels from the upper-left, and rotations use radians.

- Scene IDs use lowercase letters, digits, and hyphens. Ordinary scenes start at zero and have contiguous `start` and `end` ranges. Match the final end to `timeline.duration`. Alternatively, use Timeline `scene` actions to schedule scene layouts. A linear-gradient background uses normalized `from` and `to` points and ordered `stops` pairs of offset and hex color.
- Layers use `zIndex` and `elements`. Each element references an `asset` alias or an `actor` and includes `x` and `y`. Optional transforms include `scale`, `rotation`, and `opacity`. An actor's evaluated transform composes with its scene placement. Asset-only screen layers use `space: "screen"`. Use Timeline `text` for timed labels and end cards. Use one choreography path, `timeline.actions` or top-level `motions`.
- Global camera keyframes use story time. Per-scene camera keyframes use elapsed scene time. Put a timed camera action wholly inside its scene, for example a `camera` action with `params: {"mode":"zoom","to":1.15}`. Compose split screens with placements in one scene.
- `narration` and `subtitles` are optional arrays of `[start, end, text]`. Keep each track ordered and non-overlapping. Omitted subtitles normally follow narration. Use explicit cues for shorter synchronized captions. `voice` can select `lang` (`en-IN`, `en-US`, `en-GB`, or `te-IN`), gender, name, and rate. Supply `narrationAudio` as a WAV filename under `assets/audio/` for a timed offline recording, and keep the text cues for captions and speech fallback. Browser voices vary by device. Default to English captions and a male English voice, preferably Indian English, when the idea leaves voice open. Optional `playback` settings include `frameRate`, `volume`, and `muted`.

### Complete example

```json
{
  "template": "scene-engine",
  "title": "A Walk in the Park",
  "resolution": {"width": 1280, "height": 720},
  "assets": {"park-tree": {"id": "tree-large", "config": {"color": "#84A673"}}},
  "actors": [
    {"id": "walker", "x": 220, "y": 530, "scale": 1.8, "view": "right",
     "rig": {"renderer": "stick", "preset": "adult-man"},
     "appearance": {"bodyColor": "#235F8C"}}
  ],
  "scenes": [
    {"id": "park", "start": 0, "end": 8, "background": {"type": "solid", "color": "#DBE9CE"},
     "layers": [
       {"zIndex": 0, "elements": [{"asset": "park-tree", "x": 980, "y": 375, "scale": 4}]},
       {"zIndex": 1, "elements": [{"actor": "walker", "x": 0, "y": 0}]}
     ]}
  ],
  "narration": [[0.5, 3, "Take a moment to enjoy the walk."]],
  "voice": {"lang": "en-IN", "gender": "male"},
  "timeline": {
    "duration": 8,
    "actions": [
      {"id": "walk", "type": "walk", "actor": "walker", "start": 0, "duration": 4,
       "params": {"to": [760, 530], "rig": {"speed": 1}}},
      {"id": "arrive", "type": "stand", "actor": "walker", "dependsOn": ["walk"], "duration": 0.6,
       "params": {"transition": true}},
      {"id": "end-message", "type": "text", "start": 5, "duration": 3,
       "params": {"text": "Enjoy the walk", "x": 640, "y": 140, "size": 50, "color": "#234638"}}
    ]
  }
}
```

For additional configurations, see `stories/animation-studio-demo.json` for editable choreography, `stories/interaction-engine-demo.json` for contact and seating, and `stories/dichotomy-of-control.json` for multi-scene farming, custom poses, and recorded narration. [Story schema](docs/STORY-SCHEMA.md#json-schema) · [Scene layout](docs/SCENE-REFERENCE.md) · [Camera](docs/CAMERA-REFERENCE.md)

## Hybrid animation workflow

Use this knowledge file and the idea for planning in ChatGPT when useful. Reserve MCP for focused asset or capability lookups that the uploaded context does not answer. Codex authors and validates the JSON locally. The user handles visual review and final rendering. After saving the reviewed Scene Engine JSON, the user can run the separate [Video Export command](docs/VIDEO-EXPORT-REFERENCE.md) to create a silent MP4 or WebM. The story authoring operation still ends after JSON validation and usage tracking.

### Manual Animation Studio review

1. Open `index.html#studio` in the local checkout.
2. Select **Import JSON** and choose the generated story file.
3. Preview the complete animation. Check framing, scale, contact, scene transitions, captions, narration and the end card. Speech voice availability depends on the device.
4. Adjust characters, positions, motions, timing and camera as required. Drag or resize independently timed top-level clips. Use the inspector for grouped or dependent clips.
5. If you make changes, use **Export** to download the corrected JSON.
6. Save the corrected file under `stories/`.

Studio preview and supported visual corrections run locally and require no AI tokens. Drafts use browser storage. Studio shares the compiler and renderer with the export. The local checkout supplies its assets, and the separate JSON Playground is silent. Studio preserves imported custom joint poses, complex paths, and anchors. Edit their advanced fields in JSON. Imported top-level `motions` or rendering profiles retain their choreography. Rendering profiles and Timeline are mutually exclusive. [Studio reference](docs/STUDIO-REFERENCE.md) · [MCP tool index](mcp-server/README.md#tools)

### Manual HTML generation

After reviewing the animation and saving any corrections, the user runs these commands from the project root. Replace `NEW.json` with the actual generated story filename.

```sh
node generate.mjs stories/NEW.json
npm run analytics -- refresh
```

Open the resulting file under `exports/` for standalone playback. It bundles its artwork and runtime. Hybrid artwork can mix registered PNG vehicles and SVG scenery, as in `stories/roadside-pickup-svg.json`. The user may regenerate the showcase separately with `npm run showcase` when needed. The analytics refresh command also rebuilds the showcase to embed the current dashboard data.

## Token Analytics

From the project root, initialize with `npm run analytics -- init` only if the checkout has no analytics store. In local VS Code Codex, use one dedicated turn per story creation or revision. Register before writing JSON and save the operation ID. Use `start --type revision --story STORY_ID --vscode` for a tracked revision.

```sh
npm run analytics -- start stories/NEW.json --vscode
npm run analytics -- finish OPERATION_ID --vscode
```

Run `finish` after the JSON passes validation. In VS Code, a bounded local collector waits for the recorded completion, then verifies the operation markers, session and counters before recording usage and closing the operation. The current turn's final counts may arrive after the final reply. To retry afterward, run `npm run analytics -- collect-vscode OPERATION_ID` to preview, then repeat with `--confirm`. Supply `--file` with one external rollout if the original session is unavailable to automatic lookup. Authoring completes with the validated JSON.

For other clients, register and finish without `--vscode`. Pipe a dedicated `codex exec --json` run to `npm run analytics -- collect OPERATION_ID` for CLI capture. Use a verified turn total or a before/after pair from the same cumulative counter epoch if structured collection is unavailable.

```sh
npm run analytics -- import measured.json --operation OPERATION_ID --scope operation
npm run analytics -- import measured.json --operation OPERATION_ID --scope operation --confirm
# For measured cumulative snapshots, preview this command before adding --confirm.
npm run analytics -- import after.json --operation OPERATION_ID --scope cumulative --baseline before.json --reference COUNTER_EPOCH
```

Confirm only measured counts with defensible attribution. Use `review` and the documented association flow for conflicts. Keep raw logs outside the project. Run `npm run analytics -- finish OPERATION_ID --final` only once complete usage is confirmed and attribution conflicts are resolved. Missing or partial usage stays pending. Preserve historical story exclusions and the collector's duplicate prevention. Cached input is included in input and reasoning tokens in output. Never estimate missing counts. The user refreshes the dashboard at `index.html#token-analytics` after manual export. [Analytics reference for collection and accounting](analytics/README.md)

## Story quality and scope

Keep the idea's requirements in its brief. For Indian urban roads, use top-down artwork, left-hand traffic and a 30 FPS target. Use existing registered artwork and the shared player, controls, audio and end-card capabilities. New functionality, external APIs, uploads, or dependencies require user approval. For separately requested engine, connector, documentation, or HTML delivery work, choose the applicable checks within scope. [Validation reference](docs/VALIDATION-REFERENCE.md)

## Context optimization

Start with this document, the idea, and local instructions. Read one matching example and the relevant reference section for each additional capability. Query asset metadata by exact ID. Use folder filters, narrow search, and paginated reads when using MCP. Inspect source and tests for implementation work or failures. Leave full manifests, raw artwork, generated HTML, older reports, and unrelated stories out of normal authoring context. The local context analyzer can report documentation-size estimates. Use client counters for actual token analytics.
