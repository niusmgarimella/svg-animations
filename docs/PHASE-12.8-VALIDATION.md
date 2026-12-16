# Phase 12.8 implementation and validation

## Changes

- Extended `generate-video.mjs` and the existing video options, audio mixer, export and FFprobe verification modules. The CLI now checks narration against the full animation before Chromium starts. It distinguishes explicit source selection, intentional partial export ranges and narration overruns. Audio policy, offsets, fades, bitrate, looping and ducking use the shared CLI and Studio contract.
- Added `engine/video/video-multiplex.mjs` for compatible existing MP4 and WebM video, and `engine/media/media-fingerprint.mjs` for streaming SHA-256. The existing publisher still stages and verifies video before publishing. Multiplex-only adds recording tracks without rendering frames or re-encoding video. Replacing an existing audio stream requires explicit permission and leaves the input intact. Story-associated reuse checks a saved render provenance record or requires acknowledgement for an unverified full-range video.
- Propagated recording identity through audio analysis, speech recognition, transcript alignment, Audio Timeline and synchronization. Studio invalidates approvals after a recording replacement and blocks approvals when known report fingerprints disagree.
- Extended the Studio Video Export panel and the browser Audio Timeline integration. Rebuilt the existing showcase with its inventory unchanged. The terminal command runs the export and opens local files.
- Added coverage to `tests/video-audio.test.mjs` and `tests/studio-audio-browser.test.mjs`. Consolidated instructions in `AGENTS.md`, `STORY-GENERATION-CONTEXT.md`, `README.md` and the audio, Studio and video references. [Local workflow](PHASE-12-LOCAL-WORKFLOW.md) · [Video options and multiplexing commands](VIDEO-EXPORT-REFERENCE.md)

## Requirements checklist

| Area | Status | Evidence or limit |
| --- | --- | --- |
| Narration length, trim approval and partial ranges | Completed | Preflight rejects an overrun before staging or rendering even when a shorter render range is requested. Tests cover explicit source trims, strict match, offsets and reported loss. |
| Audio configuration and mix | Completed | Real FFmpeg tests cover offset, fades, music looping, ducking, gain, silence padding and codec-specific bitrate configuration. Looping uses the complete source file. |
| Multiplex-only and provenance | Completed | Replaced audio on an existing H.264 MP4 with unchanged video packets. Tested extra-audio refusal, stale provenance, recording mismatch and preservation of the input. The implementation also supports compatible VP9 WebM. |
| Recording fingerprints | Completed with browser limit | Node hashes recordings by streaming. Studio uses Web Crypto for files up to 64 MiB and warns when browser identity is unverified. Older reports remain usable with identity warnings. |
| Studio export and playback | Completed | Chrome exercised duration warnings, settings and command generation, English and Telugu cue text, approval, seek, restart, volume, both duration boundaries, removal, replacement and object URL cleanup. |
| Scene synchronization | Completed | The regression suite exercised the five strategies, locks, dependency and transition validation, provider preservation and compilation. Chrome verified preview, apply, undo, redo and separate download. |
| Output validation and compatibility | Completed | Real MP4 and WebM audio and silent exports passed. FFprobe rejected a truncated soundtrack. The regular project suite, independent motion and Token Analytics tests, and the MCP regression passed. |
| Real local Whisper recognition | Untested | Four optional English and Telugu Whisper tests were skipped. No local executable and model were available. Deterministic timestamp fixtures and mocked-provider tests ran. |
| Manual full-length visual and listening review | Untested | The 40-second test verified playback inputs and final stream measurements automatically. It did not assess narration quality or watch the full export. |

The first MCP run was blocked by the sandbox's loopback restriction. With loopback access, the suite found that accumulated instructions exceeded the existing context size test. Consolidating the instructions restored the contract. All five MCP cases passed on rerun.

## Test results and measurements

| Suite | Result |
| --- | --- |
| `npm test` | Passed all 23 reported regression groups |
| Focused audio, alignment, synchronization and Audio Timeline model tests | 53 passed, 4 optional real Whisper cases skipped |
| Independent Walking, Running, Sprinting, Jumping, Motion Transition and Token Analytics | 47 passed |
| Chrome and FFmpeg export, Studio browser integration and video regression | 25 passed, with browser cases enabled |
| MCP local regression | 5 passed on the final run |

The 40-second test used the existing *Faster Is Slower* story and its real local narration WAV. It measured duration, waveform and silence, aligned a deterministic saved transcription fixture based on authored cue timings, approved both tracks through the same model used by Studio, and compiled a synchronized story. Separate browser tests exercised report import, approval and application in Studio. The full-length fixture produced MP4 with narration, WebM with music, and an MP4 replacement mix using render provenance. All files were temporary.

| Output | FFprobe result | Local elapsed |
| --- | --- | --- |
| MP4 | H.264, AAC, 180 × 320, 24 FPS, 960 frames, 40.000 seconds of audio | 3.88 s |
| WebM | VP9, Opus, 180 × 320, 24 FPS, 960 frames, 40.000 seconds of audio | 6.17 s |
| MP4 multiplex-only replacement | H.264 packets identical to the input, AAC, 960 frames, 40.000 seconds of audio | 0.73 s |

All three outputs had 48 kHz stereo audio starting at zero and 1,920,000 decoded samples. The WebM container reported 40.008 seconds, including packet timing overhead. The measured end-to-end run took 11.20 seconds at the listed test resolution. These are local test timings.

## Setup and usage

Install or provide local FFmpeg and FFprobe, and Chrome or Chromium for frame rendering. For real English or Telugu speech recognition, configure a local whisper.cpp executable and model. The project does not install or download models during processing.

```sh
node generate-video.mjs synchronized.json --narration voice.wav --output narrated.mp4 --provenance render.json
node generate-video.mjs --mux-video narrated.mp4 synchronized.json --video-provenance render.json --replace-audio --narration replacement.wav --output revised.mp4
```

In Studio, review the recording in **Audio Timeline**, export the approved timing, and use **Video Export → External audio** to configure the terminal command. Use Phase 12.6 to fit overlong narration. Trimming remains an explicit choice.
