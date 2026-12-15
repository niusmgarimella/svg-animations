import { createReadStream, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { analyticsId, safeModel, sessionReference, sourceReference, vscodeUsageSource } from './story-session-manager.mjs';
import { cumulativeIncrement, normalizeUsage, tokenFields } from './token-usage-model.mjs';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const dateParts = [/^\d{4}$/, /^\d{2}$/, /^\d{2}$/];
const sameUsage = (a, b) => a && b && tokenFields.every(key => a[key] === b[key]);
const zero = Object.fromEntries(tokenFields.map(field => [field, 0]));
const pending = reason => ({ status: 'pending', reason });

export function findVscodeRollout(thread = process.env.CODEX_THREAD_ID, home = process.env.CODEX_HOME || join(homedir(), '.codex')) {
  if (!uuid.test(thread ?? '')) return null;
  const sessions = join(home, 'sessions');
  if (!lstatSync(sessions, { throwIfNoEntry: false })?.isDirectory()) return null;
  function search(directory, depth) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const file = join(directory, entry.name);
      if (depth < dateParts.length) return entry.isDirectory() && dateParts[depth].test(entry.name) ? search(file, depth + 1) : [];
      return entry.isFile() && entry.name.startsWith('rollout-') && entry.name.endsWith('-' + thread + '.jsonl') ? [file] : [];
    });
  }
  const found = search(sessions, 0);
  return found.length === 1 ? found[0] : null;
}

export function outsideVscodeRollout(root, file) {
  const path = realpathSync(file);
  const rel = relative(root, path);
  if (!(isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) ||
      !path.endsWith('.jsonl') || !lstatSync(path).isFile()) {
    throw Error('Supply one external, regular Codex rollout JSONL file.');
  }
  return path;
}

function projectSession(payload, root, expectedThread) {
  if (!payload || !uuid.test(payload.id ?? '') || payload.session_id !== payload.id ||
      payload.source !== 'vscode' || payload.originator !== 'codex_vscode' ||
      expectedThread && payload.id !== expectedThread) return false;
  try { return realpathSync(payload.cwd) === root; }
  catch { return false; }
}

export async function vscodeRolloutThread(root, file, expectedThread) {
  const input = createReadStream(file);
  const stream = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of stream) {
      const entry = JSON.parse(line);
      return entry.type === 'session_meta' && projectSession(entry.payload, root, expectedThread) ? entry.payload.id : null;
    }
    return null;
  } finally {
    stream.close();
    input.destroy();
  }
}

// Tool output can be a text block or an exec result embedded in one text block.
function markerOutput(output) {
  const texts = Array.isArray(output) ? output.filter(item => item.type === 'input_text').map(item => item.text) : [output];
  const markers = [];
  for (const raw of texts) {
    if (typeof raw !== 'string' || !/token-analytics\.mjs (?:start|finish)|TOKEN_ANALYTICS_VSCODE/.test(raw)) continue;
    let text = raw;
    const wrapper = raw.match(/^\{[^\n]*"exit_code"[^\n]*"output"[^\n]*\}$/m);
    if (wrapper) {
      try { text = JSON.parse(wrapper[0]).output; }
      catch { continue; }
    }
    const previousLength = markers.length;
    for (const match of text.matchAll(/^TOKEN_ANALYTICS_VSCODE (\{[^\n]+\})$/gm)) {
      try { markers.push(JSON.parse(match[1])); }
      catch { /* An incomplete marker does not prove an operation boundary. */ }
    }
    // The legacy npm transcript prints the script banner and a pretty-printed operation.
    if (markers.length > previousLength) continue;
    for (const match of text.matchAll(/^> node scripts\/token-analytics\.mjs (start|finish)\b([^\n]*)\n\s*(\{[\s\S]*?^\})/gm)) {
      try { markers.push({ phase: match[1], args: match[2].trim(), operation: JSON.parse(match[3]) }); }
      catch { /* Unreadable output stays pending. */ }
    }
  }
  return markers;
}

