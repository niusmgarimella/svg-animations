import {parseVideoArgs} from './engine/video/video-options.mjs';
import {exportVideo} from './engine/video/video-engine.mjs';
import {multiplexVideo} from './engine/video/video-multiplex.mjs';

const help = `Usage: node generate-video.mjs <story.json> [options]
       node generate-video.mjs --mux-video <existing.mp4|webm> [story.json] --output <new-file> [audio options]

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
  --narration <wav|mp3>      Add local narration aligned to story time zero
  --story-narration          Use the story's narrationAudio WAV
  --music <wav|mp3>          Mix a local music track
  --effects <wav|mp3>        Mix a local sound-effects track
  --narration-gain <0..2>    Linear mix gain (default: 1)
  --music-gain <0..2>        Linear mix gain (default: 0.25)
  --effects-gain <0..2>      Linear mix gain (default: 0.5)
  --audio-policy <mode>      match-video, strict-match, or explicit-trim
  --allow-audio-trim         Approve truncation beyond the full animation
  --audio-bitrate <kbps>     AAC 32–320 (default 192), Opus 32–256 (default 128)
  --<track>-offset <s>       Place narration, music or effects at story time s
  --<track>-trim-start <s>   Start within the source recording
  --<track>-trim-end <s>     End within the source recording
  --<track>-fade-in <s>      Fade in the selected track
  --<track>-fade-out <s>     Fade out the selected track
  --loop-music               Loop the complete music recording
  --duck-music               Lower music while narration plays
  --audio-timeline <json>    Validate a saved Audio Timeline export
  --sync-report <json>       Validate a Phase 12 synchronization plan
  --provenance <new.json>    Save a source-video fingerprint and render time range
  --video-provenance <json>  Verify an existing video before multiplexing
  --replace-audio            Approve replacing an existing audio track
  --acknowledge-unverified-video   Use a full-range video without matching provenance
  --keep-frames              Retain PNG frames in a temporary directory
  --overwrite                Replace an existing output after verification
  -h, --help                 Show this help

Scene Engine videos are silent by default. Local Chromium, FFmpeg and FFprobe
are required. Override paths with CHROME_BIN, FFMPEG_BIN and FFPROBE_BIN.`;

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
    if (stage === 'muxing') console.log('Mixing and muxing audio with FFmpeg…');
    if (stage === 'verifying') console.log('Verifying video with FFprobe…');
    if (stage === 'complete') {
      console.log('Saved ' + event.output);
      console.log(event.metadata.size.toLocaleString('en-US') + ' bytes · ' + event.metadata.codec +
        ' · ' + event.metadata.duration.toFixed(3) + 's · completed in ' + elapsed.toFixed(1) + 's');
      const audio = event.metadata.audio;
      if (audio) console.log('Audio: ' + audio.codec + ' · ' + audio.sampleRateHz + ' Hz · ' + audio.channels +
        ' channels · ' + audio.durationSeconds.toFixed(3) + 's');
    }
  };
}

const controller = new AbortController();
const cancel = () => controller.abort(Error('Video export interrupted.'));
process.on('SIGINT', cancel);
process.on('SIGTERM', cancel);
try {
  const {story, muxVideo, help: showHelp, ...settings} = parseVideoArgs(process.argv.slice(2));
  if (showHelp) console.log(help);
  else {
    const callbacks = {signal: controller.signal, onProgress: reportProgress(), onWarning: text => console.warn(text)};
    if (muxVideo) await multiplexVideo(muxVideo, story, settings, callbacks);
    else {
      if (settings.videoProvenance !== undefined || settings.replaceAudio || settings.acknowledgeUnverifiedVideo) {
        throw Error('Existing video options require --mux-video.');
      }
      await exportVideo(story, settings, callbacks);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
  process.removeListener('SIGINT', cancel);
  process.removeListener('SIGTERM', cancel);
}
