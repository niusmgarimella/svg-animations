import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {builderReadPng, builderReadSvg} from '../assets/static-artwork.js';
import {builderAssetId, builderCheckFilename, builderLocalToNative, builderNativeToLocal,
  builderPreviewTransform, builderRegistrationPackage, builderValidateMetadata} from '../scripts/showcase/asset-builder-model.js';
import {registerAsset} from '../scripts/register-asset.mjs';
import {loadAssetRegistry, svgProperties} from '../engine/asset-registry.mjs';
import {compileAnimationStory} from '../engine/core/animation-engine.js';
import {generate} from '../generate.mjs';

const painting = '<svg viewBox="-10 0 24 12"><defs><linearGradient id="g"><stop offset="0" stop-color="#369"/></linearGradient></defs><path d="M 0 0 L 6 8" style="fill: url(#g); stroke: #112233" /><text>R&amp;D</text></svg>';
const metadata = (id, format = 'svg', width = 24, height = 12) => ({
  id, format, name: 'Coastal Trail', description: 'A trail sign.', category: 'environment',
  width, height, renderWidth: 48, renderHeight: 36, orientation: 'right',
  anchor: {x: width / 2, y: height / 2}
});
const named = {grip: {x: 12, y: 9, angle: .25}};
const originalPng = fs.readFileSync('assets/blue-car.png');

test('static SVG import normalizes dimensions and rejects active or malformed XML', () => {
  const {markup, width, height, viewBox} = builderReadSvg(painting);
  assert.deepEqual([width, height, viewBox], [24, 12, [-10, 0, 24, 12]]);
  assert.match(markup, /width="24" height="12"/);
  assert.match(markup, /R&amp;D/);
  assert.equal(builderReadSvg(markup).markup, markup);
  assert.equal(builderReadSvg('<svg><circle cx="4" cy="4" r="2"/></svg>').markup, undefined);
  assert.equal(builderReadSvg('<svg/>', {width: 20, height: 10}).width, 20);
  assert.equal(builderReadSvg('<svg height="1in" viewBox="0 0 2 1"/>').width, 192);
  assert.throws(() => builderReadSvg('<svg viewBox="0 0 0 12"/>'), /viewBox/);
  assert.throws(() => builderReadSvg('<svg width="9000" height="2"/>'), /dimensions/);
  for (const content of [
    '<svg><script/></svg>', '<svg><foreignObject/></svg>', '<svg><animate/></svg>',
    '<svg><style/></svg>', '<svg onload="run()"/>', '<svg><image href="https://example.com/a.png"/></svg>',
    '<svg><use href="https://example.com/#shape"/></svg>', '<svg><use href="&#x64;ata:image/svg+xml,x"/></svg>',
    '<svg><path fill="url(https://example.com/a)"/></svg>', '<svg><path style="fill: url(https://example.com/a)"/></svg>',
    '<svg><path style="fill: u\\72l(https://example.com/a)"/></svg>',
    '<!DOCTYPE svg><svg/>', '<?render external?><svg/>', '<svg xmlns="https://example.com"/>',
    '<svg><g></svg>', '<svg/><svg/>', '<svg height="2" height="3"/>', '<svg>&unknown;</svg>'
  ]) assert.throws(() => builderReadSvg(content), undefined, content);
});

test('PNG inspection verifies format, dimensions and checksums', () => {
  const details = builderReadPng(originalPng);
  assert.deepEqual([details.width, details.height], [352, 512]);
  assert.throws(() => builderReadPng(Uint8Array.of(1, 2, 3)), /PNG/);
  assert.throws(() => builderReadPng(originalPng.subarray(0, -1)), /PNG/);
  const damaged = Buffer.from(originalPng);
  damaged[25] ^= 1;
  assert.throws(() => builderReadPng(damaged), /checksum/);
});

