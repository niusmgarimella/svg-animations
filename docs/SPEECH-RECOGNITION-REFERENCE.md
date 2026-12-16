# Local Speech Recognition Engine

Phase 12.3 transcribes local WAV and MP3 voice-overs using whisper.cpp. It supports English (`en`), Telugu (`te`) and automatic detection (`auto`). The engine writes JSON with model-produced segment timestamps, preserves the returned text and script, and can include cue candidates for later review.

## Local setup

1. Make FFmpeg and FFprobe available on `PATH`, or set `FFMPEG_BIN` and `FFPROBE_BIN`. [Audio Analysis](AUDIO-ANALYSIS-REFERENCE.md)
2. Build the upstream CLI using CMake from a local whisper.cpp checkout, or obtain a compatible local binary. Set `WHISPER_BIN` to the resulting executable, add `whisper-cli` to `PATH`, or specify `--whisper-bin` for a single run. [Upstream build instructions](https://github.com/ggml-org/whisper.cpp#quick-start)
3. Obtain a whisper.cpp GGML model separately and set `WHISPER_MODEL` or pass `--model`. Use multilingual `base` for an initial run and evaluate multilingual `small` or `medium` against your Telugu recordings if accuracy is insufficient. Telugu and automatic detection require a multilingual model. English accepts multilingual and English-only models. Model setup is manual. [Model list and memory requirements](https://github.com/ggml-org/whisper.cpp#memory-usage)

```sh
# From a local whisper.cpp checkout
cmake -B build
cmake --build build -j --config Release

# From the animation project root
node transcribe-audio.mjs assets/audio/dichotomy-of-control.wav --language en --model /models/ggml-base.bin
node transcribe-audio.mjs "/path/to/telugu-voice.mp3" --language te --model /models/ggml-small.bin --cues --word-timestamps --output transcript.json
node transcribe-audio.mjs "/path/to/voice.wav" --language auto --timeout 1200
```

CPU inference is supported. Apple Silicon builds can use Metal acceleration. Larger models generally need more memory, storage and processing time. Model choice, background noise, accent, language switching and recording quality all affect results. Once the local binary and model are available, each run is offline and uses zero cloud AI tokens. [whisper.cpp hardware support](https://github.com/ggml-org/whisper.cpp#whispercpp)

| CLI option | Effect |
| --- | --- |
| `-l`, `--language <en\|te\|auto>` | Request a language or detection. Default `auto`. |
| `-m`, `--model <file>` | Select a local model. Overrides `WHISPER_MODEL`. |
| `--whisper-bin <file>` | Select the local executable. Overrides `WHISPER_BIN` and `PATH`. |
| `--word-timestamps` | Request full provider JSON and include usable timed tokens when available. |
| `--cues` | Include an array of narration or subtitle cue candidates. |
| `--waveform` | Include Phase 12.2 waveform buckets at the default resolution. |
| `--no-silence-check` | Skip the optional Phase 12.2 silence cross-check. |
| `--timeout <seconds>` | Inference timeout. Default 600 seconds. Audio preparation has its own 60-second timeout. |
| `-o`, `--output <file.json>` | Write a new JSON file. By default, JSON goes to stdout. Existing files are protected from overwrite. |
| `-h`, `--help` | Show usage. |

## Architecture and API

`transcribeAudio(audioFile, options)` in [speech-recognition-engine.mjs](../engine/audio/speech-recognition-engine.mjs) accepts `language`, `modelPath`, `executable`, `wordTimestamps`, `includeCues`, `includeWaveform`, `silenceCheck`, `timeoutMs` and `env`. It reuses the existing analyzer to validate input and duration. FFmpeg decodes and converts the original audio to a temporary 16 kHz mono PCM WAV without removing silence. The [whisper.cpp adapter](../engine/audio/providers/whisper-provider.mjs) invokes the local process and reads its UTF-8 JSON. The engine removes temporary audio and provider output on success, errors and timeouts. Cleanup failures are reported.

A provider implements `id`, `configure(options)` and `recognize(options)`. Recognition returns `{reportedLanguage, segments}` with `text`, `startMs` and `endMs` per segment. It may supply `confidence` and timed `tokens`. The [normalizer](../engine/audio/transcription-normalizer.mjs) validates segment timing and exposes `transcriptionToCues(segments, {durationSeconds})` for a caller that already knows its target duration. [Upstream CLI JSON writer](https://github.com/ggml-org/whisper.cpp/blob/master/examples/cli/cli.cpp)

## JSON result

- `filename`, `durationSeconds`, `provider` and `modelId` identify the input and selected recognition model.
- `configuredLanguage` records the request. `detectedLanguage` records the provider's language in auto mode when available. Explicit requests use `configuredLanguage`.
- `transcript` joins nonblank segment text with newlines. Each `segments` entry retains the original text, `id`, `startSeconds`, `endSeconds`, `durationSeconds` and `timingValid`. Missing or unreadable times are `null`. Invalid or suspicious intervals remain visible with diagnostics. Timestamps are expressed in seconds at millisecond precision, and accuracy depends on the model.
- Eligible `tokens` retain provider timing and optional confidence. Tokens are model units and can be parts of words. Confidence is the provider's token probability when present. Missing timing or confidence stays absent.
- Optional `cues` are ordered, non-overlapping `[start, end, text]` tuples. Invalid, blank or overlong entries are omitted with diagnostics. The CLI checks against the audio duration. Check the target story duration and existing cue tracks before using them in a story. [Story schema](STORY-SCHEMA.md#optional-settings-and-cues)
- `processingDurationSeconds` measures total elapsed wall time. `status`, `errors` and `warnings` distinguish failed execution from results requiring review. Execution errors exit with code 1. An empty valid provider result returns an empty transcript with a warning. `waveform` is included when requested and available.

A shortened example from the mocked Telugu test illustrates the shape. The timestamps below come from the test fixture.

```json
{
  "filename": "voice over.wav",
  "durationSeconds": 1,
  "provider": "whisper.cpp",
  "modelId": "ggml-test.bin",
  "configuredLanguage": "auto",
  "detectedLanguage": "te",
  "transcript": " నమస్కారం తెలుగు.",
  "segments": [
    {"id":"segment-1","startSeconds":0.1,"endSeconds":0.9,"durationSeconds":0.8,"text":" నమస్కారం తెలుగు.","timingValid":true}
  ],
  "status": "ok"
}
```

The silence check flags segments whose valid timestamps mostly overlap detected quiet intervals. An entirely quiet recording is also flagged. Review warned segments before using them. Speech segments reflect model segmentation and can span or split sentences. Phase 12.4 can reuse this JSON to match an original script against the recognized text and timestamps. [Transcript Alignment](TRANSCRIPT-ALIGNMENT-REFERENCE.md)

## Tests

```sh
node --test tests/audio-analysis.test.mjs tests/audio-features.test.mjs tests/speech-recognition.test.mjs

# Optional real recognition. English defaults to the existing project narration.
WHISPER_BIN=/path/to/whisper-cli WHISPER_MODEL=/models/ggml-small.bin \
  WHISPER_TEST_TE_AUDIO=/path/to/telugu-fixture.wav node --test tests/speech-recognition.test.mjs
```

Use `WHISPER_TEST_EN_AUDIO` to provide another English recording. The deterministic cases mock the provider output and exercise real FFmpeg preprocessing when available. The real cases run only with the local executable, model, audio fixture and media tools available.

## Recording identity

New transcriptions carry the original recording SHA-256 from Audio Analysis. Keep it with the timestamp results when passing a saved report into alignment. [Local audio and video workflow](PHASE-12-LOCAL-WORKFLOW.md)
