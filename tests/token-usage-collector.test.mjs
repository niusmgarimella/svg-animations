import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { buildTokenAnalytics } from '../scripts/analytics/token-usage-model.mjs';
import { manualUsage, readCodexUsage } from '../scripts/analytics/codex-usage-adapter.mjs';
import {
  finishOperation, initializeAnalytics, moveStory, previewUsage, readAnalytics,
  recordUsage, resolveUsage, startOperation,
} from '../scripts/analytics/story-session-manager.mjs';
import { formatTokenReport, generateTokenReport } from '../scripts/generate-token-report.mjs';

const usage = (input, cached = 0, output = 20) => ({
  input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: 8,
});
const story = (title, end = 8) => JSON.stringify({
  template: 'scene-engine', title, resolution: { width: 320, height: 180 },
  scenes: [{ id: 'opening', start: 0, end, background: { type: 'solid', color: '#112233' }, layers: [] }],
});

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'token-analytics-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(['stories', 'reports', 'exports'].map(directory => mkdir(join(root, directory))));
  await writeFile(join(root, 'stories', 'old.json'), story('Historical'));
  return root;
}

async function codex(thread, counts, additions = []) {
  const events = [
    { type: 'thread.started', thread_id: thread }, { type: 'turn.started' },
    { type: 'item.completed', item: { text: 'raw-message-marker', command: 'raw-command-marker' } },
    ...additions, { type: 'turn.completed', usage: counts },
  ].map(event => JSON.stringify(event));
  return readCodexUsage(Readable.from([events.join('\n')]), { model: 'gpt-test' });
}

test('activation preserves existing inventory and historical paths cannot be registered after edits', async t => {
  const root = await fixture(t);
  const first = await initializeAnalytics(root);
  await writeFile(join(root, 'stories/old.json'), story('Edited history'));
  const op = await startOperation(root, { type: 'creation', path: 'stories/new.json' });
  await assert.rejects(startOperation(root, { type: 'creation', path: 'stories/OLD.json' }), /Historical/);
  await assert.rejects(startOperation(root, { type: 'creation', path: 'stories/../old.json' }), /project-relative/);
  await writeFile(join(root, 'stories/already.json'), story('Already exists'));
  await assert.rejects(startOperation(root, { type: 'creation', path: 'stories/already.json' }), /before writing/);
  assert.deepEqual(await initializeAnalytics(root), first);
  const state = readAnalytics(root);
  assert.deepEqual(state.historicalStories, ['stories/old.json']);
  assert.equal(state.operations[0].id, op.id);
  assert.deepEqual(state.records, []);
});

