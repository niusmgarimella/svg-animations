# Asset Builder

Open [Asset Builder](../index.html#asset-builder) from the local checkout. The library searches registered names and IDs and filters by registry category, artwork type, and origin. Click a thumbnail to inspect its artwork. **Import Asset** opens a local SVG or PNG as an unsaved draft. Preview tools control the grid, transparency, bounding box, rotation, scale, and zoom.

## Prepare the artwork

The properties panel edits the proposed registration. Registered sources stay available as separate entries. Each new asset needs a unique lowercase ID. The file format and the reliable source dimensions are read-only. Use render dimensions to set the artwork's size in Canvas world units. Preview scale applies only to the preview. A fixed orientation leaves the direction indicator hidden.

The SVG importer accepts static shapes, paths, text, gradients, patterns, masks, clip paths, markers, and fragment references. It uses positive source dimensions or infers them from the SVG viewBox. Enter manual native dimensions when the source does not supply enough information. Use relative references to IDs within the same document. Scripts, events, external references, embedded images, animation elements, stylesheet blocks, document types, and unsupported XML are rejected. The artwork remains vector and decodes as an image. PNG imports preserve the original bytes, including transparency. Artwork may be up to 16 MiB, with dimensions up to 8192 pixels per side and a PNG area limit of 16 megapixels.

Configurable SVG templates expose their registered properties and defaults. The registration package captures a customized template as static SVG artwork under a new ID. Future changes to template properties can be made from the original template in Asset Builder.

## Set anchors

The default anchor is the image's placement and rotation origin. Select an anchor and drag it in the preview, or edit its native pixel coordinates measured from the image's upper-left corner. Named anchors can be added, renamed, repositioned, and removed in the draft. Presets include the image edges, center, grip, chair seat, and attachment point. **Reset anchors** restores the draft's initial positions.

The registration package records the default anchor in native pixels. Named interaction anchors use local Canvas units relative to that origin. The builder converts them using the native and recommended render dimensions. Existing named anchor angles are retained when cloning artwork.

## Register the package

1. Preview the asset and select **Download registration package**.
2. Install the downloaded JSON from the project root. Replace the sample path with the file you downloaded.

   ```sh
   node scripts/register-asset.mjs "/path/to/my-asset.asset.json"
   npm run showcase
   node scripts/generate-asset-preview.mjs
   ```

3. Reload the showcase. Select the registered ID in Asset Builder or use it for a scene element or sprite actor in Animation Studio. Exporting a story embeds its referenced artwork in the standalone HTML.

Imported artwork and template snapshots ship inside the package. A package prepared from existing file-backed artwork refers to its registered source ID in the same project so the installer can copy its original bytes. The installer checks metadata, filenames, dimensions, artwork, and duplicate IDs before it adds a definition to `assets/manifest.json` and writes under `assets/custom/svg/` or `assets/custom/png/`. Registration runs locally and leaves the project's built-in entries in place. Use **Cancel** to discard the draft and return to the library selection. Registration packages are permanent only after the Node command succeeds.
