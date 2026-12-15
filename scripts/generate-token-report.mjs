import { lstatSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTokenAnalytics } from './analytics/token-usage-model.mjs';
import { readAnalytics } from './analytics/story-session-manager.mjs';

function csvCell(value) {
  if (value === null || value === undefined) return '""';
  const text = String(value);
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
const md = value => value == null ? 'Unknown' : String(value).replace(/[\r\n]+/g, ' ').replace(/[\\|<>\[\]`]/g, '\\$&');

export function formatTokenReport(analytics, format) {
  if (format === 'json') return JSON.stringify(analytics, null, 2) + '\n';
  const rows = [];
  const operations = (story, entries) => {
    for (const op of entries) {
      rows.push(['operation', story?.title, story?.path, story?.id, op.id, op.startedAt, op.type, op.outcome,
        op.totals.total_tokens, op.status, '', '', op.sessions.length]);
      for (const record of op.records) {
        rows.push(['record', story?.title, story?.path, story?.id, op.id, record.recordedAt, op.type, '',
          record.usage.total_tokens, record.completeness, record.attributionStatus, record.source, '', record.recordId,
          record.sessionId, record.model, record.usage.input_tokens, record.usage.cached_input_tokens,
          record.usage.cache_write_input_tokens, record.usage.output_tokens, record.usage.reasoning_output_tokens]);
      }
    }
  };
  for (const story of analytics.stories) {
    rows.push(['story', story.title, story.path, story.id, '', story.createdAt, '', '', story.totals.total_tokens,
      story.status, '', '', story.sessions.length]);
    operations(story, story.operations);
  }
  operations(null, analytics.otherOperations);
  for (const record of analytics.unassigned.filter(record => !record.operationId)) {
    rows.push(['record', '', '', '', '', record.recordedAt, 'unassigned', '', record.usage.total_tokens,
      record.completeness, record.attributionStatus, record.source, '', record.recordId, record.sessionId, record.model,
      record.usage.input_tokens, record.usage.cached_input_tokens, record.usage.cache_write_input_tokens,
      record.usage.output_tokens, record.usage.reasoning_output_tokens]);
  }
  const headers = ['Level', 'Story', 'Path', 'Story ID', 'Operation ID', 'Date', 'Operation', 'Outcome', 'Total tokens',
    'Completeness or status', 'Attribution', 'Source', 'Sessions', 'Record ID', 'Session ID', 'Model',
    'Input tokens', 'Cached input tokens', 'Cache-write input tokens', 'Output tokens', 'Reasoning output tokens'];
  if (format === 'csv') return [headers, ...rows].map(row => headers.map((_, index) => csvCell(row[index])).join(',')).join('\r\n') + '\r\n';
  if (format !== 'md') throw Error('Choose report format json, csv or md.');
  const columns = [0, 1, 4, 6, 8, 9, 10, 11];
  return [
    '# Token usage report', '', `Activation: ${analytics.activatedAt}`, '',
    `Tracked stories: ${analytics.summary.trackedStories}  `,
    `Recorded story tokens: ${analytics.summary.total_tokens ?? 'Unknown'}  `,
    `Pending operations: ${analytics.summary.pending}  `,
    `Usage awaiting review: ${analytics.summary.unassigned}`, '',
    'Incomplete records are shown for review. Totals include confirmed story usage only.', '',
    '| ' + columns.map(index => headers[index]).join(' | ') + ' |',
    '| ' + columns.map(() => '---').join(' | ') + ' |',
    ...rows.map(row => '| ' + columns.map(index => md(row[index])).join(' | ') + ' |'),
    '',
  ].join('\n');
}

export function generateTokenReport(root, format = 'md') {
  const analytics = buildTokenAnalytics(readAnalytics(root));
  const content = formatTokenReport(analytics, format);
  const file = `reports/TOKEN-USAGE-REPORT.${format}`;
  if (!lstatSync(join(root, 'reports')).isDirectory()) throw Error('Use a regular project reports directory.');
  writeFileSync(join(root, file), content, { flag: 'wx', mode: 0o600 });
  return file;
}
