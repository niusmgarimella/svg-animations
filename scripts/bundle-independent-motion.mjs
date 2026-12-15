import {readFileSync} from 'node:fs';

const motionRoot = new URL('../engine/motions/', import.meta.url);

// The standalone player uses classic scripts. Scope these modules so the four
// providers can retain private declarations with the same names.
export function bundleIndependentMotion() {
  const modules = new Map();
  function collect(url) {
    if (modules.has(url.href)) return modules.get(url.href).name;
    const source = readFileSync(url, 'utf8');
    const exports = [...source.matchAll(/^export (?:const|function|class) (\w+)/gm)].map(([, name]) => name);
    const body = source.replace(/^import \{([\w\s,]+)\} from ['"](\.[^'"]+)['"];$/gm, (_, imports, path) =>
      'const {' + imports + '} = ' + collect(new URL(path, url)) + ';').replace(/^export /gm, '');
    const name = 'embeddedMotion' + modules.size;
    modules.set(url.href, {name, body, exports});
    return name;
  }

  const registry = collect(new URL('motion-registry.js', motionRoot));
  const adapter = collect(new URL('motion-adapter.js', motionRoot));
  const transitions = collect(new URL('motion-transition-engine.js', motionRoot));
  return [...modules.values()].map(({name, body, exports}) =>
    'const ' + name + ' = (() => {\n' + body + '\nreturn {' + exports.join(', ') + '};\n})();\n').join('') +
    'const {independentMotionRegistry} = ' + registry + ';\n' +
    'const {adaptMotionPose, projectIndependentMotion} = ' + adapter + ';\n' +
    'const {motionTransitionPresets, motionTransitionEasings, configureMotionTransition, alignMotionTransitionPhase, ' +
    'blendMotionTransition, createMotionTransitionNeutral} = ' + transitions + ';\n';
}
