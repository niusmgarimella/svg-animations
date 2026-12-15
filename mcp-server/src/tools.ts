import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { openProject, ProjectError } from "./project.js";
import { projectStatus } from "./status.js";

type Project = Awaited<ReturnType<typeof openProject>>;
const projectPath = z.string().min(1).max(512);
const pageOffset = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 500).optional();
const filename = z.string().min(1).max(255).optional().describe("Literal substring of the filename.");
const extension = z.string().min(1).max(32).optional().describe("Exact extension, with or without a leading dot.");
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
    description: "Get the project overview, mandatory instructions, engine and documentation indexes, and local workflow commands.",
    inputSchema: {},
    annotations,
  }, () => result(async () => {
    const [readme, instructions] = await Promise.all([
      project.readText("README.md"), project.readText("AGENTS.md"),
    ]);
    return {
      project: "SVG Animation Project", readme, instructions,
      overview: "Author story JSON with existing animation engines and assets, then generate standalone HTML locally.",
      engines: {
        scene: "Scenes, layers, and layout transitions",
        actor: "Actors, views, and attachments",
        motion: "Paths, poses, and independent locomotion",
        timeline: "Actions, dependencies, and timed cues",
        camera: "Tracking and framing",
        animation: "Compilation, playback, and capture",
        character: "Stick and Rounded rigs",
        interaction: "Contact and prop ownership",
      },
      documentation: {
        index: "ENGINE-CONTEXT.md",
        authoring: "docs/STORY-AUTHORING.md",
        schema: "docs/STORY-SCHEMA.md",
        scene: "docs/SCENE-REFERENCE.md",
        motion: "docs/MOTION-REFERENCE.md#independent-motion-providers",
        transitions: "docs/TRANSITION-REFERENCE.md",
        timeline: "docs/TIMELINE-REFERENCE.md",
        camera: "docs/CAMERA-REFERENCE.md",
        animation: "docs/ANIMATION-REFERENCE.md",
        character: "docs/CHARACTER-REFERENCE.md",
        interaction: "docs/INTERACTION-REFERENCE.md",
        studio: "docs/STUDIO-REFERENCE.md",
        assets: "docs/ASSET-REFERENCE.md",
        templates: "docs/LEGACY-TEMPLATES.md",
        validation: "docs/VALIDATION-REFERENCE.md",
      },
      commands: {
        generate: "node generate.mjs stories/NEW.json",
        test: "npm test",
        showcase: "npm run showcase",
      },
    };
  }));

  server.registerTool("get_folder_structure", {
    description: "List project entries with sizes and timestamps. Use nextOffset for subsequent pages.",
    inputSchema: {
      path: projectPath.optional().describe("Project-relative directory. Defaults to the project root."),
      depth: z.number().int().min(1).max(6).optional().describe("Levels below the requested directory. Defaults to 2."),
      offset: pageOffset.describe("Zero-based offset in the filtered entries."),
      limit: z.number().int().min(1).max(500).optional().describe("Entries per page. Defaults to 100."),
      filename,
      extension,
    },
    annotations,
  }, ({ path = ".", depth = 2, offset = 0, limit = 100, filename, extension }) =>
    result(() => project.list(path, depth, { offset, limit, filename, extension })));

  server.registerTool("read_project_file", {
    description: "Read a UTF-8 project file in pages, or return binary file metadata.",
    inputSchema: {
      path: projectPath.describe("Project-relative file path with forward slashes."),
      offset: pageOffset.describe("Zero-based Unicode code point offset."),
      limit: z.number().int().min(1).max(16000).optional().describe("Maximum Unicode code points. Defaults to 12000."),
    },
    annotations,
  }, ({ path, offset = 0, limit = 12000 }) => result(() => project.readFile(path, offset, limit)));

  server.registerTool("search_project_files", {
    description: "Search files by name, extension or literal text. Content queries return one hit per matching line.",
    inputSchema: {
      path: projectPath.optional().describe("Directory to search recursively. Defaults to the root."),
      filename,
      extension,
      content: z.string().min(1).max(200).regex(/^[^\r\n]+$/).optional().describe("Literal text within a single line."),
      caseSensitive: z.boolean().optional().describe("Match case exactly. Defaults to false."),
      contextLines: z.number().int().min(0).max(3).optional().describe("Lines before and after each text hit. Defaults to 1."),
      offset: pageOffset.describe("Zero-based offset in matching files or lines."),
      limit: z.number().int().min(1).max(100).optional().describe("Maximum results per page. Defaults to 25."),
    },
    annotations,
  }, ({ path = ".", filename, extension, content, caseSensitive, contextLines = 1, offset = 0, limit = 25 }) =>
    result(() => project.search(path, { filename, extension, content, caseSensitive, contextLines, offset, limit })));

  server.registerTool("get_file_metadata", {
    description: "Get a file's relative path, type, size, modification time and text readability. Optionally hash the file.",
    inputSchema: {
      path: projectPath.describe("Project-relative file path with forward slashes."),
      sha256: z.boolean().optional().describe("Include a SHA-256 hash. Defaults to false."),
    },
    annotations,
  }, ({ path, sha256 = false }) => result(() => project.getMetadata(path, sha256)));

  server.registerTool("get_available_assets", {
    description: "List asset IDs and metadata from the project PNG, vehicle and SVG registries.",
    inputSchema: {
      type: z.enum(["png", "vehicle", "svg"]).optional().describe("Return one asset family. Omit to list all."),
      category: z.string().min(1).max(100).optional().describe("Filter by exact category or vehicle type."),
      id: z.string().min(1).max(100).optional().describe("Look up one registered asset ID exactly."),
    },
    annotations,
  }, ({ type, category, id }) => result(async () => {
    const [shared, vehicles] = await Promise.all([
      type === "vehicle" ? null : project.readText(assetManifest).then(JSON.parse),
      type && type !== "vehicle" ? null : project.readText(vehicleManifest).then(JSON.parse),
    ]);
    const assets = ([
      ["png", shared?.png], ["vehicle", vehicles], ["svg", shared?.svg],
    ] as const).flatMap(([family, entries]) => {
      if (type && type !== family) return [];
      const registry = entries as Record<string, {
        id: string; category?: string; type: string; width: number; height: number;
        orientation: string; file?: string; template?: string;
      }>;
      const selected = id ? Object.hasOwn(registry, id) ? [registry[id]] : [] : Object.values(registry);
      return selected.map(asset => ({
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
    const permitted = (await Promise.all(assets.map(async asset =>
      !asset.file || await project.isProjectFile(asset.file) ? asset : undefined
    ))).filter(asset => asset !== undefined);
    return { count: permitted.length, assets: permitted, manifests: [assetManifest, vehicleManifest] };
  }));

  server.registerTool("get_project_status", {
    description: "Summarize project inventories, motion providers and recently modified files.",
    inputSchema: {},
    annotations,
  }, () => result(() => projectStatus(project)));

  return server;
}
