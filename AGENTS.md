# Road safety animation

For a new video, choose a template whose on-screen action matches the story. Read its reference JSON and create a new file under `stories/`. Keep the same fields and timing. JSON controls narration, labels, copy, and the asset slots that template exposes. Vehicle movement and scene action come from the template JavaScript. When the story needs new behavior, add it deliberately using existing helpers and validate it. Preserve existing stories, assets, and exports.

Use `"template": "scene-engine"` for a sequence of asset layouts with scene transitions. Read `stories/scene-engine-demo.json` and [the Scene Engine schema](ENGINE-CONTEXT.md). Choose the scene timings and canvas size in JSON. The exporter uses `engine/scene-player.js` as the standalone player adapter.

For actor choreography in scene stories, use the `motions` array. Start from `stories/motion-engine-demo.json` and the [Motion Engine schema](ENGINE-CONTEXT.md#motion-engine). Check that motion endpoints line up and verify seeking and replay.

For jumps, keep displacement on the ground plane and choose the elevation projection for the shot. Reuse the examples in `stories/jump-motion-demo.json` and the [jump settings](ENGINE-CONTEXT.md#jumps).

For new JSON-driven choreography that coordinates motion, audio, and scene changes, add `timeline` to a `scene-engine` story. Start from `stories/timeline-engine-demo.json` and follow the [Timeline Engine schema and API](ENGINE-CONTEXT.md#timeline-engine). Use seconds, stable action IDs, and `dependsOn` for timing that should follow another action's completion. Keep each story's motion in either `timeline.actions` or `motions`. Check that simultaneous actions use compatible actor channels and that the selected artwork supports the authored poses and gestures.

Use [the shared player and exporter](README.md#timeline-engine) to verify Timeline Engine stories. The `npm test` suite covers scheduling, conflicts, seeking, speed, events, audio cue timing, standalone playback, and all current story exports. Browser narration uses the local speech voices. Add a new declarative action or asset only when the available types cannot express the story.

For pans, zooms, tracking, or camera cuts, use `camera` settings and Timeline actions with `"type": "camera"`. Start from `stories/camera-engine-demo.json` and the [Camera Engine schema](ENGINE-CONTEXT.md#camera-engine). Give tracked people, vehicles, and props actor IDs. Put road surfaces and scene labels in world space. Keep subtitles, titles, and end-card copy in screen space. The camera tests cover both viewport orientations, tracking and framing, constraints, repeatable seeks, and fixed overlays.

For a complete JSON-driven animation, start from `stories/animation-engine-demo.json` and the [Animation Engine reference](ENGINE-CONTEXT.md#animation-engine). Keep the `scene-engine` template and combine scene layouts, actors, Timeline actions, camera settings, and cue data. Optional `playback` settings specify frame rate, starting volume, and mute. The shared engine validates and preloads the story, runs playback, and renders exact-time Canvas frames. Keep lifecycle and rendering changes in the reusable engine.

For articulated characters, use an actor with `rig` and follow the [Character Rig reference](ENGINE-CONTEXT.md#character-rig). Reuse `walk`, `run`, `jump`, `sit`, `stand`, and `wave` for rig motion. Use `pose` for additional skeletal actions and joint anchors for props. Existing SVG actors still use their asset and view profiles. The diagnostic renderer lets you inspect articulation and attachments before authoring a production style.

For straight rig walks and runs, leave `params.rig.strideLength` unset to match the stance sweep to travel. Use `cycleDuration` or `rate` to set the preferred cadence. Verify side-view steps in both directions and use the in-place variants for stationary practice.

Select `"rig": {"renderer": "stick"}` for Stick characters. Check proportions, expressions, views, and accessories in [the Character Preview](assets/character-preview.html). Use `stories/stick-character-demo.json` as the reference for combined rig motion. Keep choreography in the common pose library and the existing engines. [Stick character configuration](ENGINE-CONTEXT.md#stick-characters)

New rig declarations default to Rounded. Use `rig.appearancePreset` for a role, then override appearance or attachments where needed. Compare Stick and Rounded with the same pose in [Character Preview](assets/character-preview.html). Use the [Rounded story and schema](ENGINE-CONTEXT.md#rounded-characters) for examples of expressions, synchronized choreography, and accessories.

## Templates

| Template | On-screen action | Duration and format | Reference JSON in `stories/` |
| --- | --- | --- | --- |
| `wrong-way` | Wrong-way rider blocks traffic, then a rewind shows the correct route | 30 s portrait | `wrong-way.json` |
| `free-left` | A rider blocks a permitted left turn, then uses the correct lane | 30 s portrait | `free-left.json` |
| `friendship` | Friends riding side by side obstruct traffic, then ride single file | 30 s portrait | `friendship.json` |
| `roadside-pickup` | An in-lane pickup blocks traffic, then the driver uses a pickup bay | 30 s portrait | `roadside-pickup-svg.json` |
| `red-light-violation` | A rider crosses on red, then waits for the signal and pedestrian clearance | 30 s portrait | `red-light-violation.json` |
| `reduce-pollution` | Cleaner commuting and everyday choices improve a city | 60 s landscape | `reduce-pollution.json` |
| `save-money` | Durable purchases and efficient lighting reduce long-term costs | 60 s portrait | `Save-Money-By-Spending-It.json` |
| `machiavelli-appearance-vs-reality` | Contrasting first impressions and actions | 60 s portrait | `Machiavelli-Appearance-vs-Reality.json` |

Portrait is 1080 × 1920 for Shorts and Reels. Landscape is 1920 × 1080. The 30-second templates use six short narration lines, one per five-second window, and labels at 0, 5, 10, 15, and 20 seconds. The 60-second templates use their reference story timings and separate subtitles. Default to English subtitles and a male English voice, preferably Indian English. Voice availability depends on the device.

## Build and verify

1. Run `node generate.mjs stories/NEW.json` and `npm test`. Build only the requested story. The local exporter embeds required CSS, JavaScript, PNGs, and SVG implementations once per asset ID or implementation. Keep visual playback offline and preserve browser controls for play, pause, replay, mute, and seeking.
2. Verify duration, scene timing, artwork loading, playback, subtitles and narration, end-card layout, console errors, and standalone playback where possible.
3. Report the generated HTML path, files changed, reused assets, any new reusable behavior, test results, and limitations. Report unavailable voices and any checks you could not perform. No automatic upload or external APIs or dependencies without approval.

## Project showcase

Open [index.html](index.html) from the checkout. Use the overview, engine, character, rig, motion, camera, timeline, interaction, asset, audio, story, JSON Playground, and documentation sections to explore the current inventory. Preview a generated story to verify its synchronized audio. Use the silent JSON Playground for Scene Engine edits and the Node generator for legacy template edits. Browser voices vary by device.

After registering artwork in the existing manifests or adding a story and its HTML export, run `npm run showcase` and `npm test`. Make dashboard edits under `scripts/showcase/` or in `scripts/generate-project-showcase.mjs`. Keep the generated page and its linked project files together for local previews.

For visual authoring, open [Animation Studio](index.html#studio). Save validated downloads under `stories/` and use the production Node exporter. Reuse the shared compiler and playback engine for studio previews. Keep browser drafts in the existing Scene Engine schema and retain advanced imported properties that lack visual controls.

## Author interactions

Start from [the interaction example](stories/interaction-engine-demo.json) and [the Interaction Engine schema](ENGINE-CONTEXT.md#interaction-engine). Declare every participant as an actor in the scene. Use Timeline Engine actions with `"type": "interaction"`, the initiating `actor`, and `params.kind` and `params.target`. Use registered artwork and the common rig for articulated contact. Set `interaction.debugAnchors` while aligning a new asset or actor, then turn off the overlay for export.

Check contact and attachment ownership at the action boundary. Seek directly into the action and replay to compare results. Author a separate door or button actor when the artwork needs to move. Stock PNG vehicles use landmarks for doors, seats, and controls. The throw, drop, stepped exit, and tow actions are scripted.

## Reuse and quality

- For a matching template, read only this file and the reference JSON. If changing asset selections, look up relevant entries in `assets/manifest.json` and `assets/vehicles/manifest.json`. For new behavior, open only the relevant engine modules. Keep generated HTML, previews, SVG source, and Base64 out of context unless needed to diagnose a specific issue. Keep tool output concise.
- Use asset IDs for transparent top-down vehicle PNGs and reusable SVGs for people, expressions, scenery, signs, and objects. Check the manifests before drawing or making artwork. Use top-down artwork in the scene and front-facing symbols for signs and expressions. Keep manifests current with paths, sizes, orientations, and categories. Preload and cache selected assets before playback.
- Use Canvas for roads, choreography, text, and effects. Reuse movement, acceleration, braking, queues, turns, lane changes, signals, pedestrians, emergency vehicles, lights, honks, camera motion, and transitions where they fit. Aim for 30 FPS, top-down 2D Indian urban roads, left-hand traffic, consistent scale, realistic spacing, smooth motion, and synchronized lights. Check for unintended overlaps.
- Establish the situation in five seconds. Show the behavior, consequence, and safer alternative when appropriate. Make it understandable without narration. Keep the approved message and avoid unrelated crashes, emergency vehicles, or effects.
- Reuse existing audio, controls, and end cards. Keep effects below narration and synchronize both with the action. Keep controls outside the recording area where possible. Use concise copy and hashtags, a relevant illustration, a dark background, white primary text, red warning text, light-grey supporting text, and a yellow banner with bold black text. Keep key elements within mobile-safe areas.
