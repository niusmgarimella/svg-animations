import {findMediaExecutable} from './ffprobe.mjs';

export function findFFmpeg(env = process.env) {
  return findMediaExecutable([env.FFMPEG_BIN || 'ffmpeg'], env);
}
