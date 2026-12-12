# Road safety animation engine — v1
A dependency-free Node.js CLI that builds standalone Canvas animations from story JSON. The project includes eight [story templates](AGENTS.md#templates) and a [JSON-driven Scene Engine](ENGINE-CONTEXT.md).

## Start on Mac
Install Node.js 20+ if needed. Extract this folder and open Terminal inside it.

```
npm test
node generate.mjs stories/roadside-pickup.json
open -a "Google Chrome" exports/roadside-pickup.html
```
Click Play in the browser. Replay, seek and mute are available. Browser speech voices are best effort; Telugu female and English male are preferences, not guaranteed. Internet may be required by the selected OS speech voice.

## Project showcase

Open [index.html](index.html) directly from the project folder. Browse Overview, Engines, Characters, Character Rig, Motions, Camera, Timeline, Interactions, Assets, Audio, Stories, JSON Playground, and Documentation. The dashboard opens existing animation exports on demand. Its inline previews use the same engines and asset renderer as the standalone player.

```bash
node generate.mjs stories/my-story.json
npm run showcase
npm test
```

Add artwork to the existing asset manifests and save stories in `stories/`. Generate their HTML into `exports/`, then regenerate the showcase to refresh the stats and links. Keep the dashboard with the checkout so it can open the local PNGs, previews, exports, and source files.

The JSON Playground validates and silently previews Scene Engine stories. Use Animation Studio or the standalone player for synchronized audio. Dashboard previews support canvas dimensions up to 4096 pixels per side. Run the Node generator to validate and export legacy templates.

## Animation Studio

Open [Animation Studio](index.html#studio) from a local checkout. Start a project, load the [three-character demo](stories/animation-studio-demo.json), or import a Scene Engine story. Add characters, props, scenes, motion, camera, interactions, narration, captions, music, and effects. Use the timeline ruler to seek, drag a top-level clip to move or resize it, and use the Action inspector for dependencies, repeats, and groups. Drafts save in browser storage. Undo and redo apply during the current session.

Use **Export** to validate and download story JSON. Save it under `stories/`, then run the displayed `node generate.mjs stories/<name>.json` command from the project root. The production exporter embeds the required artwork and player code in the HTML under `exports/`. The studio works locally and opens browser voice choices when the device provides them.

Imported advanced parameters stay in the story. The visual editor covers common motion paths, camera settings, and interaction parameters. Composite paths, custom anchors, raw joint poses, and legacy motion or profile choreography remain editable in the JSON source. Screen-space layers support fixed artwork. Characters and interaction props use world space.

## Codex workflow
Open this folder in your Codex client or CLI and ask for a new story based on a matching template. Follow the short workflow in [AGENTS.md](AGENTS.md). Supported voice languages are en-IN, en-US, en-GB, and te-IN. You can also edit the JSON and run the build directly.

## Architecture
JSON → shared story compiler → standalone HTML → Animation Engine → Canvas and browser audio. The Animation Engine orchestrates Scene, Actor, Motion, Timeline, and Camera engines for `scene-engine` stories. The fixed templates keep their existing JavaScript choreography and player paths. The generator embeds the engine modules and artwork each story uses. Use OBS to record the standalone HTML, including audio.

## Scene Engine

Use `"template": "scene-engine"` to build a sequence of scenes from JSON. Each scene defines its time range, background, ordered asset layers, and entrance transition. PNG and SVG assets come from the same manifests as the existing templates. The renderer uses playback time to compute the frame for play, seek, and replay.

The [standalone player adapter](engine/scene-player.js) connects browser controls, Canvas, and audio to the Animation Engine. The Scene Engine supplies the backgrounds, layers, and transitions.

```sh
node generate.mjs stories/scene-engine-demo.json
open -a "Google Chrome" exports/scene-engine-demo.html
```

The 20-second portrait demo uses captions, narration, and all four transitions. See the [Scene Engine schema and API](ENGINE-CONTEXT.md) for a minimal story, layer and coordinate rules, and landscape support.

## Actor Engine

Declare reusable character, vehicle, or object actors in a Scene Engine story's `actors` array. Place them by ID in scene layers. Actors support registered SVG appearance settings, view-specific artwork, poses, expressions, and props attached to local coordinates or named anchors. See the [Actor Engine schema and API](ENGINE-CONTEXT.md#actor-engine).

## Motion Engine

Animate actor transforms, poses, expressions, and paths with the `motions` array. The standalone player evaluates motion from playback time, so seeking and replay render the same pose at the same time. See the [Motion Engine schema and API](ENGINE-CONTEXT.md#motion-engine).

```sh
node generate.mjs stories/motion-engine-demo.json
open -a "Google Chrome" exports/motion-engine-demo.html
```

The [jump demo](exports/jump-motion-demo.html) shows in-place, forward, backward, diagonal, and repeated jumps, including top-down elevation and landing squash and stretch. Run `node generate.mjs stories/jump-motion-demo.json` to build it. See the [jump configuration](ENGINE-CONTEXT.md#jumps).

## Timeline Engine

Add `timeline: {duration, actions}` to a `scene-engine` story for scene transitions, actor motion, narration, subtitles, music, sound effects, text, and flashes. Actions use seconds and stable IDs. For example, `{"id":"caption","type":"subtitle","duration":2,"dependsOn":["intro"],"params":{"text":"Ready to begin."}}` starts the caption when `intro` completes. Groups can run sequentially or in parallel and can repeat or ping-pong.

The compiler resolves action times and passes actor actions to Motion and scene layouts to Scene. The browser uses the existing asset pipeline, player controls, narration, and sound effects. Play, replay, mute, seek, and speed are available in the standalone export. The programmatic API also supports stop, direct evaluation, and lifecycle subscriptions. See the [schema, API, and examples](ENGINE-CONTEXT.md#timeline-engine).

```sh
node generate.mjs stories/timeline-engine-demo.json
npm test
open -a "Google Chrome" exports/timeline-engine-demo.html
```

The 21-second [demo](exports/timeline-engine-demo.html) covers two walkers, a separate vehicle, running in place, jumps with landing recovery, a simultaneous run and wave, a ping-pong walk, synchronized captions, and a crossfade to the end card. Walk and run use registered stride poses. Waving uses a held gesture. Background music is a synthesized note track. Narration depends on browser voices.

## Camera Engine

Use a story or scene `camera` configuration for defaults, zoom limits, world bounds, and keyframes. Add `"type":"camera"` to Timeline actions for pans, zooms, rotations, shakes, cuts, resets, focus, follow, and framing. For example, `{"id":"follow-maya","type":"camera","duration":3,"params":{"mode":"follow","target":"maya","lookAhead":30}}` tracks the evaluated actor. Set `space: "world"` on a scene background or overlay when it should move with the scene. Titles and subtitles use screen coordinates by default. See the [camera schema and API](ENGINE-CONTEXT.md#camera-engine).

```sh
node generate.mjs stories/camera-engine-demo.json
npm test
open -a "Google Chrome" exports/camera-engine-demo.html
```

The 28-second [camera demo](exports/camera-engine-demo.html) follows a walker, a runner, and a vehicle, pans between two actors, and frames them together. It uses dependency-based camera timing, shake, rotation, a cut, and a wide reset. The renderer applies each view to Canvas world layers, and the shared player continues to control playback. Camera framing uses actor anchors plus authored padding.

## Animation Engine

Use the existing `scene-engine` story schema with Timeline actions, camera settings, and optional `"playback": {"frameRate": 30, "volume": 0.78, "muted": false}`. The engine coordinates validation, artwork readiness, lifecycle events, playback, audio cues, and direct frame capture. Its public API supports stop, replay, seeks, stepping, speed, loop, volume, and mute. See the [API and lifecycle reference](ENGINE-CONTEXT.md#animation-engine).

```sh
node generate.mjs stories/animation-engine-demo.json
npm test
open -a "Google Chrome" exports/animation-engine-demo.html
```

The [24-second race demo](exports/animation-engine-demo.html) uses all six core engines. It follows Leela from warm-up through a hurdle jump and the finish, with a second runner, camera tracking, narrated captions, music, and cues. The extra controls let you step through the landing or change the preview volume. Programmatic capture renders Canvas pixels at an exact time or frame index. Device speech, sound, and video encoding remain outside frame capture.

## Character Rig

Use an actor such as `{"id":"runner","rig":{"preset":"adult-woman","build":"athletic"},"view":"right"}` to opt into the common 22-joint skeleton. Existing motion actions drive the rig while the Actor and Camera Engines continue to use the actor's world position. Props can follow joints such as `right-hand` or `back`.

The [rig schema and renderer interface](ENGINE-CONTEXT.md#character-rig) cover presets, nine views, poses, motion parameters, attachment anchors, and programmatic integration. The built-in diagnostic renderer exposes joints and limb motion. Existing Classic SVG characters continue to render from their registered artwork.

Stick and Rounded share the same walk, run, and sprint gait. The lifted foot swings forward while the planted foot sweeps backward relative to the hips. Straight travel uses the actor's movement to size untuned strides and reduce visible foot sliding. Use the preview's view and speed controls to inspect the gait from either side.

## Stick Characters

Use `rig.renderer: "stick"` to draw the shared rig as a head circle, connected limbs, hands, feet, and optional joint markers. Choose any common preset or view, then adjust body and head colours, line width, height, proportions, hair, clothing, and expression. Accessories use existing joint anchors. See the [Stick JSON schema and examples](ENGINE-CONTEXT.md#stick-characters).

The [Character Preview](assets/character-preview.html) includes the production Stick renderer. The [26-second demo](exports/stick-character-demo.html) shows two characters moving together, in-place gaits, vertical and forward jumps, sitting, standing, and waving across front, side, and back views.

```sh
node scripts/generate-character-preview.mjs
node generate.mjs stories/stick-character-demo.json
npm test
```

## Rounded Characters

Rounded is the default renderer for new `rig` actors. It draws overlapping ellipses and joint shapes from the common skeleton. Set `rig.appearancePreset` to one of 24 general, professional, sports, or accessibility looks. Use `appearance` for colours, hair, proportions, shading, and outlines. Set `expression` on the actor or in a motion keyframe.

The [Character Preview](assets/character-preview.html) shows Rounded and Stick side by side at the same pose and includes a Classic SVG mode. The [39-second demo](exports/rounded-character-demo.html) shows shared choreography and a second scene with changing expressions and joint-following accessories. See the [Rounded schema and preset list](ENGINE-CONTEXT.md#rounded-characters).

```sh
node scripts/generate-character-preview.mjs
node generate.mjs stories/rounded-character-demo.json
npm test
```

## Interaction Engine

The Timeline Engine schedules interactions between characters, objects, vehicles, and environmental landmarks. Objects follow rigged hands or other actors, ownership transfers at contact, and a detached object keeps its world transform by default. Seat assignments, shared carries, stock vehicle landmarks, state changes, and scripted throws all support direct seeking.

Open the [standalone demo](exports/interaction-engine-demo.html) or select **Interactions** in the [project showcase](index.html) for the scrubber and registered action catalog. The demo combines Rounded, Stick, Classic SVG artwork, a bag, a bench, and a vehicle. Author new actions using the [JSON schema and anchor guide](ENGINE-CONTEXT.md#interaction-engine).

```sh
node generate.mjs stories/interaction-engine-demo.json
npm run showcase
npm test
```

Articulated actions require a rig. Classic SVG uses available sprite gestures and compatible landmark actions. Static vehicle artwork supports seats and scripted door states. An independently rendered door actor can visibly rotate. Limb adjustment is limited to the arms, and trajectories and towing are scripted.

## PNG artwork

Place reusable PNGs in `assets/`. Register general PNGs under `png` in [the asset manifest](assets/manifest.json) with their file paths, dimensions, and orientation. The registry also reads the existing vehicle manifest. Use `up`, `right`, `down`, or `left` for the direction a vehicle faces in the file. Use `fixed` for scenery.

A story can opt in by mapping a template slot to a manifest ID. Roadside pickup supports `leadCar` for a directional sprite and `pickupBay` for fixed scenery. For example, `"assets": {"leadCar": "blue-car"}` embeds only the car. Template authors can register new slots in `generate.mjs` and draw them through the embedded PNG helper, with Canvas artwork as the fallback.

The generator checks each selected PNG's dimensions and encodes the file as a Base64 data URL. The player enables its controls after those images finish decoding. Copy the generated HTML by itself to play it offline. Narration availability depends on the device's speech voices.

## Vehicle library

Open [the preview](assets/vehicle-preview.html) to compare the 20 sprites on the same scale and rotate them together. To rebuild the PNGs, manifest, and preview, run `node scripts/generate-vehicles.mjs` with Chrome or Chromium installed. Set `CHROME_BIN` to its executable if needed. Exporting a story from the checked-in PNGs requires only Node.js.

The [vehicle manifest](assets/vehicles/manifest.json) defines each sprite's image size, anchor in source PNG pixels, and recommended size, light positions, and collision bounds in Canvas world units. Light positions and collision bounds are relative to the rotation anchor. The sprites face up, with clockwise rotation measured in radians. The sprite renderer draws the active lights using the same position, rotation, scale, and opacity as the body. Templates supply the motion, effects timing, honking, and character expressions.

Generate the Roadside Pickup sample with `node generate.mjs stories/roadside-pickup-vehicles.json`. It selects a lead car, a traffic car, a motorcycle, and a rickshaw by manifest ID. The export embeds and decodes each selected image once, even when several vehicles use it. Templates use their existing Canvas artwork if a sprite is unavailable.

## SVG library

Open [the asset preview](assets/asset-preview.html) to browse the 20 vehicle PNGs and 60 SVG assets. Select a card to rotate, scale or configure it. Run `node scripts/generate-asset-preview.mjs` after changing the registry or templates.

```text
assets/
  vehicles/          Vehicle PNGs and vehicle metadata
  svg/               Characters, expressions, environment, traffic, and objects
  manifest.json      Shared registry configuration
  asset-preview.html
engine/
  asset-loader.js
  asset-renderer.js
stories/
exports/
```

The files in `assets/svg/` group reusable templates by category. The manifest defines each asset's defaults, configurable properties, native box, Canvas size, anchor, and orientation. A story slot can select an ID, or an ID and configuration, such as `"friend": {"id":"friend-waving","config":{"gesture":"none","clothing":"#4d89c7"}}`.

The files `engine/asset-loader.js` and `engine/asset-renderer.js` handle decoding, caching, and Canvas transforms. During export, only referenced PNGs, SVG entries, and their shared template implementations are embedded. The player decodes each selected configuration before playback. Templates choose when to display a pose, signal, or expression.

Generate the hybrid sample with `node generate.mjs stories/roadside-pickup-svg.json`. It uses the existing roadside pickup choreography with PNG vehicles and SVG scenery, signs, poses, and a worried expression.

## Validation
Tests build HTML in a temporary directory. All 19 stories passed their export checks. The suites cover scene rendering, actor variants, motion paths, Timeline dependencies, camera transforms, and fixed overlays. Character tests cover both rig renderers, identical skeleton samples, expressions, blinking, attachments, shared motion, and reproducible offline pages.
