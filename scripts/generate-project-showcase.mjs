import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {embeddedSvgSources, loadAssetRegistry} from '../engine/asset-registry.mjs';
import {motionTypes} from '../engine/core/motion-engine.js';
import {bundleIndependentMotion} from './bundle-independent-motion.mjs';
import {characterPresets} from '../engine/characters/character-presets.js';
import {characterAppearancePresets} from '../engine/characters/character-appearance-presets.js';
import {characterViews} from '../engine/characters/character-rig.js';
import {interactionSources, storyOutputInfo, validate} from '../generate.mjs';
import {interactionTypes} from '../engine/interactions/interaction-registry.js';
import {readAnalytics} from './analytics/story-session-manager.mjs';
import {buildTokenAnalytics} from './analytics/token-usage-model.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = (directory, extension) => fs.readdirSync(path.join(root, directory), {withFileTypes: true})
  .filter(entry => entry.isFile() && entry.name.endsWith(extension)).map(entry => directory + '/' + entry.name).sort();
const inline = file => read(file).replace(/^import .*\n/gm, '').replace(/^export /gm, '');
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const enginesInfo = {
  scene: {number: 1, reference: 'docs/SCENE-REFERENCE.md', description: 'Compose ordered Canvas layers into scenes and transitions.',
    capabilities: ['Layers and backgrounds', 'Cuts, fades, crossfades, and slides', 'World and screen spaces'],
    demo: 'scene-engine-demo', example: {resolution: {width: 960, height: 540},
      scenes: [{id: 'opening', start: 0, end: 4, background: {type: 'solid', color: '#243f4a'}, layers: []}]}},
  actor: {number: 2, reference: 'docs/CHARACTER-REFERENCE.md#actor-engine', description: 'Place reusable people, vehicles, and props with independent state.',
    capabilities: ['Appearance and expressions', 'Views and mirroring', 'Joint and sprite attachments'],
    demo: 'rounded-character-demo', example: {actors: [{id: 'runner', rig: {renderer: 'rounded', appearancePreset: 'runner'},
      view: 'front-right'}]}},
  motion: {number: 3, reference: 'docs/MOTION-REFERENCE.md', description: 'Sample paths, movement, transformations, and rig poses from time.',
    capabilities: ['Paths and easing', 'Actor and vehicle motion', 'Jump elevation and landing'],
    demo: 'motion-engine-demo', example: {id: 'walk', type: 'walk', actor: 'runner', start: 0, duration: 3, to: [560, 320]}},
  timeline: {number: 4, reference: 'docs/TIMELINE-REFERENCE.md', description: 'Schedule playback, dependent actions, transitions, and timed cues.',
    capabilities: ['Sequential and parallel groups', 'Repeat, reverse, and ping-pong', 'Action and completion events'],
    demo: 'timeline-engine-demo', example: {id: 'second-shot', type: 'text', dependsOn: ['first-shot'], delay: .25,
      duration: 2, params: {text: 'Next', x: 480, y: 260}}},
  camera: {number: 5, reference: 'docs/CAMERA-REFERENCE.md', description: 'Move the view while leaving screen overlays fixed.',
    capabilities: ['Pan, zoom, and rotation', 'Tracking and multi-actor framing', 'Shake, cuts, reset, and bounds'],
    demo: 'camera-engine-demo', example: {id: 'follow', type: 'camera', duration: 3, params: {mode: 'follow', target: 'runner'}}},
  animation: {number: 6, reference: 'docs/ANIMATION-REFERENCE.md', description: 'Validate complete stories and coordinate assets, playback, rendering, and capture.',
    capabilities: ['Readiness and lifecycle', 'Shared clock and audio cues', 'Deterministic evaluation and frame capture'],
    demo: 'animation-engine-demo', example: {template: 'scene-engine', playback: {frameRate: 30, volume: .8, muted: false}}}
};

