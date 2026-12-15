export const videoFrameRates = [24, 25, 30, 50, 60];
export const videoFormats = ['mp4', 'webm'];
export const videoQualities = ['low', 'medium', 'high'];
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

export function parseVideoArgs(args) {
  if (args.includes('--help') || args.includes('-h')) return {help: true};
  const values = {
    '--output': 'output', '-o': 'output', '--width': 'width', '--height': 'height', '--fps': 'fps',
    '--format': 'format', '--quality': 'quality', '--fit': 'fit', '--preset': 'preset',
    '--start': 'start', '--end': 'end'
  };
  const flags = {'--overwrite': 'overwrite', '--keep-frames': 'keepFrames'};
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
  if (!story || !/\.json$/i.test(story)) throw Error('Provide a story JSON path, or run with --help.');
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
