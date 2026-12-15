import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compileAnimationStory } from './engine/core/animation-engine.js';
import { loadAssetRegistry } from './engine/asset-registry.mjs';
import { generate, validate } from './generate.mjs';
import { analyzeContext, documentationFiles, markdownHeadings, scenarios } from './scripts/analyze-context.mjs';
import { showcaseInventory } from './scripts/generate-project-showcase.mjs';

const root = new URL('./', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const dashboard = read('scripts/showcase/dashboard.js');
const routeEntries = dashboard.slice(dashboard.indexOf('  const sections = ['), dashboard.indexOf('  const nav ='));
const dashboardRoutes = new Set(Array.from(routeEntries.matchAll(/\['([a-z-]+)', '[^']+',/g), match => match[1]));

function checkLink(source, href) {
  const url = new URL(href, new URL(source, root));
  if (url.protocol !== 'file:') return;
  const fragment = decodeURIComponent(url.hash.slice(1));
  url.hash = '';
  assert.ok(existsSync(url), source + ' links to missing ' + href);
  if (!fragment) return;

  if (url.pathname.endsWith('.md')) {
    const headings = markdownHeadings(readFileSync(url, 'utf8'));
    assert.ok(headings.some(({ id }) => id === fragment), source + ' links to missing heading ' + href);
  } else if (url.href === new URL('index.html', root).href) {
    assert.ok(dashboardRoutes.has(fragment), source + ' links to missing showcase route ' + href);
  }
}

test('local reference links, headings and showcase documentation routes resolve', () => {
  for (const file of [...documentationFiles(), 'reports/CONTEXT-OPTIMIZATION-REPORT.md']) {
    const text = read(file).replace(/^```[^\n]*\n[\s\S]*?^``` *$/gm, '');
    for (const match of text.matchAll(/\]\(([^()\s]+)\)/g)) checkLink(file, match[1]);
  }
  const { data } = showcaseInventory();
  for (const file of documentationFiles()) assert.ok(data.docs.some(doc => doc.path === file), file);
  for (const engine of data.engines) {
    assert.ok(engine.reference, engine.id);
    checkLink('index.html', engine.reference);
  }
});

test('complete JSON examples and benchmark stories use the production compiler', t => {
  const temp = mkdtempSync(join(tmpdir(), 'svg-context-examples-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  let inline = 0;
  for (const file of documentationFiles()) {
    for (const [, block] of read(file).matchAll(/^```json\n([\s\S]*?)^``` *$/gm)) {
      const example = JSON.parse(block);
      if (example.template !== 'scene-engine') continue;
      assert.doesNotThrow(() => validate(example), file);
      inline++;
    }
  }
  assert.ok(inline >= 2);
  const registry = loadAssetRegistry();
  const providers = [['walk'], ['run', 'sprint', 'walk'], ['jump', 'run', 'sprint', 'walk']];
  for (const [index, { story, duration }] of scenarios.entries()) {
    const config = JSON.parse(read(story));
    validate(config, registry);
    const compiled = compileAnimationStory(config, { registry });
    assert.equal(compiled.scene.duration, duration, story);
    const motion = compiled.timeline ?? compiled.motion;
    const independent = motion.getMotionProviders().filter(provider => provider.resolvedProvider === 'independent');
    assert.deepEqual([...new Set(independent.map(provider => provider.type))].sort(), providers[index]);
    if (!story.startsWith('docs/')) continue;
    const output = join(temp, 'example-' + index + '.html');
    generate(new URL(story, root), output);
    assert.match(readFileSync(output, 'utf8'), /<canvas/);
  }
});

test('context benchmark selections resolve and avoid loading the full engine index', () => {
  const report = analyzeContext();
  assert.ok(report.mandatory.after.characters < report.mandatory.before.characters);
  for (const scenario of report.scenarios) {
    assert.ok(scenario.after.total.characters < scenario.before.total.characters);
    assert.ok(!Object.hasOwn(scenario.after.selection, 'ENGINE-CONTEXT.md'));
    assert.deepEqual(scenario.sourceFilesToRead, []);
  }
});