const motionCategories = {
  'Transforms': ['move', 'rotate', 'scale', 'flip', 'fade', 'appear', 'disappear'],
  'Character movements': ['walk', 'run', 'sprint', 'jump', 'sit', 'stand', 'wave', 'dance'],
  'Vehicle movements': ['drive', 'accelerate', 'decelerate', 'brake', 'reverse', 'turn', 'stop'],
  'Paths': ['path'],
  'Poses': ['pose']
};
const docs = [
  {title: 'Project README', path: 'README.md'},
  {title: 'Authoring instructions', path: 'AGENTS.md'},
  {title: 'Engine index', path: 'ENGINE-CONTEXT.md'},
  ...[
    ['Story authoring', 'STORY-AUTHORING'], ['Story schema', 'STORY-SCHEMA'],
    ['Scene layout', 'SCENE-REFERENCE'], ['Characters and rigs', 'CHARACTER-REFERENCE'],
    ['Motion providers', 'MOTION-REFERENCE'], ['Motion transitions', 'TRANSITION-REFERENCE'],
    ['Timeline actions', 'TIMELINE-REFERENCE'], ['Camera', 'CAMERA-REFERENCE'],
    ['Playback and capture', 'ANIMATION-REFERENCE'], ['Interactions', 'INTERACTION-REFERENCE'],
    ['Animation Studio', 'STUDIO-REFERENCE'], ['Video Export', 'VIDEO-EXPORT-REFERENCE'],
    ['Assets', 'ASSET-REFERENCE'], ['Asset Builder', 'ASSET-BUILDER-REFERENCE'],
    ['Fixed templates', 'LEGACY-TEMPLATES'], ['Validation', 'VALIDATION-REFERENCE']
  ].map(([title, file]) => ({title, path: 'docs/' + file + '.md'})),
  {title: 'Token Analytics workflow', path: 'analytics/README.md'},
  {title: 'MCP server README', path: 'mcp-server/README.md'}
];

