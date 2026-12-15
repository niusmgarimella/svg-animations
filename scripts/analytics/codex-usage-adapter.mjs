import { createInterface } from 'node:readline';
import { analyticsId, sessionReference, sourceReference, safeModel } from './story-session-manager.mjs';
import { cumulativeIncrement, normalizeUsage } from './token-usage-model.mjs';

const supportedEvent = /"type"\s*:\s*"(?:thread\.started|turn\.(?:started|completed|failed))"/;

export async function readCodexUsage(stream, { model } = {}) {
  let thread = null;
  let starts = 0;
  let terminals = 0;
  let uncertain = false;
  const records = [];
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    if (!supportedEvent.test(line)) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      uncertain = true;
      continue;
    }
    if (event.type === 'thread.started') {
      if (thread || starts || terminals) uncertain = true;
      thread = typeof event.thread_id === 'string' && /^[a-z\d_-]{8,128}$/i.test(event.thread_id)
        ? sessionReference(event.thread_id) : null;
    } else if (event.type === 'turn.started') {
      starts++;
    } else if (event.type === 'turn.completed' || event.type === 'turn.failed') {
      terminals++;
      if (!event.usage) continue;
      const usage = normalizeUsage(event.usage);
      // The supported CLI event has no turn ID. Identical session/usage evidence is intentionally conservative.
      const stableCounts = usage.input_tokens !== null && usage.output_tokens !== null
        ? [usage.input_tokens, usage.output_tokens] : [usage.total_tokens, usage];
      const eventId = analyticsId('codex-exec-turn', thread, stableCounts);
      records.push({ usage, model: safeModel(model), sessionId: thread, source: 'codex-exec-jsonl',
        partial: event.type === 'turn.failed', boundary: { scope: 'turn', reference: null, from: null, to: null, eventId } });
    }
  }
  if (uncertain || starts !== 1 || terminals !== 1 || !thread) {
    for (const record of records) record.issue = 'ambiguous-stream';
  }
  return records;
}

export function manualUsage(source, { scope, baseline, model, session, reference, registeredBaseline, partial }) {
  if (!['operation', 'cumulative'].includes(scope)) throw Error('Choose --scope operation or --scope cumulative.');
  const sessionId = sessionReference(session);
  const stream = sourceReference(reference) ?? registeredBaseline?.reference ?? null;
  let from = null;
  let to = null;
  let usage;
  if (scope === 'cumulative') {
    const before = baseline ?? registeredBaseline?.usage;
    if (!before || !stream) throw Error('Cumulative import requires a recorded baseline and counter epoch reference.');
    if (registeredBaseline && (stream !== registeredBaseline.reference
      || JSON.stringify(normalizeUsage(before)) !== JSON.stringify(normalizeUsage(registeredBaseline.usage)))) {
      throw Error('Cumulative input does not match the operation’s recorded baseline.');
    }
    ({ usage, from, to } = cumulativeIncrement(before, source));
  } else {
    if (baseline) throw Error('A baseline applies only to cumulative import.');
    usage = normalizeUsage(source);
  }
  const eventId = scope === 'cumulative' ? analyticsId('cumulative', stream, from, to)
    : analyticsId('manual-operation', sessionId, stream, usage);
  return { usage, model: safeModel(model), sessionId, source: 'manual-json', partial,
    boundary: { scope, reference: stream, from, to, eventId } };
}