test('collects dedicated CLI turns idempotently and tracks multiple stories, sessions and revisions', async t => {
  const root = await fixture(t);
  await initializeAnalytics(root);
  const created = await startOperation(root, { type: 'creation', path: 'stories/new.json' });
  const another = await startOperation(root, { type: 'creation', path: 'stories/another.json' });
  const first = await codex('first-thread', usage(100, 50));
  const second = await codex('second-thread', usage(200, 140));
  const third = await codex('third-thread', usage(300, 250));
  const outcomes = await Promise.all([
    recordUsage(root, first, created.id), recordUsage(root, second, created.id), recordUsage(root, third, another.id),
    recordUsage(root, first, created.id),
  ]);
  assert.equal(outcomes.flat().filter(row => row.duplicate).length, 1);
  assert.equal(readAnalytics(root).records.length, 3);

  await writeFile(join(root, 'stories/new.json'), story('Same title', 4));
  await writeFile(join(root, 'stories/another.json'), story('Same title', 12));
  await finishOperation(root, { operationId: created.id, final: true });
  await finishOperation(root, { operationId: another.id, final: true });
  const revision = await startOperation(root, { type: 'revision', storyId: created.storyId });
  await writeFile(join(root, 'stories/new.json'), story('=SUM(3,4) Revised', 10));
  const total = manualUsage(usage(160, 80), { scope: 'operation', session: 'revision-thread', model: 'gpt-test' });
  assert.equal(previewUsage(root, [total], revision.id)[0].record.attributionStatus, 'confirmed');
  assert.equal(readAnalytics(root).records.length, 3);
  await recordUsage(root, [total], revision.id);
  assert.equal((await recordUsage(root, [total], revision.id))[0].duplicate, true);
  await finishOperation(root, { operationId: revision.id, final: true });

  const dev = await startOperation(root, { type: 'engine-development' });
  await recordUsage(root, await codex('engine-thread', usage(1000)), dev.id);
  await finishOperation(root, { operationId: dev.id, final: true });
  const view = buildTokenAnalytics(readAnalytics(root));
  const tracked = view.stories.find(story => story.id === created.storyId);
  assert.equal(tracked.creationDuration, 4);
  assert.equal(tracked.duration, 10);
  assert.equal(tracked.creation, 340);
  assert.equal(tracked.revisions, 180);
  assert.equal(tracked.tokensPerSecond, 52);
  assert.equal(tracked.sessions.length, 3);
  assert.equal(tracked.status, 'Complete');
  assert.equal(view.summary.total_tokens, 840);
  assert.equal(view.summary.average, 420);
  assert.equal(view.summary.cacheRate, 520 / 760 * 100);
  assert.ok(view.otherOperations.some(op => op.type === 'engine-development'));
  assert.doesNotMatch(await readFile(join(root, 'analytics/token-usage.json'), 'utf8'), /first-thread|raw-message-marker|raw-command-marker/);
  await rename(join(root, 'stories/new.json'), join(root, 'stories/moved.json'));
  const moved = await moveStory(root, { storyId: tracked.id, path: 'stories/moved.json' });
  assert.deepEqual(moved.aliases, ['stories/new.json']);
  assert.equal(moved.id, tracked.id);
  assert.match(formatTokenReport(view, 'csv'), /"'=SUM\(3,4\) Revised"/);
  assert.equal(JSON.parse(formatTokenReport(view, 'json')).summary.total_tokens, 840);
  assert.match(formatTokenReport(view, 'md'), /gpt-test|manual-json/);
  const report = generateTokenReport(root);
  assert.match(await readFile(join(root, report), 'utf8'), /Recorded story tokens: 840/);
  assert.throws(() => generateTokenReport(root), /EEXIST/);
});

test('detects unassigned and conflicting attribution across sources, shared sessions and duplicate claims', async t => {
  const root = await fixture(t);
  await initializeAnalytics(root);
  const op = await startOperation(root, { type: 'creation', path: 'stories/new.json', session: 'dedicated-thread' });
  const different = await codex('other-thread', usage(160));
  assert.equal((await recordUsage(root, different, op.id))[0].record.issue, 'session-mismatch');
  const multi = await codex('dedicated-thread', usage(200), [{ type: 'turn.started' }]);
  assert.equal((await recordUsage(root, multi, op.id))[0].record.issue, 'ambiguous-stream');
  const actual = await codex('dedicated-thread', usage(100));
  await recordUsage(root, actual, op.id);
  const changedBreakdown = await codex('dedicated-thread', usage(100, 30));
  assert.equal((await recordUsage(root, changedBreakdown, op.id))[0].record.attributionStatus, 'conflict');
  const manual = [manualUsage(usage(100), { scope: 'operation', session: 'dedicated-thread' })];
  const [{ record }] = await recordUsage(root, manual, op.id);
  assert.equal(record.attributionStatus, 'conflict');
  assert.equal((await recordUsage(root, manual, op.id))[0].duplicate, true);
  const another = await startOperation(root, { type: 'creation', path: 'stories/another.json' });
  const duplicate = (await recordUsage(root, actual, another.id))[0].record;
  assert.equal(duplicate.attributionStatus, 'conflict');
  await assert.rejects(resolveUsage(root, { recordId: record.recordId, operationId: op.id }), /overlaps/);
  await resolveUsage(root, { recordId: record.recordId, operationId: op.id, replace: true });
  assert.equal(readAnalytics(root).records.filter(record => record.attributionStatus === 'confirmed').length, 1);

  await writeFile(join(root, 'stories/new.json'), story('First'));
  await writeFile(join(root, 'stories/another.json'), story('Second'));
  await finishOperation(root, { operationId: op.id, final: true });
  await finishOperation(root, { operationId: another.id, final: true });
  const view = buildTokenAnalytics(readAnalytics(root));
  assert.equal(view.summary.total_tokens, 120);
  assert.equal(view.summary.unassigned, 4);
  assert.equal(view.summary.pending, 2);
  assert.equal(view.summary.average, null);
  assert.equal(view.stories.find(story => story.id === another.storyId).totals.total_tokens, null);
});

