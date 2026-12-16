import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec = promisify(execFile);

export function runMediaProcess(executable, args, {timeoutMs, cwd, signal} = {}) {
  return exec(executable, args, {
    cwd, timeout: timeoutMs, signal, killSignal: 'SIGKILL', windowsHide: true, maxBuffer: 4 * 1024 * 1024
  });
}
