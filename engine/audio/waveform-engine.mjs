export const defaultWaveformResolution = 50;
export const maxWaveformBuckets = 100000;

export function validWaveformResolution(resolution) {
  return Number.isInteger(resolution) && resolution >= 1 && resolution <= 1000;
}

export function createWaveformCollector({sampleRateHz, channels, resolution}) {
  const buckets = [];
  const frameBytes = channels * 4;
  let totalFrames = 0, startFrame = 0, boundary = Math.ceil(sampleRateHz / resolution);
  let min = Infinity, max = -Infinity, sumSquares = 0;
  let remainder = Buffer.alloc(0);

  function finishBucket() {
    if (totalFrames === startFrame) return;
    if (buckets.length >= maxWaveformBuckets) throw Error('Waveform exceeds the bucket limit.');
    buckets.push({
      startSeconds: startFrame / sampleRateHz,
      endSeconds: totalFrames / sampleRateHz,
      min, max, peak: Math.max(Math.abs(min), Math.abs(max)),
      rms: Math.sqrt(sumSquares / ((totalFrames - startFrame) * channels))
    });
    startFrame = totalFrames;
    boundary = Math.ceil((buckets.length + 1) * sampleRateHz / resolution);
    min = Infinity;
    max = -Infinity;
    sumSquares = 0;
  }

  return {
    write(chunk) {
      const pcm = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
      const end = pcm.length - pcm.length % frameBytes;
      for (let offset = 0; offset < end;) {
        for (let channel = 0; channel < channels; channel++, offset += 4) {
          const decoded = pcm.readFloatLE(offset);
          if (!Number.isFinite(decoded)) throw Error('FFmpeg produced a non-finite audio sample.');
          const sample = Math.max(-1, Math.min(1, decoded));
          min = Math.min(min, sample);
          max = Math.max(max, sample);
          sumSquares += sample * sample;
        }
        if (++totalFrames === boundary) finishBucket();
      }
      remainder = pcm.subarray(end);
    },
    finish(expectedFrames) {
      if (remainder.length || totalFrames !== expectedFrames) {
        throw Error('FFmpeg PCM sample count differs from the measured audio duration.');
      }
      finishBucket();
      return {resolution, buckets};
    }
  };
}
