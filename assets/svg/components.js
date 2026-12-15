export function svgTools() {
  const ink='#26354b', glass='#42637b';
  const rect=(x,y,w,h,r,fill,stroke='none',sw=1)=>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const ellipse=(x,y,rx,ry,fill,stroke='none',sw=1)=>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const path=(d,fill='none',stroke=ink,sw=3)=>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const line=(d,stroke=ink,sw=3)=>path(d,'none',stroke,sw);
  const text=(value,x,y,size,fill=ink)=>
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="bold" fill="${fill}">${value}</text>`;
  return {ink,glass,rect,ellipse,path,line,text};
}

export function svgMarkup(asset, template, properties) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${asset.width}" height="${asset.height}" viewBox="0 0 ${asset.width} ${asset.height}">${template(properties,svgTools())}</svg>`;
}

// Property names and defaults come from the registry. Reject unsupported or
// unbounded values before passing them to an SVG template.
export function svgProperties(asset, config = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw Error('SVG configuration must be an object');
  }
  const result = {...asset.defaults};
  for (const [key, value] of Object.entries(config)) {
    const rule = Object.hasOwn(asset.properties, key) && asset.properties[key];
    const valid = rule && (
      (rule.type === 'color' && typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ||
      (rule.type === 'choice' && rule.values.includes(value)) ||
      (rule.type === 'boolean' && typeof value === 'boolean') ||
      (rule.type === 'number' && Number.isInteger(value) && value >= rule.min && value <= rule.max) ||
      (rule.type === 'decimal' && Number.isFinite(value) && value >= rule.min && value <= rule.max)
    );
    if (!valid) throw Error('Invalid SVG property: ' + key);
    result[key] = rule.type === 'color' ? value.toLowerCase() : value;
  }
  return result;
}
