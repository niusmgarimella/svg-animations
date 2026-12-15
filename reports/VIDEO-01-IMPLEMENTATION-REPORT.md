# VIDEO-01 implementation report

## Status

The CLI, capture host, encoder integration, and [Video Export showcase](../index.html#video-export) are implemented. Offline Chromium capture and the showcase passed browser tests. Real MP4 and WebM encoding and FFprobe verification remain unrun. Chrome is available on this machine. FFmpeg with H.264 and VP9 support and FFprobe are unavailable, and the user chose to proceed without installing them. No sample video or verified video metadata is available from this run.

## Architecture

- The HTML exporter and video capture host share the same production bundle and asset embedding. The capture host uses Animation Engine initialization, asset loading, frame-time calculation, capture, and release APIs. It creates no playback audio adapter.
- The video engine launches local Chromium with an isolated profile and communicates over its debugging pipe. It renders exact timestamps, applies the selected fit to the completed picture, and sends the PNG sequence to FFmpeg with backpressure.
- FFmpeg is configured for H.264 MP4 with fast start or VP9 WebM. FFprobe checks the codec, pixel format, frame rate, frame count, duration, and resolution. The engine publishes a verified file atomically. Cancellation and failure discard staging files and browser state, with optional PNG retention.
- The CLI and showcase share option validation. The showcase estimates frame counts and copies a shell command. It uses saved JSON and signals when a Studio draft differs from the saved inventory.

## Files and usage

The new implementation lives in [generate-video.mjs](../generate-video.mjs) and [engine/video](../engine/video). The showcase adds [video-export.js](../scripts/showcase/video-export.js) and [video-export.css](../scripts/showcase/video-export.css). Tests live in [video-engine.test.mjs](../tests/video-engine.test.mjs), with a separate [story fixture](../tests/fixtures/video-export-story.json) and a showcase route check.

Updated the existing HTML bundle generator, Studio export link, showcase generator and navigation, and generated root showcase. Updated the project README, engine index, story workflow, and Animation, Studio and validation references. The [Video Export reference](../docs/VIDEO-EXPORT-REFERENCE.md) covers local dependencies and options.

```sh
node generate-video.mjs stories/animation-engine-demo.json
node generate-video.mjs stories/animation-engine-demo.json --format webm --preset vertical --fps 25
```

The intended output paths are `videos/animation-engine-demo.mp4` and `videos/animation-engine-demo.webm` for those commands.

## Verification

| Check | Result |
| --- | --- |
| `npm test` | Passed the existing compiler, renderer, Studio, showcase, and standalone export regressions. |
| `node --test tests/*.test.mjs test-context-docs.mjs` | 88 passed. Four opt-in integration tests skipped. |
| `VIDEO_BROWSER_TEST=1 node --test tests/video-engine.test.mjs` | Eight passed, including offline frame comparison, registered SVG and PNG artwork, cancellation, and failed-output cleanup. Real codec tests skipped because required tools were unavailable. |
| Offline Chrome showcase check | Passed story selection, output validation, frame estimate, draft and audio notices, and command copying. |

Representative frames matched direct Animation Engine `renderFrame()` output byte for byte across walking, running, camera movement, and a crossfade. One test run captured 13 frames at 320 × 180 or 200 × 200, including reference comparisons, in 0.035 seconds after browser initialization. Encoding and startup are outside that measurement.

## Limits

VIDEO-01 covers Scene Engine stories. Existing fixed-template stories keep their standalone HTML workflow. Output is silent, and computer fonts can affect the rendered text. Browser and codec smoke tests can be rerun with the documented command once the required applications are available. No new dependencies were installed. Actual AI token usage was unavailable.
