import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, appendFile, readFile, rm, realpath, copyFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import { findVscodeRollout, readVscodeUsage } from '../scripts/analytics/vscode-usage-adapter.mjs';
import {
  finishOperation, initializeAnalytics, readAnalytics, recordUsage, resolveUsage, saveVscodeUsage,
  sessionReference, startOperation
} from '../scripts/analytics/story-session-manager.mjs';
import { manualUsage } from '../scripts/analytics/codex-usage-adapter.mjs';
import { tokenFields } from '../scripts/analytics/token-usage-model.mjs';

const newStoryPath = 'stories/new.json';
const story = {
  template: 'scene-engine', title: 'Analytics fixture', resolution: { width: 320, height: 180 },
  scenes: [{ id: 'opening', start: 0, end: 8, background: { type: 'solid', color: '#112233' }, layers: [] }]
};
const usage = (input, cached, output, reason) => ({
  input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0,
  output_tokens: output, reasoning_output_tokens: reason, total_tokens: input + output
});
const sum = (a, b) => Object.fromEntries(tokenFields.map(field => [field, a[field] + b[field]]));
const serialize = entries => entries.map(entry => JSON.stringify(entry)).join('\n') + '\n';
const simple = usage(100, 75, 20, 5);

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'token-vscode-project-')));
  const home = await realpath(await mkdtemp(join(tmpdir(), 'token-vscode-home-')));
  t.after(() => Promise.all([root, home].map(directory => rm(directory, { recursive: true, force: true }))));
  const thread = randomUUID();
  const day = join(home, 'sessions', '2026', '12', '15');
  await mkdir(day, { recursive: true });
  await mkdir(join(root, 'stories'));
  await initializeAnalytics(root);
  const log = join(day, 'rollout-2026-12-15T12-00-00-' + thread + '.jsonl');
  return { root, home, log, thread };
}

function boundary(at, type, thread, turn) {
  return { timestamp: at, type: 'event_msg', payload: { type, turn_id: turn, root_turn_id: turn, session_id: thread } };
}

function header({ thread, root }, timestamp) {
  return { timestamp, type: 'session_meta', payload: { id: thread, session_id: thread, originator: 'codex_vscode', source: 'vscode', cwd: root } };
}

function measure(timestamp, thread, turn, increment, total, threadTotal) {
  return { timestamp, type: 'token_usage_record', payload: { session_id: thread, thread_id: thread, turn_id: turn,
    root_turn_id: turn, response_id: randomUUID(), model: 'model-test', usage: increment,
    turn_token_usage: total, thread_token_usage: threadTotal } };
}
function counter(timestamp, total) {
  return { timestamp, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total } } };
}

function toolMarker(op, phase, marker, legacy = false) {
  const timestamp = (phase === 'start' ? op.startedAt : op.finishedAt);
  const call = randomUUID();
  const command = 'npm run analytics -- ' + phase + ' ' + (phase === 'start' ? newStoryPath : op.id);
  const output = legacy ?
    '> pkg analytics\n> node scripts/token-analytics.mjs ' + phase + ' ' +
      (phase === 'start' ? newStoryPath : '***') + '\n\n' +
      JSON.stringify(phase === 'start' ? { ...op, outcome: 'open', finishedAt: null } : op, null, 2) :
    marker;
  return [
    { timestamp, type: 'response_item',
      payload: { type: 'custom_tool_call', call_id: call, name: 'exec', input: command } },
    { timestamp, type: 'response_item',
      payload: { type: 'custom_tool_call_output', call_id: call, output: [{ type: 'input_text',
        text: legacy ? 'Output:\n' + JSON.stringify({ exit_code: 0, output }) : output }] } }
  ];
}

async function successful(f) {
  const op = await startOperation(f.root, { type: 'creation', path: newStoryPath });
  await writeFile(join(f.root, newStoryPath), JSON.stringify(story));
  return finishOperation(f.root, { operationId: op.id });
}

