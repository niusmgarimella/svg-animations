# Animation Project instructions

Build original road-safety, educational and narrative animations. Keep story requirements in the idea file. Preserve existing engines, motion providers, assets, completed stories and exports during normal story generation.

## Mandatory JSON-first workflow

Story idea → Codex authors and validates story JSON → user previews in Animation Studio → user makes visual corrections → user runs the Node exporter → standalone HTML.

### Codex responsibilities

1. Read the specified `Ideas/` file. Load the minimum references needed and reuse the existing engines, characters, assets and motion providers.
2. Register the new path before writing JSON and save the operation ID. In a dedicated local VS Code Codex story turn, run `npm run analytics -- start stories/NEW.json --vscode`. Use `npm run analytics -- start stories/NEW.json` with scoped CLI or manual measurements.
3. Author Studio-compatible `scene-engine` JSON under `stories/`. Validate it with the Studio import parser and shared compiler using the [local JSON-only command](STORY-GENERATION-CONTEXT.md#json-only-validation). Correct validation errors and repeat the check.
4. After validation, run `npm run analytics -- finish OPERATION_ID --vscode` in the same local VS Code turn. The deferred collector verifies usage and closes the operation after the turn ends. For other clients, run `npm run analytics -- finish OPERATION_ID`, collect measured usage and use `--final` only after complete usage is confirmed. Use `collect-vscode OPERATION_ID --confirm` after a completed VS Code turn if automatic collection is still pending. Preserve historical exclusions and leave unavailable or unattributable measurements pending. [Analytics workflow](STORY-GENERATION-CONTEXT.md#token-analytics)
5. Report the JSON path and validation status, then stop. The user owns Studio preview, visual corrections and export.

During normal story generation, do not run `node generate.mjs`, generate or regenerate HTML, run `npm run showcase`, automatically refresh Token Analytics, or test standalone HTML playback. Run the targeted JSON validator instead of the entire regression suite. Do not change existing engines, assets or completed stories, introduce functionality without user approval, or fabricate token counts. HTML generation requires a separate explicit user request or the user's manual command. These workflow rules take precedence over older export instructions in linked references.

### Manual Studio review and export

The user opens `index.html#studio`, imports the generated JSON, previews the full animation, and adjusts characters, positions, motions, timing and camera as needed. If they make edits, they download the corrected JSON and save it under `stories/`. Studio preview and supported visual edits use local tooling and require no AI tokens.

After review, the user runs these commands with the actual story filename. The showcase can be regenerated separately when needed.

```sh
node generate.mjs stories/NEW.json
npm run analytics -- refresh
```

## Load context as needed

- **Mandatory.** Read these instructions and the story idea.
- **Task reference.** Use the [story-generation context](STORY-GENERATION-CONTEXT.md), the [Scene Engine schema](docs/STORY-SCHEMA.md#json-schema) and one relevant example. Consult [motion providers](docs/MOTION-REFERENCE.md#independent-motion-providers), [transitions](docs/TRANSITION-REFERENCE.md#motion-transitions), [camera](docs/CAMERA-REFERENCE.md#settings-and-actions), [interactions](docs/INTERACTION-REFERENCE.md#interaction-engine), [anchors](docs/CHARACTER-REFERENCE.md#actor-settings-and-attachments) or [Timeline](docs/TIMELINE-REFERENCE.md#actions-and-scheduling) as needed. Use `timeline.actions` or `motions` for choreography.
- **Implementation.** Use the [engine index](ENGINE-CONTEXT.md) to find source, tests and detailed references for debugging or engine work. For story edits, look up individual asset IDs and the relevant category, orientation, views, dimensions or anchors. Keep raw artwork, Base64 and generated HTML out of routine context.

## Motion defaults

For compatible side-view rigs, let Auto resolve Walking V09, Running V01, Sprinting V01 and Jumping V01. Omit `params.rig.provider` for Auto. Set `params.rig.speed` for cyclic cadence when needed, and `params.rig.mode`, `height` and `distance` for jumps as applicable. Use `params.transition` on an eligible incoming clip. Read provider constraints before tuning a clip. Keep legacy tuning with authored legacy motion.

## Quality and scope

Use the [visual and audio guidance](docs/STORY-AUTHORING.md#visual-and-audio-checks) when authoring JSON. Reuse the shared player, controls, audio and end-card capabilities. Keep credential material out of project files. External APIs, uploads, new dependencies and additions to project functionality require approval. For separately requested engine, MCP or documentation work, use the applicable checks within task scope. [Validation reference](docs/VALIDATION-REFERENCE.md)

## Default Codex prompt

> Generate only the story JSON from Ideas/NEW-STORY.txt using the existing Animation Studio workflow. Reuse existing engines and assets. Validate the JSON, track available token usage and stop. Do not generate HTML.
