# Studio Audio Timeline

Open [Animation Studio](../index.html#studio), load a Scene Engine story and expand **Audio Timeline** below the preview. Import a local WAV or MP3 and then import any available analysis, transcription and alignment JSON reports. The browser reads the selected files locally. Imported audio stays in the session and uses an object URL that Studio releases on replacement, removal or departure from Studio. Standalone story narration still uses a registered local WAV and the existing story schema.

## Prepare reports locally

```sh
node analyze-audio.mjs voice.wav --waveform --silence --output voice-analysis.json
node transcribe-audio.mjs voice.wav --language te --model /models/ggml-small.bin --word-timestamps --output voice-transcription.json
node align-transcript.mjs narration.txt voice-transcription.json --language te --cues --output voice-alignment.json
```

Use `en` for English or `auto` for detection. Replace the example paths with local files. Import metadata-only Phase 12.1 reports when waveform data is unavailable, or Phase 12.2 reports to see waveform and silence. Phase 12.3 supplies model speech segments. Phase 12.4 supplies original narration, recognized text, alignment status and timing sources. Import existing reports whenever possible. The browser neither runs a local CLI nor starts a server. [Audio Analysis](AUDIO-ANALYSIS-REFERENCE.md) · [Speech Recognition](SPEECH-RECOGNITION-REFERENCE.md) · [Transcript Alignment](TRANSCRIPT-ALIGNMENT-REFERENCE.md)

The import limit is 48 MiB per report. Studio validates each type, including supported timestamp ranges and waveform samples. It flags material duration discrepancies and filename differences. Local browser audio and a report may differ slightly because of decoder timing. Studio allows 0.05 seconds when comparing reports to loaded audio. Without loaded audio, it compares saved reports with a tolerance of about 1 ms. A duration mismatch blocks cue approval until resolved. Confirm recording identity independently of filenames and duration.

## Preview and inspect

- Enable **Use external narration for preview** to make the audio element the time reference for the existing animation renderer. Studio pauses its regular transport and samples preview frames from the media clock. This mode auditions external narration on its own. Disable it to restore normal Studio narration, synthesized audio and playback.
- Use Play, Pause, Restart, the seek slider or the ruler. Preview speed and loop use Studio’s existing controls. External volume and mute apply to the imported recording. Synchronized playback stops at the shorter of the recording and animation, and scrubbing can inspect the remaining audio when it is longer. Disable external narration to play the remaining animation when it is longer.
- Zoom and scroll the shared ruler. Show or hide tracks for scenes, waveform, silent intervals, audio activity, recognized speech, aligned narration and subtitles. The waveform shows min/max and peak, with optional RMS. The waveform lane also shades leading and trailing silence from saved analysis. Activity intervals can contain sounds other than speech.
- Select a clip for its timing details. Narration that crosses a scene boundary is marked. Scene boundaries are read-only. The cue inspector includes original script text, matched recognized text, timing source, similarity and review warnings. The Cue review list keeps unresolved candidates accessible even when they lack a track position.

## Review and export

1. Import alignment to seed separate narration and subtitle candidates, or use **Add narration cue** or **Add subtitle cue** to start manually.
2. Set start, end and text and choose **Save cue edits**. Drag a timed cue to move it or drag either edge to resize it. Corrections use milliseconds. Use the cue undo and redo buttons, or **Reset cue edits** to restore imported candidates.
3. Review and explicitly approve each cue. Studio checks interval order, recording duration, text and same-track overlap. Editing a cue withdraws approval. Replacing audio or a supporting report clears approvals. Unresolved timing needs manual boundaries before approval.
4. Choose **Download audio timeline JSON** before leaving Studio. The working cues are session-only. The download has no effect on story JSON, audio assets or imported reports.

The version 1 JSON download contains the story title, audio reference and metadata, audio and animation durations, scene boundaries, original alignment, manual corrections, approvals, unresolved candidates and warnings. `narration` and `subtitles` contain only approved, valid `[start, end, text]` tuples. These are bounded by the recording, so the Synchronization planner checks them against the target animation duration before applying them. [Story Synchronization](STORY-SYNCHRONIZATION-REFERENCE.md)

## Implementation and verification

The [report and cue model](../scripts/showcase/audio-timeline-model.js) keeps imports immutable and reuses Studio history for the working state. The [local playback adapter](../scripts/showcase/audio-timeline-playback.js) owns one media clock and one frame callback loop. The [Studio panel](../scripts/showcase/audio-timeline.js) reads the compiled story’s scenes and subtitles. The [waveform renderer](../scripts/showcase/audio-timeline-waveform.js) paints only the visible range in Canvas and aggregates min/max, peak and optional RMS per screen column. Existing story and video exporters use their current workflows.

```sh
node --test tests/studio-audio-timeline.test.mjs
STUDIO_AUDIO_BROWSER_TEST=1 node --test tests/studio-audio-browser.test.mjs
```

The first command covers reports, timeline math, cue state and mocked audio events. The second uses a local Chrome installation and browser-generated audio fixtures to exercise playback, English and Telugu text, editing and JSON export. Set `STUDIO_AUDIO_SCREENSHOT` to a local PNG path to save the browser result.

## Recording replacement

Studio computes a SHA-256 fingerprint with Web Crypto for local media up to 64 MiB. Replacing the recording clears approvals even if the filename and duration match. Fingerprint conflicts prevent approval and synchronization. Reports without hashes show an identity warning when compared with a known hash. [Local audio and video workflow](PHASE-12-LOCAL-WORKFLOW.md)
