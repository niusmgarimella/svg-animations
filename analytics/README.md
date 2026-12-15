# Token Analytics

Open [Token Analytics](../index.html#token-analytics) in the root showcase. The page works from disk with sanitized usage embedded at showcase generation. Dashboard viewing reads no Codex session files and calls no AI services.

## Track a new story

Phase 11 activation records the current story paths as historical. Run `npm run analytics -- init` on a checkout without an analytics store. Repeated initialization preserves the original timestamp, exclusions and records. The versioned [usage database](token-usage.json) keeps activation, story IDs, operation-to-session mappings and usage together so one transaction can update related records. Story JSON and animation HTML carry no analytics fields.

1. Run `npm run analytics -- start stories/NEW.json` **before** creating the JSON. Save the printed operation ID. Use a dedicated Codex turn for story work. If you know the intended Codex thread, supply it with `--session ID`. Otherwise the collector reads the thread ID from the scoped capture.
2. Author and validate the story, then run the existing `node generate.mjs stories/NEW.json`. Finish with `npm run analytics -- finish OPERATION_ID --export exports/NEW.html`. The CLI reads validated duration and title from the story and can link the existing export. For an unsuccessful attempt, use `--outcome failed` or `--outcome abandoned`. Those attempts keep any recorded usage.
3. Collect the available usage using the relevant workflow below. Once all usage for the operation has arrived and conflicts are resolved, repeat `finish OPERATION_ID --final`. Missing or partial data stays pending. Late accepted records reopen collection. Call `npm run analytics -- refresh` to update the page.

For a tracked story revision use `npm run analytics -- start --type revision --story STORY_ID`, then follow the same finish and collection flow. Revision duration may change. The creation duration stays available. If a tracked story moves, move the file first and run `npm run analytics -- move STORY_ID stories/RENAMED.json`, supplying `--export` if the export also moved. The old story path stays reserved. Run `start --type engine-development` for reusable engine work, or collect mixed usage with `--unassigned`. Engine work and unresolved usage stay outside story totals.

## Automatic Codex collection

The adapter reads one explicitly supplied [Codex CLI execution stream](https://learn.chatgpt.com/docs/non-interactive-mode). To collect during a user-initiated Codex CLI turn, pipe its JSON events directly to the local collector:

```sh
codex exec --json 'Create and validate the registered story.' | npm run analytics -- collect OPERATION_ID --model MODEL
```

Omit `--model` when unknown. To retry after the turn, use `collect OPERATION_ID --file /path/outside/project/turn.jsonl` for a capture you explicitly retained outside the project. Keep each capture to one dedicated turn. To use several sessions or resumed turns for one story, collect each turn separately against the same operation. An operation bound to a specific session accepts that session only. Separate operations in a shared thread require separate captures with known task boundaries. Use `--unassigned` instead of an operation ID if ownership is unclear.

The adapter reads `thread.started`, the turn boundary and reported usage. It ignores item content, prompts, commands and tool results. The CLI output has no turn ID. A fingerprint from the hashed thread and reported input/output counts suppresses replays. Separate turns with indistinguishable counters may need review. An ambiguous or multi-turn stream is held for review, even if it contains a total. An absent final usage message leaves collection pending. The installed CLI supports this interface. The IDE does not supply this collector with a scoped transcript or an end-of-turn callback, so use JSON import for IDE sessions when the client exposes actual counts.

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

Only register the current project and collect a known operation. Keep raw captures and any personal session files outside the shared project. The collector does no global session discovery and does not modify Codex files. Records contain normalized counts, local identifiers, model and story metadata. No conversation content, credentials, source paths or transcript material is stored. The MCP server retains the project boundary and content checks.

Back up `analytics/token-usage.json` before manually repairing damaged data. If the CLI reports corruption, preserve the damaged file and restore a verified copy. Writers use an exclusive `analytics/.write-lock` directory and replace the whole database atomically. If a crashed process left a lock, make sure no writer is running, then remove only the empty lock directory and retry. A temporary `.usage-*.json` file left by a crash is not the database.
