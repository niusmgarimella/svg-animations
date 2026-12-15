import {builderDimensionLimit, builderReadPng, builderReadSvg} from '../../assets/static-artwork.js';
import {svgMarkup, svgProperties} from '../../assets/svg/components.js';

export const builderOrientations = ['fixed', 'up', 'right', 'down', 'left'];
const builderIdPattern = /^[a-z][a-z0-9-]{0,63}$/;
const builderReserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const builderMetadataKeys = ['id', 'name', 'description', 'category', 'format', 'width', 'height',
  'renderWidth', 'renderHeight', 'orientation', 'anchor', 'interactionAnchors'];
const builderObject = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));

export function builderCheckFilename(name) {
  if (typeof name !== 'string' || name.length > 255 || !/^[^<>:"/\\|?*\x00-\x1f]+\.(svg|png)$/i.test(name) ||
      /^\s|^\.|\s\.|\.$/.test(name) || builderReserved.test(name.split('.')[0])) {
    throw Error('Choose a valid .svg or .png filename.');
  }
  return name.slice(-3).toLowerCase();
}

export function builderAssetId(name, inUse) {
  let base = name.replace(/\.(svg|png)$/i, '').normalize('NFKD').replace(/\p{Mark}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!base || !/^[a-z]/.test(base) || builderReserved.test(base)) base = base ? 'asset-' + base : 'asset';
  base = base.slice(0, 56).replace(/-$/, '');
  let id = base;
  for (let i = 2; inUse.has(id); i++) id = base + '-' + i;
  return id;
}

export function builderValidateMetadata(metadata, inUse = new Set()) {
  if (!builderObject(metadata, builderMetadataKeys)) throw Error('Invalid asset metadata fields.');
  const {id, name, description, category, format, width, height, renderWidth, renderHeight,
    anchor, interactionAnchors, orientation} = metadata;
  if (typeof id !== 'string' || !builderIdPattern.test(id) || builderReserved.test(id)) {
    throw Error('Asset ID must start with a letter and use up to 64 lowercase letters, numbers, or hyphens.');
  }
  if (inUse.has(id)) throw Error('Asset ID is already registered: ' + id);
  if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
      typeof description !== 'string' || description.length > 500 ||
      /[\x00-\x1f]/.test(name) || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(description)) {
    throw Error('Enter a display name up to 100 characters and a description up to 500 characters.');
  }
  if (typeof category !== 'string' || !builderIdPattern.test(category)) throw Error('Invalid asset category.');
  if (!['svg', 'png'].includes(format)) throw Error('Asset type must be SVG or PNG.');
  if (!builderOrientations.includes(orientation)) throw Error('Invalid native orientation.');
  for (const [key, value] of Object.entries({width, height, renderWidth, renderHeight})) {
    if (!Number.isFinite(value) || value <= 0 || value > builderDimensionLimit ||
        format === 'png' && ['width', 'height'].includes(key) && !Number.isInteger(value)) {
      throw Error(key + ' must be a positive dimension up to ' + builderDimensionLimit + '.');
    }
  }
  const within = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= width && y >= 0 && y <= height;
  if (!builderObject(anchor, ['x', 'y']) || !within(anchor.x, anchor.y)) {
    throw Error('Default anchor must be inside the native image bounds.');
  }
  if (!interactionAnchors || typeof interactionAnchors !== 'object' || Array.isArray(interactionAnchors) ||
      Object.keys(interactionAnchors).length > 64) throw Error('Expected at most 64 named interaction anchors.');
  for (const [key, position] of Object.entries(interactionAnchors)) {
    if (!builderIdPattern.test(key) || !Array.isArray(position) || ![2, 3].includes(position.length) ||
        !position.every(Number.isFinite)) throw Error('Invalid interaction anchor: ' + key);
    const {x, y} = builderLocalToNative(metadata, position);
    if (x < -1e-8 || x > width + 1e-8 || y < -1e-8 || y > height + 1e-8) {
      throw Error('Interaction anchor must be inside the artwork: ' + key);
    }
  }
  return metadata;
}

export function builderLocalToNative(asset, [x, y]) {
  return {x: asset.anchor.x + x * asset.width / asset.renderWidth,
    y: asset.anchor.y + y * asset.height / asset.renderHeight};
}

export function builderNativeToLocal(asset, {x, y}) {
  return [(x - asset.anchor.x) * asset.renderWidth / asset.width,
    (y - asset.anchor.y) * asset.renderHeight / asset.height];
}

export function builderPreviewTransform(asset, viewport, rotation, zoom) {
  const cosine = Math.cos(rotation), sine = Math.sin(rotation);
  const spanX = asset.renderWidth * Math.abs(cosine) + asset.renderHeight * Math.abs(sine);
  const spanY = asset.renderWidth * Math.abs(sine) + asset.renderHeight * Math.abs(cosine);
  const scale = zoom * .77 * Math.min(viewport.width / spanX, viewport.height / spanY);
  const center = {x: viewport.width / 2, y: viewport.height / 2};
  const fromCenter = ({x, y}) => {
    const dx = (x / asset.width - .5) * asset.renderWidth * scale;
    const dy = (y / asset.height - .5) * asset.renderHeight * scale;
    return {x: center.x + dx * cosine - dy * sine, y: center.y + dx * sine + dy * cosine};
  };
  return {
    scale, placement: {...fromCenter(asset.anchor), rotation, scale},
    toPreview: fromCenter,
    toNative({x, y}) {
      const dx = x - center.x, dy = y - center.y;
      return {x: (.5 + (dx * cosine + dy * sine) / (scale * asset.renderWidth)) * asset.width,
        y: (.5 + (-dx * sine + dy * cosine) / (scale * asset.renderHeight)) * asset.height};
    }
  };
}

export function builderBytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function builderRegistrationPackage({metadata, named, source, config}, inUse) {
  const interactionAnchors = Object.fromEntries(Object.entries(named).map(([key, point]) =>
    [key, [...builderNativeToLocal(metadata, point), ...(point.angle === undefined ? [] : [point.angle])]]));
  const asset = builderValidateMetadata({...metadata, interactionAnchors}, inUse);
  let artwork;
  if (source.bytes) {
    const {width, height} = builderReadPng(source.bytes);
    if (asset.format !== 'png' || asset.width !== width || asset.height !== height) throw Error('PNG dimensions do not match.');
    artwork = {encoding: 'base64', data: builderBytesToBase64(source.bytes)};
  } else if (source.svg !== undefined || source.template) {
    if (asset.format !== 'svg') throw Error('Expected an SVG asset.');
    const svg = source.svg ?? svgMarkup(source, source.implementation, svgProperties(source, config));
    const {markup} = builderReadSvg(svg, asset);
    artwork = {encoding: 'svg', data: markup};
  } else if (source.id && source.format === asset.format) {
    artwork = {encoding: 'registered', id: source.id};
  } else {
    throw Error('Select artwork before preparing a registration package.');
  }
  return {version: 1, asset, artwork};
}
