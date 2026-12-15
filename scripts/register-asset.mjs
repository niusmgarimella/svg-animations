import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';
import {loadAssetRegistry, readAssetFile} from '../engine/asset-registry.mjs';
import {builderArtworkLimit, builderReadPng, builderReadSvg} from '../assets/static-artwork.js';
import {builderValidateMetadata} from './showcase/asset-builder-model.js';

const defaultAssetDirectory = fileURLToPath(new URL('../assets/', import.meta.url));
const maximumPackageBytes = Math.ceil(builderArtworkLimit * 4 / 3) + 64 * 1024;
const pngChannels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};
const pngPasses = [
  [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
  [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]
];

function checkPng(bytes, asset) {
  const {width, height, depth, color, interlace, pixels} = builderReadPng(bytes);
  if (asset.width !== width || asset.height !== height) throw Error('PNG dimensions do not match registration metadata.');
  const passes = (interlace ? pngPasses : [[0, 0, 1, 1]]).flatMap(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx), rows = Math.ceil((height - y) / dy);
    return columns > 0 && rows > 0 ? [{rows, rowBytes: Math.ceil(columns * depth * pngChannels[color] / 8) + 1}] : [];
  });
  const expected = passes.reduce((sum, {rows, rowBytes}) => sum + rows * rowBytes, 0);
  let raster;
  try {
    const compressed = Buffer.concat(pixels);
    const result = inflateSync(compressed, {info: true, maxOutputLength: expected});
    if (result.engine.bytesWritten !== compressed.length) throw Error('Trailing PNG pixel data.');
    raster = result.buffer;
  } catch (error) {
    throw Error('Invalid PNG compressed image data.', {cause: error});
  }
  if (raster.length !== expected) throw Error('Invalid PNG pixel data length.');
  let position = 0;
  for (const {rows, rowBytes} of passes) {
    for (let row = 0; row < rows; row++, position += rowBytes) {
      if (raster[position] > 4) throw Error('Invalid PNG row filter.');
    }
  }
}

function decodePackageArtwork(artwork, asset, registry, directory) {
  if (!artwork || typeof artwork !== 'object' || Array.isArray(artwork)) throw Error('Missing package artwork.');
  const {encoding, data, id} = artwork;
  const expectedKeys = encoding === 'registered' ? ['encoding', 'id'] : ['encoding', 'data'];
  if (Object.keys(artwork).some(key => !expectedKeys.includes(key))) throw Error('Invalid package artwork fields.');
  let bytes;
  if (encoding === 'registered') {
    const source = registry.get(id);
    if (!source?.file || source.format !== asset.format) throw Error('Registered source artwork is unavailable or has a different format.');
    bytes = readAssetFile(directory, source);
  } else if (encoding === 'svg' && asset.format === 'svg' && typeof data === 'string') {
    if (Buffer.byteLength(data, 'utf8') > builderArtworkLimit) throw Error('SVG artwork is too large.');
    bytes = Buffer.from(data, 'utf8');
  } else if (encoding === 'base64' && asset.format === 'png' && typeof data === 'string' &&
      data.length <= maximumPackageBytes && /^[a-z0-9+/]+={0,2}$/i.test(data)) {
    bytes = Buffer.from(data, 'base64');
    if (bytes.toString('base64') !== data) throw Error('Invalid Base64 PNG artwork.');
  } else {
    throw Error('Package artwork encoding does not match the asset type.');
  }
  if (bytes.length > builderArtworkLimit) throw Error('Artwork exceeds 16 MiB.');
  if (asset.format === 'png') {
    checkPng(bytes, asset);
    return bytes;
  }
  const {width, height, markup} = builderReadSvg(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  if (!markup || width !== asset.width || height !== asset.height) throw Error('SVG dimensions do not match registration metadata.');
  return Buffer.from(markup, 'utf8');
}

function ensureDirectory(directory) {
  try {
    fs.mkdirSync(directory);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!fs.lstatSync(directory).isDirectory()) throw Error('Expected a real directory: ' + directory);
}

export function registerAsset(packageFile, {assetDirectory = defaultAssetDirectory} = {}) {
  const packageInfo = fs.statSync(packageFile);
  if (!packageInfo.isFile()) throw Error('Registration package must be a JSON file.');
  if (packageInfo.size > maximumPackageBytes) throw Error('Registration package is too large.');
  const data = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
  if (!data || data.version !== 1 || Object.keys(data).some(key => !['version', 'asset', 'artwork'].includes(key))) {
    throw Error('Expected an Asset Builder registration package (version 1).');
  }
  const directory = fs.realpathSync(assetDirectory);
  const manifestPath = path.join(directory, 'manifest.json');
  const lockPath = path.join(directory, '.asset-registration.lock');
  let lock;
  try {
    lock = fs.openSync(lockPath, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('The asset manifest is locked by another registration.');
    throw error;
  }

  let staging, installed;
  try {
    const current = fs.lstatSync(manifestPath);
    if (!current.isFile()) throw Error('Asset manifest must be a regular file.');
    const registry = loadAssetRegistry(directory);
    const asset = builderValidateMetadata(data.asset, registry);
    const bytes = decodePackageArtwork(data.artwork, asset, registry, directory);
    const relativeFile = 'custom/' + asset.format + '/' + asset.id + '.' + asset.format;
    const destination = path.join(directory, relativeFile);
    ensureDirectory(path.join(directory, 'custom'));
    ensureDirectory(path.dirname(destination));

    const previousManifest = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(previousManifest);
    const {format, ...definition} = asset;
    manifest[format][asset.id] = {...definition, type: format, file: relativeFile, properties: []};

    staging = fs.mkdtempSync(path.join(directory, '.asset-registration-'));
    const artworkPath = path.join(staging, 'artwork');
    const nextManifest = path.join(staging, 'manifest.json');
    fs.writeFileSync(artworkPath, bytes, {flag: 'wx'});
    fs.writeFileSync(nextManifest, JSON.stringify(manifest, null, 2) + '\n', {flag: 'wx', mode: current.mode & 0o777});
    if (fs.readFileSync(manifestPath, 'utf8') !== previousManifest) throw Error('Asset manifest changed during registration. Retry.');
    // A hard link publishes the artwork without replacing an existing file.
    try {
      fs.linkSync(artworkPath, destination);
    } catch (error) {
      if (error.code === 'EEXIST') throw Error('Asset file already exists: ' + relativeFile);
      throw error;
    }
    installed = destination;
    fs.renameSync(nextManifest, manifestPath);
    installed = undefined;
    return {id: asset.id, file: destination};
  } finally {
    try {
      if (installed) fs.unlinkSync(installed);
      if (staging) fs.rmSync(staging, {recursive: true, force: true});
    } finally {
      fs.closeSync(lock);
      fs.unlinkSync(lockPath);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw Error('Usage: node scripts/register-asset.mjs <registration-package.json>');
    const {id, file} = registerAsset(process.argv[2]);
    console.log('Registered ' + id + ' at ' + file);
  } catch (error) {
    console.error('Asset registration failed: ' + error.message);
    process.exitCode = 1;
  }
}
