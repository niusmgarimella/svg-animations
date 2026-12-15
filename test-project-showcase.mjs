import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {loadAssetRegistry} from './engine/asset-registry.mjs';
import {motionTypes} from './engine/core/motion-engine.js';
import {interactionTypes} from './engine/interactions/interaction-registry.js';
import {characterPresets} from './engine/characters/character-presets.js';
import {characterAppearancePresets} from './engine/characters/character-appearance-presets.js';
import {generateProjectShowcase, showcaseInventory} from './scripts/generate-project-showcase.mjs';

export function testProjectShowcase(work) {
  const {data} = showcaseInventory();
  const assets = loadAssetRegistry();
  const list = (dir, extension) => fs.readdirSync(dir)
    .filter(file => file.endsWith(extension) && fs.statSync(path.join(dir, file)).isFile());
  assert.deepEqual(data.stats, {
    'Core engines': list('engine/core', '.js').length,
    'Shared modules': list('engine/shared', '.js').length,
    'Character styles': list('engine/characters/renderers', '.js').length + 1,
    'Character presets': characterPresets.length + characterAppearancePresets.length,
    'Motion actions': motionTypes.length,
    'Vehicle assets': Object.keys(JSON.parse(fs.readFileSync('assets/vehicles/manifest.json'))).length,
    'SVG assets': [...assets.values()].filter(asset => asset.format === 'svg').length,
    'Story JSON files': list('stories', '.json').length,
    'Animation exports': list('exports', '.html').length
  });
  assert.deepEqual(data.motions.map(({id}) => id), motionTypes);
  assert.deepEqual(data.interactionTypes, interactionTypes);
  assert.ok(data.stories.some(story => story.id === 'interaction-engine-demo' && story.export));
  assert.deepEqual(Object.keys(data.assets), [...assets.keys()]);
  for (const asset of Object.values(data.assets)) {
    if (asset.format === 'png') assert.ok(fs.existsSync(asset.src), asset.id);
    if (asset.format === 'svg') assert.ok(asset.template || fs.existsSync(asset.src), asset.id);
  }
  for (const engine of data.engines) {
    assert.ok(fs.existsSync(engine.source));
    if (engine.demo) assert.ok(data.stories.find(story => story.id === engine.demo)?.export);
  }
  for (const doc of data.docs) assert.ok(fs.existsSync(doc.path));
  let previousExportTime = Infinity;
  for (const entry of data.stories) {
    assert.deepEqual(JSON.parse(fs.readFileSync(entry.source)), entry.story);
    assert.ok(entry.duration > 0 && entry.width > 0 && entry.height > 0);
    if (entry.export) {
      assert.ok(fs.existsSync(entry.export));
      assert.equal(path.basename(entry.export, '.html').toLowerCase(), entry.id);
    }
    const exportTime = entry.export ? fs.statSync(entry.export).mtimeMs : -Infinity;
    assert.ok(exportTime <= previousExportTime, `Story export is out of order: ${entry.id}`);
    previousExportTime = exportTime;
  }
  const generated = fs.readFileSync(generateProjectShowcase(path.join(work, 'index.html')), 'utf8');
  assert.equal(generated, fs.readFileSync('index.html', 'utf8'));
  assert.doesNotMatch(generated, /<script[^>]+src=|<link[^>]+rel=["']stylesheet|\bfetch\(/);
  assert.match(generated, /\['asset-builder', 'Asset Builder'/);
  assert.match(generated, /\['video-export', 'Video Export'/);
  const script = generated.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new vm.Script(script));
  const embedded = JSON.parse(script.match(/\nconst SHOWCASE = (.*);\n/)[1]);
  assert.deepEqual(embedded, JSON.parse(JSON.stringify(data)));
}
