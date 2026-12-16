# Video Export Engine

Export MP4 and WebM locally from saved Scene Engine story JSON. Silent export is the default. Phase 12.7 can add narration and mix optional music and effects from local recordings. It uses the same animation bundle and embedded artwork as the standalone player. The capture host initializes the Animation Engine, waits for the asset cache, then calls `frameTime` and `captureFrame` for each frame. Chromium runs offline in a temporary profile. The exporter streams one PNG at a time to FFmpeg, verifies the video with FFprobe, and publishes the verified file.

## Local tools

Install Node.js, Chromium or Google Chrome, and an FFmpeg distribution that includes FFprobe and the `libx264` and `libvpx-vp9` video encoders. Audio export also needs `aac` for MP4 or `libopus` for WebM. On macOS, an existing Chrome installation works and Homebrew provides both FFmpeg tools through `brew install ffmpeg`. On other systems, use the local platform distribution and check its encoder list with `ffmpeg -encoders`. Set `CHROME_BIN`, `FFMPEG_BIN`, or `FFPROBE_BIN` to executable paths when using alternate installations.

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

Press Ctrl+C to cancel. Temporary output and browser state are cleaned up. Use `--keep-frames` to retain PNGs in the temporary directory printed at the start. The CLI reports missing dependencies, unavailable codecs, invalid settings, asset failures, and encoding errors. Existing visual captions are rendered into the captured frames.

## External audio

```sh
node generate-video.mjs stories/my-story-synchronized.json --narration voice.wav --output my-story.mp4
node generate-video.mjs stories/my-story-synchronized.json --narration voice.mp3 --music music.wav --music-gain 0.2 --effects effects.wav --output my-story.webm
node generate-video.mjs stories/my-story-synchronized.json --narration voice.wav --audio-timeline audio-timeline.json --sync-report synchronization-plan.json --output reviewed.mp4
```

Use `--narration` for a local WAV or MP3 or `--story-narration` to use the selected story’s existing `narrationAudio` WAV from `assets/audio/`. Supply `--music` or `--effects` to mix local WAV or MP3 tracks. The roles can also be exported separately. Each recording starts at story time zero and should already contain its intended initial pauses. Gains are linear from 0 to 2. Defaults are 1 for narration, 0.25 for music, and 0.5 for effects. The mixer limits peak amplitude to protect the output from clipping.

The selected story time range is applied to every recording. Short tracks contribute silence after they end. The exporter checks effective narration against the full animation before starting Chromium. A selected `--start`/`--end` range can intentionally omit part of a recording that fits the full story. When a recording would exceed the full animation, synchronize the story in Phase 12.6 or explicitly allow removal. The command reports source trims and range exclusions. A fraction of the final frame past the selected end receives silence. Recordings keep their original speed. FFmpeg mixes at 48 kHz stereo and copies the encoded video stream into MP4 with AAC or WebM with Opus. Browser speech and synthesized timeline music and effects are outside this mix. Supply recorded stems to include them.

### Audio settings

| Setting | Effect |
| --- | --- |
| `--audio-policy match-video` | Default. Pads a short narration and rejects full-story overrun unless `--allow-audio-trim` is supplied. |
| `--audio-policy strict-match` | Requires the effective narration end to be within 0.050 seconds of the full video duration. An overrun still requires explicit permission beyond one output sample. |
| `--audio-policy explicit-trim` | Explicitly allows narration to exceed the full video duration before trimming it, as does `--allow-audio-trim`. |
| `--<track>-offset` | Nonnegative story timestamp for the recording start. `<track>` is `narration`, `music`, or `effects`. |
| `--<track>-trim-start`, `--<track>-trim-end` | Explicit source selection in seconds. The offset positions the selected source start. |
| `--<track>-fade-in`, `--<track>-fade-out` | Optional fades in seconds, bounded by the effective track duration. Check intelligibility when fading narration. |
| `--loop-music` | Loop the complete music recording to the selected video end. Prepare a separate trimmed file for a custom loop. |
| `--duck-music` | Reduce music under narration using FFmpeg’s `sidechaincompress` filter. Requires both tracks. |
| `--audio-bitrate` | AAC 32–320 kbps (default 192), Opus 32–256 kbps (default 128). Both use 48 kHz stereo. |

Track settings and approved story cues have independent timelines. Narration offsets and source trims leave reviewed cue timestamps as authored. The CLI warns when those options are used with existing cues or review reports.

### Multiplex-only export

```sh
# Render once and save a provenance record.
node generate-video.mjs stories/my-story-synchronized.json --output source.mp4 --provenance source-render.json

# Copy the existing frames and mux reviewed narration without Chromium.
node generate-video.mjs --mux-video source.mp4 stories/my-story-synchronized.json   --video-provenance source-render.json --narration voice.wav --output narrated.mp4

# Replace an existing track while preserving the original video file.
node generate-video.mjs --mux-video narrated.mp4 --replace-audio --narration updated.wav --output revised.mp4
```

Multiplex-only accepts compatible zero-based H.264 MP4 and VP9 WebM without rendering or re-encoding video. It requires a different output path and explicit `--replace-audio` if the input has an audio stream. The optional provenance JSON records the video SHA-256, story fingerprint and render range. If you associate a video with a story, pass its matching provenance. For a full-length video with missing provenance, `--acknowledge-unverified-video` accepts that the association is unverified. A stale or changed supplied record is rejected. Partial story videos need their matching provenance for offsets to map onto the original story.

### Use reviewed timings

Use the synchronized story JSON from Phase 12.6. Pass `--audio-timeline` to check a saved Phase 12.5 review against the selected story and the measured narration duration. If the review predates synchronization, also pass the matching `--sync-report` to check its source and target boundaries and fingerprints when available. A plan can also be checked on its own. These flags require a narration source. The checks reuse the local Audio Analysis and Synchronization validators. Existing waveform, silence, transcription and alignment work carries through the saved review, approved cues and synchronized story. Video export does not rerun recognition or apply timing edits. New reports carry the recording’s SHA-256. A mismatch is rejected even if filename, size and duration agree. Older reports remain usable with an identity warning. [Audio Timeline](STUDIO-AUDIO-TIMELINE-REFERENCE.md) · [Story Synchronization](STORY-SYNCHRONIZATION-REFERENCE.md)

### Output verification

FFprobe checks the container, frame count, video codec, pixel format, resolution, frame rate, and duration. With audio enabled it checks the audio codec, stream count and start time alignment, sample rate, channels, and decoded sample count. MP4 can include AAC frame padding and WebM can report a container duration that includes Opus packet padding. The export reports audio duration separately. Publication occurs only after final verification, and failures or cancellation remove staged outputs.

## Animation Studio

Open [Video Export](../index.html#video-export), select a saved story, set the output options, and copy the generated command into a POSIX shell. Expand **External audio** to enter local file paths, review report paths, and configure gains, offsets, source trims, fades, looping, ducking, bitrate and duration policy. An optional measured narration duration lets the panel check truncation before copying the command. The CLI validates the actual files. The panel prepares commands, and the local CLI opens the recordings. Download any edited Studio story JSON first and save it under `stories/`. Regenerate the showcase to update its story list and frame estimates. Fixed-template stories use their existing HTML players. A future Electron integration can call the same local engine through `exportVideo()`.

## Verification

Run `node --test tests/video-engine.test.mjs tests/video-audio.test.mjs` for focused tests. The FFmpeg fixture tests verify both formats, copied video packets, mix timing and padding without Chromium. Set `VIDEO_BROWSER_TEST=1` for end-to-end Chrome exports. Test outputs go into temporary directories.
