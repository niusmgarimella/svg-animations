export const audioTimelineX = (time, scale) => time * scale;
export const audioTimelineTime = (x, scale, duration) => Math.min(duration, Math.max(0, x / scale));

export function audioTimelineScale(duration, viewWidth, zoom) {
  return Math.min(1000000 / Math.max(duration, 1), Math.max(1, viewWidth) * zoom / Math.max(duration, .001));
}

export function audioTimelineFirstOverlap(items, time) {
  let left = 0, right = items.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (items[mid].endSeconds <= time) left = mid + 1;
    else right = mid;
  }
  return left;
}

export function audioTimelineWaveformColumns(buckets, left, width, scale) {
  const columns = Array(width);
  const end = (left + width) / scale;
  for (let i = audioTimelineFirstOverlap(buckets, left / scale); buckets[i]?.startSeconds < end; i++) {
    const bucket = buckets[i];
    const from = Math.max(0, Math.floor(audioTimelineX(bucket.startSeconds, scale) - left));
    const to = Math.min(width, Math.ceil(audioTimelineX(bucket.endSeconds, scale) - left));
    for (let column = from; column < to; column++) {
      const value = columns[column];
      if (value) {
        value.min = Math.min(value.min, bucket.min);
        value.max = Math.max(value.max, bucket.max);
        value.peak = Math.max(value.peak, bucket.peak);
        value.rms = Math.max(value.rms, bucket.rms);
      } else columns[column] = {min: bucket.min, max: bucket.max, peak: bucket.peak, rms: bucket.rms};
    }
  }
  return columns;
}

export function drawAudioTimelineWaveform(canvas, {buckets, left, width, scale, rms, silence = []}) {
  const height = 58, ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.left = left + 'px';
  canvas.style.width = width + 'px';
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  const center = height / 2, amplitude = center - 3;
  const columns = audioTimelineWaveformColumns(buckets, left, width, scale);
  const color = getComputedStyle(canvas).color;
  ctx.fillStyle = color;
  ctx.globalAlpha = .12;
  for (const interval of silence) {
    if (!interval.leading && !interval.trailing) continue;
    const start = Math.max(0, audioTimelineX(interval.startSeconds, scale) - left);
    const end = Math.min(width, audioTimelineX(interval.endSeconds, scale) - left);
    if (end > start) ctx.fillRect(start, 0, end - start, height);
  }
  function bars(bounds, alpha) {
    ctx.globalAlpha = alpha;
    columns.forEach((value, x) => {
      const [low, high] = bounds(value);
      ctx.fillRect(x, center - high * amplitude, 1, Math.max(1, (high - low) * amplitude));
    });
  }
  ctx.globalAlpha = .35;
  ctx.fillRect(0, center, width, 1);
  bars(value => [-value.peak, value.peak], .25);
  bars(value => [value.min, value.max], .8);
  if (rms) bars(value => [-value.rms, value.rms], .28);
}
