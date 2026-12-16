import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec = promisify(execFile);

export function findMediaExecutable(candidates, env) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const files = path.isAbsolute(candidate) || /[\\/]/.test(candidate) ? [path.resolve(candidate)] :
      (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean).flatMap(directory =>
        process.platform === 'win32' && !path.extname(candidate) ? [path.join(directory, candidate + '.exe')] :
          [path.join(directory, candidate)]);
    for (const file of files) {
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch { /* Check the next candidate. */ }
    }
  }
  return undefined;
}

export function findFFprobe(env = process.env) {
  return findMediaExecutable([env.FFPROBE_BIN || 'ffprobe'], env);
}

export function runFFprobe(executable, args, {signal, timeout} = {}) {
  return exec(executable, args, {signal, timeout, maxBuffer: 2 * 1024 * 1024});
}

export async function probeMedia(executable, file, {entries, args = [], signal, timeout}) {
  const {stdout, stderr} = await runFFprobe(executable, [
    '-v', 'error', ...args, '-show_entries', entries, '-of', 'json', file
  ], {signal, timeout});
  return {data: JSON.parse(stdout), diagnostics: stderr};
}
