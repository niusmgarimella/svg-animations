import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

export async function readDecodedAudioSamples(ffprobe, file, inputArgs, {signal} = {}) {
  signal?.throwIfAborted();
  const child = spawn(ffprobe, ['-v', 'warning', ...inputArgs, '-show_frames',
    '-show_entries', 'frame=nb_samples', '-of', 'default=nw=1:nk=0', file],
  {stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 60000, killSignal: 'SIGKILL', signal});
  let diagnostics = '', decodeError, processError;
  const corruption = /corrupt|truncat|invalid (?:data|frame|.*packet)|error (?:while )?decod|data size mismatch/i;
  const warnings = createInterface({input: child.stderr, crlfDelay: Infinity});
  warnings.on('line', line => {
    if (corruption.test(line)) decodeError ??= line;
    diagnostics = line;
  });
  const closed = new Promise(resolve => {
    child.once('error', error => { processError = error; });
    child.once('close', (code, signal) => resolve({code, signal}));
  });
  let samples = 0;
  const frames = createInterface({input: child.stdout, crlfDelay: Infinity});
  for await (const line of frames) {
    if (line.startsWith('nb_samples=')) {
      const count = Number(line.slice('nb_samples='.length));
      if (Number.isSafeInteger(count) && count > 0) samples += count;
    }
  }
  const {code, signal: exitSignal} = await closed;
  signal?.throwIfAborted();
  if (processError || code !== 0 || decodeError) {
    throw Error(processError?.message || decodeError || diagnostics || 'FFprobe exited with ' + (exitSignal ?? code));
  }
  return samples;
}
