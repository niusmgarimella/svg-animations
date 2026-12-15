# Video Export Engine

VIDEO-01 exports silent MP4 and WebM videos from saved Scene Engine story JSON. It uses the same animation bundle and embedded artwork as the standalone player. The capture host initializes the Animation Engine, waits for the asset cache, then calls `frameTime` and `captureFrame` for each frame. Chromium runs offline in a temporary profile. The exporter streams one PNG at a time to FFmpeg, verifies the video with FFprobe, and publishes the verified file.

## Local tools

Install Node.js, Chromium or Google Chrome, and an FFmpeg distribution that includes FFprobe and the `libx264` and `libvpx-vp9` encoders. On macOS, an existing Chrome installation works and Homebrew provides both FFmpeg tools through `brew install ffmpeg`. On other systems, use the local platform distribution and check its encoder list with `ffmpeg -encoders`. Set `CHROME_BIN`, `FFMPEG_BIN`, or `FFPROBE_BIN` to executable paths when using alternate installations.

After installation, export works offline with the checkout and its assets. The project adds no npm dependencies. A browser's local account and profile are unnecessary.

## Export a story

Run commands from the project root.

```sh
node generate-video.mjs stories/animation-engine-demo.json
node generate-video.mjs stories/animation-engine-demo.json --format webm --preset vertical --fps 25 --fit contain
node generate-video.mjs stories/animation-engine-demo.json --output /tmp/scene.mp4 --width 1280 --height 720 --start 2 --end 6 --quality medium
```

The default is high-quality MP4 at 30 FPS, fitted to the authored aspect ratio within landscape or portrait Full HD, with no upscaling. Files go in `videos/<story-name>.<format>` unless you specify `--output`. The extension selects the format when `--format` is omitted. Supply `--overwrite` to replace an existing regular file after verification.

| Setting | Choices |
| --- | --- |
| Format | MP4 (H.264, YUV420P, fast start), WebM (VP9, YUV420P) |
| Resolution presets | `hd` (1280 × 720), `full-hd` (1920 × 1080), `4k` (3840 × 2160), `vertical` (1080 × 1920), `square` (1080 × 1080) |
| Custom dimensions | Even dimensions from 2 to 4096 pixels. Specify one dimension to infer the other from the source aspect ratio. |
| Frame rate | 24, 25, 30, 50, or 60 FPS |
| Fit | `contain` pads in black, `cover` crops the edges, `stretch` fills the target size. |
| Quality | `low`, `medium`, or `high`. MP4 CRF values are 29, 23, and 18. WebM values are 40, 33, and 25. |

Capture samples `start + frameIndex / fps` up to the exclusive end timestamp. The encoded duration is the frame count divided by FPS. At fractional frame boundaries, the range is rounded up to a whole frame. Fit modes apply to the completed picture, including overlays and captions. They leave the authored camera and scene composition intact. Browser fonts can vary between computers.

Press Ctrl+C to cancel. Temporary output and browser state are cleaned up. Use `--keep-frames` to retain PNGs in the temporary directory printed at the start. The CLI reports missing dependencies, unavailable codecs, invalid settings, asset failures, and encoding errors. Browser narration, music, and sound effects are outside this phase. The CLI warns when such cues are present and keeps visual captions.

## Animation Studio

Open [Video Export](../index.html#video-export), select a saved story, set the output options, and copy the generated command into a POSIX shell. Download any edited Studio story JSON first and save it under `stories/`. Regenerate the showcase to update its story list and frame estimates. Fixed-template stories use their existing HTML players. A future Electron integration can call the same local engine through `exportVideo()`.

## Verification

Run `node --test tests/video-engine.test.mjs` for dependency-free checks. Use `VIDEO_BROWSER_TEST=1 node --test tests/video-engine.test.mjs` to also exercise Chromium and, when available, verify the MP4 and WebM outputs with FFprobe. This writes test output into temporary directories.