export function showcaseInventory({analyticsRoot = root} = {}) {
  const registry = loadAssetRegistry();
  const exports = files('exports', '.html');
  const exportNames = new Map(exports.map(file => [path.basename(file, '.html').toLowerCase(), file]));
  const exportTimes = new Map(exports.map(file => [file, fs.statSync(path.join(root, file)).mtimeMs]));
  exports.sort((a, b) => exportTimes.get(b) - exportTimes.get(a));
  const exportOrder = new Map(exports.map((file, index) => [file, index]));
  const stories = files('stories', '.json').map(source => {
    const story = JSON.parse(read(source));
    validate(story, registry);
    const id = path.basename(source, '.json').toLowerCase();
    return {id, title: story.title, template: story.template, source, export: exportNames.get(id) ?? null,
      ...storyOutputInfo(story), story};
  }).sort((a, b) => (exportOrder.get(a.export) ?? exports.length) - (exportOrder.get(b.export) ?? exports.length));

  const engines = files('engine/core', '.js').map(source => {
    const id = path.basename(source, '-engine.js');
    return {id, source, ...enginesInfo[id]};
  }).sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
  const shared = files('engine/shared', '.js');
  const renderers = files('engine/characters/renderers', '.js').map(file => path.basename(file, '.js'));
  if ([...registry.values()].some(asset => asset.category === 'characters' && asset.format === 'svg')) {
    renderers.push('classic');
  }
  const vehicles = Object.keys(JSON.parse(read('assets/vehicles/manifest.json')));
  const vectors = [...registry.values()].filter(asset => asset.format === 'svg');
  const motions = motionTypes.map(id => ({id, group: Object.keys(motionCategories)
    .find(group => motionCategories[group].includes(id)) ?? 'Other actions'}));
  const assets = Object.fromEntries([...registry].map(([id, entry]) => {
    const {implementation, file, ...asset} = entry;
    const accessory = entry.template?.endsWith('/characterAccessory') ||
      ['helmet','mobile-phone','shopping-bag','wrist-watch'].includes(id);
    return [id, {...asset, group: accessory ? 'Accessories' : ({
      vehicles: 'Vehicles', characters: 'Characters', environment: 'Environment', objects: 'Objects',
      traffic: 'Traffic signs', expressions: 'Expressions', components: 'Components'
    })[asset.category] ?? 'Other registered assets', ...(file && {src: 'assets/' + file.split(path.sep).join('/')})}];
  }));
  const fxSource = read('engine/shared/sound-effects.js');
  const soundEffects = [...fxSource.slice(fxSource.indexOf('const fx=')).matchAll(/(?:\{|,)\s*([a-z]+)\(\)\s*\{/g)]
    .map(match => match[1]);
  const analytics = readAnalytics(analyticsRoot, {optional: true});
  const tokenAnalytics = analytics ? buildTokenAnalytics(analytics)
    : buildTokenAnalytics({activatedAt: null, stories: [], operations: [], records: []});
  return {
    data: {tokenAnalytics, engines, shared, renderers, characterPresets, characterAppearancePresets, characterViews, motions, interactionTypes,
      assets, stories, exports, soundEffects, docs, stats: {
        'Core engines': engines.length, 'Shared modules': shared.length, 'Character styles': renderers.length,
        'Character presets': characterPresets.length + characterAppearancePresets.length, 'Motion actions': motions.length,
        'Vehicle assets': vehicles.length, 'SVG assets': vectors.length, 'Story JSON files': stories.length,
        'Animation exports': exports.length
      }},
    vectors
  };
}

export function generateProjectShowcase(output = path.join(root, 'index.html'), options) {
  const {data, vectors} = showcaseInventory(options);
  const modules = [
    'engine/characters/character-presets.js', 'engine/characters/character-appearance-presets.js',
    'engine/characters/character-rig.js', 'engine/characters/character-poses.js',
    'engine/characters/renderers/stick.js', 'engine/characters/renderers/rounded.js', 'engine/characters/character-renderer.js',
    'engine/core/actor-engine.js', 'engine/shared/braking.js', 'engine/core/motion-engine.js',
    'engine/core/scene-engine.js', 'engine/core/timeline-engine.js', 'engine/core/camera-engine.js',
    'engine/shared/typography.js', 'engine/core/animation-engine.js', 'engine/running-track.js',
    'engine/asset-renderer.js', 'engine/asset-loader.js', 'engine/shared/sound-effects.js', 'engine/shared/scene-audio.js',
    ...interactionSources.map(source => 'engine/' + source)
  ];
  const audio = inline('engine/shared/timeline-audio.js').split('// Road templates supply')[0];
  const narration = inline('engine/shared/narration.js').split('\n').filter(line => !line.startsWith('const VO=')).join('\n');
  const studio = ['scripts/showcase/studio-model.js', 'scripts/showcase/audio-timeline-model.js',
    'scripts/showcase/audio-timeline-playback.js', 'scripts/showcase/audio-timeline-waveform.js',
    'scripts/showcase/audio-timeline.js', 'engine/audio/synchronization-time.js', 'engine/audio/synchronization-input.js',
    'engine/audio/synchronization-adapters.js', 'engine/audio/story-synchronization-engine.js',
    'scripts/showcase/studio-synchronization.js', 'scripts/showcase/studio.js',
    'assets/static-artwork.js', 'scripts/showcase/asset-builder-model.js', 'scripts/showcase/asset-builder.js',
    'engine/video/video-options.mjs', 'scripts/showcase/video-export.js'];
  const source = '\nconst SHOWCASE = ' + json(data) + ';\n' + embeddedSvgSources(vectors) +
    bundleIndependentMotion() + modules.map(inline).join('\n') + '\n' + audio + '\n' + narration + '\n' + studio.map(inline).join('\n') +
    '\n' + inline('scripts/showcase/token-dashboard.js') + '\n' + read('scripts/showcase/dashboard.js');
  const html = read('scripts/showcase/dashboard.html')
    .replace('/* SHOWCASE_STYLE */', () => ['dashboard', 'studio', 'audio-timeline', 'studio-synchronization', 'token-dashboard', 'asset-builder', 'video-export']
      .map(name => read('scripts/showcase/' + name + '.css')).join('\n'))
    .replace('/* SHOWCASE_SCRIPT */', () => source);
  fs.writeFileSync(output, html);
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(generateProjectShowcase(process.argv[2]));
}
