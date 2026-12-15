# Context optimization report

**Phase 10 · 15 December 2026**

## Summary

Mandatory instructions fell from **10,822 to 3,739 characters (65.4%)**. The default MCP result fell from **30,543 to 7,755 characters (74.6%)**. Compared with targeted reads of the old Markdown, the three selected authoring routes now use 32.2% to 60.1% fewer documentation characters. All 136 protected hashes matched.

## Documentation inventory

The pre-change inventory matched the four character counts in the upgrade prompt. It mixed mandatory instructions, copy-and-paste schemas, engine APIs, historical verification and examples. It already advised reading a matching template and selected assets. However, a scene story often sent the reader to a large engine file for layout, motion or camera settings. The main README, engine context and MCP README repeated architecture, showcase usage and examples. The old mandatory gait advice pointed to legacy stride and cadence tuning.

The current [AGENTS.md](../AGENTS.md) routes readers to just the required schema, feature sections and example. The [engine index](../ENGINE-CONTEXT.md) points to the production pipeline and responsibility of each engine. The 14 task references carry the schema, API, constraints and examples. Source and Phase 9 verification remain on demand. Legacy gait tuning, fixed template timings, audio and voice limitations, motion transition limits, artwork rules and story safety guidance are still documented.

Counts include line endings. Characters are Unicode code points. Token estimates are UTF-8 bytes divided by four, rounded up. The sum row estimates the combined bytes. Reports, historical upgrade prompts and story JSON are outside the Markdown inventory.

| Document | Before chars | Before bytes | Before est. tokens | After chars | After bytes | After est. tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [`AGENTS.md`](../AGENTS.md) | 10,822 | 10,824 | 2,706 | 3,739 | 3,739 | 935 |
| [`README.md`](../README.md) | 19,244 | 19,254 | 4,814 | 2,686 | 2,686 | 672 |
| [`ENGINE-CONTEXT.md`](../ENGINE-CONTEXT.md) | 90,626 | 90,676 | 22,669 | 4,242 | 4,252 | 1,063 |
| [`mcp-server/README.md`](../mcp-server/README.md) | 12,084 | 12,092 | 3,023 | 8,308 | 8,314 | 2,079 |
| [`docs/ANIMATION-REFERENCE.md`](../docs/ANIMATION-REFERENCE.md) | — | — | — | 8,569 | 8,569 | 2,143 |
| [`docs/ASSET-REFERENCE.md`](../docs/ASSET-REFERENCE.md) | — | — | — | 5,345 | 5,352 | 1,338 |
| [`docs/CAMERA-REFERENCE.md`](../docs/CAMERA-REFERENCE.md) | — | — | — | 7,930 | 7,934 | 1,984 |
| [`docs/CHARACTER-REFERENCE.md`](../docs/CHARACTER-REFERENCE.md) | — | — | — | 20,735 | 20,748 | 5,187 |
| [`docs/INTERACTION-REFERENCE.md`](../docs/INTERACTION-REFERENCE.md) | — | — | — | 8,400 | 8,406 | 2,102 |
| [`docs/LEGACY-TEMPLATES.md`](../docs/LEGACY-TEMPLATES.md) | — | — | — | 3,311 | 3,315 | 829 |
| [`docs/MOTION-REFERENCE.md`](../docs/MOTION-REFERENCE.md) | — | — | — | 17,546 | 17,551 | 4,388 |
| [`docs/SCENE-REFERENCE.md`](../docs/SCENE-REFERENCE.md) | — | — | — | 4,401 | 4,401 | 1,101 |
| [`docs/STORY-AUTHORING.md`](../docs/STORY-AUTHORING.md) | — | — | — | 4,633 | 4,635 | 1,159 |
| [`docs/STORY-SCHEMA.md`](../docs/STORY-SCHEMA.md) | — | — | — | 3,977 | 3,978 | 995 |
| [`docs/STUDIO-REFERENCE.md`](../docs/STUDIO-REFERENCE.md) | — | — | — | 5,093 | 5,098 | 1,275 |
| [`docs/TIMELINE-REFERENCE.md`](../docs/TIMELINE-REFERENCE.md) | — | — | — | 12,244 | 12,248 | 3,062 |
| [`docs/TRANSITION-REFERENCE.md`](../docs/TRANSITION-REFERENCE.md) | — | — | — | 3,040 | 3,057 | 765 |
| [`docs/VALIDATION-REFERENCE.md`](../docs/VALIDATION-REFERENCE.md) | — | — | — | 4,109 | 4,113 | 1,029 |
| **Total** (4 → 18 files) | 132,776 | 132,846 | 33,212 | 128,308 | 128,396 | 32,099 |

