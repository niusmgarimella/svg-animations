# Animation Studio and showcase

## Project showcase

[index.html](../index.html) is the local entry point for the engine and shared-module inventory, characters, rig, motions, camera, timeline, interactions, assets, audio, stories, JSON Playground, and documentation. Build it with `npm run showcase`. The generator reads the asset manifests through the registry, the exported motion and character lists, and the local story and export directories. New registered artwork and story JSON appear on regeneration. Generate a story with `node generate.mjs stories/my-story.json` to add its standalone player to the library.

The motion, camera, timeline, and JSON playgrounds use `compileAnimationStory` and `createAnimationEngine`, with the existing cache and Canvas asset renderer. Camera and timeline action markers seek to the compiled schedule’s start times. The character library opens the existing preview and its `?inspect=rig` mode reuses packets from `ActorEngine.evaluateRig` to expose joint positions, rotations, bones, anchors, and proportions. The Audio section uses the browser scene audio adapter and waits for user input.

The dashboard works from a file URL with the checkout present. It embeds the story JSON, stock SVG templates, and runtime. PNGs, character previews, and standalone story exports resolve to local paths. The JSON Playground is silent and dashboard playback is capped at 4096 pixels per dimension. Animation Studio uses the shared browser audio adapter. Legacy template edits require the Node generator.

### Animation Studio

[Animation Studio](../index.html#studio) stores the story schema directly. The dashboard model handles editing history, stable IDs, scene and actor placements, and import. The Timeline Engine resolves the timeline, including dependencies, groups, and repeats. Each valid edit reloads the Animation Engine after a short debounce and keeps the current preview time where possible. The studio reuses artwork decodes for successive edits. See [the demo](../stories/animation-studio-demo.json) for three articulated actors, independent actions, a simultaneous wave, and camera framing.

The Action inspector exposes `walk`, `run`, `sprint`, and `jump` with Auto, Independent, and Legacy provider selection. Sprint uses the dedicated `sprint` type and offers Auto and Independent. Backward walking authors a legacy gait. The inspector reads `timeline.getMotionProviders()` for the resolved engine, native cycle or action duration, and fallback reason. Newly added rigged actors start in a right-facing side view. Existing actors keep their authored views.

For locomotion the inspector writes `params.rig.speed`. For independent jumps it uses `params.rig.mode`, `height`, and `distance` and scales the native action to the clip duration. Vertical mode removes authored ground travel when selected and keeps non-position keyframes. Forward jumps use provider distance or the authored travel controls. Switching to an explicit provider clears incompatible tuning. Imported values and explicit selectors remain as authored until edited. When repeated instances resolve to different providers, the inspector lists the results and asks for an explicit provider to edit provider-specific tuning. [Provider schema](MOTION-REFERENCE.md#independent-motion-providers)

Use **Load motion demo** to inspect the [Studio motion story](../stories/studio-motion-integration-demo.json). The Studio preview and [standalone HTML](../exports/studio-motion-integration-demo.html) use the same production compiler and renderer. The local story generator embeds the motion providers for offline playback.

Use **Transition** in the incoming action inspector to enable a pose blend and edit its duration or easing. The inspector reports the compiled source action, preset, and compatibility. **Load transition demo** opens a 40-second comparison with the same travel in both lanes. [Transition schema](TRANSITION-REFERENCE.md#motion-transitions)

Use the Export panel to download validated JSON and get the local Node command for standalone HTML. The editor preserves imported fields. Top-level clips with independently authored starts can be dragged. Use the inspector for timing inside groups or after dependencies. Existing custom joint poses, complex paths, and custom interaction anchors retain their JSON values and require source editing for advanced changes. A project with top-level legacy motions or a rendering profile keeps its original choreography.

Drafts save in browser storage. Undo and redo apply during the current session. [Video Export](../index.html#video-export) builds a terminal command for saved Scene Engine JSON. Its External audio controls accept local narration, music, or sound-effects paths for that command. Download any Studio edits to the project before running that command. [Video Export reference](VIDEO-EXPORT-REFERENCE.md)

Use [Asset Builder](../index.html#asset-builder) to prepare SVG or PNG registrations. After installation and showcase regeneration, the Studio asset selector lists the new asset alongside the built-in artwork. [Asset Builder reference](ASSET-BUILDER-REFERENCE.md)

Use the timeline ruler to seek. For top-level clips with independent starts, drag to move or resize. The Action inspector edits dependencies, repeats and groups. Motion speed applies to one locomotion clip. Preview speed applies to the whole timeline. Use the JSON source for advanced imported fields.

Expand **Audio Timeline** to preview a local WAV or MP3 against the animation, inspect saved waveform and alignment reports, and approve manual narration and subtitle corrections. The resulting JSON is separate from the story draft. [Studio Audio Timeline](STUDIO-AUDIO-TIMELINE-REFERENCE.md)

Use **Audio Timeline → Synchronization** to compare proposed timing and preview a validated candidate. Apply adds one Studio history entry. Synchronized story JSON is available as a separate download. [Story Synchronization](STORY-SYNCHRONIZATION-REFERENCE.md)

[Studio model](../scripts/showcase/studio-model.js) · [Showcase generator](../scripts/generate-project-showcase.mjs) · [Studio tests](../test-animation-studio.mjs) · [Showcase tests](../test-project-showcase.mjs)

## Offline audio and video workflow

Video Export creates a terminal command for the selected story, local audio paths, reviewed reports and audio settings. A measured narration duration can preview duration-policy errors. The terminal checks the actual files before rendering. [Local audio and video workflow](PHASE-12-LOCAL-WORKFLOW.md)
