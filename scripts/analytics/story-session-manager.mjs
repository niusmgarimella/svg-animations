import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { mkdir, open, rename, rm, rmdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { validate, storyOutputInfo } from '../../generate.mjs';
import { normalizeUsage, tokenFields } from './token-usage-model.mjs';

const operationTypes = ['creation', 'revision', 'engine-development', 'unassigned'];
const outcomes = ['open', 'succeeded', 'failed', 'abandoned'];
const attributions = ['confirmed', 'unassigned', 'conflict', 'excluded'];
export const vscodeUsageSource = 'codex-vscode-rollout';
const sources = ['codex-exec-jsonl', 'manual-json', vscodeUsageSource];
const scopes = ['turn', 'operation', 'cumulative'];
const identifier = /^(?:[a-f\d]{24,64}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i;
const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const positive = value => Number.isFinite(value) && value > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const expect = (condition, message) => { if (!condition) throw Error(message); };
const pathKey = file => file.normalize('NFC').toLowerCase();
const now = () => new Date().toISOString();

export function analyticsId(...values) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

function localReference(value, purpose) {
  if (value == null || value === '') return null;
  expect(typeof value === 'string' && value.length <= 256, 'Invalid session or source reference.');
  return analyticsId(purpose, value).slice(0, 32);
}
export const sessionReference = value => localReference(value, 'session');
export const sourceReference = value => localReference(value, 'source');

export function safeModel(value) {
  if (value == null || value === '') return null;
  expect(typeof value === 'string' && /^[\w][\w.:-]{0,79}$/.test(value)
    && !/^(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|ASIA)/i.test(value), 'Invalid model label.');
  return value;
}

function projectFile(path, dir, extension) {
  expect(typeof path === 'string' && path.length <= 512 && path.startsWith(dir + '/')
    && path.toLowerCase().endsWith(extension) && path.split('/').every(segment =>
      segment && !segment.startsWith('.') && /^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*$/u.test(segment)),
    `Use a project-relative ${extension} path under ${dir}/.`);
  return path.normalize('NFC');
}

function regularPath(root, file, mustExist) {
  const target = join(root, file);
  let current = root;
  for (const part of file.split('/')) {
    current = join(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat) {
      expect(!mustExist, 'Project file is unavailable.');
      return null;
    }
    expect(!stat.isSymbolicLink() && (current === target ? stat.isFile() && stat.nlink === 1 : stat.isDirectory()),
      'Analytics requires a regular project file without links.');
  }
  expect(relative(root, realpathSync(target)).split(sep).join('/') === file, 'Use the canonical project path.');
  return target;
}

function inventory(root, path = 'stories') {
  return readdirSync(join(root, path), { withFileTypes: true }).flatMap(entry => {
    const name = path + '/' + entry.name;
    if (entry.name.startsWith('.')) return [];
    if (entry.isDirectory()) return inventory(root, name);
    return entry.name.toLowerCase().endsWith('.json') ? [name] : [];
  }).sort();
}

function exactKeys(value, keys) {
  return object(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
const storyKeys = ['id', 'path', 'aliases', 'title', 'createdAt', 'generatedAt', 'duration', 'creationDuration', 'exportPath'];
const operationKeys = ['id', 'storyId', 'type', 'startedAt', 'finishedAt', 'closedAt', 'outcome', 'sessionId', 'baseline'];
const recordKeys = [
  'schemaVersion', 'recordId', 'storyId', 'operationId', 'sessionId', 'operationType', 'model', 'recordedAt',
  'source', 'attributionStatus', 'completeness', 'usage', 'boundary', 'issue',
];
const issues = ['session-mismatch', 'ambiguous-stream', 'overlap', 'awaiting-association', 'excluded-by-user'];

export function validateStore(state) {
  expect(exactKeys(state, ['schemaVersion', 'activatedAt', 'historicalStories', 'stories', 'operations', 'records'])
    && state.schemaVersion === 1 && iso(state.activatedAt), 'Invalid analytics schema version or activation.');
  for (const key of ['historicalStories', 'stories', 'operations', 'records']) expect(Array.isArray(state[key]), 'Invalid analytics inventory.');
  expect(state.historicalStories.every(path => typeof path === 'string' && path.startsWith('stories/') &&
    path.toLowerCase().endsWith('.json') && path.split('/').every(segment => segment && segment !== '..' && segment !== '.')),
    'Invalid historical story inventory.');
  const paths = new Set(state.historicalStories.map(pathKey));
  for (const story of state.stories) {
    expect(exactKeys(story, storyKeys) && identifier.test(story.id) && Array.isArray(story.aliases)
      && iso(story.createdAt) && story.createdAt >= state.activatedAt
      && (story.generatedAt === null || iso(story.generatedAt) && story.generatedAt >= story.createdAt)
      && (story.title === null || typeof story.title === 'string' && story.title.length <= 250)
      && (story.duration === null || positive(story.duration))
      && (story.creationDuration === null || positive(story.creationDuration))
      && (!story.generatedAt || story.title && story.duration && story.creationDuration), 'Invalid tracked story.');
    if (story.exportPath !== null) projectFile(story.exportPath, 'exports', '.html');
    for (const path of [story.path, ...story.aliases]) {
      projectFile(path, 'stories', '.json');
      const key = pathKey(path);
      expect(!paths.has(key), 'Duplicate or historical tracked story path.');
      paths.add(key);
    }
  }
  const stories = new Map(state.stories.map(story => [story.id, story]));
  const operations = new Map(state.operations.map(operation => [operation.id, operation]));
  expect(stories.size === state.stories.length && operations.size === state.operations.length, 'Duplicate analytics identity.');
  for (const op of state.operations) {
    const baseline = op.baseline;
    let validBaseline = baseline === null;
    if (exactKeys(baseline, ['reference', 'usage']) && identifier.test(baseline.reference)
      && exactKeys(baseline.usage, tokenFields)) {
      const normalized = normalizeUsage(baseline.usage);
      validBaseline = normalized.total_tokens !== null && tokenFields.every(field => normalized[field] === baseline.usage[field]);
    }
    expect(validBaseline && exactKeys(op, operationKeys) && identifier.test(op.id) && operationTypes.includes(op.type)
      && iso(op.startedAt) && op.startedAt >= state.activatedAt
      && (op.finishedAt === null || iso(op.finishedAt) && op.finishedAt >= op.startedAt)
      && (op.closedAt === null || iso(op.closedAt) && op.finishedAt && op.closedAt >= op.finishedAt)
      && outcomes.includes(op.outcome) && ((op.outcome === 'open') === (op.finishedAt === null))
      && (op.sessionId === null || identifier.test(op.sessionId))
      && (['creation', 'revision'].includes(op.type) ? stories.has(op.storyId) : op.storyId === null),
      'Invalid tracking operation.');
  }
  expect(new Set(state.records.map(record => record.recordId)).size === state.records.length, 'Duplicate usage record.');
  const accepted = [];
  for (const record of state.records) {
    const op = operations.get(record.operationId);
    const { boundary } = record;
    expect(exactKeys(record, recordKeys) && record.schemaVersion === 1 && identifier.test(record.recordId)
      && (record.sessionId === null || identifier.test(record.sessionId))
      && (record.operationId === null || op)
      && record.storyId === (op?.storyId ?? null)
      && record.operationType === (op?.type ?? 'unassigned')
      && safeModel(record.model) === record.model
      && iso(record.recordedAt) && record.recordedAt >= (op?.startedAt ?? state.activatedAt)
      && sources.includes(record.source) && attributions.includes(record.attributionStatus)
      && (record.issue === null || issues.includes(record.issue))
      && ['final', 'partial'].includes(record.completeness)
      && (record.attributionStatus !== 'confirmed' || op && op.type !== 'unassigned' && record.issue === null)
      && exactKeys(boundary, ['scope', 'reference', 'from', 'to', 'eventId']) && scopes.includes(boundary.scope)
      && (boundary.reference === null || identifier.test(boundary.reference)) && identifier.test(boundary.eventId),
      'Invalid usage record.');
    expect(boundary.scope === 'cumulative' ? boundary.reference && Number.isSafeInteger(boundary.from)
      && Number.isSafeInteger(boundary.to) && boundary.from >= 0 && boundary.to > boundary.from
      && record.usage?.total_tokens === boundary.to - boundary.from
      : boundary.from === null && boundary.to === null, 'Invalid usage boundary.');
    const normalized = normalizeUsage(record.usage);
    expect(exactKeys(record.usage, tokenFields) && tokenFields.every(field => record.usage[field] === normalized[field]), 'Invalid normalized token fields.');
    if (record.attributionStatus === 'confirmed') {
      expect(!accepted.some(other => overlaps(other, record)), 'Overlapping confirmed usage in analytics database.');
      accepted.push(record);
    }
  }
  return state;
}

function overlaps(a, b) {
  const first = a.boundary;
  const second = b.boundary;
  if (first.eventId === second.eventId) return true;
  const sameOperation = a.operationId && a.operationId === b.operationId;
  const sameSession = a.sessionId && a.sessionId === b.sessionId;
  const verifiedRollout = a.source === vscodeUsageSource || b.source === vscodeUsageSource;
  if (verifiedRollout && sameOperation) return true;
  if (verifiedRollout && (!a.sessionId || !b.sessionId) &&
    ['input_tokens', 'output_tokens', 'total_tokens'].every(field =>
      a.usage[field] !== null && a.usage[field] === b.usage[field])) return true;
  if (first.scope === 'cumulative' && second.scope === 'cumulative') {
    return (first.reference === second.reference || verifiedRollout && sameSession)
      && first.from < second.to && second.from < first.to;
  }
  const sameSource = first.reference && first.reference === second.reference;
  if (first.scope === 'turn' && second.scope === 'turn' && sameSession
    && (a.completeness === 'partial' || b.completeness === 'partial')) return true;
  if (first.scope === 'operation' || second.scope === 'operation') {
    if (sameOperation || sameSession || sameSource) return true;
    // When a fallback has no source boundary, equal reported totals cannot prove distinct usage.
    if ((!a.sessionId || !b.sessionId) && a.usage.total_tokens !== null && a.usage.total_tokens === b.usage.total_tokens
      && a.usage.input_tokens === b.usage.input_tokens && a.usage.output_tokens === b.usage.output_tokens) return true;
  }
  return first.scope !== second.scope && (sameOperation || sameSession || sameSource);
}

function stableSort(state) {
  for (const [entries, date, identity] of [
    [state.stories, 'createdAt', 'id'], [state.operations, 'startedAt', 'id'], [state.records, 'recordedAt', 'recordId'],
  ]) entries.sort((a, b) => a[date].localeCompare(b[date]) || a[identity].localeCompare(b[identity]));
}

function statePath(root) {
  return join(root, 'analytics', 'token-usage.json');
}

export function readAnalytics(root, { optional = false } = {}) {
  try {
    root = realpathSync(root);
    const stat = lstatSync(statePath(root), { throwIfNoEntry: false });
    if (!stat && optional) return null;
    if (!stat) throw Error('Analytics is inactive. Run npm run analytics -- init.');
    regularPath(root, 'analytics/token-usage.json', true);
    return validateStore(JSON.parse(readFileSync(statePath(root), 'utf8')));
  } catch (error) {
    if (error.message.startsWith('Analytics is inactive')) throw error;
    throw Error('Analytics database did not pass validation. Preserve it and restore a verified backup. ' +
      (error instanceof SyntaxError ? 'Invalid JSON.' : error.message));
  }
}

async function update(root, mutate, initialize = false) {
  root = realpathSync(root);
  const directory = join(root, 'analytics');
  await mkdir(directory, { recursive: true });
  expect(lstatSync(directory).isDirectory(), 'Use a regular project analytics directory.');
  const lock = join(directory, '.write-lock');
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (attempt === 80) throw Error('Analytics writer lock is busy. Retry, or check recovery instructions.');
      await setTimeout(50);
    }
  }
  const temporary = join(directory, `.usage-${randomUUID()}.json`);
  try {
    const existing = readAnalytics(root, { optional: initialize });
    const state = existing ?? { schemaVersion: 1, activatedAt: now(), historicalStories: inventory(root), stories: [], operations: [], records: [] };
    const original = existing ? JSON.stringify(existing) : null;
    const result = mutate(state);
    stableSort(state);
    validateStore(state);
    if (original !== JSON.stringify(state)) {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(JSON.stringify(state, null, 2) + '\n');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, statePath(root));
    }
    return result;
  } finally {
    await rm(temporary, { force: true });
    await rmdir(lock);
  }
}

export function initializeAnalytics(root) {
  return update(root, state => ({ activatedAt: state.activatedAt, excludedStoryCount: state.historicalStories.length }), true);
}

function getOperation(state, id) {
  const operation = state.operations.find(op => op.id === id);
  expect(operation, 'Tracking operation was not found.');
  return operation;
}

function rejectReservedPath(state, path) {
  expect(!state.historicalStories.some(file => pathKey(file) === pathKey(path)), 'Historical stories are excluded from token tracking.');
  expect(!state.stories.some(story => [story.path, ...story.aliases].some(file => pathKey(file) === pathKey(path))),
    'This path already belongs to a tracked story. Use its story ID for revisions.');
}

export function startOperation(root, { type, path, storyId, session, baseline, reference }) {
  root = realpathSync(root);
  return update(root, state => {
    expect(['creation', 'revision', 'engine-development'].includes(type), 'Choose creation, revision or engine-development.');
    const operations = state.operations;
    const sessionId = sessionReference(session);
    let savedBaseline = null;
    if (baseline != null || reference != null) {
      expect(baseline && reference, 'Supply both a cumulative baseline and a counter reference.');
      const usage = normalizeUsage(baseline);
      expect(usage.total_tokens !== null, 'A cumulative baseline needs a known total.');
      savedBaseline = { usage, reference: sourceReference(reference) };
    }
    if (sessionId) expect(!operations.some(op => op.sessionId === sessionId && op.outcome === 'open'),
      'This session already has an open tracking operation. Finish it or use a dedicated turn.');
    if (type === 'creation') {
      expect(!storyId, 'Creation requires a new path.');
      path = projectFile(path, 'stories', '.json');
      rejectReservedPath(state, path);
      expect(!existsSync(join(root, path)) && !regularPath(root, path, false), 'Register a creation before writing its JSON.');
      const story = { id: randomUUID(), path, aliases: [], title: null, createdAt: now(), generatedAt: null,
        duration: null, creationDuration: null, exportPath: null };
      state.stories.push(story);
      storyId = story.id;
    } else if (type === 'revision') {
      expect(!path, 'Revision uses the tracked story ID.');
      expect(state.stories.some(story => story.id === storyId && story.generatedAt), 'Revision requires a generated tracked story ID.');
      expect(!operations.some(op => op.storyId === storyId && op.outcome === 'open'), 'Finish the open operation for this story first.');
    } else {
      expect(!storyId && !path, 'Engine development is tracked separately.');
      storyId = null;
    }
    const operation = { id: randomUUID(), storyId, type, startedAt: now(), finishedAt: null, closedAt: null,
      outcome: 'open', sessionId, baseline: savedBaseline };
    operations.push(operation);
    return operation;
  });
}

function storyMetadata(root, path, exportPath) {
  const source = regularPath(root, path, true);
  let story;
  try {
    story = JSON.parse(readFileSync(source, 'utf8'));
  } catch {
    throw Error('The tracked story is unreadable or has malformed JSON.');
  }
  validate(story);
  const { duration } = storyOutputInfo(story);
  if (exportPath) {
    exportPath = projectFile(exportPath, 'exports', '.html');
    regularPath(root, exportPath, true);
  }
  return { title: story.title, duration, exportPath: exportPath ?? null };
}

export function finishOperation(root, { operationId, outcome, exportPath, final = false }) {
  root = realpathSync(root);
  return update(root, state => {
    const op = getOperation(state, operationId);
    const story = state.stories.find(story => story.id === op.storyId);
    outcome ??= op.outcome === 'open' ? 'succeeded' : op.outcome;
    expect(outcomes.slice(1).includes(outcome), 'Choose succeeded, failed or abandoned.');
    expect(op.outcome === 'open' || op.outcome === outcome, 'This operation already has a final generation outcome.');
    if (outcome === 'succeeded' && story && (op.outcome === 'open' || exportPath)) {
      const metadata = storyMetadata(root, story.path, exportPath ?? story.exportPath);
      if (metadata.exportPath && metadata.exportPath !== story.exportPath) {
        expect(!state.stories.some(other => other.id !== story.id && other.exportPath
          && pathKey(other.exportPath) === pathKey(metadata.exportPath)), 'This export is already associated with another tracked story.');
        expect(lstatSync(join(root, metadata.exportPath)).mtimeMs >= Date.parse(op.startedAt),
          'Use an export generated during this operation.');
      }
      Object.assign(story, metadata);
      story.generatedAt ??= now();
      story.creationDuration ??= metadata.duration;
    }
    op.outcome = outcome;
    op.finishedAt ??= now();
    const records = state.records.filter(record => record.operationId === op.id);
    if (final && records.some(record => record.attributionStatus === 'confirmed')
      && records.every(record => record.attributionStatus === 'excluded' ||
        record.attributionStatus === 'confirmed' && record.completeness === 'final' && record.usage.total_tokens !== null)) {
      op.closedAt ??= now();
    }
    return op;
  });
}

export function moveStory(root, { storyId, path, exportPath }) {
  root = realpathSync(root);
  return update(root, state => {
    const story = state.stories.find(story => story.id === storyId && story.generatedAt);
    expect(story, 'Generated tracked story was not found.');
    expect(!state.operations.some(op => op.storyId === storyId && op.outcome === 'open'), 'Finish the open operation before reconciling a move.');
    path = projectFile(path, 'stories', '.json');
    rejectReservedPath(state, path);
    expect(!existsSync(join(root, story.path)), 'Move the original story before reconciling its analytics path.');
    const metadata = storyMetadata(root, path, exportPath ?? story.exportPath);
    story.aliases.push(story.path);
    Object.assign(story, metadata, { path });
    return story;
  });
}

function draftRecord(state, input, operationId) {
  const op = operationId ? getOperation(state, operationId) : null;
  const usage = normalizeUsage(input.usage);
  const sessionId = input.sessionId ?? op?.sessionId ?? null;
  const model = safeModel(input.model);
  const boundary = input.boundary;
  if (op?.baseline && boundary.scope === 'cumulative') {
    expect(op.baseline.reference === boundary.reference && op.baseline.usage.total_tokens === boundary.from,
      'Cumulative input does not match the operation’s recorded baseline.');
  }
  const recordId = analyticsId(boundary.eventId, op?.id ?? null);
  const issue = input.issue ?? (op?.sessionId && sessionId !== op.sessionId ? 'session-mismatch' : null)
    ?? (op && op.type !== 'unassigned' ? null : 'awaiting-association');
  return { schemaVersion: 1, recordId, storyId: op?.storyId ?? null, operationId: op?.id ?? null, sessionId,
    operationType: op?.type ?? 'unassigned', model, recordedAt: now(), source: input.source,
    attributionStatus: issue ? 'unassigned' : 'confirmed',
    completeness: input.partial || usage.total_tokens === null ? 'partial' : 'final', usage, boundary, issue };
}

function propose(state, input, operationId) {
  const record = draftRecord(state, input, operationId);
  const match = state.records.find(item => item.recordId === record.recordId ||
    item.operationId === record.operationId && item.boundary.eventId === record.boundary.eventId);
  if (match) {
    if (tokenFields.every(field => match.usage[field] === record.usage[field])) return { record: match, duplicate: true };
    record.recordId = analyticsId(record.recordId, record.usage);
    const variant = state.records.find(item => item.recordId === record.recordId);
    if (variant) return { record: variant, duplicate: true };
    record.attributionStatus = 'conflict';
    record.issue = 'overlap';
  }
  if (record.attributionStatus === 'confirmed' &&
    state.records.some(existing => existing.attributionStatus === 'confirmed' && overlaps(existing, record))) {
    record.attributionStatus = 'conflict';
    record.issue = 'overlap';
  }
  return { record, duplicate: false };
}

export function previewUsage(root, inputs, operationId) {
  const state = readAnalytics(realpathSync(root));
  return inputs.map(input => {
    const entry = propose(state, input, operationId);
    if (!entry.duplicate) state.records.push(entry.record);
    return entry;
  });
}

export function recordUsage(root, inputs, operationId) {
  return update(root, state => inputs.map(input => {
    const entry = propose(state, input, operationId);
    if (!entry.duplicate) {
      state.records.push(entry.record);
      if (operationId) getOperation(state, operationId).closedAt = null;
    }
    return entry;
  }));
}

export function saveVscodeUsage(root, evidence, operationId, { confirm = false } = {}) {
  const apply = state => {
    const op = getOperation(state, operationId);
    const input = evidence.record;
    const baseline = evidence.baseline;
    const pending = reason => ({ status: 'pending', reason });
    expect(evidence.status === 'verified' && evidence.operationId === op.id && input.source === vscodeUsageSource &&
      input.boundary.scope === 'cumulative' && input.boundary.reference === baseline.reference &&
      baseline.usage.total_tokens === input.boundary.from && identifier.test(input.sessionId) &&
      !input.partial && tokenFields.every(field => input.usage[field] !== null),
    'Expected verified VS Code operation evidence.');
    if (op.outcome !== 'succeeded' || !op.storyId || !op.finishedAt) return pending('The story has not finished successfully.');
    if (op.sessionId && op.sessionId !== input.sessionId) return pending('The operation is bound to another session.');
    if (op.baseline && (op.baseline.reference !== baseline.reference ||
      !tokenFields.every(field => op.baseline.usage[field] === baseline.usage[field]))) {
      return pending('The verified baseline disagrees with the registered baseline.');
    }
    const { record, duplicate } = propose(state, input, operationId);
    if (record.attributionStatus !== 'confirmed') return pending('This measurement overlaps or conflicts with existing usage.');
    if (state.records.some(other => other.operationId === operationId && other.recordId !== record.recordId &&
      other.attributionStatus !== 'excluded')) return pending('The operation already has usage that requires review.');
    if (!confirm) return { status: 'verified', duplicate, record, baseline };
    if (!duplicate) state.records.push(record);
    op.sessionId ??= input.sessionId;
    op.baseline ??= baseline;
    op.closedAt ??= now();
    return { status: 'collected', duplicate, record, baseline };
  };
  return confirm ? update(root, apply) : apply(readAnalytics(root));
}

export function resolveUsage(root, { recordId, operationId, replace = false, dismiss = false }) {
  return update(root, state => {
    const record = state.records.find(record => record.recordId === recordId);
    expect(record && record.attributionStatus !== 'excluded', 'Reviewable usage record was not found.');
    const previous = record.operationId && getOperation(state, record.operationId);
    if (dismiss) {
      expect(!operationId && !replace, 'Dismiss or associate the record in distinct commands.');
      record.attributionStatus = 'excluded';
      record.issue = 'excluded-by-user';
    } else {
      const op = getOperation(state, operationId);
      expect(record.source !== vscodeUsageSource || record.operationId === op.id,
        'Verified VS Code usage is tied to its recorded operation.');
      expect(!op.sessionId || !record.sessionId || op.sessionId === record.sessionId, 'Selected operation is bound to a different session.');
      expect(record.recordedAt >= op.startedAt, 'Usage was collected before this operation began.');
      const assigned = { ...record, operationId, storyId: op.storyId, operationType: op.type };
      const conflicts = state.records.filter(other => other !== record && other.attributionStatus === 'confirmed' && overlaps(other, assigned));
      expect(!conflicts.length || replace, 'This attribution overlaps confirmed usage. Review it before using --replace.');
      for (const other of conflicts) {
        other.attributionStatus = 'excluded';
        other.issue = 'excluded-by-user';
        if (other.operationId) getOperation(state, other.operationId).closedAt = null;
      }
      Object.assign(record, assigned, { attributionStatus: 'confirmed', issue: null });
      op.closedAt = null;
    }
    if (previous) previous.closedAt = null;
    return record;
  });
}
