import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHttpServer, host } from "../dist/http.js";
import { openProject } from "../dist/project.js";

async function connect(t, root) {
  const server = createHttpServer(await openProject(root));
  const listening = once(server, "listening");
  server.listen(0, host);
  await listening;
  t.after(() => new Promise((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve())
  ));

  const url = new URL(`http://${host}:${server.address().port}/mcp`);
  const client = new Client({ name: "animation-mcp-tests", version: "1" });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(url));
  return { url, client };
}

async function call(client, name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  assert.equal(response.isError, undefined, JSON.stringify(response.content));
  return response.structuredContent;
}

test("SDK client discovers seven read-only tools and preserves the five existing calls against the animation project", async t => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const { client } = await connect(t, root);
  const { tools } = await client.listTools();
  const schemas = new Map(tools.map(tool => [tool.name, tool.inputSchema]));
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    "get_available_assets", "get_file_metadata", "get_folder_structure", "get_project_context",
    "get_project_status", "read_project_file", "search_project_files",
  ]);
  assert.ok(tools.every(tool => tool.annotations.readOnlyHint && !tool.annotations.destructiveHint));
  assert.deepEqual(schemas.get("get_file_metadata").required, ["path"]);
  assert.deepEqual(Object.keys(schemas.get("search_project_files").properties).sort(), [
    "caseSensitive", "content", "contextLines", "extension", "filename", "limit", "offset", "path",
  ]);

  const [context, structure, first, assets, status] = await Promise.all([
    call(client, "get_project_context"),
    call(client, "get_folder_structure", { path: "stories", depth: 1 }),
    call(client, "read_project_file", { path: "stories/free-left.json", limit: 25 }),
    call(client, "get_available_assets"),
    call(client, "get_project_status"),
  ]);
  assert.equal(context.readme, await readFile(join(root, "README.md"), "utf8"));
  assert.equal(context.instructions, await readFile(join(root, "AGENTS.md"), "utf8"));
  assert.ok(JSON.stringify(context).length < 10000);
  assert.equal(context.engines.motion, "Paths, poses, and independent locomotion");
  assert.equal(context.documentation.schema, "docs/STORY-SCHEMA.md");
  assert.equal(context.commands.generate, "node generate.mjs stories/NEW.json");
  for (const target of Object.values(context.documentation)) {
    await readFile(join(root, target.split("#")[0]));
  }
  assert.ok(structure.entries.some(entry => entry.path === "stories/free-left.json"));
  assert.equal(first.nextOffset, 25);
  const second = await call(client, "read_project_file", { path: first.path, offset: first.nextOffset });
  assert.equal(JSON.parse(first.content + second.content).template, "free-left");
  assert.equal(second.nextOffset, null);
  assert.ok(assets.assets.some(asset => asset.id === "car-blue" && asset.type === "vehicle"));
  assert.ok(assets.assets.some(asset => asset.id === "house" && asset.type === "svg"));
  assert.ok(assets.assets.some(asset => asset.id === "blue-car" && asset.type === "png"));
  const filtered = await call(client, "get_available_assets", { type: "vehicle", category: "car" });
  assert.ok(filtered.count > 0);
  assert.ok(filtered.assets.every(asset => asset.category === "car" && asset.type === "vehicle"));
  const targeted = await call(client, "get_available_assets", { type: "vehicle", id: "car-blue" });
  assert.deepEqual(targeted.assets, assets.assets.filter(asset => asset.id === "car-blue"));
  const svg = await call(client, "get_available_assets", { id: "house" });
  assert.deepEqual(svg.assets, assets.assets.filter(asset => asset.id === "house"));
  assert.equal((await call(client, "get_available_assets", { id: "unknown" })).count, 0);
  assert.ok(status.stories.some(story => story.path === "stories/free-left.json"));
  assert.ok(status.exports.some(output => output.path === "exports/free-left.html"));
  assert.ok(status.engines.some(engine => engine.path === "engine/core/motion-engine.js"));
  assert.deepEqual(status.motionProviders, ["jump", "run", "sprint", "walk"]);
  assert.ok(status.tests.some(entry => entry.path === "tests/walking-engine.test.mjs"));
  assert.ok(status.reports.some(entry => entry.path === "reports/FINAL-REGRESSION-REPORT.md"));
  assert.ok(status.upgradePrompts.some(entry => entry.path === "Upgrade/MCP-Full-Project-Access.txt"));
  assert.ok(status.recentFiles.length > 0 && status.recentFiles.length <= 10);
  assert.ok(status.recentFiles.every(entry => !("content" in entry)));
  assert.ok(status.accessibleFileCount >= status.storyCount + status.exportCount);

});

