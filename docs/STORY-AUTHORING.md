# Story authoring quick reference

Choose a story idea, reuse the existing engines and author JSON. For fixed traffic choreography, copy the shape and timing of a [matching template](LEGACY-TEMPLATES.md#templates). For newly authored scenes, use the [Scene Engine contract and minimal JSON](STORY-SCHEMA.md#json-schema).

Before creating a new story JSON, [register its analytics operation](../analytics/README.md#track-a-new-story). After validation and export, collect available usage, leave missing values pending and refresh the showcase.

## Scene Engine workflow

1. Set `resolution` and duration. Use 1080 × 1920 for portrait Shorts and Reels or 1920 × 1080 for landscape. The last scene's end is the duration.
2. Select existing actors and assets. Look up the few IDs, views and anchors you need in the [asset reference](ASSET-REFERENCE.md).
3. Use contiguous [scenes and layers](SCENE-REFERENCE.md#layout-fields). Place world artwork and actors in world space. Place captions, titles and end cards in screen space.
4. Schedule [Timeline actions](TIMELINE-REFERENCE.md#actions-and-scheduling) in seconds with stable IDs. Use `dependsOn` for cues that should follow another action. Use Timeline for coordinated cues or `motions` for simple track-based movement. Check simultaneous actions for channel and artwork compatibility.
5. Let the [motion provider](MOTION-REFERENCE.md#independent-motion-providers) resolve automatically. Tune speed or jump settings only for the intended compatible clip. Keep jump travel on the ground plane and use the appropriate elevation projection. Check endpoints and [blend adjacent clips](TRANSITION-REFERENCE.md#motion-transitions) when the story benefits.
6. Add [camera settings or actions](CAMERA-REFERENCE.md#settings-and-actions) for cuts, pans or tracking. Give a tracked actor an ID and place it in a visible world layer.
7. Add narration, captions, music and effects through [story cues](STORY-SCHEMA.md#json-schema) or [Timeline actions](TIMELINE-REFERENCE.md#actions-and-scheduling). Keep dialog and captions synchronized.
8. Validate in Animation Studio or use the [production validation commands](VALIDATION-REFERENCE.md). Save the JSON under `stories/` and build it with `node generate.mjs stories/NEW.json`. Review the HTML from `exports/`.

## Focused examples

| Effect | Validated story and action to inspect |
| --- | --- |
| One walking character | [30-second walk](examples/walking-30s.json), `walk` |
| One running character | [40-second race](examples/race-40s.json), `run` on `runner` |
| One sprinting character | [40-second race](examples/race-40s.json), `sprint` on `sprinter` |
| Forward jump | [60-second regression story](../stories/final-regression-demo.json), `blended-8` |
| Vertical jump | [60-second regression story](../stories/final-regression-demo.json), `vertical-jump` |
| Sequential locomotion transitions | [60-second regression story](../stories/final-regression-demo.json), `blended-1` through `blended-6` |
| Two-character interaction | [60-second regression story](../stories/final-regression-demo.json), `courier-handshake` |
| Camera follow | [60-second regression story](../stories/final-regression-demo.json), `track-camera` |
| Multiple scenes | [Scene Engine demo](../stories/scene-engine-demo.json), `scenes` |
| Narration and captions | [Scene Engine demo](../stories/scene-engine-demo.json), `narration` and `subtitles` |

## Visual and audio checks

Establish the situation within five seconds. Show the behavior, its consequence and the safer alternative when relevant. Keep the approved message clear without narration. Use realistic spacing, consistent scale, smooth motion and synchronized lights. For Indian urban roads, use top-down 2D artwork, left-hand traffic and a target of 30 FPS. Avoid unrelated crashes, emergency vehicles and effects. Check unintended overlaps.

Default to English captions and a male English voice, preferably Indian English. Voices are device-dependent. Keep effects below narration. Use screen-safe placement and keep controls outside the recording area when feasible. End cards use concise copy and hashtags, a relevant illustration, a dark background, white primary text, red warning copy, light-grey supporting text and a yellow banner with bold black text.

For contact actions, verify ownership at attachment boundaries and check direct seeks and replay. Use the [interaction reference](INTERACTION-REFERENCE.md#anchors-and-evaluation) to align named anchors and turn off the debug overlay for export.

## Standard Codex request

> Read AGENTS.md and the story idea file. Load only the references needed for this story. Create a new validated story JSON using existing engines and assets. Generate its standalone HTML. Preserve existing engines and completed animations. Report the output path and validation results.
