# Validation and context measurement

## Local regression commands

From the project root:

```sh
npm test
node --test tests/*.test.mjs
npm --prefix mcp-server test
node --test test-context-docs.mjs
```

The project suite exercises the exporter, Scene, Actor, Motion, Timeline, Camera, Animation, Character Rig, Interaction, Studio and showcase. The independent suite checks provider parity, integration, utilities and transitions. MCP tests use temporary loopback listeners. Documentation tests check local links, anchor targets and executable examples. Use `node scripts/analyze-context.mjs --verify-protected` to compare protected paths to the Phase 10 baseline. The tests write generated animation HTML to temporary directories. [Project tests](../test.mjs) · [Independent motion tests](../tests/central-motion-integration.test.mjs) · [MCP tests](../mcp-server/test/mcp.test.mjs) · [Documentation tests](../test-context-docs.mjs)

For a new story, build only its JSON with `node generate.mjs stories/NEW.json`. Open the HTML from disk and check artwork, timing, scene transitions, narration, captions, action and camera boundaries, seeking, replay, mute, screen-safe layout and console errors. For interaction clips check who owns props at contact and release. Test voice availability on the target device. Browser speech cannot resume in the middle of the same utterance after a seek. Use local recorded narration if the story needs a specific voice and the schema supports it.

Run `npm run showcase` after documentation navigation, asset registrations, or story inventory changes. Open `index.html` with the checkout present. Check links, Studio, the silent JSON Playground and a standalone export. The [Phase 9 report](../reports/FINAL-REGRESSION-REPORT.md) records historical engine and browser measurements.

Run `node --test tests/asset-builder.test.mjs` for Asset Builder import, registration, and embedding checks. The tests register fixture artwork in temporary projects and exercise the shared artwork cache without changing the project manifest.

Run `node --test tests/video-engine.test.mjs` for video math, CLI, dependency and process checks. The [Video Export reference](VIDEO-EXPORT-REFERENCE.md#verification) documents the optional real Chromium and encoder tests.

## Route context by the task

| Task | Read |
| --- | --- |
| Simple fixed-template story | Mandatory instructions, matching template entry, reference story and selected assets |
| New scene story | Story schema and layout sections you use, plus one matching example if required |
| Locomotion | Independent provider section. Open motion transitions only for blends |
| Camera and interactions | Use the corresponding settings or action sections. Add rig or asset anchors only for tracked or contacting participants |
| Engine development or debugging | Relevant source files, tests and implementation sections |

Use approximately 5,000 characters for a simple story, 12,000 for a normal story and 25,000 for a complex story as starting budgets. These are documentation targets. Load every required constraint. A sectional read can use headings to locate the relevant source range. With MCP, narrow search to the document folder and use its paginated reader as needed.

Run `node scripts/analyze-context.mjs` for documents, UTF-8 bytes, estimated tokens, and benchmark routes. Add `--json` for machine-readable results. The utility compares the four pre-change documents with the current root and modular references, excluding reports, JSON examples and historical upgrade prompts from the documentation totals. It also measures complete selected Markdown sections or files once per route. It estimates tokens as **UTF-8 bytes divided by four, rounded up**. This heuristic does not use a model tokenizer or report billed usage. [Measurement utility](../scripts/analyze-context.mjs) · [Phase 10 report](../reports/CONTEXT-OPTIMIZATION-REPORT.md)

## Record actual Codex usage

If the client exposes session or turn usage, record input, cached input, output, reasoning and total tokens using the client's definitions. Capture matching old and new runs with the same model, reasoning setting, tools and story requirements. Record cold and cached runs separately. Compare client-reported totals or consistent per-turn deltas. Cached input can already be part of input, and reasoning can already be part of output. Check the client before adding metrics. Use only usage exposed for the benchmark and record it locally. If the client omits the metrics, record that actual usage was unavailable.
