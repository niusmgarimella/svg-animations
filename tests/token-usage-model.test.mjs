import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTokenAnalytics, cumulativeIncrement, normalizeUsage, tokenBreakdown } from '../scripts/analytics/token-usage-model.mjs';

test('normalizes inclusive Codex counts without adding cached, reasoning or cache writes', () => {
  assert.deepEqual(normalizeUsage({
    input_tokens: 200, cached_input_tokens: 150, output_tokens: 20, reasoning_output_tokens: 10, cache_write_input_tokens: 12,
  }), {
    input_tokens: 200, cached_input_tokens: 150, output_tokens: 20, reasoning_output_tokens: 10,
    cache_write_input_tokens: 12, total_tokens: 220,
  });
  assert.deepEqual(normalizeUsage({ total_tokens: 450 }), {
    input_tokens: null, cached_input_tokens: null, output_tokens: null, reasoning_output_tokens: null,
    cache_write_input_tokens: null, total_tokens: 450,
  });
  for (const value of [
    {}, null, [], { input_tokens: -1 }, { output_tokens: 0.5 }, { total_tokens: '1' },
    { input_tokens: 1, cached_input_tokens: 2 }, { output_tokens: 1, reasoning_output_tokens: 2 },
    { input_tokens: 1, output_tokens: 2, total_tokens: 2 }, { input_tokens: 10, total_tokens: 1 },
    { total_tokens: Number.MAX_SAFE_INTEGER + 1 },
  ]) assert.throws(() => normalizeUsage(value));
});

test('uses explicit cumulative boundaries, leaves unavailable deltas unknown and rejects resets', () => {
  const start = { input_tokens: 200, output_tokens: 20, cached_input_tokens: 140 };
  const end = { input_tokens: 350, output_tokens: 40, cached_input_tokens: 240, reasoning_output_tokens: 4 };
  assert.deepEqual(cumulativeIncrement(start, end), {
    from: 220, to: 390,
    usage: normalizeUsage({ input_tokens: 150, cached_input_tokens: 100, output_tokens: 20 }),
  });
  assert.throws(() => cumulativeIncrement(end, start), /decreased/);
  assert.throws(() => cumulativeIncrement(start, start), /advancing/);
  assert.throws(() => cumulativeIncrement({ input_tokens: 1 }, { input_tokens: 5 }), /known/);
});

test('computes a weighted cache rate with complete pairs and handles unknown and zero input', () => {
  const row = usage => ({ usage: normalizeUsage(usage) });
  const totals = tokenBreakdown([
    row({ input_tokens: 100, cached_input_tokens: 50, output_tokens: 10 }),
    row({ input_tokens: 900, cached_input_tokens: 900, output_tokens: 35 }),
  ]);
  assert.equal(totals.cacheRate, 95);
  assert.equal(totals.uncached_input_tokens, 50);
  assert.equal(totals.total_tokens, 1045);
  assert.equal(tokenBreakdown([row({ input_tokens: 0, cached_input_tokens: 0 })]).cacheRate, null);
  assert.equal(tokenBreakdown([]).total_tokens, null);
  const partial = tokenBreakdown([row({ input_tokens: 10, cached_input_tokens: 5 }), row({ total_tokens: 200 })]);
  assert.equal(partial.cacheRate, null);
  assert.equal(partial.coverage.total_tokens, 1);
});

test('does not represent historical, planned or failed attempts as zero-token generated stories', () => {
  const analytics = buildTokenAnalytics({
    activatedAt: '2026-12-15T00:00:00.000Z', historicalStories: ['stories/previous.json'],
    stories: [{ id: 'draft', generatedAt: null }],
    operations: [{ id: 'op', storyId: 'draft', outcome: 'failed' }],
    records: [{ operationId: 'op', storyId: 'draft', operationType: 'creation',
      attributionStatus: 'confirmed', usage: normalizeUsage({ total_tokens: 50 }) }],
  });
  assert.equal(analytics.stories.length, 0);
  assert.equal(analytics.otherOperations[0].totals.total_tokens, 50);
  assert.equal(analytics.summary.total_tokens, null);
  assert.equal(analytics.summary.average, null);
  assert.equal(analytics.summary.pending, 1);
});
