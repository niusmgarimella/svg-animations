# Private SVG Animation Project MCP server

A Node.js and TypeScript server using the official Model Context Protocol SDK. It serves stateless Streamable HTTP with JSON responses at `http://127.0.0.1:3100/mcp`. Both clients read the current files from the same checkout. The server determines the project root from its installation path, so it can start from any working directory.

## Install and start

Use Node.js 22 or later. From the Animation Project root, run:

```sh
npm --prefix mcp-server ci
npm --prefix mcp-server run build
npm --prefix mcp-server start
```

Leave the server running while using either client. Press Ctrl+C in its terminal to stop it.

## Local tests

From the project root, run:

```sh
npm --prefix mcp-server test
npm test
```

The MCP suite starts temporary loopback listeners and uses the official SDK client to check discovery, all five tools, and the file and HTTP restrictions. All three MCP tests passed. The second command runs the animation engine suite, including lifecycle, playback, shared Stick and Rounded motion, and all 19 story exports.

With the main server running, use this request to check discovery at the actual port:

```sh
curl -fsS http://127.0.0.1:3100/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## Project showcase

Open the project’s [index.html](../index.html) from a local checkout. It links the engine, character, rig, motion, camera, timeline, interaction, asset, audio, story, JSON Playground, and documentation sections. Use the existing MCP tools to inspect story JSON and the underlying engine, asset, and documentation files.

From the project root, run `node generate.mjs stories/my-story.json` after adding a story to produce its player. Register new artwork in the existing manifests. Run `npm run showcase` to refresh the local inventory and `npm test` to verify it. Scene Engine JSON previews run in the dashboard. Legacy template edits use the Node generator, and synchronized audio runs in the standalone exports. Browser narration voices vary by device.

[Animation Studio](../index.html#studio) edits, previews, and validates the same Scene Engine JSON locally in the browser. Use its Export panel to download JSON, then run the production generator from the checkout. The MCP tools can inspect the resulting story and its supporting assets.

### Interaction Engine

The showcase includes seekable interaction cues and a catalog of registered handlers. Inspect [the example story](../stories/interaction-engine-demo.json), [the extension source](../engine/extensions/interaction-engine.js), and [the authoring schema](../ENGINE-CONTEXT.md#interaction-engine) with the existing project-file tools. Build the standalone example from the project root with `node generate.mjs stories/interaction-engine-demo.json`. The interaction layer uses shared rig anchors and scripted object and vehicle motion. Static PNG doors expose a state and landmark, and visible door movement requires a separate artwork actor.

## Connect the VS Code Codex extension

1. Start the server on the machine running Codex.
2. In the Codex sidebar, open the gear menu and select **MCP servers** → **Add server**. Name it `svg_animation`, choose **Streamable HTTP**, and enter `http://127.0.0.1:3100/mcp`.
3. Save and restart the extension. In a new conversation, ask “Use `get_project_status` from `svg_animation` to list the existing stories and exports.”

The equivalent entry in the Codex user config (`~/.codex/config.toml` by default) is:

```toml
[mcp_servers.svg_animation]
url = "http://127.0.0.1:3100/mcp"
```

