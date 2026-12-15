import {readFileSync} from 'node:fs';

// The preview engines and their utilities use named imports without aliases.
const namedImport = /^import \{[\w\s,]+\} from ['"](\.[^'"]+)['"];\r?\n/gm;

export function bundleMotionEngine(entry) {
  const included = new Set();

  function collect(url) {
    if (included.has(url.href)) return '';
    included.add(url.href);
    const source = readFileSync(url, 'utf8');
    const imports = [...source.matchAll(namedImport)];
    const dependencies = imports.map(([, path]) => collect(new URL(path, url))).join('');
    return dependencies + source.replace(namedImport, '').replace(/^export /gm, '');
  }

  return collect(entry);
}
