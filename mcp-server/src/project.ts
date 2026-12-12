import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { extname, join } from "node:path";

const rootFiles = new Set([
  "AGENTS.md", "README.md", "ENGINE-CONTEXT.md", "Generate-Engine-Context.txt",
  "generate.mjs", "package.json", "test.mjs", "test-timeline-engine.mjs",
]);
const projectDirectories = new Set(["Ideas", "Upgrade", "assets", "engine", "exports", "scripts", "stories"]);
const textExtensions = new Set([".css", ".html", ".js", ".json", ".md", ".mjs", ".svg", ".txt"]);
const artworkExtensions = new Set([".gif", ".jpeg", ".jpg", ".png", ".webp"]);
const maxFileBytes = 512 * 1024;
const maxEntries = 500;

export class ProjectError extends Error {}

function isExcluded(segment: string) {
  return segment.startsWith(".") || /^(?:node_modules|id_(?:rsa|ed25519|ecdsa|dsa)(?:[._-]|$))/i.test(segment)
    || /(?:credential|secret|password|passwd|api[-_ ]?key|private[-_ ]?key|service[-_ ]?account)/i.test(segment)
    || /(?:^tokens?(?:[._-]|$)|(?:access|refresh|auth|bearer)[-_ ]?tokens?)/i.test(segment)
    || /\.(?:env|key|pem|p12|pfx|crt|cer|jks|kdbx)(?:[._-]|$)/i.test(segment);
}

function isVisibleFile(relative: string) {
  if (rootFiles.has(relative)) return true;
  const extension = extname(relative).toLowerCase();
  return textExtensions.has(extension) || (relative.startsWith("assets/") && artworkExtensions.has(extension));
}

export async function openProject(directory: string) {
  const root = await realpath(directory);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory()) throw new ProjectError("The project root must be a directory.");

  async function inspect(relative: string) {
    const parts = relative === "." ? [] : relative.split("/");
    if ((parts.length && !rootFiles.has(relative) && !projectDirectories.has(parts[0]))
      || parts.some(part => !part || isExcluded(part) || /[\\:%\x00-\x1f\x7f]/.test(part))) {
      throw new ProjectError("Path is outside the shared project files.");
    }

    let absolute = root;
    let info = await lstat(root);
    if (!info.isDirectory() || info.dev !== rootInfo.dev || info.ino !== rootInfo.ino) {
      throw new ProjectError("The project root changed. Restart the server.");
    }
    for (const part of parts) {
      if (!info.isDirectory()) throw new ProjectError("A parent path is not a directory.");
      absolute = join(absolute, part);
      info = await lstat(absolute);
      if (info.isSymbolicLink()) throw new ProjectError("Symbolic links are excluded.");
    }

    if (await realpath(absolute) !== absolute) throw new ProjectError("Path must use its canonical project location.");
    return { absolute, info };
  }

  async function readText(relative: string) {
    if (!isVisibleFile(relative) || !textExtensions.has(extname(relative).toLowerCase())) {
      throw new ProjectError("Choose a supported project text file.");
    }
    const { absolute, info } = await inspect(relative);
    if (!info.isFile() || info.nlink !== 1) throw new ProjectError("Choose a regular project file without hard links.");
    if (info.size > maxFileBytes) throw new ProjectError("Project text files are limited to 512 KiB.");

    const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = await handle.stat();
      const checked = await inspect(relative);
      if (!opened.isFile() || opened.nlink !== 1 || [info, checked.info].some(
        candidate => candidate.dev !== opened.dev || candidate.ino !== opened.ino
      )) {
        throw new ProjectError("The file changed while opening. Retry the request.");
      }

      const buffer = Buffer.alloc(maxFileBytes + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length > maxFileBytes) throw new ProjectError("Project text files are limited to 512 KiB.");

      try {
        const content = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length));
        if (!content.includes("\0")) return content;
      } catch {
        // Only UTF-8 text is shared.
      }
      throw new ProjectError("The file is not UTF-8 text.");
    } finally {
      await handle.close();
    }
  }

  async function list(relative: string, depth: number) {
    const entries: Array<{ path: string; type: "directory" } | {
      path: string; type: "file"; bytes: number; modifiedAt: string;
    }> = [];
    let truncated = false;

    async function visit(parent: string, remaining: number) {
      const { absolute, info } = await inspect(parent);
      if (!info.isDirectory()) throw new ProjectError("Choose a project directory.");
      const children = await readdir(absolute, { withFileTypes: true });
      const checked = await inspect(parent);
      if (info.dev !== checked.info.dev || info.ino !== checked.info.ino) {
        throw new ProjectError("The directory changed while listing. Retry the request.");
      }

      for (const child of children.sort((a, b) => a.name.localeCompare(b.name, "en"))) {
        const path = parent === "." ? child.name : `${parent}/${child.name}`;
        if (isExcluded(child.name) || /[\\:%\x00-\x1f\x7f]/.test(child.name)
          || (parent === "." && !rootFiles.has(path) && !projectDirectories.has(path))
          || (!child.isDirectory() && !(child.isFile() && isVisibleFile(path)))) continue;
        const { info: entry } = await inspect(path);
        if (!entry.isDirectory() && (!entry.isFile() || entry.nlink !== 1)) continue;
        if (entries.length === maxEntries) {
          truncated = true;
          return;
        }
        if (entry.isDirectory()) {
          entries.push({ path, type: "directory" });
          if (remaining > 1) await visit(path, remaining - 1);
          if (truncated) return;
        } else {
          entries.push({ path, type: "file", bytes: entry.size, modifiedAt: entry.mtime.toISOString() });
        }
      }
    }

    await visit(relative, depth);
    return { entries, truncated };
  }

  return { list, readText };
}
