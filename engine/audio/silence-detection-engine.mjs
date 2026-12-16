export const defaultSilenceThreshold = -35;
export const defaultMinimumSilence = .3;

export function validSilenceConfig(thresholdDb, minSilenceDuration) {
  return Number.isFinite(thresholdDb) && thresholdDb <= 0 && 10 ** (thresholdDb / 20) > 0 &&
    Number.isFinite(minSilenceDuration) && minSilenceDuration >= .000001 &&
    Number.isSafeInteger(Math.round(minSilenceDuration * 1e6));
}

export function createSilenceDetector({sampleRateHz, samples, thresholdDb, minSilenceDuration}) {
  const minimumMicroseconds = Math.round(minSilenceDuration * 1e6);
  const silent = [];
  let start;

  function append(end) {
    if (start === undefined) return;
    const previous = silent.at(-1);
    if (end > start) {
      if (previous && start <= previous.end) previous.end = Math.max(previous.end, end);
      else silent.push({start, end});
    }
    start = undefined;
  }

  function interval(id, startFrame, endFrame) {
    return {
      id, startSeconds: startFrame / sampleRateHz, endSeconds: endFrame / sampleRateHz,
      durationSeconds: (endFrame - startFrame) / sampleRateHz
    };
  }

  return {
    filter: 'silencedetect=n=' + 10 ** (thresholdDb / 20) + ':d=' + minimumMicroseconds + 'us',
    read(line) {
      const event = /^\[(?:Parsed_)?silencedetect[^\]]*\]\s+silence_(start|end):\s*(\S+)/.exec(line);
      if (!event) return;
      const time = Number(event[2]);
      if (!Number.isFinite(time)) throw Error('FFmpeg reported an invalid silence timestamp.');
      const frame = Math.min(samples, Math.max(0, Math.round(time * sampleRateHz)));
      if (event[1] === 'start') start ??= frame;
      else append(frame);
    },
    finish() {
      append(samples);
      let cursor = 0, silentFrames = 0;
      const activeIntervals = [];
      function addActive(end) {
        if (end > cursor) activeIntervals.push(interval('active-' + (activeIntervals.length + 1), cursor, end));
      }
      const silentIntervals = silent.map(({start, end}, index) => {
        addActive(start);
        cursor = end;
        silentFrames += end - start;
        return {...interval('silence-' + (index + 1), start, end), leading: start === 0, trailing: end === samples};
      });
      addActive(samples);
      const activeFrames = samples - silentFrames;
      return {
        thresholdDb, minSilenceDuration: minimumMicroseconds / 1e6,
        silentIntervals, activeIntervals,
        summary: {
          leadingSilenceSeconds: silentIntervals[0]?.leading ? silentIntervals[0].durationSeconds : 0,
          trailingSilenceSeconds: silentIntervals.at(-1)?.trailing ? silentIntervals.at(-1).durationSeconds : 0,
          totalSilentSeconds: silentFrames / sampleRateHz,
          totalActiveSeconds: activeFrames / sampleRateHz,
          silentIntervalCount: silentIntervals.length,
          activeIntervalCount: activeIntervals.length,
          silencePercentage: 100 * silentFrames / samples,
          activePercentage: 100 * activeFrames / samples
        }
      };
    }
  };
}