test('IDs, metadata, configuration and anchor coordinate conversions', () => {
  const stock = loadAssetRegistry();
  assert.equal(builderCheckFilename('ferry.PNG'), 'png');
  for (const name of ['../test.svg', 'bad\\test.png', 'bad.exe', 'CON.svg', '.hidden.svg']) {
    assert.throws(() => builderCheckFilename(name), /filename/);
  }
  assert.equal(builderAssetId('Café 42.SVG', new Set(['cafe-42'])), 'cafe-42-2');
  assert.equal(builderAssetId('44.png', new Set()), 'asset-44');
  assert.throws(() => builderValidateMetadata({...metadata('car-blue'), interactionAnchors: {}}, stock), /already registered/);
  for (const patch of [
    {id: '../asset'}, {id: ['asset']}, {format: 'gif'}, {name: ''}, {width: 0}, {renderWidth: -1}, {orientation: 'diagonal'},
    {anchor: {x: -1, y: 0}}, {interactionAnchors: {grip: [1000, 0]}}, {interactionAnchors: {grip: [NaN, 0]}}
  ]) assert.throws(() => builderValidateMetadata({...metadata('trail'), interactionAnchors: {}, ...patch}));
  const data = metadata('trail');
  const point = {x: 12, y: 9};
  assert.deepEqual(builderNativeToLocal(data, point), [0, 9]);
  assert.deepEqual(builderLocalToNative(data, [0, 9]), point);
  const mapping = builderPreviewTransform(data, {width: 700, height: 430}, .7, 1.8);
  const roundTrip = mapping.toNative(mapping.toPreview(point));
  assert.ok(Math.abs(roundTrip.x - point.x) < 1e-10 && Math.abs(roundTrip.y - point.y) < 1e-10);
  assert.deepEqual(mapping.toPreview(data.anchor), {x: mapping.placement.x, y: mapping.placement.y});

  const source = stock.get('tree-large');
  assert.throws(() => svgProperties(source, {color: 'red'}), /Invalid SVG property/);
  assert.throws(() => svgProperties(source, {size: 10}), /Invalid SVG property/);
  assert.throws(() => svgProperties(source, {madeUp: true}), /Invalid SVG property/);
  const variant = builderRegistrationPackage({
    metadata: metadata('teal-tree', 'svg', source.width, source.height), named: {},
    source, config: {color: '#339977'}
  }, stock);
  assert.match(variant.artwork.data, /#339977/);
  assert.notEqual(source.defaults.color, '#339977');
  const imported = builderRegistrationPackage({metadata: data, named, source: {svg: painting}}, stock);
  assert.deepEqual(imported.asset.interactionAnchors.grip, [0, 9, .25]);
  assert.equal(imported.artwork.encoding, 'svg');
  assert.equal(imported.version, 1);
});

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-builder-test-'));
  t.after(() => fs.rmSync(root, {force: true, recursive: true}));
  const assets = path.join(root, 'assets');
  fs.mkdirSync(path.join(assets, 'vehicles'), {recursive: true});
  for (const file of ['manifest.json', 'vehicles/manifest.json', 'blue-car.png']) {
    fs.copyFileSync(path.join('assets', file), path.join(assets, file));
  }
  const packageFile = path.join(root, 'asset.json');
  const readManifest = () => JSON.parse(fs.readFileSync(path.join(assets, 'manifest.json'), 'utf8'));
  const writePackage = object => fs.writeFileSync(packageFile, JSON.stringify(object));
  return {root, assets, packageFile, readManifest, writePackage};
}

