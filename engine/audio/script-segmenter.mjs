export function segmentNarration(script, {language, segmentation, maxCharacters}) {
  let pieces, originalScript;
  if (typeof script === 'string') {
    originalScript = script;
    if (script.length > maxCharacters) throw Error('Script exceeds the character limit.');
    if (segmentation === 'paragraph') {
      pieces = Array.from(script.matchAll(/(?:[^\r\n]|\r?\n(?![\t ]*\r?\n))+/g),
        match => ({text: match[0], startOffset: match.index}));
    } else {
      const sentences = new Intl.Segmenter(language === 'te' ? 'te' : 'en', {granularity: 'sentence'});
      pieces = Array.from(sentences.segment(script), ({segment, index}) => ({text: segment, startOffset: index}));
    }
    pieces = pieces.filter(piece => piece.text.trim()).map(piece => ({
      text: piece.text.trim(), startOffset: piece.startOffset + piece.text.length - piece.text.trimStart().length
    }));
  } else if (Array.isArray(script)) {
    let offset = 0;
    pieces = script.map(value => {
      const {id, text} = typeof value === 'string' ? {text: value} : (value ?? {});
      if (typeof text !== 'string' || !text.trim() || (id !== undefined && (typeof id !== 'string' || !id.trim()))) {
        throw Error('Explicit script segments need nonblank text and optional nonblank string IDs.');
      }
      const startOffset = offset;
      offset += text.length + 1;
      if (offset - 1 > maxCharacters) throw Error('Script exceeds the character limit.');
      return {id, text, startOffset};
    });
    originalScript = pieces.map(piece => piece.text).join('\n');
  } else {
    throw Error('Provide a narration string or an array of text segments.');
  }
  const ids = new Set();
  const segments = pieces.map(({id, text, startOffset}, index) => {
    const segmentId = id ?? 'script-' + (index + 1);
    if (ids.has(segmentId)) throw Error('Duplicate script segment ID: ' + segmentId);
    ids.add(segmentId);
    return {id: segmentId, text, startOffset, endOffset: startOffset + text.length};
  });
  return {originalScript, segments};
}