function updateUsage(turn, p, thread, previous) {
  if (p.thread_id !== thread || p.session_id !== thread || p.turn_id !== turn.id || p.root_turn_id !== turn.id ||
      typeof p.response_id !== 'string' || turn.responses.has(p.response_id)) {
    turn.invalid = true;
    return previous;
  }
  const values = [p.usage, p.turn_token_usage, p.thread_token_usage].map(normalizeUsage);
  if (values.some(usage => tokenFields.some(field => usage[field] === null))) turn.invalid = true;
  const [usage, total, threadTotal] = values;
  turn.responses.add(p.response_id);
  const verifiedSum = tokenFields.every(field => total[field] === (turn.total ?? zero)[field] + usage[field]);
  const verifiedThread = tokenFields.every(field => threadTotal[field] === (previous ?? zero)[field] + usage[field]);
  if (!verifiedSum || !verifiedThread) turn.invalid = true;
  turn.total = total;
  turn.last = { usage, threadTotal };
  let model;
  try { model = safeModel(p.model); } catch { model = null; }
  if (turn.responses.size === 1) turn.model = model;
  else if (model !== turn.model) turn.mixedModel = true;
  return threadTotal;
}

function matchesMarker(marker, op, storyPath, time) {
  const observed = marker.operation;
  const expected = marker.phase === 'start' ? op.startedAt : op.finishedAt;
  const difference = Date.parse(time) - Date.parse(expected);
  return observed.id === op.id && observed.storyId === op.storyId && observed.type === op.type &&
    observed.startedAt === op.startedAt && difference >= 0 && difference <= 60000 &&
    (marker.phase === 'start' ? observed.outcome === 'open' && observed.finishedAt === null &&
      (op.type !== 'creation' || marker.path === storyPath || marker.args?.split(/\s+/)[0] === storyPath)
      : marker.phase === 'finish' && observed.outcome === op.outcome && observed.finishedAt === expected);
}

