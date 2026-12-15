# Road safety animation engine

Turn story JSON into standalone Canvas animations for road-safety, educational and narrative videos. Choose an existing fixed choreography template or compose a story with the Scene Engine. The exporter and player run locally.

## Quick start

Install Node.js 20 or later for the dependency-free exporter. The optional MCP server has its own dependencies and requires Node.js 22 or later.

1. Open [the project showcase](index.html) from the checkout. Browse the engine, character, motion and asset previews, or play an existing export.
2. Use [the story-authoring guide](docs/STORY-AUTHORING.md) to choose a template or scene example and save a new JSON file under `stories/`.
3. From the project root, run `node generate.mjs stories/NEW.json` with your filename. Open the resulting `exports/NEW.html` in a browser and select **Play**.

The generated HTML embeds its player and artwork and can be opened offline by itself. Browser narration uses device speech voices. The requested language and voice may be unavailable, and some device voices need a network connection. The player includes pause, replay, seeking and mute. Use the standalone page for recording with OBS.

## Animation Studio

Open [Animation Studio](index.html#studio) locally. Load a demo or import a Scene Engine story, edit scenes and actors, and arrange motion, interactions, camera and audio on the timeline. Drafts save in browser storage. Use **Export** to download validated JSON, then build it with the Node exporter. The showcase's JSON Playground provides a silent preview. [Studio reference](docs/STUDIO-REFERENCE.md)

Open [Asset Builder](index.html#asset-builder) to browse registered artwork, import local SVGs and PNGs, edit anchors, and prepare a registration package. Install the package with the local Node utility, then regenerate the showcase to use the asset in Studio. [Asset Builder reference](docs/ASSET-BUILDER-REFERENCE.md)

## Engines and documentation

Scene, Actor, Motion, Timeline, Camera and Animation handle layout, choreography, scheduling, framing and playback. The Character Rig supports articulated Stick and Rounded characters, the Motion Registry supplies independent gait and jump providers, and the Interaction Engine coordinates actors with props and other participants. [Engine inventory and examples](ENGINE-CONTEXT.md)

- [Story schema](docs/STORY-SCHEMA.md) and [fixed templates](docs/LEGACY-TEMPLATES.md)
- [Asset reference and previews](docs/ASSET-REFERENCE.md)
- [Codex project instructions](AGENTS.md) and [optional MCP server setup](mcp-server/README.md)

## Token Analytics

Open [Token Analytics](index.html#token-analytics) to review locally recorded usage for new stories. Register each story before authoring. Use scoped Codex collection or JSON import as described in the [analytics guide](analytics/README.md).

## Testing

Run `npm test` for compiler, runtime, Studio, showcase and standalone export regressions. Run `node --test tests/*.test.mjs` for independent provider, transition and parity checks. Run `npm --prefix mcp-server test` for the optional connector. Regenerate the showcase with `npm run showcase` after adding stories, exports or assets. [Validation reference](docs/VALIDATION-REFERENCE.md)

## Video export

Open [Video Export](index.html#video-export) to choose settings for a saved Scene Engine story, or run `node generate-video.mjs stories/animation-engine-demo.json`. The local exporter uses Chromium, FFmpeg, and FFprobe to produce silent MP4 or WebM with the story's visual captions. [Video Export reference](docs/VIDEO-EXPORT-REFERENCE.md)
