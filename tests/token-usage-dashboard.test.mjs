import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { generateProjectShowcase } from '../scripts/generate-project-showcase.mjs';
import { buildTokenAnalytics, normalizeUsage } from '../scripts/analytics/token-usage-model.mjs';
import { initializeAnalytics, startOperation, finishOperation, recordUsage } from '../scripts/analytics/story-session-manager.mjs';
import { manualUsage } from '../scripts/analytics/codex-usage-adapter.mjs';
import { renderTokenDashboard, selectTokenStories } from '../scripts/showcase/token-dashboard.js';

const dates = ['2026-01-02T00:00:00.000Z', '2026-02-02T00:00:00.000Z', '2026-03-02T00:00:00.000Z'];
const paths = ['stories/one.json', 'stories/two.json', 'stories/three.json'];
const state = {
  activatedAt: dates[0],
  stories: dates.map((date, i) => ({ id: 'story-' + i, title: ['Formula', 'Runner', 'Pending tale'][i],
    createdAt: date, generatedAt: date, duration: [10, 20, 17][i], creationDuration: 10, path: paths[i], exportPath: null })),
  operations: dates.map((date, i) => ({
    id: 'operation-' + i, storyId: 'story-' + i, type: i === 1 ? 'revision' : 'creation', outcome: 'succeeded',
    startedAt: date, closedAt: i < 2 ? date : null, sessionId: 'session-' + i,
  })),
  records: [
    { input_tokens: 100, output_tokens: 10, cached_input_tokens: 50 },
    { input_tokens: 500, output_tokens: 30, cached_input_tokens: 400 },
  ].map((usage, i) => ({ recordId: 'record-' + i, storyId: 'story-' + i, operationId: 'operation-' + i,
    operationType: i === 1 ? 'revision' : 'creation', recordedAt: dates[i], sessionId: 'session-' + i,
    model: 'model-' + i, usage: normalizeUsage(usage), completeness: 'final', attributionStatus: 'confirmed', source: 'manual-json' })),
};
const analytics = buildTokenAnalytics(state);

test('story filters and sort metrics compose and missing values sort last', () => {
  const list = filters => selectTokenStories(analytics.stories, filters).map(story => story.title);
  assert.deepEqual(list({ sort: 'total' }), ['Runner', 'Formula', 'Pending tale']);
  assert.deepEqual(list({ sort: 'cache' }), ['Runner', 'Formula', 'Pending tale']);
  assert.deepEqual(list({ sort: 'duration' }), ['Runner', 'Pending tale', 'Formula']);
  assert.deepEqual(list({ sort: 'date' }), ['Pending tale', 'Runner', 'Formula']);
  assert.deepEqual(list({ from: '2026-01-10', to: '2026-02-28', model: 'model-1', type: 'revision' }), ['Runner']);
  assert.deepEqual(list({ search: 'three.JSON', status: 'Pending' }), ['Pending tale']);
  assert.deepEqual(list({ model: 'model-0', type: 'revision' }), []);
});

function mockDashboard(data) {
  function el(tag, props, ...nodes) {
    return {
      ...props, tag, nodes: nodes.flat(Infinity).filter(node => node != null), listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; },
      replaceChildren(...children) { this.nodes = children; },
    };
  }
  const view = {};
  const ui = {
    el, title: (...text) => el('header', {}, text),
    card: (...nodes) => el('article', {}, nodes), actions: (...nodes) => el('nav', {}, nodes),
    field: (label, node) => el('label', { label }, label, node), select: values => el('select', { value: values[0][0] }),
    input: (type, value) => el('input', { type, value }), button: (title, click) => el('button', { click }, title),
    link: (title, href) => el('a', { href }, title), modal: (title, content, tools) => { Object.assign(view, { title, content, tools }); },
  };
  const tree = el('main', {}, renderTokenDashboard(ui, data));
  const all = (node, predicate) => typeof node === 'object' && node !== null
    ? [...(predicate(node) ? [node] : []), ...node.nodes.flatMap(child => all(child, predicate))] : [];
  const text = node => typeof node !== 'object' ? String(node) : [node.textContent ?? '', ...node.nodes.map(text)].join(' ');
  return { tree, all, text, view };
}

test('empty and populated dashboard render, filter and open sanitized story details', () => {
  const empty = mockDashboard(buildTokenAnalytics({ activatedAt: dates[0], stories: [], operations: [], records: [] }));
  assert.match(empty.text(empty.tree), /No newly generated stories/);
  assert.match(empty.text(empty.tree), /Unknown/);
  const { tree, all, text, view } = mockDashboard(analytics);
  assert.match(text(tree), /Pending tale/);
  assert.equal(all(tree, node => node.tag === 'meter').length, 16);
  const sort = all(tree, node => node.label === 'Sort by')[0].nodes[1];
  sort.value = 'date';
  sort.listeners.input();
  assert.match(text(all(tree, node => node.tag === 'tbody')[0].nodes[0]), /Pending tale/);
  const search = all(tree, node => node.label === 'Story')[0].nodes[1];
  search.value = 'Runner';
  search.listeners.input();
  assert.equal(all(tree, node => node.tag === 'tbody')[0].nodes.length, 1);
  all(tree, node => node.tag === 'button' && text(node).includes('Runner'))[0].click();
  assert.equal(view.title, 'Runner');
  assert.match(text(view.content), /Usage history.*manual-json/);
  assert.equal(view.tools[0].href, 'stories/two.json');
});

test('showcase snapshots only normalized analytics and embeds an offline route with existing navigation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'token-dashboard-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'stories'));
  await writeFile(join(root, 'stories/historical-sensitive-marker.json'), '{}');
  await initializeAnalytics(root);
  const op = await startOperation(root, { type: 'creation', path: 'stories/new.json', session: 'raw-session-marker' });
  await writeFile(join(root, 'stories/new.json'), JSON.stringify({
    title: 'Measured dashboard fixture', template: 'scene-engine', resolution: { width: 320, height: 180 },
    scenes: [{ id: 'start', start: 0, end: 5, background: { type: 'solid', color: '#112233' }, layers: [] }],
  }));
  await recordUsage(root, [manualUsage({ total_tokens: 1000 }, { scope: 'operation', reference: 'raw-reference-marker' })], op.id);
  await finishOperation(root, { operationId: op.id, final: true });
  const path = generateProjectShowcase(join(root, 'index.html'), { analyticsRoot: root });
  const html = await readFile(path, 'utf8');
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const embedded = JSON.parse(script.match(/const SHOWCASE = (.*);\n/)[1]);
  assert.doesNotThrow(() => new vm.Script(script));
  assert.doesNotMatch(html, /raw-session-marker|raw-reference-marker|historical-sensitive-marker|historicalStories|<script[^>]+src=|\bfetch\(/);
  assert.match(html, /'token-analytics', 'Token Analytics'/);
  assert.match(html, /'studio', 'Animation Studio'/);
  assert.match(html, /'json-playground', 'JSON Playground'/);
  assert.match(html, /minmax\(min\(100%,145px\),1fr\)/);
  assert.equal(embedded.tokenAnalytics.summary.total_tokens, 1000);
  assert.equal(embedded.tokenAnalytics.stories[0].tokensPerSecond, 200);
});