function turnFixture(f, op) {
  const turn = randomUUID();
  const previousTurn = randomUUID();
  const firstChunk = usage(54, 42, 12, 2);
  const lastChunk = usage(46, 33, 8, 3);
  const beforeTime = new Date(Date.parse(op.startedAt) - 1000).toISOString();
  const prior = usage(75, 65, 15, 5);
  const start = new Date(Date.parse(op.startedAt) - 100).toISOString();
  const end = new Date(Date.parse(op.finishedAt) + 200).toISOString();
  return {
    prior, turn, end, entries: [
      header(f, beforeTime), boundary(beforeTime, 'task_started', f.thread, previousTurn),
      measure(beforeTime, f.thread, previousTurn, prior, prior, prior), counter(beforeTime, prior),
      boundary(beforeTime, 'task_complete', f.thread, previousTurn),
      boundary(start, 'task_started', f.thread, turn), boundary(start, 'turn_aborted', f.thread, turn),
      boundary(start, 'task_started', f.thread, turn), header(f, start),
      { timestamp: start, type: 'event_msg', payload: { type: 'user_message', message: 'private fixture prompt' } },
      measure(start, f.thread, turn, firstChunk, firstChunk, sum(prior, firstChunk)),
      ...toolMarker(op, 'start', null, true), ...toolMarker(op, 'finish', null, true),
      measure(end, f.thread, turn, lastChunk, simple, sum(prior, simple)), counter(end, sum(prior, simple)),
      boundary(end, 'task_complete', f.thread, turn)
    ]
  };
}

test('verifies cumulative differences and finalizes atomically with idempotent cross-source protection', async t => {
  const f = await fixture(t);
  const op = await successful(f);
  const { prior, entries } = turnFixture(f, op);
  await writeFile(f.log, serialize(entries));
  assert.equal(findVscodeRollout(f.thread, f.home), f.log);
  const evidence = await readVscodeUsage(f.log, { root: f.root, operation: op, storyPath: newStoryPath });
  assert.equal(evidence.status, 'verified');
  assert.deepEqual(evidence.baseline.usage, prior);
  assert.deepEqual(evidence.record.usage, simple);
  assert.equal(evidence.record.boundary.to - evidence.record.boundary.from, 120);
  assert.equal(saveVscodeUsage(f.root, evidence, op.id).status, 'verified');
  assert.equal(readAnalytics(f.root).records.length, 0);
  const [first, second] = await Promise.all([
    saveVscodeUsage(f.root, evidence, op.id, { confirm: true }),
    saveVscodeUsage(f.root, evidence, op.id, { confirm: true })
  ]);
  assert.equal([first, second].filter(result => result.duplicate).length, 1);
  const db = readAnalytics(f.root);
  assert.equal(db.records.length, 1);
  const closed = db.operations[0];
  assert.ok(closed.closedAt);
  assert.equal(closed.sessionId, sessionReference(f.thread));
  assert.deepEqual(closed.baseline, evidence.baseline);
  assert.doesNotMatch(await readFile(join(f.root, 'analytics/token-usage.json'), 'utf8'),
    new RegExp(f.thread + '|private fixture prompt|rollout-'));
  const unrelated = await startOperation(f.root, { type: 'creation', path: 'stories/other.json' });
  await assert.rejects(saveVscodeUsage(f.root, evidence, unrelated.id, { confirm: true }), /verified VS Code/);
  await assert.rejects(resolveUsage(f.root, { recordId: db.records[0].recordId, operationId: unrelated.id }), /recorded operation/);
  const duplicate = manualUsage(simple, { scope: 'operation' });
  const [recorded] = await recordUsage(f.root, [duplicate], unrelated.id);
  assert.equal(recorded.record.attributionStatus, 'conflict');
});

