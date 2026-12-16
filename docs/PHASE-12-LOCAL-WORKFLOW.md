# Local animation with external narration

1. Start with a reviewed Scene Engine story and a local recording. Install Node.js, FFmpeg and FFprobe. Frame exports also require Chrome or Chromium. Multiplexing an existing compatible video needs FFmpeg and FFprobe only. The needed local encoders are `libx264`, `libvpx-vp9`, `aac`, and `libopus`. Music ducking uses `sidechaincompress`. [Video Export](VIDEO-EXPORT-REFERENCE.md)
2. Analyze the recording with waveform and silence detection. This measures decoded duration and records a SHA-256 fingerprint of the original bytes. English and Telugu transcription require a locally installed whisper.cpp CLI and multilingual model for Telugu. A saved transcription report can be reused without inference. [Audio Analysis](AUDIO-ANALYSIS-REFERENCE.md) · [Whisper setup](SPEECH-RECOGNITION-REFERENCE.md)
3. Align the original text with the saved transcription. In **Studio → Audio Timeline**, import the recording, analysis, transcription and alignment files, review cue timing and approve narration and subtitles separately. Export the reviewed timeline JSON. Current reports carry the same original recording fingerprint. Older reports can still be reviewed with an identity warning. [Transcript Alignment](TRANSCRIPT-ALIGNMENT-REFERENCE.md) · [Studio Audio Timeline](STUDIO-AUDIO-TIMELINE-REFERENCE.md)
4. Plan synchronization. Proportional timing follows the audio duration. Scene-based and manual strategies handle explicit boundaries and dependencies. Narration-only and subtitle-only preserve the animation schedule. Preview the validated candidate and download synchronized story JSON. [Story Synchronization](STORY-SYNCHRONIZATION-REFERENCE.md)
5. Export local MP4 or WebM using the synchronized story and the same recording. Supply the saved review and plan when available. Use the generated provenance record if you later need to replace audio without re-rendering frames. [Video Export](VIDEO-EXPORT-REFERENCE.md)

```sh
node analyze-audio.mjs voice.wav --waveform --silence --output analysis.json
node transcribe-audio.mjs voice.wav --language te --model /models/ggml-small.bin --word-timestamps --output transcript.json
node align-transcript.mjs narration.txt transcript.json --language te --cues --output alignment.json
# Review and approve the cues in Studio, then download audio-timeline.json.
node synchronize-story.mjs stories/original.json audio-timeline.json --narration --subtitles --output synchronized.json --report sync.json
node generate-video.mjs synchronized.json --narration voice.wav --audio-timeline audio-timeline.json --sync-report sync.json --output animation.mp4 --provenance render.json
```

The pipeline runs offline. Select `en` for English, `te` for Telugu, or `auto` when detecting the spoken language. No models are fetched by the project. External recordings supplied to the video export are WAV or MP3, while standalone story narration retains its existing WAV asset contract. Captions are rendered by the Animation Engine.

## Troubleshooting

- **Narration exceeds animation duration.** Review the recording, its offset and source trim. Synchronize the full story to the voice-over or explicitly approve removal with `--allow-audio-trim`. A shorter intentionally selected video range is reported separately.
- **Recording fingerprint differs.** Regenerate or reload reports for the exact original recording and approve its cues again. A re-encoded file has a different fingerprint even when its contents sound similar. Browser fingerprinting uses Web Crypto for files up to 64 MiB. For larger files, use CLI fingerprints and treat browser identity as unverified.
- **Provenance differs.** Render the current synchronized story again. Acknowledgement applies to a missing provenance record and cannot override a mismatched one.
- **Chrome or FFmpeg cannot start.** Verify the local `CHROME_BIN`, `FFMPEG_BIN`, and `FFPROBE_BIN` settings. For MP4 and WebM audio, inspect the local `aac` and `libopus` encoders. For optional ducking, check `ffmpeg -filters` for `sidechaincompress`.
- **No speech model installed.** Continue with a saved compatible transcription report or configure whisper.cpp locally. The rest of the pipeline is independent of Whisper.

## Local checks

```sh
npm test
node --test tests/video-audio.test.mjs tests/audio-analysis.test.mjs tests/audio-features.test.mjs tests/speech-recognition.test.mjs tests/transcript-alignment.test.mjs tests/story-synchronization.test.mjs tests/studio-audio-timeline.test.mjs
VIDEO_BROWSER_TEST=1 STUDIO_AUDIO_BROWSER_TEST=1 node --test tests/video-engine.test.mjs tests/video-audio.test.mjs tests/studio-audio-browser.test.mjs
```