test("all access paths enforce traversal, credential, cache and link exclusions", async t => {
  const fixture = await mkdtemp(join(tmpdir(), "animation-mcp-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const root = join(fixture, "project");

  for (const path of ["assets", "stories/.git", "stories/node_modules", "stories/cache", "mcp-server"]) {
    await mkdir(join(root, path), { recursive: true });
  }
  for (const path of [
    "README.md", "stories/.env", "stories/.env.local", "stories/credentials.json",
    "stories/service-account.json", "stories/id_rsa", "stories/.git/config.txt",
    "stories/node_modules/private.json", "stories/cache/build.txt", "stories/Thumbs.db", "stories/build.tmp",
    "stories/tunnel-profile.json", "stories/auth-token.log", "stories/private.pfx", "stories/identity.ppk",
    "stories/rollout-example.jsonl", "stories/codex-exec-output.jsonl",
  ]) {
    await writeFile(join(root, path), "test data");
  }
  const binary = Buffer.from([0, 255, 137, 80, 78, 71]);
  await writeFile(join(root, "stories/binary.txt"), binary);
  await writeFile(join(root, "assets/image.png"), binary);
  const credential = "example-" + "credential-material-0001";
  await writeFile(join(root, "stories/build.log"), "visible marker\nAuthorization: " + "Bearer " + credential);
  await writeFile(join(root, "stories/certificate.txt"),
    "visible marker\n-----BEGIN " + "PRIVATE KEY-----\n" + credential);
  await writeFile(join(root, "stories/settings.yaml"),
    "visible marker\n" + " ".repeat(65515) + "control_plane_" + "api_key: " + credential);
  await writeFile(join(root, "README-with-value.md"), "api_" + "key=" + credential);
  await writeFile(join(root, "stories/big.txt"), Buffer.alloc(512 * 1024 + 1, 65));
  await writeFile(join(fixture, "outside.txt"), "private outside content");
  await symlink(join(fixture, "outside.txt"), join(root, "stories/symlink.txt"));
  await symlink(fixture, join(root, "stories/shortcut"));
  await symlink(join(root, "README.md"), join(root, "stories/inside-link.md"));
  await link(join(fixture, "outside.txt"), join(root, "stories/hardlink.txt"));
  await writeFile(join(fixture, "outside-project.txt"), "private outside content");
  await mkdir(join(fixture, "project-neighbor"));
  await writeFile(join(fixture, "project-neighbor", "note.txt"), "private outside content");
  const { client } = await connect(t, root);

  for (const path of [
    "../outside.txt", "stories/../../outside.txt", "stories/%2e%2e/README.md",
    "stories\\..\\outside.txt", join(fixture, "outside.txt"), join(fixture, "project-neighbor", "note.txt"),
    "stories/.env", "stories/.env.local", "stories/credentials.json", "stories/id_rsa",
    "stories/.git/config.txt", "stories/node_modules/private.json", "stories/service-account.json",
    "stories/symlink.txt", "stories/shortcut/outside.txt", "stories/inside-link.md",
    "stories/hardlink.txt", "stories/missing.txt", "stories/cache/build.txt", "stories/Thumbs.db",
    "stories/build.tmp", "stories/tunnel-profile.json", "stories/auth-token.log", "stories/private.pfx",
    "stories/identity.ppk", "stories/rollout-example.jsonl", "stories/codex-exec-output.jsonl", "stories/build.log", "stories/certificate.txt", "stories/settings.yaml",
    "README-with-value.md", "stories//big.txt", "stories/./big.txt", "stories/../README.md",
  ]) {
    for (const name of ["read_project_file", "get_file_metadata"]) {
      const response = await client.callTool({ name, arguments: { path } });
      assert.equal(response.isError, true, `${name}: ${path}`);
      assert.doesNotMatch(JSON.stringify(response), /private outside content|credential-material-0001|\bENOENT\b/);
    }
  }

  const { entries } = await call(client, "get_folder_structure", { depth: 6 });
  assert.deepEqual(entries.map(entry => entry.path).sort(), [
    "README-with-value.md", "README.md", "assets", "assets/image.png", "mcp-server", "stories",
    "stories/big.txt", "stories/binary.txt", "stories/build.log", "stories/certificate.txt", "stories/settings.yaml",
  ]);
  assert.equal((await client.callTool({
    name: "get_folder_structure", arguments: { path: "stories/shortcut" },
  })).isError, true);
  for (const path of ["stories/shortcut", "..", join(fixture, "outside-project.txt"), "stories/.git", "stories/cache"]) {
    assert.equal((await client.callTool({ name: "search_project_files", arguments: { path } })).isError, true);
  }
  const search = await call(client, "search_project_files", { content: "visible marker" });
  assert.deepEqual(search.entries, []);
  const names = await call(client, "search_project_files", { path: "stories" });
  assert.deepEqual(names.entries.map(entry => entry.path), ["stories/big.txt"]);
  const binaryRead = await call(client, "read_project_file", { path: "assets/image.png" });
  assert.equal(binaryRead.supportsTextReading, false);
  assert.equal(binaryRead.bytes, binary.length);
  assert.equal(binaryRead.content, undefined);
  const binaryMetadata = await call(client, "get_file_metadata", { path: "stories/binary.txt", sha256: true });
  assert.equal(binaryMetadata.supportsTextReading, false);
  assert.equal(binaryMetadata.sha256, createHash("sha256").update(binary).digest("hex"));
  const big = await call(client, "read_project_file", { path: "stories/big.txt", offset: 512 * 1024, limit: 1 });
  assert.equal(big.content, "A");
  assert.equal(big.nextOffset, null);
  const boundary = await call(client, "read_project_file", { path: "stories/big.txt", offset: 65534, limit: 2 });
  assert.equal(boundary.nextOffset, 65536);
  const status = await call(client, "get_project_status");
  assert.doesNotMatch(JSON.stringify(status), /credential-material-0001|private outside content/);
  await writeFile(join(root, "AGENTS.md"), "Project overview");
  await writeFile(join(root, "README.md"), "api_" + "key=" + credential);
  const context = await client.callTool({ name: "get_project_context", arguments: {} });
  assert.equal(context.isError, true);
  assert.doesNotMatch(JSON.stringify(context), /credential-material-0001/);

});

test("lists and reads all requested project areas and discovers new directories on demand", async t => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const { client } = await connect(t, root);
  const samples = [
    "engine/core/motion-engine.js", "scripts/generate-project-showcase.mjs", "stories/free-left.json",
    "exports/Faster-Is-Slower-Paradox.html", "assets/manifest.json", "tests/walking-engine.test.mjs",
    "previews/walking-engine-preview.html", "reports/FINAL-REGRESSION-REPORT.md",
    "Upgrade/MCP-Full-Project-Access.txt", "Ideas/Reduce-Pollution.txt", "README.md",
  ];
  for (const path of samples) {
    const slash = path.lastIndexOf("/");
    const listed = await call(client, "get_folder_structure", {
      path: slash < 0 ? "." : path.slice(0, slash), depth: 1, filename: basename(path),
    });
    assert.ok(listed.entries.some(entry => entry.path === path && entry.bytes > 0 && Date.parse(entry.modifiedAt)), path);
    const read = await call(client, "read_project_file", { path, limit: 64 });
    assert.equal(read.content.length, 64, path);
    assert.equal(read.nextOffset, 64, path);
  }

  const directory = await mkdtemp(join(root, "mcp-verification-"));
  t.after(() => rm(directory, { recursive: true }));
  const path = basename(directory);
  const text = "🛣️\nBefore\nFind Marker\nAfter\nfind marker\nFinal\n";
  const deep = join(directory, "nested");
  await mkdir(deep);
  const formats = ["source.ts", "config.yaml", "setup.sh", "test.log", "Makefile", "empty"];
  for (const name of formats) await writeFile(join(deep, name), name === "empty" ? "" : text);
  const largeLine = " ".repeat(65533) + "Find Marker" + " ".repeat(70000) + "\n";
  await writeFile(join(deep, "long.txt"), largeLine);

  const level = await call(client, "get_folder_structure", { path, depth: 1 });
  assert.deepEqual(level.entries.map(entry => entry.path), [`${path}/nested`]);
  assert.equal(level.entries[0].type, "directory");
  assert.equal(typeof level.entries[0].bytes, "number");
  assert.ok(Date.parse(level.entries[0].modifiedAt));
  const byType = await call(client, "get_folder_structure", { path, depth: 2, extension: ".TS", filename: "SOURCE" });
  assert.deepEqual(byType.entries.map(entry => entry.path), [`${path}/nested/source.ts`]);
  let offset = 0;
  const paths = [];
  do {
    const page = await call(client, "get_folder_structure", { path, depth: 2, limit: 2, offset });
    paths.push(...page.entries.map(entry => entry.path));
    assert.equal(page.truncated, page.nextOffset !== null);
    offset = page.nextOffset;
  } while (offset !== null);
  assert.equal(paths.length, formats.length + 2);
  assert.equal(new Set(paths).size, paths.length);

  for (const name of formats) {
    const read = await call(client, "read_project_file", { path: join(deep, name) });
    assert.equal(read.path, `${path}/nested/${name}`);
    assert.equal(read.content, name === "empty" ? "" : text);
  }
  const source = `${path}/nested/source.ts`;
  const first = await call(client, "read_project_file", { path: source, limit: 1 });
  assert.equal(first.content, "🛣");
  assert.equal((await call(client, "read_project_file", { path: source, offset: 1, limit: 1 })).content, "️");
  assert.equal((await call(client, "read_project_file", { path: source, offset: 1000 })).content, "");
  const metadata = await call(client, "get_file_metadata", { path: source, sha256: true });
  assert.equal(metadata.path, source);
  assert.equal(metadata.type, "file");
  assert.equal(metadata.extension, ".ts");
  assert.equal(metadata.bytes, Buffer.byteLength(text));
  assert.equal(metadata.supportsTextReading, true);
  assert.ok(Date.parse(metadata.modifiedAt));
  assert.equal(metadata.sha256, createHash("sha256").update(text).digest("hex"));

  const target = { path, extension: "ts", filename: "source", content: "Find Marker" };
  const hit = await call(client, "search_project_files", { ...target, limit: 1 });
  const [match] = hit.entries;
  assert.equal(hit.nextOffset, 1);
  assert.equal(match.lineNumber, 3);
  assert.equal(match.text, "Find Marker");
  assert.deepEqual(match.before, [{ lineNumber: 2, text: "Before" }]);
  assert.deepEqual(match.after, [{ lineNumber: 4, text: "After" }]);
  const next = await call(client, "search_project_files", { ...target, offset: hit.nextOffset });
  assert.deepEqual(next.entries.map(entry => entry.lineNumber), [5]);
  assert.equal(next.nextOffset, null);
  const exact = await call(client, "search_project_files", { ...target, caseSensitive: true, contextLines: 0 });
  assert.deepEqual(exact.entries.map(entry => [entry.lineNumber, entry.before, entry.after]), [[3, [], []]]);
  const allHits = await call(client, "search_project_files", { path, content: "Find Marker", contextLines: 2 });
  assert.equal(allHits.entries.length, 11);
  const last = await call(client, "search_project_files", { path, content: "Find Marker", offset: 9, limit: 1 });
  assert.deepEqual(last.entries, allHits.entries.slice(9, 10).map(entry => ({
    ...entry, before: entry.before.slice(-1), after: entry.after.slice(0, 1),
  })));
  const crossing = await call(client, "search_project_files", { path, extension: "txt", content: "Find Marker" });
  assert.equal(crossing.entries[0].lineNumber, 1);
  assert.match(crossing.entries[0].text, /Find Marker/);
  assert.ok(crossing.entries[0].text.length < 250);
});


test("HTTP only serves /mcp and rejects untrusted hosts, origins and oversized bodies", async t => {
  const { url } = await connect(t, fileURLToPath(new URL("../../", import.meta.url)));

  assert.equal((await fetch(url, { headers: { Origin: "https://invalid.example" } })).status, 403);
  assert.equal((await fetch(url, { headers: { Origin: "null" } })).status, 403);
  const rebinding = await new Promise((resolve, reject) => {
    const req = request(url, { headers: { Host: "invalid.example" } }, res => {
      resolve(res.statusCode);
      res.resume();
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(rebinding, 403);
  assert.equal((await fetch(new URL("/other", url))).status, 404);
  const get = await fetch(url);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("allow"), "POST");

  async function post(body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  }

  assert.equal((await post("{")).status, 400);
  assert.equal((await post(" ".repeat(65537))).status, 413);
});

test("sanitized analytics artifacts are listable, readable, searchable and inspectable", async t => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const { client } = await connect(t, root);
  const { entries } = await call(client, "get_folder_structure", { path: "analytics", depth: 1 });
  assert.ok(entries.some(entry => entry.path === "analytics/token-usage.json"));
  assert.ok(entries.some(entry => entry.path === "analytics/README.md"));
  const metadata = await call(client, "get_file_metadata", { path: "analytics/token-usage.json" });
  assert.equal(metadata.supportsTextReading, true);
  const read = await call(client, "read_project_file", { path: "analytics/token-usage.json", limit: 2000 });
  assert.match(read.content, /"schemaVersion": 1/);
  const search = await call(client, "search_project_files", {
    path: "analytics", filename: "token-usage.json", content: "historicalStories",
  });
  assert.ok(search.entries.some(entry => entry.path === "analytics/token-usage.json" && entry.lineNumber > 0));
  const report = await call(client, "read_project_file", { path: "reports/TOKEN-ANALYTICS-IMPLEMENTATION-REPORT.md", limit: 120 });
  assert.match(report.content, /Token Analytics Implementation Report/i);
});
