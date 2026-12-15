import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const initialDocuments = ['AGENTS.md', 'README.md', 'ENGINE-CONTEXT.md', 'mcp-server/README.md'];
const readBaseline = () => JSON.parse(read('reports/CONTEXT-OPTIMIZATION-BASELINE.json'));
const locomotion = [
  'AGENTS.md', 'docs/STORY-SCHEMA.md#core-fields', 'docs/MOTION-REFERENCE.md#independent-motion-providers',
  'docs/STORY-AUTHORING.md#visual-and-audio-checks',
];
const timing = 'docs/TIMELINE-REFERENCE.md#actions-and-scheduling';
const before = ['AGENTS.md', 'ENGINE-CONTEXT.md'];

export const scenarios = [
  { name: 'A · 30-second walk', duration: 30, story: 'docs/examples/walking-30s.json',
    before, after: locomotion },
  { name: 'B · 40-second race', duration: 40, story: 'docs/examples/race-40s.json',
    before, after: [...locomotion, timing] },
  { name: 'C · 60-second interaction and motion story', duration: 60, story: 'stories/final-regression-demo.json',
    before, after: [
      ...locomotion, timing, 'docs/STORY-SCHEMA.md#optional-settings-and-cues', 'docs/SCENE-REFERENCE.md#layout-fields',
      'docs/MOTION-REFERENCE.md#independent-jump-settings', 'docs/TRANSITION-REFERENCE.md#motion-transitions',
      'docs/CAMERA-REFERENCE.md#settings-and-actions', 'docs/INTERACTION-REFERENCE.md#action-settings',
      'docs/INTERACTION-REFERENCE.md#anchors-and-evaluation', 'docs/INTERACTION-REFERENCE.md#limits-and-verification',
    ] },
];

const estimate = bytes => Math.ceil(bytes / 4);
function measured({ characters, bytes }) {
  return { characters, bytes, estimatedTokens: estimate(bytes) };
}
function measure(text) {
  return measured({ characters: [...text].length, bytes: Buffer.byteLength(text) });
}
function sum(documents) {
  return measured(documents.reduce((total, entry) => ({
    characters: total.characters + entry.characters,
    bytes: total.bytes + entry.bytes,
  }), { characters: 0, bytes: 0 }));
}

export function documentationFiles() {
  return [...initialDocuments, ...readdirSync(new URL('docs/', root))
    .filter(file => file.endsWith('.md')).sort().map(file => 'docs/' + file)];
}

export function markdownHeadings(text) {
  const headings = [];
  const seen = new Set();
  let offset = 0;
  let fence;
  for (const line of text.split(/(?<=\n)/)) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = undefined;
    }
    if (!fence) {
      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const slug = heading[2].toLowerCase().replace(/[^\p{Letter}\p{Number} _-]/gu, '').replace(/ /g, '-');
        let id = slug;
        for (let suffix = 1; seen.has(id); suffix++) id = slug + '-' + suffix;
        seen.add(id);
        headings.push({ id, level: heading[1].length, offset });
      }
    }
    offset += line.length;
  }
  return headings;
}

function readSelection(target) {
  const [file, anchor] = target.split('#');
  const text = read(file);
  if (!anchor) return text;
  const headings = markdownHeadings(text);
  const index = headings.findIndex(heading => heading.id === anchor);
  if (index < 0) throw Error('Missing benchmark section ' + target);
  const section = headings[index];
  const next = headings.slice(index + 1).find(heading => heading.level <= section.level);
  return text.slice(section.offset, next?.offset ?? text.length);
}

function inventory(documents) {
  const sizes = Object.values(documents);
  return { count: sizes.length, total: sum(sizes), documents };
}

export function compareProtected() {
  const { integrity } = readBaseline();
  const changed = [];
  for (const [file, expected] of Object.entries(integrity)) {
    let content;
    try {
      content = readFileSync(new URL(file, root));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      changed.push(file);
      continue;
    }
    if (createHash('sha256').update(content).digest('hex') !== expected) changed.push(file);
  }
  return { checked: Object.keys(integrity).length, changed };
}

export function analyzeContext() {
  const baseline = readBaseline();
  const previous = Object.fromEntries(Object.entries(baseline.documents).map(([file, size]) => [file, measured(size)]));
  const current = Object.fromEntries(documentationFiles().map(file => [file, measure(read(file))]));
  return {
    method: 'Estimated tokens = ceil(UTF-8 bytes / 4). Estimates are not client usage.',
    previous: inventory(previous),
    current: inventory(current),
    mandatory: { before: previous['AGENTS.md'], after: current['AGENTS.md'] },
    mcpDefaultBefore: measured(baseline.mcpDefault),
    scenarios: scenarios.map(({ name, duration, before, after, story }, index) => {
      const previousSelection = Object.fromEntries(before.map(file => [file, previous[file]]));
      const selected = Object.fromEntries(after.map(target => [target, measure(readSelection(target))]));
      const targeted = Object.fromEntries(Object.entries(baseline.targetedBefore[index])
        .map(([target, size]) => [target, measured(size)]));
      return {
        name, duration, story, storySize: measure(read(story)),
        sourceFilesToRead: [],
        before: { total: sum(Object.values(previousSelection)), selection: previousSelection },
        targetedBefore: { total: sum(Object.values(targeted)), selection: targeted },
        after: { total: sum(Object.values(selected)), selection: selected },
      };
    }),
  };
}

function printReport(report) {
  console.log(report.method);
  for (const [heading, inventory] of [['Before', report.previous], ['After', report.current]]) {
    console.log('\n' + heading + ' documentation (' + inventory.count + ' files)');
    console.table({ ...inventory.documents, Total: inventory.total });
  }
  console.log('\nMandatory instructions');
  console.table(report.mandatory);
  for (const scenario of report.scenarios) {
    console.log('\n' + scenario.name + ' · ' + scenario.story);
    console.table({ before: scenario.before.total, targetedBefore: scenario.targetedBefore.total, after: scenario.after.total, story: scenario.storySize });
    console.log('Before selection:', Object.keys(scenario.before.selection).join(', '));
    console.log('Before targeted selection:', Object.keys(scenario.targetedBefore.selection).join(', '));
    console.log('After selection:', Object.keys(scenario.after.selection).join(', '));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = analyzeContext();
  if (process.argv.includes('--verify-protected')) {
    report.integrity = compareProtected();
    if (report.integrity.changed.length) process.exitCode = 1;
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    printReport(report);
    if (report.integrity) console.log('\nProtected files:', report.integrity);
  }
}
