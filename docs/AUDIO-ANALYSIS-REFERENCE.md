# Audio Analysis Engine

Analyze local WAV and MP3 files for narration planning. The CLI reads the source audio and optional story without editing either file. FFprobe is required. Waveform and silence analysis also require FFmpeg. Resolve both tools through `PATH` or set `FFPROBE_BIN` and `FFMPEG_BIN` to their executables.

```sh
node analyze-audio.mjs assets/audio/dichotomy-of-control.wav stories/dichotomy-of-control.json
node analyze-audio.mjs assets/audio/dichotomy-of-control.wav --silence --silence-threshold -40 --min-silence-duration 0.25
node analyze-audio.mjs "/path/to/voice-over.mp3" --waveform --resolution 25 --silence --output analysis.json
node --test tests/audio-analysis.test.mjs tests/audio-features.test.mjs
```

| Option | Behavior |
| --- | --- |
| `--waveform` | Include waveform buckets. |
| `--resolution <n>` | Enable waveform analysis with 1–1000 buckets per second. Default 50. Resolution cannot exceed the sample rate or produce over 100,000 buckets. |
| `--silence` | Include silence and audio activity intervals. |
| `--silence-threshold <dB>` | Enable silence detection with a finite threshold at or below 0 dB that converts to a positive linear amplitude. Default −35 dB. |
| `--min-silence-duration <seconds>` | Enable silence detection with the minimum continuous duration below threshold. Default 0.3 seconds. The setting is passed to FFmpeg in whole microseconds and must be at least one microsecond. |
| `-o`, `--output <file.json>` | Write the result to a new file instead of stdout. Existing files are protected from overwrite. |
| `-h`, `--help` | Show the command reference. |

With no feature flags, the CLI returns the original Phase 12.1 JSON. An input, probe, configuration or story error sets `status` to `error` and exits with code 1. Warnings leave the status as `ok` and exit with code 0.

## Node API and processing

Call `analyzeAudio(audioFile, {storyFile, waveform, resolution, silence, thresholdDb, minSilenceDuration, env})` from [audio-analysis-engine.mjs](../engine/audio/audio-analysis-engine.mjs). All options are optional. Set the boolean feature flags or provide a feature setting to enable the corresponding analysis. An explicit `false` disables that feature. `env` can override tool discovery.

The base analyzer checks the file and measures actual duration from the first audio stream's decoded sample count. If requested, the [feature runner](../engine/audio/audio-features.mjs) reuses the video export tool discovery, starts a local FFmpeg decode with a 60-second timeout, and timestamps the audio from the decoded sample clock. The [waveform collector](../engine/audio/waveform-engine.mjs) streams interleaved floating-point PCM and keeps only the buckets plus a partial input frame. The [silence detector](../engine/audio/silence-detection-engine.mjs) reads FFmpeg's `silencedetect` events and derives the complement of the silent intervals. A combined request uses one FFmpeg pass for both features.

## JSON result

| Field | Meaning |
| --- | --- |
| `filename`, `durationSeconds` | Input basename and decoded duration in seconds, rounded to milliseconds. |
| `metadata` | Container `format`, `codec`, `sampleRateHz`, `channels`, `bitRate` in bits per second when reported, and `fileSizeBytes`. |
| `status`, `errors`, `warnings` | Result and diagnostic arrays with `code` and `message`. The response retains measured metadata if optional analysis or story validation fails. |
| `narrationCompatibility` | Format compatibility and audio duration. A valid story adds animation duration, signed seconds difference (audio minus animation), and `exceedsTimeline` calculated before rounding. Unavailable values are `null`. |
| `waveform` | Optional `resolution` and `buckets`. Each bucket has `startSeconds`, `endSeconds`, `min`, `max`, `peak` and `rms`. Min and max use signed samples across channels, peak uses absolute amplitude, and RMS includes every channel sample. Values are clamped to the normalized range. |
| `silence` | Optional `thresholdDb`, `minSilenceDuration`, `silentIntervals`, `activeIntervals` and `summary`. Intervals have unique report-local IDs, `startSeconds`, `endSeconds` and `durationSeconds`. Silent intervals have `leading` and `trailing` flags. Internal pauses have both flags false, and full-file silence has both flags true. The summary gives leading and trailing durations, totals, interval counts and percentages. |

An excerpt from a generated 2.5-second WAV with three pauses illustrates the summary.

```json
{
  "durationSeconds": 2.5,
  "status": "ok",
  "silence": {
    "thresholdDb": -35,
    "minSilenceDuration": 0.3,
    "summary": {
      "leadingSilenceSeconds": 0.5,
      "trailingSilenceSeconds": 0.5,
      "totalSilentSeconds": 1.5,
      "totalActiveSeconds": 1,
      "silentIntervalCount": 3,
      "activeIntervalCount": 2,
      "silencePercentage": 60,
      "activePercentage": 40
    }
  }
}
```

## Limits and integration

Silence requires all channels to stay below the threshold long enough. Noise and music can register as activity, and quiet runs shorter than the configured minimum remain in active intervals. Boundaries use seconds relative to the first decoded sample. Waveform buckets and intervals use the sample clock, so endpoints may have more precision than the base millisecond duration. Silence event precision depends on FFmpeg, and lossy MP3 encoding can shift pause boundaries. MP3 padding and damaged-file diagnostics depend on the file and decoder.

Narration playback requires a compatible WAV in `assets/audio/`, a lowercase `narrationAudio` basename and matching cues. Preview the asset to verify browser codec support and cue alignment. The separate Phase 12.3 transcription command reuses these measurements to check model timestamps. [Speech Recognition](SPEECH-RECOGNITION-REFERENCE.md) [Story audio schema](STORY-SCHEMA.md)

## Recording identity

New reports include `audioFingerprint`, a SHA-256 digest of the original recording bytes, and `decodedSamples`. Speech, alignment, and video review reuse the identity without uploading or converting the original file. [Local audio and video workflow](PHASE-12-LOCAL-WORKFLOW.md)
