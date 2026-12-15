import { spawn } from 'node:child_process';
import { createReadStream, realpathSync } from 'node:fs';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { manualUsage, readCodexUsage } from './analytics/codex-usage-adapter.mjs';
import { findVscodeRollout, outsideVscodeRollout, readVscodeUsage, vscodeRolloutThread } from './analytics/vscode-usage-adapter.mjs';
import {
  initializeAnalytics, startOperation, finishOperation, moveStory, readAnalytics,
  previewUsage, recordUsage, resolveUsage, saveVscodeUsage, sessionReference,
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
  start: [{ type: string, story: string, session: string, baseline: string, reference: string, vscode: boolean }, 1],
  finish: [{ outcome: string, export: string, final: boolean, vscode: boolean }, 1],
  move: [{ export: string }, 2],
  collect: [{ file: string, model: string, unassigned: boolean }, 1],
  'collect-vscode': [{ file: string, confirm: boolean, wait: boolean }, 1],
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
  start stories/NEW.json --vscode
  start --type revision --story STORY_ID [--vscode]
  start --type engine-development [--session ID]
  finish OPERATION_ID [--outcome succeeded|failed|abandoned] [--export exports/NEW.html] [--final | --vscode]
  move STORY_ID stories/RENAMED.json [--export exports/RENAMED.html]
  collect OPERATION_ID [--file EXTERNAL_JSONL] [--model NAME]
  collect --unassigned [--file EXTERNAL_JSONL] [--model NAME]
  collect-vscode OPERATION_ID [--file EXTERNAL_ROLLOUT_JSONL] [--confirm] [--wait]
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

async function currentVscodeRollout() {
  const thread = process.env.CODEX_THREAD_ID ?? process.env.CODEX_SESSION_ID;
  try {
    const found = findVscodeRollout(thread);
    if (!found) return null;
    const file = outsideVscodeRollout(root, found);
    return await vscodeRolloutThread(root, file, thread) ? { thread, file } : null;
  } catch {
    return null;
  }
}

function vscodeMarker(phase, operation, path) {
  console.error('TOKEN_ANALYTICS_VSCODE ' + JSON.stringify({ phase, operation, path }));
}

async function queueVscodeCollection(operation, file) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'collect-vscode',
    operation.id, '--file', file, '--confirm', '--wait'],
  { cwd: root, detached: true, stdio: 'ignore', windowsHide: true });
  try { await once(child, 'spawn'); }
  finally { child.unref(); }
}

async function collectVscode(operationId, options) {
  if (!operationId) throw Error('Supply a story operation ID.');
  const visibleState = readAnalytics(root);
  const operation = visibleState.operations.find(op => op.id === operationId);
  if (!operation) throw Error('Tracking operation was not found.');
  const storyPath = visibleState.stories.find(story => story.id === operation.storyId)?.path;
  const current = options.file ? null : await currentVscodeRollout();
  const file = options.file ? outsideVscodeRollout(root, options.file) : current?.file;
  if (!file) return { status: 'pending', reason: 'No matching local VS Code rollout. Supply an external log with --file.' };
  const deadline = Date.now() + (options.wait ? 90000 : 0);
  let result;
  do {
    const evidence = await readVscodeUsage(file, { root, operation, storyPath, expectedThread: current?.thread });
    if (evidence.status === 'verified') return saveVscodeUsage(root, evidence, operationId, { confirm: options.confirm });
    result = evidence;
    if (Date.now() >= deadline) break;
    await setTimeout(2000);
  } while (Date.now() < deadline);
  return result;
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
    case 'start': {
      if (values.vscode && (values.session || values.baseline || values.reference)) {
        throw Error('Use --vscode or supply manual session and baseline options.');
      }
      const vscode = values.vscode ? await currentVscodeRollout() : null;
      const operation = await startOperation(root, { type: values.type ?? 'creation',
        path: first, storyId: values.story, session: vscode?.thread ?? values.session, reference: values.reference,
        baseline: values.baseline ? await readJson(values.baseline) : null });
      json(operation);
      if (values.vscode) vscodeMarker('start', operation, first?.normalize('NFC'));
      break;
    }
    case 'finish': {
      if (values.vscode && values.final) throw Error('Use --vscode or --final.');
      const operation = await finishOperation(root, { operationId: first, outcome: values.outcome,
        exportPath: values.export, final: values.final });
      json(operation);
      if (values.vscode) {
        vscodeMarker('finish', operation);
        if (!operation.closedAt && operation.storyId && operation.outcome === 'succeeded') {
          const vscode = await currentVscodeRollout();
          if (vscode && (!operation.sessionId || operation.sessionId === sessionReference(vscode.thread))) {
            try {
              await queueVscodeCollection(operation, vscode.file);
              console.error('VS Code collection queued. Usage can be verified after this turn ends.');
            } catch {
              console.error('VS Code collection is pending. Retry with collect-vscode after this turn ends.');
            }
          } else console.error('VS Code collection is pending. No matching local rollout was found.');
        }
      }
      break;
    }
    case 'move': json(await moveStory(root, { storyId: first, path: second, exportPath: values.export })); break;
    case 'collect': {
      if (Boolean(first) === Boolean(values.unassigned)) throw Error('Choose an operation ID or --unassigned.');
      const stream = values.file ? createReadStream(outsideProject(values.file)) : process.stdin;
      const records = await readCodexUsage(stream, { model: values.model });
      json(records.length ? await recordUsage(root, records, first) : { status: 'pending', reason: 'No recorded final usage event.' });
      break;
    }
    case 'collect-vscode': json(await collectVscode(first, values)); break;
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
