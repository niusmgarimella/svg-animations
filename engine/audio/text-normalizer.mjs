const tokenPattern = /(?:[+−-](?=\p{N}))?[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}\u200c\u200d]|['’](?=[\p{L}\p{N}])|(?<=\p{N})[.,](?=\p{N}))*/gu;

export function tokenizeNarration(text) {
  return Array.from(text.matchAll(tokenPattern), match => ({
    text: match[0], normalized: match[0].normalize('NFC').toLowerCase().replaceAll('’', "'"),
    startOffset: match.index, endOffset: match.index + match[0].length
  }));
}
