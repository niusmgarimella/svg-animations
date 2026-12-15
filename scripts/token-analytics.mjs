import { createReadStream, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { manualUsage, readCodexUsage } from './analytics/codex-usage-adapter.mjs';
import {
  initializeAnalytics, startOperation, finishOperation, moveStory, readAnalytics,
  previewUsage, recordUsage, resolveUsage,
} from './analytics/story-session-manager.mjs';
import { buildTokenAnalytics } from './analytics/token-usage-model.mjs';
import { formatTokenReport, generateTokenReport } from './generate-token-report.mjs';
import { generateProjectShowcase } from './generate-project-showcase.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const string = { type: 'string' };
const boolean = { type: 'boolean' };
const json = value => console.log(JSON.stringify(value, null, 2));
const definitions = {
  init: [{}, 0],
  start: [{ type: string, story: string, session: string, baseline: string, reference: string }, 1],
  finish: [{ outcome: string, export: string, final: boolean }, 1],
  move: [{ export: string }, 2],
  collect: [{ file: string, model: string, unassigned: boolean }, 1],
  import: [{ operation: string, unassigned: boolean, scope: string, baseline: string, model: string,
    session: string, reference: string, partial: boolean, confirm: boolean }, 1],
  review: [{}, 0],
  resolve: [{ operation: string, dismiss: boolean, replace: boolean }, 1],
  report: [{ format: string, write: boolean }, 0],
  refresh: [{}, 0],
};

const help = `Usage: npm run analytics -- COMMAND
  init
  start stories/NEW.json [--session ID] [--baseline BEFORE.json --reference EPOCH]
  start --type revision --story STORY_ID
  start --type engine-development [--session ID]
  finish OPERATION_ID [--outcome succeeded|failed|abandoned] [--export exports/NEW.html] [--final]
  move STORY_ID stories/RENAMED.json [--export exports/RENAMED.html]
  collect OPERATION_ID [--file EXTERNAL_JSONL] [--model NAME]
  collect --unassigned [--file EXTERNAL_JSONL] [--model NAME]
  import usage.json (--operation ID | --unassigned) --scope operation|cumulative
      [--baseline usage-before.json] [--model NAME] [--session ID] [--reference ID] [--partial] [--confirm]
  review
  resolve RECORD_ID (--operation ID [--replace] | --dismiss)
  report [--format md|json|csv] [--write]
  refresh

Collection reads one explicitly supplied Codex exec --json stream from stdin by default.
Preview an import first, then repeat with --confirm. Read analytics/README.md for attribution and recovery.`;

function outsideProject(file) {
  const candidate = realpathSync(file);
  const path = relative(root, candidate);
  if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) return candidate;
  throw Error('Keep raw Codex execution streams outside the project. Supply stdin or an external file.');
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw Error(error instanceof SyntaxError ? 'Usage input is malformed JSON.' : 'Unable to read the requested usage JSON.');
  }
}

async function main([command, ...args]) {
  if (!command || command === '--help' || command === 'help' || args.includes('--help')) {
    console.log(help);
    return;
  }
  if (!Object.hasOwn(definitions, command)) throw Error('Unknown command. Run npm run analytics -- --help.');
  const [options, maximum] = definitions[command];
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  const [first, second] = positionals;
  if (positionals.length > maximum) throw Error('Unexpected arguments. See --help.');
  switch (command) {
    case 'init': json(await initializeAnalytics(root)); break;
    case 'start': json(await startOperation(root, { type: values.type ?? 'creation',
      path: first, storyId: values.story, session: values.session, reference: values.reference,
      baseline: values.baseline ? await readJson(values.baseline) : null })); break;
    case 'finish': json(await finishOperation(root, { operationId: first, outcome: values.outcome,
      exportPath: values.export, final: values.final })); break;
    case 'move': json(await moveStory(root, { storyId: first, path: second, exportPath: values.export })); break;
    case 'collect': {
      if (Boolean(first) === Boolean(values.unassigned)) throw Error('Choose an operation ID or --unassigned.');
      const stream = values.file ? createReadStream(outsideProject(values.file)) : process.stdin;
      const records = await readCodexUsage(stream, { model: values.model });
      json(records.length ? await recordUsage(root, records, first) : { status: 'pending', reason: 'No recorded final usage event.' });
      break;
    }
    case 'import': {
      if (!first || Boolean(values.operation) === Boolean(values.unassigned)) throw Error('Supply usage JSON and choose --operation or --unassigned.');
      const operation = values.operation && readAnalytics(root).operations.find(op => op.id === values.operation);
      const record = manualUsage(await readJson(first), { ...values,
        baseline: values.baseline ? await readJson(values.baseline) : null,
        registeredBaseline: values.scope === 'cumulative' ? operation?.baseline : null });
      const preview = previewUsage(root, [record], values.operation);
      json(preview);
      if (values.confirm) {
        const saved = await recordUsage(root, [record], values.operation);
        if (saved[0].record.attributionStatus !== preview[0].record.attributionStatus) json(saved);
      }
      break;
    }
    case 'review': {
      const { unassigned, otherOperations, summary } = buildTokenAnalytics(readAnalytics(root));
      json({ pending: summary.pending, unassigned, otherOperations });
      break;
    }
    case 'resolve': {
      if (Boolean(values.operation) === Boolean(values.dismiss)) throw Error('Choose --operation or --dismiss.');
      json(await resolveUsage(root, { recordId: first, operationId: values.operation, dismiss: values.dismiss, replace: values.replace }));
      break;
    }
    case 'report': {
      const format = values.format ?? 'md';
      if (values.write) console.log(generateTokenReport(root, format));
      else process.stdout.write(formatTokenReport(buildTokenAnalytics(readAnalytics(root)), format));
      break;
    }
    case 'refresh': console.log(generateProjectShowcase()); break;
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
