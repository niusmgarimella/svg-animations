# AEB-01 Asset Builder implementation

## Delivered

- The [Asset Builder](../index.html#asset-builder) adds a searchable thumbnail library, local SVG and PNG import, Canvas preview controls, supported SVG configuration, and a property inspector. Users can drag anchors or enter their native pixel coordinates.
- The [registration utility](../scripts/register-asset.mjs) validates versioned packages, checks IDs across both manifests, and rejects unsafe or malformed artwork. It stages artwork and metadata, publishes files without overwriting an existing path, and rolls back the artwork if manifest replacement fails. It uses the existing manifest and installs artwork under `assets/custom/svg/` or `assets/custom/png/`.
- File-backed SVGs use the shared asset registry, image cache, and Canvas renderer. They retain vector artwork, work as scene elements and sprite actors where applicable, and embed as data URLs in standalone HTML. PNG registration retains the supplied image bytes. The asset gallery and Studio read the same registry.
- The [user guide](../docs/ASSET-BUILDER-REFERENCE.md) documents the local import, packaging, installation, and regeneration workflow.

## Format decisions

SVG import uses a static allowlist and validates the file again during installation. Configured templates are saved as static snapshots under a new ID. Packages for imported files and template snapshots carry the artwork. Packages for existing file-backed assets refer to the registered source ID so the installer can copy the original bytes from the checkout. The default anchor is stored in native pixels, while named interaction anchors keep the engine's existing local Canvas coordinates.

The showcase, asset gallery, character preview, and motion-transition comparison were rebuilt with the updated shared asset loader.

## Verification

| Check | Result |
| --- | --- |
| `npm test` | Passed. Existing engines, asset loading, Studio, showcase, and standalone export regressions. |
| `node --test tests/*.test.mjs test-context-docs.mjs` | 82 passed. Includes SVG and PNG checks, metadata and anchors, CLI registration, duplicate and overwrite protection, rollback, registry compatibility, drawing, caching, standalone embedding, and documentation. |
| `npm --prefix mcp-server test` | 5 passed with temporary localhost listeners. |
| Offline Chrome smoke test from `file://` | Passed. Desktop and mobile layouts, SVG import with manual dimensions, unsafe SVG rejection, PNG import, built-in template configuration, pointer anchors, unsaved changes confirmation, and package downloads. |

Tests used temporary registration directories. The project contains no test registrations.
