export const tokenFields = [
  'input_tokens', 'cached_input_tokens', 'cache_write_input_tokens',
  'output_tokens', 'reasoning_output_tokens', 'total_tokens',
];

export function normalizeUsage(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw Error('Usage must be a JSON object.');
  const usage = Object.fromEntries(tokenFields.map(field => {
    const value = source[field] ?? null;
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) {
      throw Error(`Expected a nonnegative safe integer or null for ${field}.`);
    }
    return [field, value];
  }));
  if (Object.values(usage).every(value => value === null)) throw Error('Usage has no reported token counts.');
  const { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning } = usage;
  if (cached !== null && input !== null && cached > input) throw Error('Cached input exceeds input.');
  if (reasoning !== null && output !== null && reasoning > output) throw Error('Reasoning output exceeds output.');
  if (input !== null && output !== null) {
    const total = input + output;
    if (!Number.isSafeInteger(total) || (usage.total_tokens !== null && usage.total_tokens !== total)) {
      throw Error('Reported total is inconsistent with inclusive input plus output.');
    }
    usage.total_tokens = total;
  } else if (usage.total_tokens !== null && (input ?? output ?? 0) > usage.total_tokens) {
    throw Error('A reported component exceeds total usage.');
  }
  return usage;
}

export function cumulativeIncrement(previous, current) {
  const start = normalizeUsage(previous);
  const end = normalizeUsage(current);
  const delta = {};
  for (const field of tokenFields) {
    if (start[field] === null || end[field] === null) delta[field] = null;
    else {
      const value = end[field] - start[field];
      if (value < 0) throw Error('Counter decreased. Review the boundary or use a new counter reference after a reset.');
      delta[field] = value;
    }
  }
  if (start.total_tokens === null || end.total_tokens === null || start.total_tokens === end.total_tokens) {
    throw Error('Cumulative usage requires known, advancing total counters at both boundaries.');
  }
  return { usage: normalizeUsage(delta), from: start.total_tokens, to: end.total_tokens };
}

export function tokenBreakdown(records) {
  const result = {};
  const coverage = {};
  for (const field of [...tokenFields, 'uncached_input_tokens']) {
    const counts = records.map(({ usage }) => {
      if (field !== 'uncached_input_tokens') return usage[field];
      return usage.input_tokens === null || usage.cached_input_tokens === null
        ? null : usage.input_tokens - usage.cached_input_tokens;
    }).filter(value => value !== null);
    result[field] = counts.length ? counts.reduce((total, value) => total + value, 0) : null;
    coverage[field] = counts.length;
  }
  const completeCache = records.length && coverage.cached_input_tokens === records.length && coverage.input_tokens === records.length;
  const cacheRate = completeCache && result.input_tokens > 0 ? result.cached_input_tokens / result.input_tokens * 100 : null;
  return { ...result, coverage, cacheRate, recordCount: records.length };
}

export function buildTokenAnalytics(state) {
  const billable = state.records.filter(record => record.attributionStatus === 'confirmed');
  const storyIds = new Set(state.stories.filter(story => story.generatedAt).map(story => story.id));
  const counted = billable.filter(record => storyIds.has(record.storyId) && ['creation', 'revision'].includes(record.operationType));
  const time = record => record.recordedAt.slice(0, 10);
  function periods(label) {
    const groups = new Map();
    for (const record of counted) {
      const name = label(record);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(record);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, group]) => ({
      label, value: tokenBreakdown(group).total_tokens,
    }));
  }
  const operations = state.operations.map(({ baseline: _baseline, ...operation }) => {
    const records = state.records.filter(record => record.operationId === operation.id);
    const accepted = records.filter(record => record.attributionStatus === 'confirmed');
    const totals = tokenBreakdown(accepted);
    const review = records.some(record => ['unassigned', 'conflict'].includes(record.attributionStatus));
    const complete = Boolean(operation.closedAt && !review && accepted.length &&
      accepted.every(record => record.completeness === 'final' && record.usage.total_tokens !== null));
    const status = review ? 'Review' : complete ? 'Complete' : accepted.length ? 'Partial' : 'Pending';
    return {
      ...operation, status, totals,
      sessions: [...new Set([operation.sessionId, ...records.map(record => record.sessionId)].filter(Boolean))],
      records: records.map(({ recordId, sessionId, recordedAt, source, model, attributionStatus, completeness, usage, issue }) =>
        ({ recordId, sessionId, recordedAt, source, model, attributionStatus, completeness, usage, issue })),
    };
  });
  const stories = state.stories.filter(story => story.generatedAt).map(story => {
    const related = operations.filter(operation => operation.storyId === story.id);
    const records = counted.filter(record => record.storyId === story.id);
    const totals = tokenBreakdown(records);
    const creation = tokenBreakdown(records.filter(record => record.operationType === 'creation')).total_tokens;
    const revisions = tokenBreakdown(records.filter(record => record.operationType === 'revision')).total_tokens;
    const status = related.some(operation => operation.status === 'Review') ? 'Review'
      : related.every(operation => operation.status === 'Complete') ? 'Complete' : records.length ? 'Partial' : 'Pending';
    return {
      ...story, totals, creation, revisions, status,
      tokensPerSecond: totals.total_tokens !== null && story.duration > 0 ? totals.total_tokens / story.duration : null,
      sessions: [...new Set(related.flatMap(operation => operation.sessions))],
      models: [...new Set(records.map(record => record.model).filter(Boolean))].sort(),
      operations: related,
    };
  });
  const summary = tokenBreakdown(counted);
  const measuredStories = stories.filter(story => story.totals.total_tokens !== null).length;
  return {
    schemaVersion: 1, activatedAt: state.activatedAt, stories,
    summary: {
      ...summary, trackedStories: stories.length, measuredStories,
      average: measuredStories && measuredStories === stories.length ? summary.total_tokens / measuredStories : null,
      pending: operations.filter(operation => operation.status !== 'Complete').length,
      unassigned: state.records.filter(record => ['unassigned', 'conflict'].includes(record.attributionStatus)).length,
      complete: stories.length > 0 && stories.every(story => story.status === 'Complete'),
    },
    otherOperations: operations.filter(operation => !storyIds.has(operation.storyId)),
    unassigned: state.records.filter(record => ['unassigned', 'conflict'].includes(record.attributionStatus)).map(record => ({
      recordId: record.recordId, operationId: record.operationId, source: record.source,
      recordedAt: record.recordedAt, attributionStatus: record.attributionStatus, issue: record.issue,
      sessionId: record.sessionId, model: record.model, completeness: record.completeness, usage: record.usage,
    })),
    periods: { daily: periods(time), monthly: periods(record => time(record).slice(0, 7)),
      models: periods(record => record.model ?? 'Unknown model') },
  };
}
