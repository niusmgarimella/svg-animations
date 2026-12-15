export function selectTokenStories(stories, filters = {}) {
  const search = (filters.search ?? '').trim().toLowerCase();
  const date = story => story.generatedAt.slice(0, 10);
  const get = {
    total: story => story.totals.total_tokens, date: story => story.generatedAt,
    cache: story => story.totals.cacheRate, duration: story => story.duration,
  }[filters.sort] ?? (story => story.totals.total_tokens);
  return stories.filter(story =>
    (!search || `${story.title} ${story.path}`.toLowerCase().includes(search))
    && (!filters.from || date(story) >= filters.from)
    && (!filters.to || date(story) <= filters.to)
    && (!filters.model || story.models.includes(filters.model))
    && (!filters.type || story.operations.some(operation => operation.type === filters.type))
    && (!filters.status || story.status === filters.status)
  ).sort((a, b) => {
    const left = get(a);
    const right = get(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return (typeof left === 'string' ? right.localeCompare(left) : right - left) || a.path.localeCompare(b.path);
  });
}

export function renderTokenDashboard(ui, analytics) {
  const { el, title, card, actions, field, input, select, button, link, modal } = ui;
  const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
  const display = value => value == null ? 'Unknown' : number.format(value);
  const percent = value => value == null ? 'Unknown' : display(value) + '%';
  const day = date => date?.slice(0, 10) ?? 'Unknown';
  const scope = analytics.summary;
  const measured = (totals, field) => totals[field] == null ? 'Unknown'
    : display(totals[field]) + (totals.coverage[field] < totals.recordCount ? ' recorded' : '');
  const metric = (label, value) => card(el('span', { className: 'meta' }, label), el('strong', {}, value));
  const summaries = el('div', { className: 'grid token-summary' },
    metric('Tracked stories', display(scope.trackedStories)),
    metric('Total recorded tokens', measured(scope, 'total_tokens')),
    metric('Average tokens per story', display(scope.average)),
    metric('Input tokens', measured(scope, 'input_tokens')),
    metric('Cached input', measured(scope, 'cached_input_tokens')),
    metric('Uncached input', measured(scope, 'uncached_input_tokens')),
    metric('Output tokens', measured(scope, 'output_tokens')),
    metric('Cache hit rate', percent(scope.cacheRate)),
    metric('Pending collections', display(scope.pending)),
    metric('Usage records awaiting review', display(scope.unassigned)),
    metric('Cost estimate', 'Unknown'),
  );
  const help = link('Collection and report exports', 'analytics/README.md');
  const records = analytics.stories;
  const empty = () => el('p', { className: 'meta' }, 'No measured values for this chart.');
  const note = scope.complete ? 'Story collections are complete.' : 'Recorded totals can be partial. Unknown values are omitted from calculation.';
  const when = analytics.activatedAt
    ? 'Tracking active since ' + day(analytics.activatedAt) + '. ' + note
    : 'Initialize local analytics to begin tracking.';
  const filters = {
    search: input('search', '', { placeholder: 'Title or story path' }),
    from: input('date', ''), to: input('date', ''),
    model: select([['', 'All models'], ...[...new Set(records.flatMap(story => story.models))].sort().map(model => [model, model])]),
    type: select([['', 'All operations'], ['creation', 'Creation'], ['revision', 'Revision']]),
    status: select([['', 'All statuses'], ...['Complete', 'Partial', 'Pending', 'Review'].map(status => [status, status])]),
    sort: select([['total', 'Most tokens'], ['date', 'Newest first'], ['cache', 'Highest cache hit'], ['duration', 'Longest animation']]),
  };
  const totalsList = totals => el('dl', { className: 'token-values' }, [
    ['Input', measured(totals, 'input_tokens')], ['Cached', measured(totals, 'cached_input_tokens')],
    ['Uncached', measured(totals, 'uncached_input_tokens')], ['Cache writes', measured(totals, 'cache_write_input_tokens')],
    ['Output', measured(totals, 'output_tokens')], ['Reasoning', measured(totals, 'reasoning_output_tokens')],
    ['Total', measured(totals, 'total_tokens')], ['Cache hit rate', percent(totals.cacheRate)],
  ].flatMap(([key, value]) => [el('dt', {}, key), el('dd', {}, value)]));

  function operationCard(op) {
    return el('details', { className: 'token-operation' },
      el('summary', {}, `${op.type} · ${day(op.startedAt)} · ${op.outcome} · ${op.status}`),
      el('p', { className: 'meta' }, 'Operation ' + op.id),
      el('p', {}, op.sessions.length ? 'Sessions ' + op.sessions.map(id => id.slice(0, 12)).join(', ') : 'Session unknown'),
      totalsList(op.totals),
      op.records.length ? el('ul', {}, op.records.map(record => el('li', {},
        `${day(record.recordedAt)} · ${record.source} · ${record.model ?? 'Unknown model'} · ${record.attributionStatus} · ${record.completeness} · ${display(record.usage.total_tokens)} tokens`,
        record.issue ? ' · ' + record.issue : '')))
        : el('p', { className: 'meta' }, 'Waiting for usage.'));
  }

  function details(story) {
    modal(story.title, el('div', { className: 'stack' },
      el('p', {}, `Created ${day(story.generatedAt)} · Original ${display(story.creationDuration)} s · Current ${display(story.duration)} s · ${story.status}`),
      el('p', {}, `${story.operations.length} operations · ${story.sessions.length} sessions · ${story.models.join(', ') || 'Unknown model'}`),
      totalsList(story.totals),
      el('h3', {}, 'Usage history'), story.operations.map(operationCard)),
    [link('Story JSON', story.path), story.exportPath && link('Standalone animation', story.exportPath)].filter(Boolean));
  }

  function bars(name, values) {
    const known = values.filter(({ value }) => value != null);
    const max = known.reduce((high, row) => Math.max(high, row.value), 0) || 1;
    return card(el('h3', {}, name), known.length ? el('div', { className: 'token-bars' },
      known.map(({ label, value }) => el('div', { className: 'token-bar' }, el('span', {}, label),
        el('meter', { min: 0, max, value, ariaLabel: label }, display(value)), el('span', {}, display(value)))))
      : empty());
  }

  const headers = ['Story', 'Created', 'Duration', 'Models', 'Creation', 'Revisions', 'Total tokens',
    'Cache hit', 'Tokens / sec', 'Sessions', 'Status'];
  const body = el('tbody');
  const table = el('table', { className: 'token-table', ariaLabel: 'Story token usage' },
    el('thead', {}, el('tr', {}, headers.map(header => el('th', { scope: 'col' }, header)))), body);
  const noResults = el('p', { role: 'status' });
  const charts = el('div', { className: 'grid token-charts' });
  const refresh = () => {
    const current = selectTokenStories(records, Object.fromEntries(Object.entries(filters).map(([key, control]) => [key, control.value])));
    body.replaceChildren(...current.map(story => el('tr', {},
      el('th', { scope: 'row' }, button(story.title, () => details(story))),
      [day(story.generatedAt), display(story.duration) + ' s', story.models.join(', ') || 'Unknown',
        display(story.creation), display(story.revisions), measured(story.totals, 'total_tokens'),
        percent(story.totals.cacheRate), display(story.tokensPerSecond), display(story.sessions.length),
        story.status].map(value => el('td', {}, value)))));
    noResults.textContent = current.length ? '' : records.length ? 'No stories match these filters.' : 'No newly generated stories are tracked yet.';
    const sums = field => {
      const values = current.map(story => story.totals[field]).filter(value => value !== null);
      return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
    };
    const stage = field => {
      const values = current.map(story => story[field]).filter(value => value !== null);
      return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
    };
    charts.replaceChildren(
      bars('Recorded tokens by story', current.map(story => ({ label: story.title, value: story.totals.total_tokens }))),
      bars('Cached and uncached input', [{ label: 'Cached', value: sums('cached_input_tokens') }, { label: 'Uncached', value: sums('uncached_input_tokens') }]),
      bars('Input and output', [{ label: 'Input', value: sums('input_tokens') }, { label: 'Output', value: sums('output_tokens') }]),
      bars('Creation and revision', [{ label: 'Creation', value: stage('creation') }, { label: 'Revision', value: stage('revisions') }]),
      bars('Tokens per animation second', current.map(story => ({ label: story.title, value: story.tokensPerSecond }))),
      bars('Daily recorded tokens · all stories', analytics.periods.daily), bars('Monthly recorded tokens · all stories', analytics.periods.monthly),
      bars('Recorded tokens by model · all stories', analytics.periods.models),
    );
  };
  for (const control of Object.values(filters)) control.addEventListener('input', refresh);
  refresh();

  return [
    title('Token Analytics', when),
    actions(help), summaries,
    card(el('h2', {}, 'Story usage'),
      el('div', { className: 'token-filters' },
        ...[['Story', 'search'], ['Created from', 'from'], ['Created through', 'to'], ['Model', 'model'],
          ['Operation', 'type'], ['Collection status', 'status'], ['Sort by', 'sort']].map(([label, key]) => field(label, filters[key]))),
      noResults, el('div', { className: 'token-scroll', tabIndex: 0, ariaLabel: 'Scrollable story usage table' }, table)),
    charts,
    analytics.otherOperations.length || analytics.unassigned.length ? card(el('h2', {}, 'Other operations and review'),
      analytics.otherOperations.map(operationCard),
      analytics.unassigned.filter(record => !record.operationId).map(record => el('p', {},
        `${day(record.recordedAt)} · ${record.source} · ${display(record.usage.total_tokens)} tokens · ${record.issue}`))) : null,
  ];
}
