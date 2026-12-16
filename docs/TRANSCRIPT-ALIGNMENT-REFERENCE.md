# Offline Transcript Alignment Engine

Phase 12.4 maps an English, Telugu or mixed-language narration script to timestamps in a Phase 12.3 transcription. It preserves the supplied script and recognized transcript separately and reports edits, ambiguous matches and cue candidates. Alignment uses text sequence matching and recognition timing evidence. Acoustic forced alignment is outside this phase.

## CLI and API

```sh
node align-transcript.mjs narration.txt transcription.json --language en --cues
node align-transcript.mjs narration.txt transcription.json --language te --audio narration.wav --output alignment.json
node align-transcript.mjs narration.txt --audio narration.mp3 --language te --model /models/ggml-small.bin --cues
```

The first command needs only Node and saved JSON. With both a saved report and `--audio`, the CLI reuses the report and measures the local recording with FFprobe. With audio alone, it invokes the existing speech recognition engine with provider-token timestamps requested. That path requires the existing local whisper.cpp model and media tools. There is no additional model to install. [Speech Recognition](SPEECH-RECOGNITION-REFERENCE.md)

| Option | Effect |
| --- | --- |
| `-l`, `--language <auto\|en\|te>` | Language selection. `auto` uses the language reported by the saved or newly generated transcription when available. |
| `--segmentation <sentence\|paragraph>` | Split TXT into Unicode sentences or blank-line-separated paragraphs. Sentence is the default. |
| `--token-similarity <0.5–1>` | Minimum grapheme similarity for a fuzzy match. Default 0.8. A value of 1 accepts exact normalized tokens only. |
| `--segment-similarity <0.5–1>` | Minimum text similarity for assigning timing. Default 0.7. |
| `--audio <wav\|mp3>` | Use the existing recognizer if a saved report is absent, or verify the saved report's duration if one is supplied. |
| `-m`, `--model`, `--whisper-bin`, `--timeout` | Existing model, binary and recognition timeout settings for direct audio. |
| `--cues` | Include separate `cues.narration` and `cues.subtitles` arrays. |
| `-o`, `--output <file.json>` | Write JSON to a new file. The default is stdout. Existing files are protected from overwrite. |
| `-h`, `--help` | Show usage. |

`alignTranscript(script, options)` in [transcript-alignment-engine.mjs](../engine/audio/transcript-alignment-engine.mjs) accepts a string or an array of strings or `{id?, text}` entries. The CLI accepts UTF-8 TXT or a JSON array in the same explicit segment format. IDs are unique and default to `script-1`, `script-2`, in input order. Text offsets are UTF-16 code units and use exclusive ends. Explicit segments retain supplied text, and the result joins them with newlines for `originalScript`.

The API options are `transcription`, `audioFile`, `language`, `segmentation`, `tokenSimilarity`, `segmentSimilarity`, `includeCues`, `recognition` and `env`. The `recognition` object passes settings to the existing speech recognition engine. Fatal alignment errors are reported in `errors` with `status: "error"` and exit code 1. Missing or malformed CLI files produce a diagnostic and exit code 1. A successful analysis can still require manual review.

## Matching and timing

[text-normalizer.mjs](../engine/audio/text-normalizer.mjs) retains original token offsets while matching with NFC normalization, English case folding, punctuation separation and equivalent straight and curly apostrophes. Telugu signs and combining marks remain part of the token. Number tokens are compared literally. [script-segmenter.mjs](../engine/audio/script-segmenter.mjs) segments the script independently of the recognizer.

[sequence-aligner.mjs](../engine/audio/sequence-aligner.mjs) uses a global edit-distance matrix. It minimizes insertions, deletions and substitutions, then favors lexical matches on tied edit counts. It checks alternate optimal paths and flags changed anchors, including ambiguous repeated phrases. Approximate matching uses bounded grapheme edit distance on same-script tokens with at least four graphemes. The engine caps input text at 250,000 UTF-16 code units per side, token sequences at 20,000 per side and the matrix at four million cells. Fuzzy comparisons also have a work cap. Split large recordings and scripts into corresponding sections when a limit is reached.

[alignment-timestamps.mjs](../engine/audio/alignment-timestamps.mjs) prefers valid provider token times that map uniquely to the recognized text. When those are missing, it uses a recognition segment boundary only if the match reaches that boundary's first or last word. A report can combine one token endpoint and one segment endpoint as `mixed-boundaries`. When only a coarse enclosing range is known, it appears as an `approximate-segment-window` for review, with the segment timestamps unset. A wholly unmatched script segment has no timing. Token endpoints remain model-produced evidence and can be subword boundaries.

The engine uses the measured audio duration from the Phase 12.3 report or verifies it against a supplied recording. Duration agreement alone cannot establish audio identity. The aligner flags language differences, provider timing errors, quiet-region warnings, ambiguous mappings and timing conflicts. Cue output includes exact, resolved segments that pass the existing story cue validator. Review partial or approximate matches, omitted material and coarse timing before using any result. The cue range must also fit the target animation. [Story cue schema](STORY-SCHEMA.md#optional-settings-and-cues)

## JSON result

- `filename`, `durationSeconds` and `language` identify the recording and language used for alignment. `originalScript` and `recognizedTranscript` retain source text separately.
- Each `segments` entry contains its original text and offsets, matched recognized text, timestamps and source when supported, unmatched script words, similarity and review status. `matchStatus` is `exact-match`, `approximate-match`, `partial-match`, `unmatched` or `ambiguous`.
- `metrics` includes exact and approximate match counts, matched and unmatched script token counts, edit counts, script coverage and normalized word error rate. Approximate matches count as substitutions in WER. `scriptCoverage` is matched script tokens divided by all script tokens. Segment similarity weights matched tokens by grapheme similarity and divides twice that weight by the sum of the script and corresponding recognized span token counts. These are text metrics.
- Global unmatched token arrays retain raw and normalized tokens with offsets. Script offsets refer to the original script. Recognized offsets are relative to the referenced speech segment. The top-level `reviewRequired`, `warnings` and `errors` report quality and execution issues.

Excerpt from the deterministic English fixture:

```json
{
  "status": "ok",
  "language": "en",
  "segments": [
    {
      "id": "script-1",
      "text": "Hello, world!",
      "matchedRecognizedText": "hello WORLD",
      "startSeconds": 0.123,
      "endSeconds": 1.4,
      "timestampSource": "recognition-segment",
      "matchStatus": "exact-match",
      "textSimilarity": 1,
      "reviewRequired": false
    }
  ]
}
```

## Verification and next phase

```sh
node --test tests/audio-analysis.test.mjs tests/audio-features.test.mjs tests/speech-recognition.test.mjs tests/transcript-alignment.test.mjs
```

Deterministic English and Telugu fixtures exercise normalization, edit counts, ambiguity, timing and cue generation. The direct-audio fixture uses real media tools with a mocked speech provider. Optional real English and Telugu end-to-end tests use `WHISPER_BIN`, `WHISPER_MODEL`, `WHISPER_TEST_EN_AUDIO`, `WHISPER_TEST_EN_SCRIPT`, `WHISPER_TEST_TE_AUDIO` and `WHISPER_TEST_TE_SCRIPT`.

Studio Audio Timeline imports this report to display alignment diagnostics and allows manual cue review and approval before producing a separate timeline JSON download. [Studio Audio Timeline](STUDIO-AUDIO-TIMELINE-REFERENCE.md)
