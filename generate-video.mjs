import {parseVideoArgs} from './engine/video/video-options.mjs';
import {exportVideo} from './engine/video/video-engine.mjs';

const help = `Usage: node generate-video.mjs <story.json> [options]

  -o, --output <file>        Output path (default: videos/<story-name>.mp4)
  --format <mp4|webm>        Container (default: MP4 or output extension)
  --preset <name>            hd, full-hd, 4k, vertical, or square
  --width <pixels>           Even width from 2 to 4096
  --height <pixels>          Even height from 2 to 4096
  --fps <24|25|30|50|60>      Frame rate (default: 30)
  --quality <level>          low, medium, or high (default: high)
  --fit <mode>                contain, cover, or stretch (default: contain)
  --start <seconds>          First timestamp (default: 0)
  --end <seconds>            Exclusive end (default: story duration)
  --keep-frames              Retain PNG frames in a temporary directory
  --overwrite                Replace an existing output after verification
  -h, --help                 Show this help

VIDEO-01 exports silent Scene Engine videos. Local Chromium, FFmpeg and
FFprobe are required. Override paths with CHROME_BIN, FFMPEG_BIN and FFPROBE_BIN.`;

function reportProgress() {
  let lastUpdate = -Infinity, activeLine = false;
  return event => {
    const {stage, title, width, height, fps, frames, framesRendered, elapsed, remaining, frameDirectory} = event;
    if (stage === 'rendering') {
      if (framesRendered > 0 && framesRendered < frames && elapsed - lastUpdate < 1) return;
      lastUpdate = elapsed;
      const eta = remaining === undefined ? '' : ' · ~' + remaining.toFixed(1) + 's remaining';
      const message = 'Rendering ' + framesRendered + '/' + frames + ' (' +
        Math.floor(framesRendered / frames * 100) + '%) · ' + elapsed.toFixed(1) + 's elapsed' + eta;
      if (process.stdout.isTTY) {
        process.stdout.write('\r\x1b[2K' + message);
        activeLine = true;
      } else console.log(message);
      return;
    }
    if (activeLine) { process.stdout.write('\n'); activeLine = false; }
    if (stage === 'checking-tools') {
      console.log('Video export: ' + title);
      console.log(event.duration.toFixed(3) + 's · ' + width + '×' + height + ' · ' + fps + ' FPS · ' + frames + ' frames');
    }
    if (stage === 'initializing') {
      console.log('Initializing Chromium and decoding artwork…');
      if (frameDirectory) console.log('Debug frames: ' + frameDirectory);
    }
    if (stage === 'encoding') console.log('Finalizing encoding…');
    if (stage === 'verifying') console.log('Verifying video with FFprobe…');
    if (stage === 'complete') {
      console.log('Saved ' + event.output);
      console.log(event.metadata.size.toLocaleString('en-US') + ' bytes · ' + event.metadata.codec +
        ' · ' + event.metadata.duration.toFixed(3) + 's · completed in ' + elapsed.toFixed(1) + 's');
    }
  };
}

const controller = new AbortController();
const cancel = () => controller.abort(Error('Video export interrupted.'));
process.on('SIGINT', cancel);
process.on('SIGTERM', cancel);
try {
  const {story, help: showHelp, ...settings} = parseVideoArgs(process.argv.slice(2));
  if (showHelp) console.log(help);
  else await exportVideo(story, settings, {
    signal: controller.signal, onProgress: reportProgress(), onWarning: text => console.warn(text)
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
  process.removeListener('SIGINT', cancel);
  process.removeListener('SIGTERM', cancel);
}
