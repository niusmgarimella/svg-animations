import { createHash } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { basename, extname, isAbsolute, join, relative as relativePath, resolve, sep } from "node:path";

const excludedNames = /^(?:node_modules|bower_components|__pycache__|caches?|tmp|temp|temporary|thumbs\.db|desktop\.ini|ehthumbs\.db|icon\r|cloudflared|ngrok)$/i;
const credentialName = /(?:credential|secret|password|passwd|api[-_ ]?key|private[-_ ]?key|service[-_ ]?account|(?:access|refresh|auth|bearer)[-_ ]?tokens?|^id_(?:rsa|ed25519|ecdsa|dsa)(?:[._-]|$)|^tunnel[-_ ]?(?:config|profile|token))/i;
const genericTokenName = /^tokens?(?:[._ -]|$)/i;
// These project-owned reports use “token” as a unit, and still pass every content and path check.
const analyticsArtifacts = /^(?:analytics\/token-usage\.json|reports\/TOKEN-(?:ANALYTICS-IMPLEMENTATION-REPORT\.md|USAGE-REPORT\.(?:md|json|csv)))$/;
const rawCodexName = /^(?:rollout-|codex[-_](?:exec|events|output|session|transcript))[^/]*\.(?:jsonl|ndjson|log)$/i;
const excludedSuffix = /(?:\.(?:env|key|pem|p12|pfx|crt|cer|der|jks|kdbx|ppk|keystore)(?:[._-]|$)|\.(?:tmp|temp|swp|swo|cache|pid)$|~$)/i;
const invalidSegment = /[\\:%\x00-\x1f\x7f]/;
const privateKey = /-----BEGIN [A-Z0-9 ]{0,48}PRIVATE KEY(?: BLOCK)?-----/;
const knownToken = /\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|(?:gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{12,})\b/;
const credentialAssignment = /(?<![a-z0-9])(?:api[-_ ]?key|secret(?:[-_ ]?(?:key|token|access[-_ ]?key))?|(?:access|refresh|auth|bearer|tunnel|session)[-_ ]?token|password|passwd|client[-_ ]?secret|token|private[-_ ]?key)["']?[ \t]{0,16}[:=][ \t]{0,16}(?:"[^"\r\n]{8,}"|'[^'\r\n]{8,}'|[A-Za-z0-9_./+=-]{8,}(?=[\s,;#}]|$))/i;
const authorization = /\bauthorization["']?[ \t]{0,16}[:=][ \t]{0,16}["']?(?:bearer|basic)[ \t]+[A-Za-z0-9_./+=-]{8,}/i;
const binaryControls = /[\x00-\x08\x0b\x0e-\x1f\x7f]/;

type EntryType = "directory" | "file";
export type Entry = { path: string; type: EntryType; bytes: number; modifiedAt: string };
type Filters = { filename?: string; extension?: string; caseSensitive?: boolean };
type Pagination = { offset: number; limit: number };
type Line = { lineNumber: number; text: string };
type SearchMatch = Line & { before: Line[]; after: Line[] };

export class ProjectError extends Error {}

function excluded(name: string, analyticsArtifact = false) {
  return name.startsWith(".") || excludedNames.test(name) || credentialName.test(name) || excludedSuffix.test(name)
    || rawCodexName.test(name) || (genericTokenName.test(name) && !analyticsArtifact);
}

function outside(relative: string) {
  return isAbsolute(relative) || relative === ".." || relative.startsWith(`..${sep}`);
}

function sameFile(a: Stats, b: Stats) {
  return a.dev === b.dev && a.ino === b.ino;
}

function inaccessible(error: unknown) {
  return error instanceof ProjectError || ["ENOENT", "EACCES", "EPERM", "ELOOP", "ENOTDIR"].includes(
    (error as NodeJS.ErrnoException).code ?? "",
  );
}

function matchesName(path: string, { filename, extension, caseSensitive }: Filters) {
  const name = basename(path);
  const fold = (value: string) => caseSensitive ? value : value.toLowerCase();
  return (!filename || fold(name).includes(fold(filename)))
    && (!extension || fold(extname(name)) === fold(extension.startsWith(".") ? extension : `.${extension}`));
}

function metadata(path: string, info: Stats): Entry {
  return { path, type: info.isDirectory() ? "directory" : "file", bytes: info.size, modifiedAt: info.mtime.toISOString() };
}

function page<T>(entries: T[], offset: number, limit: number) {
  const truncated = entries.length > limit;
  if (truncated) entries.pop();
  return { entries, truncated, nextOffset: truncated ? offset + entries.length : null };
}

// Keep a bounded excerpt and enough overlap to find a literal spanning chunks.
function lineMatcher(query: string, caseSensitive: boolean, contextLines: number, offset: number, limit: number) {
  const literal = Array.from(query, character =>
    "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character,
  ).join("");
  const pattern = new RegExp(literal, caseSensitive ? "u" : "iu");
  const matches: SearchMatch[] = [];
  let before: Line[] = [];
  let lineNumber = 1;
  let count = 0;
  let prefix = "";
  let tail = "";
  let snippet: string | undefined;
  let lineLength = 0;

  function append(part: string) {
    if (!part) return;
    const windowOffset = lineLength - tail.length;
    lineLength += part.length;
    prefix = (prefix + part.slice(0, 240)).slice(0, 240);
    if (snippet !== undefined) return;
    const window = tail + part;
    const index = window.search(pattern);
    if (index >= 0) {
      const start = Math.max(0, index - 60);
      const end = Math.min(window.length, index + query.length + 80);
      snippet = (windowOffset + start > 0 ? "…" : "")
        + window.slice(start, end) + (end < window.length ? "…" : "");
    }
    tail = window.slice(-(query.length + 60));
  }

  function finishLine() {
    const longLine = lineLength > 240;
    const line = { lineNumber, text: prefix.replace(/\r$/, "") + (longLine ? "…" : "") };
    for (let i = matches.length - 1; i >= 0 && lineNumber - matches[i].lineNumber <= contextLines; i--) {
      matches[i].after.push(line);
    }
    if (snippet !== undefined && count++ >= offset && matches.length < limit) {
      matches.push({ lineNumber, text: (longLine ? snippet : line.text).replace(/\r$/, ""), before, after: [] });
    }
    if (contextLines) before = [...before.slice(Math.max(0, before.length - contextLines + 1)), line];
    lineNumber++;
    prefix = tail = "";
    snippet = undefined;
    lineLength = 0;
  }

  return {
    push(chunk: string) {
      let start = 0;
      for (let end = chunk.indexOf("\n"); end >= 0; end = chunk.indexOf("\n", start)) {
        append(chunk.slice(start, end));
        finishLine();
        start = end + 1;
      }
      append(chunk.slice(start));
    },
    finish() {
      if (lineLength) finishLine();
      return { matches, count };
    },
  };
}

export async function openProject(directory: string) {
  const configuredRoot = resolve(directory);
  const root = await realpath(configuredRoot);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory()) throw new ProjectError("The project root must be a directory.");

  function projectRelative(requested: string) {
    if (requested === ".") return ".";
    const absolute = isAbsolute(requested);
    const parts = (absolute ? requested.slice(1) : requested).split("/");
    if (parts.some(part => !part || part === "." || part === ".." || invalidSegment.test(part))) {
      throw new ProjectError("Choose a valid project path without traversal.");
    }
    if (!absolute) return requested;
    for (const base of [root, configuredRoot]) {
      const path = relativePath(base, requested);
      if (!outside(path)) return path.split(sep).join("/") || ".";
    }
    throw new ProjectError("Path is outside the project root.");
  }

  async function inspect(path: string) {
    const parts = path === "." ? [] : path.split("/");
    const analyticsArtifact = analyticsArtifacts.test(path);
    if (parts.some((part, index) => excluded(part, analyticsArtifact && index === parts.length - 1))) {
      throw new ProjectError("This project path is excluded.");
    }
    let absolute = root;
    let info = await lstat(root);
    if (!info.isDirectory() || !sameFile(info, rootInfo)) {
      throw new ProjectError("The project root changed. Restart the server.");
    }
    for (const part of parts) {
      if (!info.isDirectory()) throw new ProjectError("A parent path is not a directory.");
      absolute = join(absolute, part);
      info = await lstat(absolute);
      if (info.isSymbolicLink()) throw new ProjectError("Symbolic links are excluded.");
    }
    const canonical = await realpath(absolute);
    if (outside(relativePath(root, canonical)) || canonical !== absolute) {
      throw new ProjectError("Path must use its canonical project location.");
    }
    if ((analyticsArtifact && !info.isFile()) || (!info.isDirectory() && !(info.isFile() && info.nlink === 1))) {
      throw new ProjectError("Choose a regular project file without hard links.");
    }
    return { absolute, info };
  }

  async function scanFile(path: string, onText?: (chunk: string) => void, hash = false) {
    const { absolute, info } = await inspect(path);
    if (!info.isFile()) throw new ProjectError("Choose a project file.");

    const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = await handle.stat();
      const checked = await inspect(path);
      if (!opened.isFile() || opened.nlink !== 1 || !sameFile(info, opened) || !sameFile(checked.info, opened)) {
        throw new ProjectError("The file changed while opening. Retry the request.");
      }

      const decoder = new TextDecoder("utf-8", { fatal: true });
      const digest = hash ? createHash("sha256") : undefined;
      const buffer = Buffer.alloc(64 * 1024);
      let position = 0;
      let supportsTextReading = true;
      let overlap = "";

      function acceptText(chunk: string) {
        const sample = overlap + chunk;
        if (privateKey.test(sample) || knownToken.test(sample) || credentialAssignment.test(sample) || authorization.test(sample)) {
          throw new ProjectError("This project file contains excluded credential material.");
        }
        overlap = sample.slice(-512);
        if (binaryControls.test(chunk)) supportsTextReading = false;
        if (supportsTextReading) onText?.(chunk);
      }

      function decode(bytes?: Buffer) {
        let chunk: string;
        try {
          chunk = decoder.decode(bytes, { stream: bytes !== undefined });
        } catch {
          supportsTextReading = false;
          return;
        }
        acceptText(chunk);
      }

      while (position < opened.size && (supportsTextReading || digest)) {
        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, opened.size - position), position);
        if (!bytesRead) break;
        position += bytesRead;
        const bytes = buffer.subarray(0, bytesRead);
        digest?.update(bytes);
        if (supportsTextReading) decode(bytes);
      }
      if (supportsTextReading) decode();
      const after = await handle.stat();
      const current = await inspect(path);
      if (!sameFile(current.info, opened) || after.nlink !== 1 || after.size !== opened.size
        || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs
        || ((supportsTextReading || digest) && position !== opened.size)) {
        throw new ProjectError("The file changed while reading. Retry the request.");
      }
      return {
        ...metadata(path, opened), extension: extname(path), supportsTextReading,
        ...(digest && { sha256: digest.digest("hex") }),
      };
    } finally {
      await handle.close();
    }
  }

  async function readFile(requested: string, offset: number, limit: number) {
    const path = projectRelative(requested);
    let length = 0;
    const parts: string[] = [];
    const file = await scanFile(path, chunk => {
      if (length > offset + limit) return;
      const characters = Array.from(chunk);
      if (length + characters.length > offset && length < offset + limit) {
        parts.push(characters.slice(Math.max(0, offset - length), offset + limit - length).join(""));
      }
      length += characters.length;
    });
    if (!file.supportsTextReading) return { ...file, nextOffset: null };
    return { path, offset, content: parts.join(""), nextOffset: length > offset + limit ? offset + limit : null };
  }

  async function readText(path: string) {
    const parts: string[] = [];
    let length = 0;
    const file = await scanFile(projectRelative(path), chunk => {
      length += chunk.length;
      if (length > 512 * 1024) throw new ProjectError("This summary resource exceeds 512 KiB. Use read_project_file.");
      parts.push(chunk);
    });
    if (!file.supportsTextReading) throw new ProjectError("The file is not UTF-8 text.");
    return parts.join("");
  }

  async function* walk(requested: string, depth = Infinity): AsyncGenerator<Entry> {
    const start = projectRelative(requested);
    async function* visit(parent: string, remaining: number): AsyncGenerator<Entry> {
      const { absolute, info } = await inspect(parent);
      if (!info.isDirectory()) throw new ProjectError("Choose a project directory.");
      const children = await readdir(absolute, { withFileTypes: true });
      const checked = await inspect(parent);
      if (!sameFile(info, checked.info)) throw new ProjectError("The directory changed while listing. Retry the request.");

      for (const child of children.sort((a, b) => a.name.localeCompare(b.name, "en") || (a.name < b.name ? -1 : 1))) {
        if (invalidSegment.test(child.name) || (!child.isDirectory() && !child.isFile())) continue;
        const path = parent === "." ? child.name : `${parent}/${child.name}`;
        let entry: Stats;
        try {
          ({ info: entry } = await inspect(path));
        } catch (error) {
          if (inaccessible(error)) continue;
          throw error;
        }
        yield metadata(path, entry);
        if (entry.isDirectory() && remaining > 1) yield* visit(path, remaining - 1);
      }
    }
    yield* visit(start, depth);
  }

  async function list(requested: string, depth: number, options: Filters & Pagination) {
    const path = projectRelative(requested);
    const entries: Entry[] = [];
    let skipped = 0;
    for await (const entry of walk(path, depth)) {
      if ((options.extension && entry.type !== "file") || !matchesName(entry.path, options)) continue;
      if (skipped++ < options.offset) continue;
      entries.push(entry);
      if (entries.length > options.limit) break;
    }
    return { path, ...page(entries, options.offset, options.limit) };
  }

  async function search(requested: string, options: Filters & Pagination & { content?: string; contextLines: number }) {
    const path = projectRelative(requested);
    const entries: Array<Entry & Partial<SearchMatch>> = [];
    let remainingOffset = options.offset;
    for await (const entry of walk(path)) {
      if (entry.type !== "file" || !matchesName(entry.path, options)) continue;
      const matcher = options.content && lineMatcher(
        options.content, options.caseSensitive ?? false, options.contextLines, remainingOffset, options.limit + 1 - entries.length,
      );
      let file;
      try {
        file = await scanFile(entry.path, matcher ? matcher.push : undefined);
      } catch (error) {
        if (inaccessible(error)) continue;
        throw error;
      }
      if (!file.supportsTextReading) continue;
      if (matcher) {
        const { matches, count } = matcher.finish();
        remainingOffset = Math.max(0, remainingOffset - count);
        for (const match of matches) entries.push({ ...entry, ...match });
      } else if (remainingOffset > 0) {
        remainingOffset--;
      } else {
        entries.push(entry);
      }
      if (entries.length > options.limit) break;
    }
    return { path, ...page(entries, options.offset, options.limit) };
  }

  return {
    walk, list, search, readFile, readText,
    async isProjectFile(path: string) {
      try {
        return (await inspect(projectRelative(path))).info.isFile();
      } catch (error) {
        if (inaccessible(error)) return false;
        throw error;
      }
    },
    getMetadata: (requested: string, hash: boolean) => scanFile(projectRelative(requested), undefined, hash),
  };
}