test('leaves incomplete, ambiguous, unscoped or contradictory turns pending', async t => {
  const f = await fixture(t);
  const op = await successful(f);
  const { entries } = turnFixture(f, op);
  const check = async (mutate, reason, overrides = {}) => {
    const input = structuredClone(entries);
    mutate(input);
    await writeFile(f.log, serialize(input));
    const result = await readVscodeUsage(f.log, { root: f.root, operation: op, storyPath: newStoryPath, ...overrides });
    assert.equal(result.status, 'pending');
    assert.match(result.reason, reason);
  };
  await check(list => list.pop(), /No completed/);
  await check(list => list.at(-1).payload.type = 'turn_aborted', /not isolated/);
  await check(list => list.splice(10, 0, list[9]), /not isolated/);
  await check(list => list.at(-2).payload.info.total_token_usage = simple, /missing consistent usage/);
  await check(list => list.at(-3).payload.thread_id = randomUUID(), /missing consistent usage/);
  await check(list => list.at(-3).payload.usage = usage(99, 33, 8, 3), /missing consistent usage/);
  await check(list => list[8].payload.id = randomUUID(), /changed identity/);
  await check(() => {}, /could not be verified/, { expectedThread: randomUUID() });
  await check(() => {}, /not isolated/, { storyPath: 'stories/someone-else.json' });
  await check(list => list[0].payload.source = 'cli', /could not be verified/);
  assert.equal(readAnalytics(f.root).records.length, 0);
});

test('a deferred VS Code collector waits for task_complete before committing', { timeout: 20000 }, async t => {
  const f = await fixture(t);
  const app = fileURLToPath(new URL('../scripts/', import.meta.url));
  const scripts = join(f.root, 'scripts');
  await mkdir(scripts);
  await copyFile(join(app, 'token-analytics.mjs'), join(scripts, 'token-analytics.mjs'));
  for (const item of ['analytics', 'generate-token-report.mjs', 'generate-project-showcase.mjs']) {
    await symlink(join(app, item), join(scripts, item));
  }
  await writeFile(f.log, serialize([header(f, new Date().toISOString())]));
  const env = { ...process.env, CODEX_HOME: f.home, CODEX_THREAD_ID: f.thread };
  const run = (...args) => {
    const result = spawnSync(process.execPath, ['scripts/token-analytics.mjs', ...args], {
      cwd: f.root, env, encoding: 'utf8', timeout: 5000
    });
    assert.equal(result.status, 0, result.stderr);
    return { op: JSON.parse(result.stdout), marker: result.stderr.split('\n').find(line => line.startsWith('TOKEN_ANALYTICS_VSCODE')) };
  };
  const startTime = new Date().toISOString();
  const start = run('start', newStoryPath, '--vscode');
  assert.equal(start.op.sessionId, sessionReference(f.thread));
  await writeFile(join(f.root, newStoryPath), JSON.stringify(story));
  const finish = run('finish', start.op.id, '--vscode');
  assert(start.marker && finish.marker);
  const turn = randomUUID(), end = new Date().toISOString();
  await appendFile(f.log, serialize([
    boundary(startTime, 'task_started', f.thread, turn),
    { timestamp: startTime, type: 'event_msg', payload: { type: 'user_message' } },
    ...toolMarker(start.op, 'start', start.marker), ...toolMarker(finish.op, 'finish', finish.marker),
    measure(end, f.thread, turn, simple, simple, simple), counter(end, simple)
  ]));
  assert.equal(readAnalytics(f.root).records.length, 0);
  await appendFile(f.log, serialize([boundary(end, 'task_complete', f.thread, turn)]));
  const deadline = Date.now() + 10000;
  while (!readAnalytics(f.root).operations[0].closedAt && Date.now() < deadline) await setTimeout(100);
  const db = readAnalytics(f.root);
  assert.ok(db.operations[0].closedAt, 'the detached collector finalized the operation');
  assert.deepEqual(db.records[0].usage, simple);
});
