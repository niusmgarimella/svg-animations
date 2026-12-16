export const videoFrameRates = [24, 25, 30, 50, 60];
export const videoFormats = ['mp4', 'webm'];
export const videoQualities = ['low', 'medium', 'high'];
export const videoAudioDurationTolerance = .05;
const videoAudioSampleTolerance = 1 / 48000;
const videoAudioSeconds = seconds => seconds.toFixed(3) + ' s';
export const videoAudioPolicies = ['match-video', 'strict-match', 'explicit-trim'];
const videoAudioRoles = [['narration', 1], ['music', .25], ['effects', .5]];
const videoAudioFields = [
  ['Gain', 'gain'], ['Offset', 'offset'], ['TrimStart', 'trim-start'], ['TrimEnd', 'trim-end'],
  ['FadeIn', 'fade-in'], ['FadeOut', 'fade-out']
];
export const videoAudioValueFlags = Object.fromEntries([
  ...videoAudioRoles.flatMap(([role]) => [[`--${role}`, role], ...videoAudioFields.map(([key, flag]) =>
    [`--${role}-${flag}`, role + key])]),
  ['--audio-timeline', 'audioTimeline'], ['--sync-report', 'syncReport'], ['--audio-policy', 'audioPolicy'],
  ['--audio-bitrate', 'audioBitrate']
]);
export const videoAudioSwitchFlags = {'--story-narration': 'storyNarration', '--allow-audio-trim': 'allowAudioTrim',
  '--loop-music': 'loopMusic', '--duck-music': 'duckMusic'};
export const videoFits = ['contain', 'cover', 'stretch'];
export const videoPresets = {
  hd: [1280, 720], 'full-hd': [1920, 1080], '4k': [3840, 2160],
  vertical: [1080, 1920], square: [1080, 1080]
};
const videoDimensionLimit = 4096;

function videoNumber(value, label) {
  if (typeof value === 'string' && !/^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
    throw Error(label + ' must be a number.');
  }
  const number = Number(value);
  if (!Number.isFinite(number) || (typeof value !== 'number' && typeof value !== 'string')) {
    throw Error(label + ' must be a finite number.');
  }
  return number;
}

function videoChoice(value, choices, label) {
  if (!choices.includes(value)) throw Error(label + ' must be one of ' + choices.join(', ') + '.');
  return value;
}

function videoEvenDimension(value, label) {
  const number = videoNumber(value, label);
  if (!Number.isInteger(number) || number % 2 || number < 2 || number > videoDimensionLimit) {
    throw Error(label + ' must be an even integer from 2 to ' + videoDimensionLimit + '.');
  }
  return number;
}

export function videoFrameCount(duration, fps) {
  if (!Number.isFinite(duration) || duration <= 0 || !videoFrameRates.includes(fps)) throw Error('Invalid frame duration or FPS.');
  const exact = duration * fps;
  const nearest = Math.round(exact);
  const count = Math.abs(exact - nearest) <= Number.EPSILON * 8 * exact ? nearest : Math.ceil(exact);
  if (!Number.isSafeInteger(count)) throw Error('The selected time range contains too many frames.');
  return Math.max(1, count);
}

