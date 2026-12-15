// A static SVG subset shared by the browser importer and the Node installer.
const builderSvgNamespace = 'http://www.w3.org/2000/svg';
const builderXlinkNamespace = 'http://www.w3.org/1999/xlink';
const builderSvgTags = new Set((
  'svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan ' +
  'linearGradient radialGradient stop pattern clipPath mask marker'
).split(' '));
const builderPresentation = new Set((
  'color fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset ' +
  'stroke-linecap stroke-linejoin stroke-miterlimit opacity display visibility clip-path clip-rule mask ' +
  'marker-start marker-mid marker-end stop-color stop-opacity font-family font-size font-weight font-style ' +
  'text-anchor dominant-baseline alignment-baseline letter-spacing word-spacing vector-effect ' +
  'paint-order shape-rendering text-rendering color-interpolation'
).split(' '));
const builderSvgAttributes = new Set((
  'xmlns xmlns:xlink xml:space id class style href xlink:href width height viewBox preserveAspectRatio ' +
  'x y x1 x2 y1 y2 cx cy r rx ry fx fy fr dx dy rotate d points transform offset textLength lengthAdjust ' +
  'gradientUnits gradientTransform spreadMethod patternUnits patternContentUnits patternTransform ' +
  'clipPathUnits maskUnits maskContentUnits markerUnits markerWidth markerHeight refX refY orient version'
).split(' '));
const builderFragment = /^#[A-Za-z0-9_.:-]+$/;
const builderXmlControl = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\uD800-\uDFFF]/u;
export const builderArtworkLimit = 16 * 1024 * 1024;
export const builderDimensionLimit = 8192;

function builderDecodeXml(text) {
  const entities = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
  return text.replace(/&([^;\s&<]*);|&/g, (_, entity) => {
    if (Object.hasOwn(entities, entity)) return entities[entity];
    if (/^#(?:[0-9]+|x[0-9a-f]+)$/i.test(entity ?? '')) {
      const code = entity[1].toLowerCase() === 'x' ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      if (code <= 0x10ffff) {
        const character = String.fromCodePoint(code);
        if (!builderXmlControl.test(character)) return character;
      }
    }
    throw Error('Invalid SVG XML entity.');
  });
}

