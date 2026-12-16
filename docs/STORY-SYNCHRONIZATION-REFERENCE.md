# Scene and Subtitle Synchronization

Phase 12.6 plans and validates timing changes for an existing Scene Engine story against a reviewed Audio Timeline export. Inputs stay in place. The planner returns a separate diagnostics report and, after successful compilation, a story containing only existing story schema fields.

## Studio workflow

1. Open [Animation Studio](../index.html#studio), load the matching story, and open **Audio Timeline**. Import the voice-over and approve narration or subtitle candidates, or import a saved version 1 Audio Timeline export in **Synchronization**. The panel can also use the current session's reviewed cues.
2. Choose a strategy. For scene-based timing, explicitly assign approved narration cues to scenes. For manual timing, enter each scene end in order and lock durations as needed. Proportional, scene-based and manual timing allow separate narration and subtitle replacement switches.
3. Select **Generate Synchronization Plan** and inspect the original and proposed timing, warnings and conflicts. Use **Preview Synchronized Animation** to review motion and contact on the existing Studio renderer. With matching external narration enabled, the Audio Timeline remains the playback clock. **Cancel** restores the draft preview.
4. Download the validated synchronized story directly, or use **Apply Synchronization** to put it in the Studio draft. Apply creates one entry in regular Studio Undo and Redo. Downloading creates a separate `*-synchronized.json` file.

| Strategy | Timing and cue behavior |
| --- | --- |
| Subtitle only | Replaces the subtitle track with approved cues at their reviewed timestamps. Preserves the resolved animation schedule. |
| Narration only | Replaces narration with approved cues at their reviewed timestamps. Preserves the resolved animation schedule and materializes existing implicit captions when required. |
| Proportional | Maps the whole animation linearly onto the audio duration or an explicit target. |
| Scene-based | Constrains each mapped scene to contain its assigned approved cue range. It uses the proportional position as a starting point, redistributes available space while preserving locks, and maps time piecewise between proposed boundaries. Unmapped scenes keep their place in the sequence. |
| Manual scene boundaries | Uses explicit scene ends. The first scene starts at zero, each following start is the previous end, and duration locks must match. |

No scene mapping is inferred from speech text. Changes that place narration across scene boundaries are reported for review. The Scene Engine requires contiguous scenes. Pauses can remain as gaps between audio cues or scheduled actions inside those scenes.

## Local CLI

```sh
node synchronize-story.mjs stories/my-story.json audio-timeline.json --strategy proportional --plan-only
node synchronize-story.mjs stories/my-story.json audio-timeline.json --strategy subtitle-only --output my-story-synchronized.json --report synchronization-plan.json
node synchronize-story.mjs stories/my-story.json audio-timeline.json --strategy scene-based --config sync-settings.json --narration
```

Omit `--output` for plan-only execution. Both output paths create new files exclusively. `--target-duration` overrides the default audio target for proportional and scene-based plans. `--narration` and `--subtitles` can opt into replacement on a retiming strategy. A partial replacement of existing narration requires `--allow-partial-narration` or the equivalent Studio confirmation. Validation errors return a failing exit code and suppress story output.

Example scene mapping configuration:

```json
{
  "sceneMappings": [
    {"sceneId":"opening","cueIndices":[0,1]},
    {"sceneId":"closing","cueIndices":[2]}
  ],
  "lockedScenes": ["closing"]
}
```

For manual timing, use `"boundaries": [{"id":"opening","end":4.5},{"id":"closing","end":8}]`. Cue indices refer to the zero-based approved `narration` array in the Audio Timeline export.

## Time mapping and validation

- [The planner](../engine/audio/story-synchronization-engine.js) validates the source and candidate with the shared compiler. The [input validator](../engine/audio/synchronization-input.js) checks story title, duration, compiled scene IDs and boundaries. New Audio Timeline exports also include a deterministic story fingerprint and the cue text and times in each approval record. Older exports remain usable with a review warning. Verify that the supplied recording is the intended original.
- [The time map](../engine/audio/synchronization-time.js) maps absolute timestamps directly. A scene-relative value is mapped as its absolute position minus the new scene start. A clip-relative value uses the clip's resolved start and new duration. Only explicitly supported numeric fields change.
- [Timing adapters](../engine/audio/synchronization-adapters.js) retime authored scene transitions, compiled scene actions, nested action starts, delays, durations, and explicit camera keys. They preserve spatial positions, actor and asset references, easing, provider selection, camera targets, motion geometry and normalized motion progress. Explicit position or pose keys inside nonuniform single clips are remapped to their corresponding progress points. Between mapped keys, existing easing and interpolation still determine movement.
- Walking, running, sprinting, jumps, transforms, vehicle paths, posture and other motion actions use their existing providers. Gait cadence, step configuration, dimensions and path geometry retain their authored values. The planner scales supported motion blend and jump recovery durations and reports changes in travel speed. Review foot contact and jumps in preview.
- Supported camera actions retain their numeric spatial properties, including zoom and rotation. The planner adjusts authored blend and smoothing seconds. Sound effects keep their envelope and music keeps its tempo. Their scheduled clip times can move.
- Eligible interaction intervals keep their authored dependencies, interruption IDs and phase proportions, with explicit phase and cancellation seconds scaled. The Interaction Engine revalidates references, simultaneous contact and ownership. Interactions and repeating or reversed groups that span unequal slopes are blocked where the existing action format cannot preserve the mapped timing. Fixed rendering profiles with internal timestamps support cue-only changes. Replacing a cue referenced by another action or inside a transformed group requires an authored edit.
- Approved cue timestamps stay in audio time. Existing tracks that are kept with retiming move with the corresponding animation time map. The original `narrationAudio` reference is preserved. If the reviewed recording is different, verify and register the appropriate WAV separately before exporting standalone playback.

Example plan excerpt from the two-scene regression fixture:

```json
{
  "status": "valid",
  "strategy": "proportional",
  "originalDurationSeconds": 8,
  "targetDurationSeconds": 12,
  "audioDurationSeconds": 12,
  "proposedScenes": [
    {"id":"first","start":0,"end":6,"scale":1.5},
    {"id":"second","start":6,"end":12,"scale":1.5}
  ]
}
```

Structural validity means the story compiles and its resolved schedule matches the proposal within numeric tolerance. Check motion, camera framing, contacts, cues and the recording in preview before using the synchronized story. Video export can use the validated story and separate plan report to check the narration source before muxing. [Video Export](VIDEO-EXPORT-REFERENCE.md) · [Studio Audio Timeline](STUDIO-AUDIO-TIMELINE-REFERENCE.md)