export function resolveVideoOptions(options, authored) {
  const {width: sourceWidth, height: sourceHeight, duration: storyDuration} = authored;
  if (!Number.isSafeInteger(sourceWidth) || sourceWidth < 1 || !Number.isSafeInteger(sourceHeight) ||
      sourceHeight < 1 || !Number.isFinite(storyDuration) || storyDuration <= 0) {
    throw Error('The story must have a positive duration and an authored resolution.');
  }
  const fps = videoChoice(videoNumber(options.fps ?? 30, 'FPS'), videoFrameRates, 'FPS');
  const format = videoChoice(options.format ?? 'mp4', videoFormats, 'Format');
  const quality = videoChoice(options.quality ?? 'high', videoQualities, 'Quality');
  const fit = videoChoice(options.fit ?? 'contain', videoFits, 'Fit');
  const start = videoNumber(options.start ?? 0, 'Start');
  const end = videoNumber(options.end ?? storyDuration, 'End');
  if (start < 0 || end <= start || end > storyDuration) {
    throw Error('Choose a range with 0 ≤ start < end ≤ ' + storyDuration + ' seconds.');
  }

  const nearestEven = value => Math.max(2, Math.round(value / 2) * 2);
  let {width, height} = options;
  if (options.preset !== undefined) {
    if (width !== undefined || height !== undefined) throw Error('Use a resolution preset or explicit dimensions.');
    videoChoice(options.preset, Object.keys(videoPresets), 'Resolution preset');
    [width, height] = videoPresets[options.preset];
  } else if (width === undefined && height === undefined) {
    const [maxWidth, maxHeight] = sourceWidth >= sourceHeight ? videoPresets['full-hd'] : videoPresets.vertical;
    const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    width = nearestEven(sourceWidth * scale);
    height = nearestEven(sourceHeight * scale);
  } else if (width === undefined) {
    width = nearestEven(videoEvenDimension(height, 'Height') * sourceWidth / sourceHeight);
  } else if (height === undefined) {
    height = nearestEven(videoEvenDimension(width, 'Width') * sourceHeight / sourceWidth);
  }
  width = videoEvenDimension(width, 'Width');
  height = videoEvenDimension(height, 'Height');
  const duration = end - start;
  return {width, height, fps, format, quality, fit, start, end, duration, frames: videoFrameCount(duration, fps)};
}

export function videoFitLayout(sourceWidth, sourceHeight, width, height, fit) {
  if (fit === 'stretch') return {captureWidth: width, captureHeight: height, x: 0, y: 0, width, height};
  const scale = (fit === 'cover' ? Math.max : Math.min)(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale, drawHeight = sourceHeight * scale;
  // Use a bounded capture raster, then crop or pad when compositing into the output canvas.
  const rasterScale = Math.min(scale, videoDimensionLimit / Math.max(sourceWidth, sourceHeight));
  return {
    captureWidth: Math.max(1, Math.round(sourceWidth * rasterScale)),
    captureHeight: Math.max(1, Math.round(sourceHeight * rasterScale)),
    x: (width - drawWidth) / 2, y: (height - drawHeight) / 2, width: drawWidth, height: drawHeight
  };
}

export function resolveVideoAudioOptions(options) {
  const tracks = [];
  for (const key of Object.values(videoAudioSwitchFlags)) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') throw Error(key + ' must be boolean.');
  }
  if (options.narration !== undefined && options.storyNarration) {
    throw Error('Choose --narration or --story-narration.');
  }
  for (const [role, fallback] of videoAudioRoles) {
    const file = options[role];
    const useStory = role === 'narration' && Boolean(options.storyNarration);
    if (file !== undefined && (typeof file !== 'string' || !file.trim() || /[\x00-\x1f\x7f]/.test(file) || !/\.(wav|mp3)$/i.test(file))) {
      throw Error('Choose a local WAV or MP3 file for ' + role + '.');
    }
    if (file === undefined && !useStory) {
      if (videoAudioFields.some(([key]) => options[role + key] !== undefined)) {
        throw Error('Set ' + role + ' controls only when that track is enabled.');
      }
      continue;
    }
    const gain = videoNumber(options[role + 'Gain'] ?? fallback, role + ' gain');
    if (gain < 0 || gain > 2) throw Error(role + ' gain must be from 0 to 2.');
    const track = {role, file, gain};
    for (const [key, flag] of videoAudioFields.slice(1)) {
      if (options[role + key] === undefined) continue;
      const seconds = videoNumber(options[role + key], role + ' ' + flag);
      if (seconds < 0) throw Error(role + ' ' + flag + ' must be non-negative.');
      track[key[0].toLowerCase() + key.slice(1)] = seconds;
    }
    if (track.trimEnd !== undefined && track.trimEnd <= (track.trimStart ?? 0)) {
      throw Error(role + ' source trim end must be after its start.');
    }
    if (role === 'music' && options.loopMusic) {
      if (track.trimStart || track.trimEnd !== undefined) throw Error('Loop a complete music file. Prepare a trimmed music file separately.');
      track.loop = true;
    }
    tracks.push(track);
  }
  for (const key of ['audioTimeline', 'syncReport']) {
    if (options[key] === undefined) continue;
    if (typeof options[key] !== 'string' || /[\x00-\x1f\x7f]/.test(options[key]) || !/\.json$/i.test(options[key])) {
      throw Error('Choose a local JSON file for ' + key + '.');
    }
    if (!tracks.some(track => track.role === 'narration')) throw Error('A reviewed audio report requires a narration source.');
  }
  return tracks;
}

