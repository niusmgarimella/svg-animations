# Animation Project instructions

Build original road-safety, educational and narrative animations. Keep story requirements in the idea file. Reuse the existing engines, motion providers and registered assets. Preserve completed stories and exports.

## JSON-first workflow

1. Read the specified `Ideas/` file and the relevant references below.
2. Register the new story path before writing JSON. In a dedicated VS Code Codex story turn, run `npm run analytics -- start stories/NEW.json --vscode`. For scoped CLI or manual measurements, omit `--vscode`. Save the operation ID.
3. Write Studio-compatible `scene-engine` JSON under `stories/`. Validate it with the Studio import parser and shared compiler. Correct errors and rerun the [JSON-only validator](STORY-GENERATION-CONTEXT.md#json-only-validation).
4. After validation, run `npm run analytics -- finish OPERATION_ID --vscode` in the same dedicated VS Code turn. The deferred collector verifies usage after the turn. For other clients, omit `--vscode` and use `--final` only after complete measured usage is confirmed. Use `collect-vscode OPERATION_ID --confirm` if automatic collection is still pending after the VS Code turn. Preserve historical exclusions and leave unavailable or unattributable counts pending. [Token Analytics](STORY-GENERATION-CONTEXT.md#token-analytics)
5. Report the JSON path and validation status, then stop. The user owns preview, corrections and export.

Normal story generation uses the targeted JSON validator. It excludes engine or asset changes, standalone HTML generation and playback tests, showcase regeneration, automatic analytics refresh and the full regression suite. HTML generation requires a separate explicit request or the user's manual command. Use actual measured token counts.

## Manual Studio review and export

The user opens `index.html#studio`, imports the JSON and reviews the full animation. After making local corrections, the user downloads the corrected JSON, saves it under `stories/` and runs:

```sh
node generate.mjs stories/NEW.json
npm run analytics -- refresh
```

Preview and supported edits run locally and need no AI tokens. Regenerate the showcase separately if its inventory needs updating.

## References and motion defaults

Use the [story-generation context](STORY-GENERATION-CONTEXT.md), the [Scene Engine schema](docs/STORY-SCHEMA.md#json-schema) and one relevant example. Look up individual asset IDs, categories, orientations, views, dimensions and anchors as needed. Keep raw artwork, Base64 and generated HTML out of routine context. Use the [engine index](ENGINE-CONTEXT.md) for implementation and tests.

Use `timeline.actions` or `motions` for choreography. Compatible side-view rigs use Auto to resolve Walking V09, Running V01, Sprinting V01 and Jumping V01. Omit `params.rig.provider` for Auto. Use `params.rig.speed` for cadence and `params.rig.mode`, `height` and `distance` for jumps where supported. Use `params.transition` on eligible incoming clips. Keep legacy tuning with authored legacy motion. Check [provider constraints](docs/MOTION-REFERENCE.md#independent-motion-providers) before tuning.

## Quality and scope

Use the [visual and audio guidance](docs/STORY-AUTHORING.md#visual-and-audio-checks) and shared player, audio, controls and end cards. Keep credentials out of project files. External APIs, uploads, dependencies and additions to project functionality require approval. Run the applicable checks for separately requested changes. [Validation reference](docs/VALIDATION-REFERENCE.md)

For requested external voice-over work, follow the [local audio and video workflow](docs/PHASE-12-LOCAL-WORKFLOW.md). Reuse saved reports, review cues in Studio and save synchronized outputs separately. Narration extending beyond the full animation requires explicit trim approval. Standalone story narration uses a local WAV under `assets/audio/` with matching cues.

## Default Codex prompt

> Generate only the story JSON from Ideas/NEW-STORY.txt using the existing Animation Studio workflow. Reuse existing engines and assets. Validate the JSON, track available token usage and stop. Do not generate HTML.
