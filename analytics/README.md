# Token Analytics

Open [Token Analytics](../index.html#token-analytics) in the root showcase. The page works from disk with sanitized usage embedded at showcase generation. Dashboard viewing reads no Codex session files and calls no AI services.

## Track a new story

Phase 11 activation records the current story paths as historical. Run `npm run analytics -- init` on a checkout without an analytics store. Repeated initialization preserves the original timestamp, exclusions and records. The versioned [usage database](token-usage.json) keeps activation, story IDs, operation-to-session mappings and usage together so one transaction can update related records. Story JSON and animation HTML carry no analytics fields.

1. Register the story **before** creating the JSON and save the printed operation ID. Use a dedicated Codex turn for story work.
2. Author and validate the story, then run the appropriate `finish` command below. The CLI reads the validated duration and title from the JSON. To record an unsuccessful attempt, pass `--outcome failed` or `--outcome abandoned`.
3. Keep missing or partial usage pending. Only refresh the dashboard separately, when you want the generated showcase updated.

For a tracked story revision use `npm run analytics -- start --type revision --story STORY_ID`, then follow the same finish and collection flow. Revision duration may change. The creation duration stays available. If a tracked story moves, move the file first and run `npm run analytics -- move STORY_ID stories/RENAMED.json`, supplying `--export` if the export also moved. The old story path stays reserved. Run `start --type engine-development` for reusable engine work, or collect mixed usage with `--unassigned`. Engine work and unresolved usage stay outside story totals.

## Local VS Code Codex collection

Use these commands in the same dedicated story turn:

```sh
npm run analytics -- start stories/NEW.json --vscode
# Validate the story JSON before finishing.
npm run analytics -- finish OPERATION_ID --vscode
```

For a tracked revision, add `--vscode` to `start --type revision --story STORY_ID`. The start command binds the operation to the current local VS Code thread when its rollout is available. The finish command records authoring success and starts a detached local collector. The collector watches that rollout for up to 90 seconds, so the story turn can finish before its final counters are read. A verified record and its operation are finalized together in the database.

After the turn ends, check `npm run analytics -- review`. If needed, preview and retry the collection:

```sh
npm run analytics -- collect-vscode OPERATION_ID
npm run analytics -- collect-vscode OPERATION_ID --confirm
# From another thread or terminal, explicitly identify the original rollout.
npm run analytics -- collect-vscode OPERATION_ID --file "/path/outside/project/rollout.jsonl" --confirm
```

The collector matches both operation markers to one completed root turn in the correct project and session. It checks per-response usage, the turn totals and the before/after thread difference against the final counter snapshot. This counts the dedicated turn, including its context checks before registration and its final response. Replaying a measurement is idempotent. An interrupted or mixed turn, unavailable log, unsupported format, counter reset or conflicting record can remain pending. The collector supports the observed local VS Code JSONL format with structured per-response usage. Remote or unrecorded sessions need supplied measurements. A stopped worker can be retried explicitly. No IDE hooks or global configuration changes are required.

## Codex CLI collection

The adapter reads one explicitly supplied [Codex CLI execution stream](https://learn.chatgpt.com/docs/non-interactive-mode). To collect during a user-initiated Codex CLI turn, pipe its JSON events directly to the local collector:

```sh
codex exec --json 'Create and validate the registered story.' | npm run analytics -- collect OPERATION_ID --model MODEL
```

Omit `--model` when unknown. To retry after the turn, use `collect OPERATION_ID --file /path/outside/project/turn.jsonl` for a capture you explicitly retained outside the project. Keep each capture to one dedicated turn. To use several sessions or resumed turns for one story, collect each turn separately against the same operation. An operation bound to a specific session accepts that session only. Separate operations in a shared thread require separate captures with known task boundaries. Use `--unassigned` instead of an operation ID if ownership is unclear.

The CLI adapter reads `thread.started`, the turn boundary and reported usage. It ignores item content, prompts, commands and tool results. The CLI output has no turn ID. A fingerprint from the hashed thread and reported input/output counts suppresses replays. Separate turns with indistinguishable counters may need review. An ambiguous or multi-turn stream is held for review, even if it contains a total. Register and finish without `--vscode` for CLI or manual measurements. Repeat `finish OPERATION_ID --final` once all usage has arrived and attribution conflicts are resolved.

## Import measured JSON

Use a JSON object containing the token fields the client actually reported. The importer recognizes `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens` and `total_tokens`. Omit unknown fields or set them to `null`.

```sh
npm run analytics -- import measured.json --operation OPERATION_ID --scope operation --model MODEL
npm run analytics -- import measured.json --operation OPERATION_ID --scope operation --model MODEL --confirm
```

The first command previews normalized values and attribution. The second repeats validation and persists atomically. The operation determines the type. Supply `--session ID` and `--reference ID` if those identifiers are available. The database stores their hashes. Use `--partial` for incomplete measurements. An operation total is a fallback for that operation, so it cannot be added on top of automatic records. Import only measured story usage, with `--unassigned` if it lacks a defensible owner.

For cumulative counters, capture the baseline at `start --baseline before.json --reference COUNTER_EPOCH` and later import the after snapshot with `--scope cumulative`. If the baseline was captured separately before the operation, supply `--baseline before.json --reference COUNTER_EPOCH` during import. Each reference identifies one counter epoch. Reuse it for adjacent windows and use a new reference after a counter reset. Windows must have increasing known totals and may touch but cannot overlap. Missing counters stay unknown and negative deltas are rejected. Use only boundaries that isolate the operation.

Run `npm run analytics -- review` to see pending attempts and records needing attribution. To explicitly associate one use `resolve RECORD_ID --operation OPERATION_ID`. To exclude it from accounting use `resolve RECORD_ID --dismiss`. After checking preferred evidence, `--replace` on an association supersedes conflicting confirmed records. The evidence remains in history. Use shared references where possible. Two independently supplied JSON values with different counts and no shared source reference cannot always be reconciled automatically.

## Accounting and reports

Codex's cached input is included in input and reasoning is included in output. Uncached input is input minus cached input. Cache-write counts are informational. Total equals input plus output for supported records, with a consistent provider total retained when supplied. Contradictory totals or subsets are rejected. Cache rate is computed from paired cached and input counters. It stays unknown when the required fields are missing or input is zero.

Charts and tables show recorded counts, with collection status indicating completeness. A known subtotal can omit unavailable measures. Daily and monthly charts use collection dates. Tokens per second use current validated story duration. Cost is unknown and the dashboard reports usage rather than subscription charges.

Export sanitized JSON, CSV or Markdown locally:

```sh
npm run --silent analytics -- report --format json > usage.json
npm run --silent analytics -- report --format csv > usage.csv
npm run analytics -- report --format md --write
```

Use a fresh output path. The `--write` form creates `reports/TOKEN-USAGE-REPORT.md` and refuses to replace a previous export. CSV escapes formula-like text. Dashboard viewing never writes files.

## Privacy and recovery

Only register the current project and collect a known operation. Keep raw captures and session files outside the shared project. Automatic lookup searches for the exact active thread's filename under the local Codex sessions directory and opens only its matching rollout. The collector reads operation markers and numeric evidence. It does not modify Codex files or store prompts, tool output, credentials or transcript paths in the project database. The database stores normalized counts, hashed identifiers, model and story metadata. The MCP server retains the project boundary and content checks.

Back up `analytics/token-usage.json` before manually repairing damaged data. If the CLI reports corruption, preserve the damaged file and restore a verified copy. Writers use an exclusive `analytics/.write-lock` directory and replace the whole database atomically. If a crashed process left a lock, make sure no writer is running, then remove only the empty lock directory and retry. A temporary `.usage-*.json` file left by a crash is not the database.
