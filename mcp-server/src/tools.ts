import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { openProject, ProjectError } from "./project.js";

type Project = Awaited<ReturnType<typeof openProject>>;
const projectPath = z.string().min(1).max(512);
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const assetManifest = "assets/manifest.json";
const vehicleManifest = "assets/vehicles/manifest.json";

async function result(operation: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const value = await operation();
    return { structuredContent: value, content: [{ type: "text", text: JSON.stringify(value) }] };
  } catch (error) {
    const message = error instanceof ProjectError
      ? error.message
      : "Cannot access the requested project data. Check the project-relative path and file format.";
    return { isError: true, content: [{ type: "text", text: message }] };
  }
}

export function createMcpServer(project: Project) {
  const server = new McpServer({ name: "svg-animation-project", version: "1.0.0" });

  server.registerTool("get_project_context", {
    description: "Read the Animation Project README and AGENTS.md, including its architecture, story workflow, and template guidance.",
    inputSchema: {},
    annotations,
  }, () => result(async () => {
    const [readme, instructions] = await Promise.all([
      project.readText("README.md"), project.readText("AGENTS.md"),
    ]);
    return { project: "SVG Animation Project", readme, instructions };
  }));

  server.registerTool("get_folder_structure", {
    description: "List shared project files and directories, with file sizes and modification times.",
    inputSchema: {
      path: projectPath.optional().describe("Project-relative directory. Defaults to the project root."),
      depth: z.number().int().min(1).max(6).optional().describe("Levels below the requested directory. Defaults to 2."),
    },
    annotations,
  }, ({ path = ".", depth = 2 }) => result(async () => ({ path, ...await project.list(path, depth) })));

  server.registerTool("read_project_file", {
    description: "Read a UTF-8 project file. Use nextOffset to continue a paginated response.",
    inputSchema: {
      path: projectPath.describe("Project-relative file path with forward slashes."),
      offset: z.number().int().min(0).max(512 * 1024).optional().describe("Zero-based Unicode code point offset."),
      limit: z.number().int().min(1).max(16000).optional().describe("Maximum Unicode code points. Defaults to 12000."),
    },
    annotations,
  }, ({ path, offset = 0, limit = 12000 }) => result(async () => {
    const characters = Array.from(await project.readText(path));
    const end = Math.min(offset + limit, characters.length);
    return {
      path, offset, content: characters.slice(offset, end).join(""),
      nextOffset: end < characters.length ? end : null,
    };
  }));

  server.registerTool("get_available_assets", {
    description: "List asset IDs and metadata from the project PNG, vehicle and SVG registries.",
    inputSchema: {
      type: z.enum(["png", "vehicle", "svg"]).optional().describe("Return one asset family. Omit to list all."),
      category: z.string().min(1).max(100).optional().describe("Filter by exact category or vehicle type."),
    },
    annotations,
  }, ({ type, category }) => result(async () => {
    const [shared, vehicles] = await Promise.all([assetManifest, vehicleManifest].map(async path =>
      JSON.parse(await project.readText(path))
    ));
    const assets = ([
      ["png", shared.png], ["vehicle", vehicles], ["svg", shared.svg],
    ] as const).flatMap(([family, entries]) => {
      if (type && type !== family) return [];
      return Object.values(entries as Record<string, {
        id: string; category?: string; type: string; width: number; height: number;
        orientation: string; file?: string; template?: string;
      }>).map(asset => ({
        id: asset.id,
        type: family,
        category: asset.category ?? asset.type,
        width: asset.width,
        height: asset.height,
        orientation: asset.orientation,
        file: asset.file && `${family === "vehicle" ? "assets/vehicles" : "assets"}/${asset.file}`,
        template: asset.template,
      }));
    }).filter(asset => !category || asset.category === category);
    return { count: assets.length, assets, manifests: [assetManifest, vehicleManifest] };
  }));

  server.registerTool("get_project_status", {
    description: "Summarize the latest on-disk story JSON and HTML exports, with sizes and modification times.",
    inputSchema: {},
    annotations,
  }, () => result(async () => {
    const [storyFiles, exportFiles] = await Promise.all([
      project.list("stories", 1), project.list("exports", 1),
    ]);
    const stories = storyFiles.entries.filter(entry => entry.type === "file" && entry.path.endsWith(".json"));
    const exports = exportFiles.entries.filter(entry => entry.type === "file" && entry.path.endsWith(".html"));
    return {
      storyCount: stories.length, exportCount: exports.length, stories, exports,
      truncated: storyFiles.truncated || exportFiles.truncated,
    };
  }));

  return server;
}