function builderEscapeXml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function builderPaint(value) {
  const remaining = value.replace(/url\(\s*(['"]?)(#[A-Za-z0-9_.:-]+)\1\s*\)/gi, '');
  if (/url\s*\(|[\\@{}<>;]|\/\*/i.test(remaining)) throw Error('Unsafe SVG style or external reference.');
}

function builderSvgAttribute(tag, name, value) {
  if (!builderSvgAttributes.has(name) && !builderPresentation.has(name)) {
    throw Error('Unsupported SVG attribute: ' + name);
  }
  if (name === 'xmlns' && value !== builderSvgNamespace ||
      name === 'xmlns:xlink' && value !== builderXlinkNamespace) {
    throw Error('Unsupported SVG namespace.');
  }
  if (name === 'href' || name === 'xlink:href') {
    if (!['use', 'linearGradient', 'radialGradient', 'pattern'].includes(tag) || !builderFragment.test(value)) {
      throw Error('SVG references must point to an ID in the same file.');
    }
  }
  if (name === 'style') {
    for (const declaration of value.split(';').map(part => part.trim()).filter(Boolean)) {
      const match = /^([a-z-]+)\s*:\s*(.+)$/i.exec(declaration);
      if (!match || !builderPresentation.has(match[1].toLowerCase())) throw Error('Unsupported SVG style declaration.');
      builderPaint(match[2]);
    }
  } else if (builderPresentation.has(name)) {
    builderPaint(value);
  }
}

const builderSvgNumber = '[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
function builderSvgLength(value) {
  const match = new RegExp('^(' + builderSvgNumber + ')(px|in|cm|mm|Q|pt|pc)?$', 'i').exec(value?.trim());
  if (!match) return undefined;
  const pixels = Number(match[1]) * ({px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4,
    q: 96 / 101.6, pt: 96 / 72, pc: 16}[match[2]?.toLowerCase() ?? 'px']);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : undefined;
}

export function builderReadSvg(source, override = {}) {
  if (typeof source !== 'string' || source.length > builderArtworkLimit || builderXmlControl.test(source)) {
    throw Error('Invalid or oversized SVG artwork.');
  }
  const declaration = /^\uFEFF?<\?xml\s+version\s*=\s*(?:"1\.0"|'1\.0')(?:\s+encoding\s*=\s*(?:"UTF-8"|'UTF-8'))?(?:\s+standalone\s*=\s*(?:"(?:yes|no)"|'(?:yes|no)'))?\s*\?>/i;
  source = source.replace(declaration, '').replace(/^\uFEFF/, '');
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/(\w+)\s*>|<(\w+)((?:\s+[:\w-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)/gy;
  const attribute = /\s+([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const stack = [];
  const body = [];
  let root;
  let offset = 0;
  while (offset < source.length) {
    const part = token.exec(source);
    if (!part) throw Error('Malformed SVG XML or unsupported markup.');
    offset = token.lastIndex;
    const [raw, close, tag, fields, empty, text] = part;
    if (raw.startsWith('<!--')) {
      if (raw.slice(4, -3).includes('--') || raw.slice(4, -3).endsWith('-')) throw Error('Invalid SVG XML comment.');
      continue;
    }
    if (text !== undefined || raw.startsWith('<![CDATA[')) {
      if (!stack.length) {
        if (raw.trim()) throw Error('SVG content must be inside the root element.');
      } else {
        if (text?.includes(']]>')) throw Error('Invalid SVG XML character data.');
        body.push(builderEscapeXml(text === undefined ? raw.slice(9, -3) : builderDecodeXml(text)));
      }
      continue;
    }
    if (close) {
      if (stack.pop() !== close) throw Error('Mismatched SVG closing tag.');
      if (stack.length) body.push('</' + close + '>');
      continue;
    }
    if (!builderSvgTags.has(tag)) throw Error('Unsupported SVG element: ' + tag);
    const values = new Map();
    for (const [, key, doubleQuoted, singleQuoted] of fields.matchAll(attribute)) {
      if (values.has(key)) throw Error('Duplicate SVG attribute: ' + key);
      const value = builderDecodeXml(doubleQuoted ?? singleQuoted);
      builderSvgAttribute(tag, key, value);
      values.set(key, value);
    }
    if (!stack.length) {
      if (tag !== 'svg' || root) throw Error('Expected one SVG root element.');
      root = values;
    } else {
      body.push(builderSvgTag(tag, values, empty));
    }
    if (!empty) stack.push(tag);
    if (stack.length > 128) throw Error('SVG elements are nested too deeply.');
  }
  if (!root || stack.length) throw Error('Expected a complete SVG document.');
  const rawViewBox = root.get('viewBox');
  let viewBox;
  if (rawViewBox !== undefined) {
    const coordinates = new RegExp('^' + Array(4).fill(builderSvgNumber).join('(?:\\s*,\\s*|\\s+)') + '$');
    if (!coordinates.test(rawViewBox.trim())) throw Error('Invalid SVG viewBox.');
    viewBox = rawViewBox.trim().split(/[\s,]+/).map(Number);
    if (!viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) throw Error('Invalid SVG viewBox.');
  }
  const declaredWidth = builderSvgLength(root.get('width'));
  const declaredHeight = builderSvgLength(root.get('height'));
  const ratio = viewBox && viewBox[2] / viewBox[3];
  const dimensions = {
    width: override.width ?? declaredWidth ?? (declaredHeight && ratio ? declaredHeight * ratio : viewBox?.[2]),
    height: override.height ?? declaredHeight ?? (declaredWidth && ratio ? declaredWidth / ratio : viewBox?.[3])
  };
  if (!dimensions.width || !dimensions.height) return {...dimensions, viewBox};
  for (const value of Object.values(dimensions)) {
    if (!Number.isFinite(value) || value <= 0 || value > builderDimensionLimit) throw Error('SVG dimensions must be positive and at most 8192 pixels.');
  }
  root.set('xmlns', builderSvgNamespace);
  root.set('xmlns:xlink', builderXlinkNamespace);
  root.set('width', String(dimensions.width));
  root.set('height', String(dimensions.height));
  if (!viewBox) {
    viewBox = [0, 0, declaredWidth ?? dimensions.width, declaredHeight ?? dimensions.height];
    root.set('viewBox', viewBox.join(' '));
  }
  const markup = builderSvgTag('svg', root, '') + body.join('') + '</svg>';
  if (new TextEncoder().encode(markup).length > builderArtworkLimit) throw Error('Normalized SVG artwork exceeds 16 MiB.');
  return {...dimensions, viewBox, markup};
}

function builderSvgTag(tag, attributes, empty) {
  return '<' + tag + [...attributes].map(([key, value]) => ' ' + key + '="' + builderEscapeXml(value) + '"').join('') + empty + '>';
}

const builderPngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const builderPngDepths = {0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16]};
const builderCrcTable = Uint32Array.from({length: 256}, (_, index) => {
  for (let i = 0; i < 8; i++) index = (index >>> 1) ^ ((index & 1) ? 0xedb88320 : 0);
  return index;
});
const builderPngCrc = bytes => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ builderCrcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
};

export function builderReadPng(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > builderArtworkLimit ||
      !builderPngSignature.every((byte, i) => bytes[i] === byte)) throw Error('Invalid or oversized PNG artwork.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixels = [];
  let header, palette, ended, pastPixels;
  for (let start = 8; start + 12 <= bytes.length;) {
    const size = view.getUint32(start);
    const end = start + 12 + size;
    const type = String.fromCharCode(...bytes.subarray(start + 4, start + 8));
    if (end > bytes.length || !/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) ||
        view.getUint32(end - 4) !== builderPngCrc(bytes.subarray(start + 4, end - 4))) {
      throw Error('Invalid PNG chunk or checksum.');
    }
    if (!header && type !== 'IHDR') throw Error('PNG must begin with IHDR.');
    if (type !== 'IDAT' && pixels.length) pastPixels = true;
    switch (type) {
      case 'IHDR': {
        if (header || size !== 13) throw Error('Invalid PNG header.');
        const width = view.getUint32(start + 8), height = view.getUint32(start + 12);
        const [depth, color, compression, filter, interlace] = bytes.subarray(start + 16, start + 21);
        if (!width || !height || width > builderDimensionLimit || height > builderDimensionLimit || width * height > 16 * 1024 * 1024 ||
            !builderPngDepths[color]?.includes(depth) || compression || filter || interlace > 1) {
          throw Error('Unsupported PNG dimensions or pixel format.');
        }
        header = {width, height, depth, color, interlace};
        break;
      }
      case 'PLTE':
        if (palette || pixels.length || size < 3 || size > 768 || size % 3 ||
            [0, 4].includes(header.color) || (header.color === 3 && size / 3 > 2 ** header.depth)) {
          throw Error('Invalid PNG palette.');
        }
        palette = true;
        break;
      case 'IDAT':
        if (pastPixels || header.color === 3 && !palette) throw Error('Invalid PNG pixel chunk order.');
        pixels.push(bytes.subarray(start + 8, end - 4));
        break;
      case 'IEND':
        if (size || end !== bytes.length || !pixels.length) throw Error('Invalid PNG ending.');
        ended = true;
        break;
      default:
        if (type[0] === type[0].toUpperCase()) throw Error('Unsupported critical PNG chunk: ' + type);
    }
    start = end;
  }
  if (!ended) throw Error('Incomplete PNG artwork.');
  return {...header, pixels};
}
