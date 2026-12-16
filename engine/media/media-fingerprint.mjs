import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';

export async function mediaFingerprint(file, {signal} = {}) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file, {signal})) digest.update(chunk);
  return 'sha256:' + digest.digest('hex');
}