export function resolveVideoAudioPolicy(options, format, tracks) {
  const policy = videoChoice(options.audioPolicy ?? 'match-video', videoAudioPolicies, 'Audio policy');
  const bitrate = videoNumber(options.audioBitrate ?? (format === 'mp4' ? 192 : 128), 'Audio bitrate');
  const max = format === 'mp4' ? 320 : 256;
  if (!Number.isSafeInteger(bitrate) || bitrate < 32 || bitrate > max) {
    throw Error('Audio bitrate must be an integer from 32 to ' + max + ' kbps for ' + format.toUpperCase() + '.');
  }
  const has = role => tracks.some(track => track.role === role);
  if (options.audioBitrate !== undefined && !tracks.length) throw Error('Audio bitrate requires an audio track.');
  if ((policy !== 'match-video' || options.allowAudioTrim) && !has('narration')) throw Error('The narration duration policy requires narration.');
  if (options.loopMusic && !has('music')) throw Error('Music looping requires a music track.');
  if (options.duckMusic && !(has('music') && has('narration'))) throw Error('Music ducking requires music and narration.');
  return {policy, bitrate, allowTrim: Boolean(options.allowAudioTrim || policy === 'explicit-trim'), duckMusic: Boolean(options.duckMusic)};
}

export function parseVideoArgs(args) {
  if (args.includes('--help') || args.includes('-h')) return {help: true};
  const values = {
    '--output': 'output', '-o': 'output', '--width': 'width', '--height': 'height', '--fps': 'fps',
    '--format': 'format', '--quality': 'quality', '--fit': 'fit', '--preset': 'preset',
    '--start': 'start', '--end': 'end', '--mux-video': 'muxVideo', '--video-provenance': 'videoProvenance',
    '--provenance': 'provenance', ...videoAudioValueFlags
  };
  const flags = {'--overwrite': 'overwrite', '--keep-frames': 'keepFrames', '--replace-audio': 'replaceAudio',
    '--acknowledge-unverified-video': 'acknowledgeUnverifiedVideo', ...videoAudioSwitchFlags};
  const options = {};
  let story;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (Object.hasOwn(values, arg) || Object.hasOwn(flags, arg)) {
      const flag = Object.hasOwn(flags, arg);
      const key = flag ? flags[arg] : values[arg];
      if (Object.hasOwn(options, key)) throw Error('Duplicate option: ' + arg);
      if (!flag && (!args[i + 1] || args[i + 1].startsWith('--'))) throw Error('Missing value for ' + arg);
      options[key] = flag || args[++i];
    } else if (arg.startsWith('-')) {
      throw Error('Unknown option: ' + arg);
    } else if (story !== undefined) {
      throw Error('Provide one story JSON path. Use --output to set the output file.');
    } else {
      story = arg;
    }
  }
  if ((!story && !options.muxVideo) || (story && !/\.json$/i.test(story))) throw Error('Provide a story JSON path or --mux-video, or run with --help.');
  return {story, ...options};
}

export function videoStoryHasAudio(story) {
  const cues = actions => Array.isArray(actions) && actions.some(action =>
    ['sound', 'music', 'narration'].includes(action?.type) || cues(action?.actions));
  return Boolean(story.narrationAudio || story.narration?.length || cues(story.timeline?.actions));
}

