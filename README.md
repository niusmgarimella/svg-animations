# Road safety animation engine — v1
A dependency-free Node.js CLI that builds standalone Canvas animations from story JSON. See [the template index](AGENTS.md#templates) for the seven supported templates and their formats.

## Start on Mac
Install Node.js 20+ if needed. Extract this folder and open Terminal inside it.

```
npm test
node generate.mjs stories/roadside-pickup.json
open -a "Google Chrome" exports/roadside-pickup.html
```
Click Play in the browser. Replay, seek and mute are available. Browser speech voices are best effort; Telugu female and English male are preferences, not guaranteed. Internet may be required by the selected OS speech voice.

## Codex workflow
Open this folder in your Codex client or CLI and ask for a new story based on a matching template. Follow the short workflow in [AGENTS.md](AGENTS.md). Supported voice languages are en-IN, en-US, en-GB, and te-IN. You can also edit the JSON and run the build directly.

## Architecture
JSON → validation → HTML shell and JavaScript template → standalone HTML → browser Canvas, timeline, Web Audio, and speech synthesis. The generator uses template definitions for scene boundaries, canvas size, and asset slots. The five 30-second templates share the portrait shell. The generator inlines drawing, audio, and player fragments from `engine/shared/`. Template JavaScript defines the choreography. Use OBS to record the standalone HTML, including audio.

## PNG artwork

Place reusable PNGs in `assets/`. Register general PNGs under `png` in [the asset manifest](assets/manifest.json) with their file paths, dimensions, and orientation. The registry also reads the existing vehicle manifest. Use `up`, `right`, `down`, or `left` for the direction a vehicle faces in the file. Use `fixed` for scenery.

A story can opt in by mapping a template slot to a manifest ID. Roadside pickup supports `leadCar` for a directional sprite and `pickupBay` for fixed scenery. For example, `"assets": {"leadCar": "blue-car"}` embeds only the car. Template authors can register new slots in `generate.mjs` and draw them through the embedded PNG helper, with Canvas artwork as the fallback.

The generator checks each selected PNG's dimensions and encodes the file as a Base64 data URL. The player enables its controls after those images finish decoding. Copy the generated HTML by itself to play it offline. Narration availability depends on the device's speech voices.

## Vehicle library

Open [the preview](assets/vehicle-preview.html) to compare the 20 sprites on the same scale and rotate them together. To rebuild the PNGs, manifest, and preview, run `node scripts/generate-vehicles.mjs` with Chrome or Chromium installed. Set `CHROME_BIN` to its executable if needed. Exporting a story from the checked-in PNGs requires only Node.js.

The [vehicle manifest](assets/vehicles/manifest.json) defines each sprite's image size, anchor in source PNG pixels, and recommended size, light positions, and collision bounds in Canvas world units. Light positions and collision bounds are relative to the rotation anchor. The sprites face up, with clockwise rotation measured in radians. The sprite renderer draws the active lights using the same position, rotation, scale, and opacity as the body. Templates supply the motion, effects timing, honking, and character expressions.

Generate the Roadside Pickup sample with `node generate.mjs stories/roadside-pickup-vehicles.json`. It selects a lead car, a traffic car, a motorcycle, and a rickshaw by manifest ID. The export embeds and decodes each selected image once, even when several vehicles use it. Templates use their existing Canvas artwork if a sprite is unavailable.

## SVG library

Open [the asset preview](assets/asset-preview.html) to browse the 20 vehicle PNGs and 60 SVG assets. Select a card to rotate, scale or configure it. Run `node scripts/generate-asset-preview.mjs` after changing the registry or templates.

```text
assets/
  vehicles/          Vehicle PNGs and vehicle metadata
  svg/               Characters, expressions, environment, traffic, and objects
  manifest.json      Shared registry configuration
  asset-preview.html
engine/
  asset-loader.js
  asset-renderer.js
stories/
exports/
```

The files in `assets/svg/` group reusable templates by category. The manifest defines each asset's defaults, configurable properties, native box, Canvas size, anchor, and orientation. A story slot can select an ID, or an ID and configuration, such as `"friend": {"id":"friend-waving","config":{"gesture":"none","clothing":"#4d89c7"}}`.

The files `engine/asset-loader.js` and `engine/asset-renderer.js` handle decoding, caching, and Canvas transforms. During export, only referenced PNGs, SVG entries, and their shared template implementations are embedded. The player decodes each selected configuration before playback. Templates choose when to display a pose, signal, or expression.

Generate the hybrid sample with `node generate.mjs stories/roadside-pickup-svg.json`. It uses the existing roadside pickup choreography with PNG vehicles and SVG scenery, signs, poses, and a worried expression.

## Validation
Tests validate story JSON and JavaScript syntax, verify selective PNG embedding and decode fallback, and build HTML in a temporary directory. Roadside pickup tests also sample vehicle spacing, scene transitions, counters, and rewind, then simulate playback and narration scheduling. Run the HTML in Chrome to check rendering and the available system voice.