test('replays cumulative imports and blocks overlap even across different tracked operations', async t => {
  const root = await fixture(t);
  await initializeAnalytics(root);
  const first = await startOperation(root, { type: 'creation', path: 'stories/first.json' });
  const second = await startOperation(root, { type: 'creation', path: 'stories/second.json' });
  const create = (from, to) => manualUsage({ total_tokens: to }, {
    scope: 'cumulative', baseline: { total_tokens: from }, reference: 'session-epoch-a',
  });
  const one = create(100, 200);
  assert.equal((await recordUsage(root, [one], first.id))[0].record.usage.total_tokens, 100);
  assert.equal((await recordUsage(root, [one], first.id))[0].duplicate, true);
  assert.equal((await recordUsage(root, [create(150, 250)], second.id))[0].record.attributionStatus, 'conflict');
  assert.equal((await recordUsage(root, [create(200, 260)], second.id))[0].record.attributionStatus, 'confirmed');
  assert.throws(() => create(300, 5), /decreased/);
});

test('retains failed and pending usage, refuses symlink stories, and leaves corrupt state intact', async t => {
  const root = await fixture(t);
  await initializeAnalytics(root);
  const op = await startOperation(root, { type: 'creation', path: 'stories/pending.json' });
  const noFinal = await readCodexUsage(Readable.from(['{"type":"thread.started","thread_id":"partial-thread"}\n{"type":"turn.started"}']));
  assert.equal(noFinal.length, 0);
  await symlink(join(root, 'stories/old.json'), join(root, 'stories/pending.json'));
  await assert.rejects(finishOperation(root, { operationId: op.id }), /without links/);
  await finishOperation(root, { operationId: op.id, outcome: 'failed', final: true });
  const imported = manualUsage({ input_tokens: 40 }, { scope: 'operation', partial: true });
  await recordUsage(root, [imported], op.id);
  const view = buildTokenAnalytics(readAnalytics(root));
  assert.equal(view.stories.length, 0);
  assert.equal(view.otherOperations[0].status, 'Partial');
  assert.equal(view.otherOperations[0].totals.input_tokens, 40);
  const file = join(root, 'analytics/token-usage.json');
  await writeFile(file, '{"schemaVersion":1');
  await assert.rejects(initializeAnalytics(root), /restore a verified backup/);
  assert.equal(await readFile(file, 'utf8'), '{"schemaVersion":1');
});

test('captures a cumulative baseline before generation and leaves it out of shared dashboard data', async t => {
  const root = await fixture(t);
  await initializeAnalytics(root);
  const op = await startOperation(root, { type: 'creation', path: 'stories/new.json',
    baseline: { total_tokens: 280 }, reference: 'measured-epoch' });
  const after = manualUsage({ total_tokens: 450 }, { scope: 'cumulative', registeredBaseline: op.baseline });
  assert.equal((await recordUsage(root, [after], op.id))[0].record.usage.total_tokens, 170);
  const wrong = manualUsage({ total_tokens: 450 }, {
    scope: 'cumulative', reference: 'different-epoch', baseline: { total_tokens: 150 },
  });
  await assert.rejects(recordUsage(root, [wrong], op.id), /recorded baseline/);
  assert.equal(readAnalytics(root).records.length, 1);
  assert.doesNotMatch(JSON.stringify(buildTokenAnalytics(readAnalytics(root))), /baseline|measured-epoch/);
});