export function videoOutputFormat(output, format) {
  if (output === undefined) return videoChoice(format ?? 'mp4', videoFormats, 'Format');
  const extension = typeof output === 'string' && !/[\x00-\x1f\x7f]/.test(output) &&
    /(?:^|[\\/])[^\\/]+\.(mp4|webm)$/i.exec(output)?.[1]?.toLowerCase();
  if (!extension) throw Error('Output must be a file path ending in .mp4 or .webm.');
  if (format !== undefined && extension !== format) throw Error('Output extension and --format must match.');
  return extension;
}

export function planVideoAudioTracks(tracks, host, options, policy, onWarning = () => {}) {
  return tracks.map(track => {
    const {role, durationSeconds, loop, offset = 0, trimStart = 0, trimEnd = durationSeconds, fadeIn = 0, fadeOut = 0} = track;
    if (offset >= host.duration || trimStart >= durationSeconds || trimEnd > durationSeconds + .00051 || trimEnd <= trimStart) {
      throw Error('Invalid ' + role + ' offset or source trim. Keep its start inside the story and its source range inside the recording.');
    }
    const sourceEnd = Math.min(trimEnd, durationSeconds);
    const naturalEnd = offset + sourceEnd - trimStart;
    const trackEnd = loop ? options.end : Math.min(naturalEnd, host.duration);
    const audibleDuration = Math.max(0, trackEnd - offset);
    const fadeWindow = loop && trackEnd <= offset ? host.duration - offset : audibleDuration;
    if ([fadeIn, fadeOut].some(fade => fade > 0 && fade < videoAudioSampleTolerance)) {
      throw Error(role + ' fades must be at least one sample at 48 kHz or disabled.');
    }
    if (fadeIn + fadeOut > fadeWindow + videoAudioSampleTolerance) {
      throw Error(role + ' fades exceed the effective track duration of ' + videoAudioSeconds(fadeWindow) + '.');
    }
    if (role === 'narration') {
      if (policy.policy === 'strict-match' && Math.abs(naturalEnd - host.duration) > videoAudioDurationTolerance) {
        throw Error('Strict narration match requires the effective end to be within 0.050 s of the animation duration.');
      }
      const overrun = naturalEnd - host.duration;
      if (overrun > videoAudioSampleTolerance && !policy.allowTrim) {
        throw Error('Narration exceeds the full animation by ' + videoAudioSeconds(overrun) +
          '. Use Phase 12.6 synchronization to fit the recording, or explicitly approve removal with --allow-audio-trim.');
      }
      if (overrun > videoAudioSampleTolerance) {
        onWarning('Approved narration trim removes ' + videoAudioSeconds(Math.min(overrun, sourceEnd - trimStart)) +
          ' at the story end. Original recording: ' + videoAudioSeconds(durationSeconds) +
          ', narration within the full animation: ' + videoAudioSeconds(audibleDuration) + '.');
      }
      if (trimStart > 0 || sourceEnd < durationSeconds - videoAudioSampleTolerance) {
        onWarning('Explicit narration source boundaries select ' + videoAudioSeconds(sourceEnd - trimStart) +
          ' of the ' + videoAudioSeconds(durationSeconds) + ' recording.');
      }
      const included = Math.max(0, Math.min(options.end, trackEnd) - Math.max(options.start, offset));
      if (audibleDuration - included > videoAudioSampleTolerance) {
        onWarning('The requested partial video range excludes ' + videoAudioSeconds(audibleDuration - included) +
          ' of narration within the animation.');
      }
      if (fadeIn || fadeOut) onWarning('Narration fades are enabled. Review speech at the affected boundaries.');
    }
    if (trackEnd <= options.start || offset >= options.end) onWarning('The ' + role + ' track is outside the export range.');
    else if (trackEnd + .001 < options.end) onWarning('The ' + role + ' source ends before the export range. Its tail will be silent.');
    return {...track, offset, trimStart, trimEnd: sourceEnd, trackEnd};
  });
}