## Representative context requirements

These are cold documentation selection models using the same story requirements on both sides. The whole-file comparison loads the original mandatory and engine documents. The targeted comparison counts only corresponding old schema and feature sections. The new route counts the mandatory file and only the indicated sections. Story JSON is measured separately and used as the benchmark fixture on both sides. Asset lookups and tool framing are outside the Markdown totals.

| Story | Original whole files chars / est. tokens | Original targeted chars / est. tokens | New targeted chars / est. tokens | Targeted character reduction | Story JSON chars / bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · 30-second walk | 101,448 / 25,375 | 19,878 / 4,970 | 7,954 / 1,989 | 60.0% | 609 / 609 |
| B · 40-second race | 101,448 / 25,375 | 25,787 / 6,449 | 10,284 / 2,571 | 60.1% | 1,468 / 1,468 |
| C · 60-second interaction and motion story | 101,448 / 25,375 | 40,772 / 10,201 | 27,656 / 6,920 | 32.2% | 12,117 / 12,135 |

### A · 30-second walk

Read [`AGENTS.md`](../AGENTS.md), [`docs/STORY-SCHEMA.md#core-fields`](../docs/STORY-SCHEMA.md#core-fields), [`docs/MOTION-REFERENCE.md#independent-motion-providers`](../docs/MOTION-REFERENCE.md#independent-motion-providers), [`docs/STORY-AUTHORING.md#visual-and-audio-checks`](../docs/STORY-AUTHORING.md#visual-and-audio-checks).

The targeted pre-change route was `AGENTS.md`, `ENGINE-CONTEXT.md#json-schema`, `ENGINE-CONTEXT.md#independent-motion-providers`. The [story JSON](../docs/examples/walking-30s.json) passed the production compiler and the independent-provider assertions. No source files were required for story authoring and no engine code was added.

### B · 40-second race

Read [`AGENTS.md`](../AGENTS.md), [`docs/STORY-SCHEMA.md#core-fields`](../docs/STORY-SCHEMA.md#core-fields), [`docs/MOTION-REFERENCE.md#independent-motion-providers`](../docs/MOTION-REFERENCE.md#independent-motion-providers), [`docs/STORY-AUTHORING.md#visual-and-audio-checks`](../docs/STORY-AUTHORING.md#visual-and-audio-checks), [`docs/TIMELINE-REFERENCE.md#actions-and-scheduling`](../docs/TIMELINE-REFERENCE.md#actions-and-scheduling).

The targeted pre-change route was `AGENTS.md`, `ENGINE-CONTEXT.md#json-schema`, `ENGINE-CONTEXT.md#independent-motion-providers`, `ENGINE-CONTEXT.md#actions-and-scheduling`. The [story JSON](../docs/examples/race-40s.json) passed the production compiler and the independent-provider assertions. No source files were required for story authoring and no engine code was added.

### C · 60-second interaction and motion story

Read [`AGENTS.md`](../AGENTS.md), [`docs/STORY-SCHEMA.md#core-fields`](../docs/STORY-SCHEMA.md#core-fields), [`docs/MOTION-REFERENCE.md#independent-motion-providers`](../docs/MOTION-REFERENCE.md#independent-motion-providers), [`docs/STORY-AUTHORING.md#visual-and-audio-checks`](../docs/STORY-AUTHORING.md#visual-and-audio-checks), [`docs/TIMELINE-REFERENCE.md#actions-and-scheduling`](../docs/TIMELINE-REFERENCE.md#actions-and-scheduling), [`docs/STORY-SCHEMA.md#optional-settings-and-cues`](../docs/STORY-SCHEMA.md#optional-settings-and-cues), [`docs/SCENE-REFERENCE.md#layout-fields`](../docs/SCENE-REFERENCE.md#layout-fields), [`docs/MOTION-REFERENCE.md#independent-jump-settings`](../docs/MOTION-REFERENCE.md#independent-jump-settings), [`docs/TRANSITION-REFERENCE.md#motion-transitions`](../docs/TRANSITION-REFERENCE.md#motion-transitions), [`docs/CAMERA-REFERENCE.md#settings-and-actions`](../docs/CAMERA-REFERENCE.md#settings-and-actions), [`docs/INTERACTION-REFERENCE.md#action-settings`](../docs/INTERACTION-REFERENCE.md#action-settings), [`docs/INTERACTION-REFERENCE.md#anchors-and-evaluation`](../docs/INTERACTION-REFERENCE.md#anchors-and-evaluation), [`docs/INTERACTION-REFERENCE.md#limits-and-verification`](../docs/INTERACTION-REFERENCE.md#limits-and-verification).

The targeted pre-change route was `AGENTS.md`, `ENGINE-CONTEXT.md#json-schema`, `ENGINE-CONTEXT.md#independent-motion-providers`, `ENGINE-CONTEXT.md#actions-and-scheduling`, `ENGINE-CONTEXT.md#motion-transitions`, `ENGINE-CONTEXT.md#settings-and-actions`, `ENGINE-CONTEXT.md#interaction-engine`. The [story JSON](../stories/final-regression-demo.json) passed the production compiler and the independent-provider assertions. No source files were required for story authoring and no engine code was added.

A includes a locomotion reference, so it exceeds the approximate 5,000-character simple-story budget. B fits the 12,000-character normal-story target. C exceeds the 25,000-character complex-story target to retain the interaction, camera, motion and timing constraints.

## MCP context and discovery

| Default tool response | Characters | UTF-8 bytes | Estimated tokens |
| --- | ---: | ---: | ---: |
| Running localhost server before the change | 30,543 | 30,555 | 7,639 |
| Rebuilt server on an isolated localhost listener | 7,755 | 7,755 | 1,939 |

The comparison measures the serialized result in the MCP text content field once. The server also supplies the structured result for compatibility. The table excludes JSON-RPC framing, tool declarations and client-specific processing. The no-argument call still returns `project`, `readme` and `instructions`. It now adds a compact overview, engine inventory, documentation index and commands. It reads two compact files. Search, metadata and paginated file reads retain the existing access checks. Asset lookup accepts an exact ID and reads only the relevant manifest when the family is supplied.

Both localhost checks advertised all seven existing tools, including `search_project_files` and `get_file_metadata`. This rules out missing tools and a stale tool list in the measured running local build. The ChatGPT connector and live tunnel were outside the verification scope, so its discovery cache was not measured. The active Node server was not restarted. It needs a local restart to load the new response schema. The existing tunnel can stay running. Use the connector's discovery refresh if it still shows an older schema after restart.

## Validation and integrity

| Check | Result |
| --- | --- |
| `npm test` | 22 regression groups passed |
| `node --test tests/*.test.mjs` | 60 tests passed |
| `npm --prefix mcp-server test` | TypeScript build and 4 SDK, HTTP and security tests passed |
| `node --test test-context-docs.mjs` | 3 groups passed for local documentation links and heading targets, executable examples and benchmark selection |
| `npm run showcase` | Regenerated the root index with modular links. The showcase suite exercised inventory, paths and its offline bundle |
| Headless Chrome with HTTP and HTTPS blocked | Documentation links, engine references, Animation Studio and the JSON Playground rendered from the local showcase without page exceptions |
| Protected SHA-256 baseline | 136 of 136 matched |

The protection set covers 61 engine files, 32 story JSON files, 32 completed HTML exports, 9 independent preview files, the character preview, and the exporter. The per-file baseline is recorded in [CONTEXT-OPTIMIZATION-BASELINE.json](CONTEXT-OPTIMIZATION-BASELINE.json). Verify it and repeat the measurements with [the local utility](../scripts/analyze-context.mjs).

```sh
node scripts/analyze-context.mjs --verify-protected
node scripts/analyze-context.mjs --json --verify-protected
```

## Measured usage limits

Actual Codex input, cached input, output, reasoning and total token metrics were unavailable for a controlled before-and-after comparison. No usage logs were inspected or uploaded. The estimates do not indicate billed usage or cache savings. Device narration and hands-on full-speed visual review were outside this documentation phase. [How to capture actual client usage](../docs/VALIDATION-REFERENCE.md#record-actual-codex-usage)

## Phase 10 diff

Nine existing files changed and 20 files were added for this phase.

- Updated the three root guides and MCP README.
- Added 14 modular references, two documentation examples, the measurement script, the documentation tests, the baseline and this report.
- Updated the showcase generator and dashboard links and regenerated `index.html`.
- Updated MCP tool definitions and tests. Phase 10 did not change the access layer, endpoint, port, authentication or tunnel configuration.
