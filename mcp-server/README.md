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

The MCP suite starts temporary loopback listeners and uses the official SDK client to check discovery, tool compatibility, project access, and file and HTTP restrictions. The second command runs the animation engine suite and checks standalone exports in a temporary directory.

With the main server running, use this request to check discovery at the actual port:

```sh
curl -fsS http://127.0.0.1:3100/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## Story authoring

Use the [showcase](../index.html) or [Animation Studio](../index.html#studio) to preview and edit stories. Start a new MCP task with `get_project_context`, then open the relevant section from the [engine index](../ENGINE-CONTEXT.md) or [story-authoring guide](../docs/STORY-AUTHORING.md). Read the selected story JSON or asset metadata on demand. The production Node exporter generates standalone HTML from validated JSON.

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
| `get_project_context` | None | Project overview, engine and documentation indexes, local commands, compact README (`readme`) and mandatory instructions (`instructions`). Detailed references remain on demand. |
| `get_folder_structure` | Optional `path`, `depth`, `offset`, `limit`, `filename`, `extension` | File and directory metadata. Defaults to the root, two levels, and 100 entries. Maximum depth is six and maximum page size is 500. |
| `read_project_file` | Required `path`. Optional `offset`, `limit` | UTF-8 text with a default page of 12,000 Unicode code points and a maximum of 16,000. Binary files return metadata. |
| `search_project_files` | Optional `path`, `filename`, `extension`, `content`, `caseSensitive`, `contextLines`, `offset`, `limit` | Recursive literal search of readable text files. Content searches return one result per matching line, with a line number and excerpts. Defaults to case-insensitive matching, one context line on each side, and 25 results. The limits are three context lines and 100 results per page. |
| `get_file_metadata` | Required `path`. Optional `sha256` boolean | Relative path, type, bytes, modification timestamp, text readability, and optional SHA-256. |
| `get_available_assets` | Optional `type`, `category`, or exact `id` | Asset IDs, dimensions, orientations, and file or template references. Use `png`, `vehicle`, or `svg` for `type`. Open the selected manifest entry or actor profile only when you need supported views or anchors. |
| `get_project_status` | None | File count, inventory counts and samples, registered motion providers, and ten recently modified files. Samples include up to 40 entries per inventory. |

Pass `nextOffset` as the next `offset` until it is null. Keep the filters and limits consistent while paging. Pages reflect the current checkout. Edits between calls can move results. Filename filters are literal substrings. Extension filters accept values like `txt` or `.txt`. Use a directory and an extension to narrow content searches.

After updating the server, stop the running Node process, run `npm --prefix mcp-server run build`, and start it again with `npm --prefix mcp-server start`. The existing tunnel process can keep running.

If ChatGPT does not list `search_project_files` or `get_file_metadata`, compare `tools/list` on the localhost endpoint with the local SDK test. When localhost lists both tools, refresh discovery for the existing ChatGPT plugin and reconnect it if the cached list persists. If the rebuilt test server lists both and localhost omits one, restart the localhost Node process with the current build.

## Access boundaries

The server listens on IPv4 loopback only. It checks the HTTP Host and any supplied Origin against the local endpoint. Processes on the same machine can call it without an application credential. Secure MCP Tunnel access uses the OpenAI organization and workspace permissions configured for the tunnel.

The canonical project root defines the access boundary. Use project-relative paths with forward slashes. The server also accepts canonical absolute paths within the project and reports relative paths. It excludes hidden entries, common dependency and cache directories, OS metadata, temporary files, common credential names and formats, symbolic links, hard-linked files, and special files. The tools are read-only.

Folder listings and status inventory use filesystem metadata. Their counts include binary files. On-demand reads, search, and file metadata check for recognizable private keys and common credential patterns before returning results. Keep secrets outside the checkout. Filename and content checks cannot identify every opaque or custom credential format.

UTF-8 text is readable regardless of extension, including source, configuration, logs, and extensionless files. Other encodings and binary content return metadata. A text read may scan the full file to check its encoding and credential patterns, then return only the requested page. Search skips binary files and limits excerpts. Status derives motion provider names from the checked-in registry declarations without executing project code.