If you have the Codex CLI, you can add the same entry with `codex mcp add svg_animation --url http://127.0.0.1:3100/mcp`. [Codex MCP setup](https://learn.chatgpt.com/docs/extend/mcp?surface=ide#configure-in-the-ide-extension)

## Connect ChatGPT Web through Secure MCP Tunnel

1. In [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels), create a tunnel and associate it with the ChatGPT workspace you will use. The creator needs **Tunnels Read + Manage**. The tunnel runtime key and the ChatGPT user selecting the tunnel need **Tunnels Read + Use**. The workspace must allow custom MCP servers.
2. Download the official [tunnel-client release](https://github.com/openai/tunnel-client/releases/latest) and run it on the same machine as the MCP server. Set `CONTROL_PLANE_API_KEY` in the tunnel client's shell from a restricted runtime key kept outside the project. Set `CONTROL_PLANE_TUNNEL_ID` to your tunnel ID, then run:

   ```sh
   export MCP_SERVER_URL=http://127.0.0.1:3100/mcp
   tunnel-client doctor --explain
   tunnel-client run
   ```

3. With both processes running, open [ChatGPT Plugins](https://chatgpt.com/#settings/Connectors). Select **Add custom MCP server**, choose **Tunnel** for the connection, select your tunnel, and choose **No authentication** for this local MCP server. Create and install the plugin in the intended workspace.
4. In a ChatGPT conversation, select the plugin and ask it to call `get_project_status`. Compare the stories and exports with the Codex result. The tunnel client reaches OpenAI over outbound HTTPS and forwards requests to the local server. [Secure MCP Tunnel setup](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)

## Tools

| Tool | Arguments | Result |
| --- | --- | --- |
| `get_project_context` | None | Project README and AGENTS.md |
| `get_folder_structure` | Optional `path` and `depth` | Relative paths and file metadata. Defaults to the root and two levels, with a maximum depth of six and up to 500 entries. |
| `read_project_file` | Required `path`, optional `offset` and `limit` | UTF-8 text from files up to 512 KiB. The default page is 12,000 Unicode code points. Pass `nextOffset` into the next request until it is null. |
| `get_available_assets` | Optional `type` and `category` | Asset IDs, dimensions, orientations, and file or template references from the manifests. Use `png`, `vehicle`, or `svg` for `type`. |
| `get_project_status` | None | Current story and export counts, relative paths, sizes, and timestamps. |

For a story with `"template": "scene-engine"`, use `read_project_file` with `engine/scene-player.js` to inspect standalone playback and `engine/core/scene-engine.js` to inspect scene rendering.
For actor motion, read `engine/core/motion-engine.js` and the working example in `stories/motion-engine-demo.json`.
For jump projection, displacement, poses, and landing recovery, read `stories/jump-motion-demo.json`.

For Timeline Engine stories, use `read_project_file` with `ENGINE-CONTEXT.md` for the action schema, public methods, examples, and limitations. Read `stories/timeline-engine-demo.json` for nested groups, dependencies, repetition, audio cues, and a scene transition. The example uses `timeline.actions` under the existing `scene-engine` template. The compiler in `engine/core/timeline-engine.js` delegates actor actions to Motion and resolves timings for the Scene Engine. The exporter and playback controls run locally, and browser speech depends on the voices the device exposes.

For cinematic framing, use the Camera Engine section in `ENGINE-CONTEXT.md` and read `stories/camera-engine-demo.json`. The `camera` settings and Timeline camera actions are JSON. `engine/core/camera-engine.js` samples actor anchors and provides the world transform used by Scene Engine. Screen overlays and subtitles stay fixed. Framing uses actor anchors with configurable padding.

For an end-to-end story, read `stories/animation-engine-demo.json` and the Animation Engine section of `ENGINE-CONTEXT.md`. `engine/core/animation-engine.js` compiles and runs the story, coordinates artwork and cue readiness, and exposes lifecycle, playback, and frame capture APIs. `engine/scene-player.js` connects that engine to browser controls and audio. `node generate.mjs stories/animation-engine-demo.json` builds the standalone export locally.

For articulated characters, read the Character Rig section of `ENGINE-CONTEXT.md` and the modules under `engine/characters/`. The rig is an optional Actor Engine definition with a shared skeleton, presets, named poses, and a diagnostic renderer. Existing Classic SVG stories still use the asset registry.

For Stick characters, read `stories/stick-character-demo.json` and the Stick Characters section of `ENGINE-CONTEXT.md`. Select `rig.renderer: "stick"` and use the existing motion actions and attachment anchors. The offline inspector is `assets/character-preview.html` and the demonstration is `exports/stick-character-demo.html`.

For Rounded characters, read `stories/rounded-character-demo.json` and the Rounded Characters section of `ENGINE-CONTEXT.md`. Rounded is the default for new rig declarations. The offline preview compares Rounded and Stick at a shared timestamp and can load compatible Classic artwork.

Stick and Rounded share the same walk, run, and sprint gait. For straight motion, omit `params.rig.strideLength` to let the shared engine fit the stance sweep to the actor's travel. Rebuild the standalone export after changing gait settings.

## Access boundaries

The server listens on IPv4 loopback only. It checks the HTTP Host and any supplied Origin against the local endpoint. Processes on the same machine can call it without an application credential. Secure MCP Tunnel access uses the OpenAI organization and workspace permissions configured for the tunnel.

The project allowlist covers the root documentation, generator, package manifest, and engine tests, plus `assets`, `engine`, `stories`, `exports`, `scripts`, `Ideas`, and `Upgrade`. Paths must be relative and use forward slashes. Hidden files and directories, dependency folders, common credential filenames and formats, symbolic links, and hard-linked files are excluded. Binary artwork appears in listings and asset metadata. The tool set is read-only and has no terminal access.

Keep credentials outside shared source files. The filename rules cannot identify a secret pasted into otherwise permitted text.