test('installer preserves the manifest and the exporter embeds custom scene and actor artwork', async t => {
  const {root, assets, packageFile, readManifest, writePackage} = setup(t);
  const original = readManifest();
  const svg = builderRegistrationPackage({
    metadata: metadata('trail-sign'), named, source: {svg: painting}
  }, new Set());
  writePackage(svg);
  const registered = registerAsset(packageFile, {assetDirectory: assets});
  assert.equal(registered.id, 'trail-sign');
  assert.match(registered.file, /custom\/svg\/trail-sign\.svg$/);
  assert.match(fs.readFileSync(registered.file, 'utf8'), /viewBox="-10 0 24 12"/);
  assert.throws(() => registerAsset(packageFile, {assetDirectory: assets}), /already registered/);

  const png = builderRegistrationPackage({
    metadata: metadata('trail-png', 'png', 352, 512), named: {}, source: {bytes: originalPng}
  }, new Set());
  writePackage(png);
  const pngFile = registerAsset(packageFile, {assetDirectory: assets}).file;
  assert.deepEqual(fs.readFileSync(pngFile), originalPng);
  writePackage({...png, asset: {...png.asset, id: 'blue-car-variant'}, artwork: {encoding: 'registered', id: 'blue-car'}});
  const cloneFile = registerAsset(packageFile, {assetDirectory: assets}).file;
  assert.deepEqual(fs.readFileSync(cloneFile), originalPng);
  const revised = readManifest();
  for (const key of ['trail-png', 'blue-car-variant']) delete revised.png[key];
  delete revised.svg['trail-sign'];
  assert.deepEqual(revised, original);

  const registry = loadAssetRegistry(assets);
  assert.deepEqual(registry.get('trail-sign').interactionAnchors.grip, [0, 9, .25]);
  assert.equal(registry.get('trail-sign').format, 'svg');
  assert.ok(registry.get('tree-large').implementation);
  const story = {template: 'scene-engine', title: 'Trail art', resolution: {width: 500, height: 300},
    assets: {sign: 'trail-sign'}, actors: [{id: 'prop', asset: 'trail-png'}],
    scenes: [{id: 'shot', start: 0, end: 2, background: {type: 'solid', color: '#FFFFFF'},
      layers: [{zIndex: 0, elements: [{asset: 'sign', x: 250, y: 150}, {actor: 'prop', x: 20, y: 15}]}]}]};
  assert.doesNotThrow(() => compileAnimationStory(story, {registry}));
  const input = path.join(root, 'story.json');
  fs.writeFileSync(input, JSON.stringify(story));
  const html = fs.readFileSync(generate(input, path.join(root, 'story.html'), {assetDirectory: assets}), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(script);
  const embedded = JSON.parse(script.match(/const ANIMATION_ARTWORK=(.*);\n/)[1]);
  assert.match(embedded.images['trail-sign'].src, /^data:image\/svg\+xml/);
  assert.match(embedded.images['trail-png'].src, /^data:image\/png;base64,/);
  assert.doesNotMatch(script, /custom\/(?:svg|png)\//);
  fs.unlinkSync(registered.file);
  fs.unlinkSync(pngFile);
  const decodes = [], drawings = [];
  const context = vm.createContext({
    artwork: embedded, Image: class { async decode() { decodes.push(this.src); } },
    canvas: {save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, globalAlpha: 1,
      drawImage(image, ...bounds) { drawings.push([image.src, ...bounds]); }}
  });
  for (const item of ['assets/svg/components.js', 'engine/asset-renderer.js', 'engine/asset-loader.js']) {
    vm.runInContext(fs.readFileSync(item, 'utf8').replace(/^export /gm, ''), context);
  }
  await vm.runInContext(`(async () => {
    const cache = createAssetCache(artwork.images);
    const result = await loadEmbeddedArtwork(artwork, {cache});
    for (const key of Object.keys(artwork.slots)) result.drawAsset(canvas, key, {x: 0, y: 0});
    await loadEmbeddedArtwork(artwork, {cache});
  })()`, context);
  assert.equal(decodes.length, 2);
  assert.deepEqual(drawings.find(([src]) => src.startsWith('data:image/svg'))?.slice(1), [-24, -18, 48, 36]);
});

test('installer rejects unsafe artwork, invalid metadata and conflicting paths without committing', t => {
  const {assets, packageFile, readManifest, writePackage} = setup(t);
  const manifest = readManifest();
  const svg = builderRegistrationPackage({metadata: metadata('trail-sign'), named, source: {svg: painting}}, new Set());
  for (const [data, expected] of [
    [{...svg, asset: {...svg.asset, id: '../trail-sign'}}, /Asset ID/],
    [{...svg, artwork: {...svg.artwork, file: '../../trail-sign.svg'}}, /artwork fields/],
    [{...svg, artwork: {encoding: 'svg', data: '<svg width="24" height="12"><script/></svg>'}}, /Unsupported SVG/],
    [{...svg, artwork: {encoding: 'registered', id: '../../trail-sign.svg'}}, /source artwork/],
    [{...svg, asset: {...svg.asset, width: 25}}, /dimensions/]
  ]) {
    writePackage(data);
    assert.throws(() => registerAsset(packageFile, {assetDirectory: assets}), expected);
    assert.deepEqual(readManifest(), manifest);
  }
  writePackage(svg);
  const folder = path.join(assets, 'custom', 'svg');
  const file = path.join(folder, 'trail-sign.svg');
  fs.mkdirSync(folder, {recursive: true});
  fs.writeFileSync(file, 'previous file');
  assert.throws(() => registerAsset(packageFile, {assetDirectory: assets}), /already exists/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'previous file');
  fs.unlinkSync(file);
  const rename = fs.renameSync;
  fs.renameSync = () => { throw Error('simulated rename failure'); };
  try {
    assert.throws(() => registerAsset(packageFile, {assetDirectory: assets}), /simulated rename failure/);
  } finally {
    fs.renameSync = rename;
  }
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(readManifest(), manifest);
  assert.equal(fs.readdirSync(assets).some(name => name.startsWith('.asset-registration')), false);
});

test('local Node command accepts a registration package in an isolated project', t => {
  const {root, packageFile, readManifest, writePackage} = setup(t);
  for (const file of ['assets/svg', 'assets/static-artwork.js', 'engine/asset-registry.mjs',
    'scripts/register-asset.mjs', 'scripts/showcase/asset-builder-model.js']) {
    const output = path.join(root, file);
    fs.mkdirSync(path.dirname(output), {recursive: true});
    fs.cpSync(file, output, {recursive: true});
  }
  fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  writePackage(builderRegistrationPackage({metadata: metadata('cli-import'), named, source: {svg: painting}}, new Set()));
  const outcome = spawnSync(process.execPath, ['scripts/register-asset.mjs', 'asset.json'], {cwd: root, encoding: 'utf8'});
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.match(outcome.stdout, /Registered cli-import/);
  assert.equal(readManifest().svg['cli-import'].file, 'custom/svg/cli-import.svg');
});
