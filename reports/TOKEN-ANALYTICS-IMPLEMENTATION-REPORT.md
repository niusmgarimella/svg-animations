# Token Analytics Implementation Report

**Phase 11 · 15 December 2026**

## Activation and historical protection

Analytics activated at **2026-12-15 07:12:10 UTC**. The [local database](../analytics/token-usage.json) records 32 existing story paths as historical exclusions. It contains zero tracked stories, zero operations and zero usage records at delivery. No history was recovered and historical stories are absent from token totals, charts and story rows. Editing one of the excluded paths cannot register it as a new story.

One versioned file contains activation, historical paths, story identities, operations, session mappings and normalized usage. Keeping them together enables a single transaction across identity and accounting changes. The initializer is idempotent. Updates validate the complete state under an exclusive writer lock and sync a temporary file before atomic replacement. The CLI rejects corrupt data and documents backup recovery.

A new story gets a stable analytics ID before authoring. Registration records the intended path and start time, with an optional hashed session ID and cumulative baseline. Completion validates the story with the production validator and records its title, duration and export link when available. Creation duration is retained across revisions. An explicit move preserves the ID and reserves the old path. Failed and abandoned attempts remain available for review. Usage from reusable engine development is kept separately.

## Collection, association and accounting

| Source | Behavior | Verification |
| --- | --- | --- |
| Codex CLI JSONL | Collects one explicitly supplied execution stream, using the thread identifier, turn boundaries and reported usage. Accepts stdin or an explicitly supplied capture outside the project. | The installed CLI was **0.177.4** and its help confirmed `exec --json`. The event adapter was checked against the documented format and tested with synthetic streams. |
| Manual JSON | Accepts measured operation totals or cumulative before/after counters. Previews normalized usage and attribution before `--confirm`. | Tested in temporary stores with full, partial, invalid and overlapping inputs. |

The [Codex non-interactive interface](https://learn.chatgpt.com/docs/non-interactive-mode) documents the structured turn-completion event. No paid or authenticated Codex request was launched to verify the adapter. No scoped usage feed from the current IDE session was available to the collector. Live collection of actual usage in this session therefore remains unverified. The documented JSON import is the fallback for usage the client makes available separately.

Per-turn usage already excludes earlier turns. Cumulative import subtracts known counters at explicit before and after boundaries. It rejects decreasing counters and overlapping ranges for the same counter epoch. Uncached input is input minus cached input. Reasoning is included in output. Cache writes are informational. For the supported inclusive formats, total equals input plus output. A consistent provider total is retained and unavailable fields stay null. Weighted cache rate uses paired cached-input and input-token totals.

Operation IDs are explicit. Dedicated turns from several sessions can be attached to one operation. Separate captured turns from the same thread can be attached to different operations when their boundaries are known. Ambiguous captures and session mismatches are queued for review. A retry with the same evidence is idempotent. A manual operation total conflicts with overlapping automatic evidence and is excluded until reviewed. Explicit replacement retains superseded evidence without counting it. Since the CLI event has no turn ID, identical counters within one thread are handled conservatively. Manually supplied reports with neither a shared identifier nor matching values cannot always be reconciled. Only import a fallback that can be isolated to its declared scope.

Collection can run during a registered CLI turn or after the turn from an explicit capture. The collector does not scan the Codex history. A missing final event leaves the operation pending and can be retried. Usage arriving after a prior completion reopens collection. Hashes, normalized token fields, operation metadata and safe paths are stored. Prompts, message and command content, raw session IDs and absolute source paths are discarded. The MCP endpoint, authentication and tunnel configuration retain their previous settings. Its access layer recognizes the exact analytics artifact paths while keeping root containment, credential scanning and raw Codex dump exclusions.

## Dashboard and CLI

[Token Analytics](../index.html#token-analytics) adds summary cards, a searchable and sortable story table, collection statuses, per-story operation details and eight chart views. Input and cache charts use recorded values. Daily and monthly periods use collection dates. Counts with incomplete fields remain visibly partial or unknown. API-equivalent cost is unknown. The showcase embeds normalized view data and requires no network for viewing.

| Command after `npm run analytics --` | Purpose |
| --- | --- |
| `init` | Initialize once and preserve history exclusions on repeat |
| `start stories/NEW.json` | Register creation before authoring |
| `start --type revision --story STORY_ID` | Begin a revision of a tracked story |
| `start --type engine-development` | Isolate reusable engine work |
| `finish OPERATION_ID --export exports/NEW.html` | Validate and store completion metadata |
| `finish OPERATION_ID --final` | Close collection after confirmed final usage |
| `collect OPERATION_ID` | Read a scoped Codex stream from stdin, or use `--file` outside the checkout |
| `import usage.json --operation OPERATION_ID --scope operation` | Preview measured JSON. Add `--confirm` to persist |
| `review` and `resolve RECORD_ID --operation OPERATION_ID` | Review and attribute quarantined usage |
| `move STORY_ID stories/RENAMED.json` | Explicitly reconcile a story move |
| `report --format json\|csv\|md` | Export sanitized usage, including operation detail and attribution |
| `refresh` | Regenerate the root showcase from current analytics |

The [analytics guide](../analytics/README.md) covers CLI examples, cumulative baselines, export paths, spreadsheet formula protection and backup recovery.

## Verification and performance

| Check | Baseline before edits | Phase 11 |
| --- | --- | --- |
| Project regressions via `npm test` | 22 groups passed | 22 groups passed |
| Independent motions and analytics via `node --test tests/*.test.mjs` | 60 tests passed | 73 tests passed, including 13 analytics tests |
| MCP via `npm --prefix mcp-server test` | 4 tests passed | 5 tests passed, including analytics listing, reading, search, and metadata |
| Context and documentation via `node --test test-context-docs.mjs` | 3 groups passed | 3 groups passed |
| Offline showcase in headless Chrome | — | Empty and populated routes rendered. Checked filters, story details, charts, 375 px mobile layout and Studio navigation. Zero HTTP(S) requests and zero page exceptions |
| Protected files | 136 files hashed at entry | All 136 SHA-256 hashes matched |

Protected files include old story JSON, completed animation exports, core engines, independent motion providers, shared motion utilities, rigs and renderers, independent previews, the character preview and the production exporter. The previous [protected baseline](CONTEXT-OPTIMIZATION-BASELINE.json) independently matched.

On this workstation, Node.js **26.14.0** parsed and persisted one synthetic scoped turn with 20 ignored events in **11.8 ms**. Five replay collections took **1.35–1.62 ms** each and added no records. Five complete showcase generations took **116–159 ms** each, including the existing project inventory and runtime bundling. One measured story and one pending story added **4,196 bytes** of normalized analytics payload in that fixture. These were local fixture timings, with no model calls or real usage. Analytics runs outside animation frame evaluation.

## Phase 11 diff

Ten existing files changed and 13 files were added for Phase 11.

- Added the [analytics guide](../analytics/README.md), [empty versioned database](../analytics/token-usage.json), normalization model, Codex adapter, story/session manager, CLI, report exporter, dashboard component and stylesheet, three analytics test files, and this report.
- Updated `AGENTS.md`, `README.md`, `ENGINE-CONTEXT.md`, `docs/STORY-AUTHORING.md`, and `package.json` for registration, collection and discovery.
- Updated the showcase generator and dashboard routing and regenerated `index.html`. Updated MCP project access and its existing test suite to verify normalized usage and report discovery under the same project-root security checks.

The existing Node MCP process can be restarted after approval to load analytics artifact recognition. ChatGPT connector verification was outside this phase. No live usage or synthetic fixture data was inserted in the production analytics database.
