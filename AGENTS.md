# Road safety animation

For a new video, choose a template whose on-screen action matches the story. Read its reference JSON and create a new file under `stories/`. Keep the same fields and timing. JSON controls narration, labels, copy, and the asset slots that template exposes. Vehicle movement and scene action come from the template JavaScript. When the story needs new behavior, add it deliberately using existing helpers and validate it. Preserve existing stories, assets, and exports.

## Templates

| Template | On-screen action | Duration and format | Reference JSON in `stories/` |
| --- | --- | --- | --- |
| `wrong-way` | Wrong-way rider blocks traffic, then a rewind shows the correct route | 30 s portrait | `wrong-way.json` |
| `free-left` | A rider blocks a permitted left turn, then uses the correct lane | 30 s portrait | `free-left.json` |
| `friendship` | Friends riding side by side obstruct traffic, then ride single file | 30 s portrait | `friendship.json` |
| `roadside-pickup` | An in-lane pickup blocks traffic, then the driver uses a pickup bay | 30 s portrait | `roadside-pickup-svg.json` |
| `red-light-violation` | A rider crosses on red, then waits for the signal and pedestrian clearance | 30 s portrait | `red-light-violation.json` |
| `reduce-pollution` | Cleaner commuting and everyday choices improve a city | 60 s landscape | `reduce-pollution.json` |
| `save-money` | Durable purchases and efficient lighting reduce long-term costs | 60 s portrait | `Save-Money-By-Spending-It.json` |

Portrait is 1080 × 1920 for Shorts and Reels. Landscape is 1920 × 1080. For 30-second stories, use six short narration lines, one per five-second window, and labels at 0, 5, 10, 15, and 20 seconds. The 60-second templates use their reference story timings and separate subtitles. Default to English subtitles and a male English voice, preferably Indian English. Voice availability depends on the device.

## Build and verify

1. Run `node generate.mjs stories/NEW.json` and `npm test`. Build only the requested story. The local exporter embeds required CSS, JavaScript, PNGs, and SVG implementations once per asset ID or implementation. Keep visual playback offline and preserve browser controls for play, pause, replay, mute, and seeking.
2. Verify duration, scene timing, artwork loading, playback, subtitles and narration, end-card layout, console errors, and standalone playback where possible.
3. Report the generated HTML path, files changed, reused assets, any new reusable behavior, test results, and limitations. Report unavailable voices and any checks you could not perform. No automatic upload or external APIs or dependencies without approval.

## Reuse and quality

- For a matching template, read only this file and the reference JSON. If changing asset selections, look up relevant entries in `assets/manifest.json` and `assets/vehicles/manifest.json`. For new behavior, open only the relevant engine modules. Keep generated HTML, previews, SVG source, and Base64 out of context unless needed to diagnose a specific issue. Keep tool output concise.
- Use asset IDs for transparent top-down vehicle PNGs and reusable SVGs for people, expressions, scenery, signs, and objects. Check the manifests before drawing or making artwork. Use top-down artwork in the scene and front-facing symbols for signs and expressions. Keep manifests current with paths, sizes, orientations, and categories. Preload and cache selected assets before playback.
- Use Canvas for roads, choreography, text, and effects. Reuse movement, acceleration, braking, queues, turns, lane changes, signals, pedestrians, emergency vehicles, lights, honks, camera motion, and transitions where they fit. Aim for 30 FPS, top-down 2D Indian urban roads, left-hand traffic, consistent scale, realistic spacing, smooth motion, and synchronized lights. Check for unintended overlaps.
- Establish the situation in five seconds. Show the behavior, consequence, and safer alternative when appropriate. Make it understandable without narration. Keep the approved message and avoid unrelated crashes, emergency vehicles, or effects.
- Reuse existing audio, controls, and end cards. Keep effects below narration and synchronize both with the action. Keep controls outside the recording area where possible. Use concise copy and hashtags, a relevant illustration, a dark background, white primary text, red warning text, light-grey supporting text, and a yellow banner with bold black text. Keep key elements within mobile-safe areas.
