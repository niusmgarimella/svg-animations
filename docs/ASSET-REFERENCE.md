# Asset selection and registration

For stories, look up selected IDs in [the main manifest](../assets/manifest.json) or [the vehicle manifest](../assets/vehicles/manifest.json). Use category, native orientation and supported views. Read dimensions for scale and read anchors where contact or attachment requires them. The [actor reference](CHARACTER-REFERENCE.md#actor-engine) describes view profiles. Use [MCP asset lookup](../mcp-server/README.md#tools) with an exact ID if available. Inspect raw SVG implementations, PNG data, Base64 and export bundles only when diagnosing rendering or extending artwork.

Use [Asset Builder](../index.html#asset-builder) to register an imported SVG or PNG, or to publish a configured template snapshot. The Node installer adds the entry to the existing manifest. [Asset Builder reference](ASSET-BUILDER-REFERENCE.md)

## PNG artwork

Place reusable PNGs in `assets/`. Register general PNGs under `png` in [the asset manifest](../assets/manifest.json) with their file paths, dimensions, and orientation. The registry also reads the existing vehicle manifest. Use `up`, `right`, `down`, or `left` for the direction a vehicle faces in the file. Use `fixed` for scenery.

A story can opt in by mapping a template slot to a manifest ID. Roadside pickup supports `leadCar` for a directional sprite and `pickupBay` for fixed scenery. For example, `"assets": {"leadCar": "blue-car"}` embeds only the car. Template authors can register new slots in `generate.mjs` and draw them through the embedded PNG helper, with Canvas artwork as the fallback.

The generator checks each selected PNG's dimensions and encodes the file as a Base64 data URL. The player enables its controls after those images finish decoding. Copy the generated HTML by itself to play it offline. Narration availability depends on the device's speech voices.

## Vehicle library

Open [the preview](../assets/vehicle-preview.html) to compare the 20 sprites on the same scale and rotate them together. To rebuild the PNGs, manifest, and preview, run `node scripts/generate-vehicles.mjs` with Chrome or Chromium installed. Set `CHROME_BIN` to its executable if needed. Exporting a story from the checked-in PNGs requires only Node.js.

The [vehicle manifest](../assets/vehicles/manifest.json) defines each sprite's image size, anchor in source PNG pixels, and recommended size, light positions, and collision bounds in Canvas world units. Light positions and collision bounds are relative to the rotation anchor. The sprites face up, with clockwise rotation measured in radians. The sprite renderer draws the active lights using the same position, rotation, scale, and opacity as the body. Templates supply the motion, effects timing, honking, and character expressions.

Generate the Roadside Pickup sample with `node generate.mjs stories/roadside-pickup-vehicles.json`. It selects a lead car, a traffic car, a motorcycle, and a rickshaw by manifest ID. The export embeds and decodes each selected image once, even when several vehicles use it. Templates use their existing Canvas artwork if a sprite is unavailable.

## SVG library

Open [the asset preview](../assets/asset-preview.html) to browse the 20 vehicle PNGs and 60 SVG assets. Select a card to rotate, scale or configure it. Run `node scripts/generate-asset-preview.mjs` after changing the registry or templates.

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

The `svg` table also supports file-backed entries with `file: "custom/svg/<id>.svg"` and `properties: []`. These entries use the same dimensions, orientation, anchor, and optional named interaction anchors as template entries. Registered assets can include a display `name` and `description` for the showcase. During export, file-backed SVGs are checked and embedded as vector data URLs.

The files `engine/asset-loader.js` and `engine/asset-renderer.js` handle decoding, caching, and Canvas transforms. During export, only referenced PNGs, SVG entries, and their shared template implementations are embedded. The player decodes each selected configuration before playback. Templates choose when to display a pose, signal, or expression.

Generate the hybrid sample with `node generate.mjs stories/roadside-pickup-svg.json`. It uses the existing roadside pickup choreography with PNG vehicles and SVG scenery, signs, poses, and a worried expression.

## Maritime SVG assets

Compose a ship from `wooden-ship-frame`, `ship-mast`, `ship-sail`, and individually addressable `wooden-plank` actors. `wooden-dock`, `ocean-surface`, `hammer`, and `wooden-plank-stack` serve as environment and prop assets. The plank accepts `plankWidth` (30–208), `plankHeight` (12–60), `plankRotation` (degrees), `color`, `trim`, and `weathering` (0–1). Plank and hammer provide a local `grip` anchor. Define the hull slots as named anchors on each ship actor. [Asset manifest](../assets/manifest.json)

## Shop and food SVG assets

Use `ice-cream-cone` with `color` for the scoop and `trim` for the cone. Its local `grip` anchor connects the cone to a rig hand. `display-panel` supports configurable width, height, colours, and shelf rows. Set `panelStyle` to `thought` for a thought bubble. Pair `shop-door` with the existing `shop` storefront for a visible entrance. [Asset manifest](../assets/manifest.json)

[Registry source](../engine/asset-registry.mjs) · [Asset and export tests](../test.mjs)
