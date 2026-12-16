export const synchronizationSeconds = value => Number(value.toPrecision(15));
export const synchronizationNear = (a, b) => Math.abs(a - b) <= Math.max(1e-9, Math.max(Math.abs(a), Math.abs(b)) * 2e-13);

export function synchronizationFingerprint(story) {
  const canonical = JSON.stringify(story, (_key, value) => value && typeof value === 'object' && !Array.isArray(value) ?
    Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < canonical.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(canonical.charCodeAt(i))) * 0x100000001b3n);
  }
  return 'story-fnv64-v1:' + hash.toString(16).padStart(16, '0');
}

export function createSynchronizationTimeMap(original, proposed) {
  const spans = original.map(({start, end}, index) => ({
    start, end, target: proposed[index].start, targetEnd: proposed[index].end,
    scale: (proposed[index].end - proposed[index].start) / (end - start)
  }));
  function map(time) {
    const span = spans.find(item => time <= item.end) ?? spans.at(-1);
    if (time === span.start) return span.target;
    if (time === span.end) return span.targetEnd;
    return synchronizationSeconds(span.target + (time - span.start) * span.scale);
  }
  function uniformOver(start, end) {
    const covered = spans.filter((span, index) => (start < span.end || index === spans.length - 1 && start >= span.end) &&
      end > span.start);
    const scale = covered[0]?.scale ?? spans.find(span => start <= span.end)?.scale ?? spans.at(-1).scale;
    return covered.every(span => synchronizationNear(span.scale, scale)) ? scale : null;
  }
  return {map, uniformOver, scale: uniformOver(0, original.at(-1).end)};
}

export function proposeSynchronizationScenes(original, audio, options, plan) {
  const {strategy, targetDuration, sceneMappings = [], boundaries, lockedScenes = []} = options;
  const previousEnd = original.at(-1).end;
  const cueOnly = strategy === 'narration-only' || strategy === 'subtitle-only';
  if (!Array.isArray(lockedScenes) || new Set(lockedScenes).size !== lockedScenes.length ||
      lockedScenes.some(id => !original.some(scene => scene.id === id))) throw Error('Locks must name distinct existing scenes.');
  if (targetDuration !== undefined && !(Number.isFinite(targetDuration) && targetDuration > 0)) {
    throw Error('Target duration must be a positive finite number.');
  }
  if (cueOnly && targetDuration !== undefined && !synchronizationNear(targetDuration, previousEnd)) {
    throw Error('Cue-only strategies preserve the animation duration.');
  }
  if (cueOnly) return original.map(scene => ({...scene}));

  const locked = new Set(lockedScenes);
  let total = synchronizationSeconds(targetDuration ?? audio.audioDurationSeconds);
  const n = original.length;
  let edges;
  if (strategy === 'manual') {
    if (!Array.isArray(boundaries) || boundaries.length !== n) throw Error('Manual timing needs one end time for each scene in order.');
    edges = [0];
    for (const [i, entry] of boundaries.entries()) {
      if (!entry || entry.id !== original[i].id || !Number.isFinite(entry.end) || entry.end <= edges[i] ||
          entry.start !== undefined && !synchronizationNear(entry.start, edges[i])) {
        throw Error('Manual boundaries must be contiguous, increasing and in scene order.');
      }
      edges.push(synchronizationSeconds(entry.end));
    }
    total = edges.at(-1);
    if (targetDuration !== undefined && !synchronizationNear(total, targetDuration)) {
      throw Error('The final manual boundary must equal the target duration.');
    }
  } else if (strategy === 'proportional') {
    edges = [0, ...original.map(scene => synchronizationSeconds(scene.end / previousEnd * total))];
    edges[n] = total;
  } else {
    if (!Array.isArray(sceneMappings) || !sceneMappings.length) throw Error('Associate at least one approved narration cue with a scene.');
    const lower = Array(n + 1).fill(0), upper = Array(n + 1).fill(total);
    upper[0] = 0;
    lower[n] = total;
    const mapped = new Set();
    const mappedScenes = new Set();
    for (const mapping of sceneMappings) {
      const index = original.findIndex(scene => scene.id === mapping?.sceneId);
      if (index < 0 || mappedScenes.has(mapping.sceneId) || !Array.isArray(mapping.cueIndices) || !mapping.cueIndices.length) {
        throw Error('Each scene mapping must name a distinct scene and at least one approved cue.');
      }
      mappedScenes.add(mapping.sceneId);
      for (const cueIndex of mapping.cueIndices) {
        const cue = Number.isInteger(cueIndex) && audio.narration[cueIndex];
        if (!cue || mapped.has(cueIndex)) throw Error('Each mapped cue must be an approved narration index assigned to only one scene.');
        mapped.add(cueIndex);
        upper[index] = Math.min(upper[index], cue[0]);
        lower[index + 1] = Math.max(lower[index + 1], cue[1]);
      }
      plan.sceneMappings.push({sceneId: mapping.sceneId, cueIndices: [...mapping.cueIndices]});
    }
    const min = Math.max(Number.EPSILON, Math.abs(total) * 1e-13);
    const length = original.map(scene => locked.has(scene.id) ? scene.end - scene.start : null);
    function infeasible() { throw Error('Scene mappings, duration locks and target duration cannot fit in scene order.'); }
    for (let i = n - 1; i >= 0; i--) {
      if (length[i] !== null) lower[i] = Math.max(lower[i], lower[i + 1] - length[i]);
      upper[i] = Math.min(upper[i], upper[i + 1] - (length[i] ?? min));
      if (lower[i] > upper[i] && !synchronizationNear(lower[i], upper[i])) infeasible();
    }
    if (lower[0] > 0 && !synchronizationNear(lower[0], 0) || upper[0] < 0 && !synchronizationNear(upper[0], 0)) infeasible();
    edges = [0];
    for (let i = 0; i < n; i++) {
      const lo = Math.max(lower[i + 1], edges[i] + min), hi = upper[i + 1];
      const preferred = i + 1 === n ? total : original[i].end / previousEnd * total;
      const end = length[i] === null ? Math.min(hi, Math.max(lo, preferred)) : edges[i] + length[i];
      if (end <= edges[i] || end < lo && !synchronizationNear(end, lo) || end > hi && !synchronizationNear(end, hi)) infeasible();
      edges.push(synchronizationSeconds(end));
    }
    edges[n] = total;
    if (mapped.size < audio.narration.length) plan.warnings.push({
      code: 'unmapped-narration', message: 'Some approved narration cues have no explicit scene mapping.'
    });
  }
  return original.map((scene, index) => {
    const start = edges[index], end = edges[index + 1];
    if (!(end > start)) throw Error('Every proposed scene needs positive duration.');
    if (locked.has(scene.id) && !synchronizationNear(end - start, scene.end - scene.start)) {
      throw Error('Proposed duration conflicts with locked scene ' + scene.id + '.');
    }
    return {id: scene.id, start, end};
  });
}
