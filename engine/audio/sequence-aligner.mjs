const maxCells = 4_000_000;
const maxFuzzyWork = 12_000_000;

function tooLarge() {
  throw Object.assign(new Error('Alignment exceeds the work limit. Align smaller sections in chronological order.'), {code: 'alignment-too-large'});
}

function tokenComparator(threshold) {
  const graphemes = new Intl.Segmenter('en', {granularity: 'grapheme'});
  const profiles = new Map(), comparisons = new Map();
  let work = 0;

  function profile(word) {
    if (!profiles.has(word)) {
      const script = /\p{Script=Telugu}/u.test(word) ? 'te' : /\p{Script=Latin}/u.test(word) ? 'en' : null;
      const units = word.length <= 128 && !/\p{N}/u.test(word) && script ?
        Array.from(graphemes.segment(word), part => part.segment) : [];
      profiles.set(word, {script, units});
    }
    return profiles.get(word);
  }

  return function compare(left, right) {
    if (left === right) return 1;
    if (threshold === 1) return 0;
    const a = profile(left), b = profile(right);
    const longest = Math.max(a.units.length, b.units.length);
    if (a.script !== b.script || Math.min(a.units.length, b.units.length) < 4 || longest > 32 ||
        Math.min(a.units.length, b.units.length) / longest < threshold) return 0;

    const key = left + '\0' + right;
    if (comparisons.has(key)) return comparisons.get(key);
    work += a.units.length * b.units.length;
    if (work > maxFuzzyWork) tooLarge();
    const row = Uint8Array.from({length: b.units.length + 1}, (_, index) => index);
    for (let i = 1; i <= a.units.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.units.length; j++) {
        const above = row[j];
        row[j] = Math.min(above + 1, row[j - 1] + 1, diagonal + Number(a.units[i - 1] !== b.units[j - 1]));
        diagonal = above;
      }
    }
    const similarity = 1 - row[b.units.length] / longest;
    const score = similarity >= threshold ? similarity : 0;
    if (comparisons.size < 20000) comparisons.set(key, score);
    return score;
  };
}

export function alignTokenSequences(script, recognized, threshold) {
  const n = script.length, m = recognized.length, width = m + 1;
  if ((n + 1) * width > maxCells || n > 20000 || m > 20000) tooLarge();

  // Minimize ordinary edits first. On ties, reward lexical anchors, favoring exact matches.
  const edit = 2 * Math.min(n, m) + 1;
  const compare = tokenComparator(threshold);
  const costs = new Int32Array((n + 1) * width);
  const kinds = new Uint8Array(n * m);
  const substitution = kind => kind === 2 ? -2 : edit - kind;
  for (let j = 1; j <= m; j++) costs[j] = j * edit;
  for (let i = 1; i <= n; i++) {
    const row = i * width;
    costs[row] = i * edit;
    for (let j = 1; j <= m; j++) {
      const score = compare(script[i - 1].normalized, recognized[j - 1].normalized);
      const kind = score === 1 ? 2 : score > 0 ? 1 : 0;
      kinds[(i - 1) * m + j - 1] = kind;
      costs[row + j] = Math.min(costs[row - width + j] + edit, costs[row + j - 1] + edit,
        costs[row - width + j - 1] + substitution(kind));
    }
  }

  const pairs = Array(n).fill(null), used = new Uint8Array(m);
  let insertions = 0, deletions = 0, substitutions = 0, exactMatches = 0, approximateMatches = 0;
  let i = n, j = m;
  while (i || j) {
    const cell = i * width + j;
    const kind = i && j ? kinds[(i - 1) * m + j - 1] : 0;
    if (i && j && costs[cell] === costs[cell - width - 1] + substitution(kind)) {
      if (kind) {
        pairs[i - 1] = {index: j - 1, score: compare(script[i - 1].normalized, recognized[j - 1].normalized)};
        used[j - 1] = 1;
      }
      if (kind === 2) exactMatches++;
      else {
        substitutions++;
        if (kind === 1) approximateMatches++;
      }
      i--;
      j--;
    } else if (i && costs[cell] === costs[cell - width] + edit) {
      deletions++;
      i--;
    } else {
      insertions++;
      j--;
    }
  }

  // Scan optimal paths in reverse with two suffix rows to detect alternative anchors.
  const ambiguous = new Uint8Array(n);
  const optimal = costs.at(-1);
  let suffix = Int32Array.from({length: width}, (_, column) => (m - column) * edit);
  let current = new Int32Array(width);
  for (let row = n - 1; row >= 0; row--) {
    const selected = pairs[row]?.index;
    for (let column = m; column >= 0; column--) {
      const prefix = costs[row * width + column];
      const skip = edit + suffix[column];
      if (selected !== undefined && prefix + skip === optimal) ambiguous[row] = 1;
      if (column === m) {
        current[column] = skip;
        continue;
      }
      const kind = kinds[row * m + column];
      const diagonal = substitution(kind) + suffix[column + 1];
      if (prefix + diagonal === optimal && (kind ? selected !== column : selected !== undefined)) ambiguous[row] = 1;
      current[column] = Math.min(skip, edit + current[column + 1], diagonal);
    }
    [suffix, current] = [current, suffix];
  }

  return {pairs, used, ambiguous, metrics: {exactMatches, approximateMatches, insertions, deletions, substitutions}};
}