export async function readVscodeUsage(file, { root, operation, storyPath, expectedThread } = {}) {
  if (!operation?.storyId || operation.outcome !== 'succeeded' || !operation.finishedAt) {
    return pending('A completed, successful story operation is required.');
  }
  const input = createReadStream(file);
  const lines = createInterface({ input, crlfDelay: Infinity });
  let thread, turn, previous, candidate;
  let first = true, turns = 0, epochReset = false;
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      // Other log items have no bearing on measurement and need not be parsed.
      if (!first && !/"type"\s*:\s*"(?:session_meta|task_started|task_complete|turn_aborted|user_message|token_count|token_usage_record|custom_tool_call|custom_tool_call_output|function_call|function_call_output)"/.test(line)) continue;
      let e;
      try { e = JSON.parse(line); }
      catch { return pending('The rollout has an incomplete or malformed evidence record.'); }
      const p = e.payload;
      if (first) {
        first = false;
        if (e.type !== 'session_meta' || !projectSession(p, root, expectedThread) ||
            operation.sessionId && sessionReference(p.id) !== operation.sessionId) {
          return pending('The VS Code session or project could not be verified.');
        }
        thread = p.id;
        continue;
      }
      if (e.type === 'session_meta') {
        if (!projectSession(p, root, thread)) return pending('A resumed session header changed identity or project.');
        continue;
      }
      if (e.type === 'event_msg' && p?.type === 'task_started') {
        if (candidate && Date.parse(e.timestamp) > Date.parse(operation.finishedAt) + 60000) break;
        if (turn) return pending('The rollout contains overlapping or incomplete turn boundaries.');
        if (!uuid.test(p.turn_id ?? '') || p.turn_id !== p.root_turn_id) return pending('The rollout is not a root session.');
        turn = { id: p.turn_id, start: e.timestamp, before: previous ?? (turns === 0 ? zero : null),
          users: 0, markers: [], calls: new Map(), responses: new Set(), invalid: false, lastCounter: null };
        turns++;
      } else if (e.type === 'token_usage_record') {
        try {
          if (!turn) return pending('Measured usage falls outside a recorded turn.');
          const next = updateUsage(turn, p, thread, previous);
          if (previous && next && tokenFields.some(field => next[field] < previous[field])) epochReset = true;
          previous = next;
          turn.lastCounter = null;
        } catch {
          return pending('A measured usage record is missing required numeric evidence.');
        }
      } else if (e.type === 'event_msg' && p?.type === 'token_count' && p.info && turn) {
        try { turn.lastCounter = normalizeUsage(p.info.total_token_usage); }
        catch { turn.invalid = true; }
      } else if (e.type === 'event_msg' && p?.type === 'user_message' && turn) {
        turn.users++;
      } else if (e.type === 'response_item' && turn) {
        if (['custom_tool_call', 'function_call'].includes(p?.type) && typeof p.call_id === 'string') {
          const command = p.input ?? p.arguments ?? '';
          if (typeof command === 'string' && ['exec', 'exec_command'].includes(p.name)) {
            const phases = [...command.matchAll(/(?:npm run (?:--silent )?analytics\s+--|node scripts\/token-analytics\.mjs)\s+(start|finish)\b/g)]
              .map(match => match[1]);
            if (phases.length) turn.calls.set(p.call_id, new Set(phases));
          }
        } else if (['custom_tool_call_output', 'function_call_output'].includes(p?.type) && turn.calls.has(p.call_id)) {
          for (const marker of markerOutput(p.output)) {
            if (marker.operation && turn.calls.get(p.call_id).has(marker.phase)) {
              turn.markers.push({ marker, time: e.timestamp });
            }
          }
          turn.calls.delete(p.call_id);
        }
      } else if (e.type === 'event_msg' && ['task_complete', 'turn_aborted'].includes(p?.type)) {
        if (!turn || p.turn_id !== turn.id || p.root_turn_id !== turn.id) return pending('A terminal event did not match its turn.');
        const matched = turn.markers.filter(entry => entry.marker.operation.id === operation.id);
        if (matched.length) {
          if (candidate) return pending('The operation appeared in more than one turn.');
          if (p.type !== 'task_complete' || turn.users !== 1 || matched.length !== 2 ||
              turn.markers.some(entry => entry.marker.phase === 'start' && entry.marker.operation.id !== operation.id) ||
              matched[0].marker.phase !== 'start' || matched[1].marker.phase !== 'finish' ||
              matched.some(({ marker, time }) => !matchesMarker(marker, operation, storyPath, time)) ||
              !(Date.parse(turn.start) <= Date.parse(operation.startedAt) &&
                Date.parse(matched[1].time) <= Date.parse(e.timestamp))) {
            return pending('The operation is not isolated in one verified completed story turn.');
          }
          if (epochReset || turn.invalid || !turn.before || !turn.last || !sameUsage(turn.lastCounter, turn.last.threadTotal)) {
            return pending('The completed turn is missing consistent usage counters.');
          }
          let increment;
          try { increment = cumulativeIncrement(turn.before, turn.last.threadTotal); }
          catch { return pending('The thread counters did not advance in a single verified epoch.'); }
          if (!sameUsage(turn.total, increment.usage)) return pending('The turn and thread usage totals disagree.');
          const reference = sourceReference('codex-vscode-rollout-v1:' + thread);
          candidate = { status: 'verified', operationId: operation.id, baseline: { reference, usage: turn.before },
            record: { usage: increment.usage, model: turn.mixedModel ? null : turn.model, sessionId: sessionReference(thread),
              source: vscodeUsageSource, boundary: { scope: 'cumulative', reference, from: increment.from, to: increment.to,
                eventId: analyticsId(vscodeUsageSource, thread, turn.id, turn.start, increment.from, increment.to) } } };
        }
        turn = null;
      }
    }
    return candidate ?? pending('No completed VS Code turn contains both operation markers yet.');
  } finally {
    lines.close();
    input.destroy();
  }
}
