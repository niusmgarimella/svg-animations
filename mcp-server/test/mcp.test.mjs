import assert from "node:assert/strict";
import { once } from "node:events";
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test("SDK client discovers and calls the five tools against the animation project", async t => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const { client } = await connect(t, root);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    "get_available_assets", "get_folder_structure", "get_project_context",
    "get_project_status", "read_project_file",
  ]);
  assert.ok(tools.every(tool => tool.annotations.readOnlyHint && !tool.annotations.destructiveHint));

  const [context, structure, first, assets, status] = await Promise.all([
    call(client, "get_project_context"),
    call(client, "get_folder_structure", { path: "stories", depth: 1 }),
    call(client, "read_project_file", { path: "stories/free-left.json", limit: 25 }),
    call(client, "get_available_assets"),
    call(client, "get_project_status"),
  ]);
  assert.match(context.readme, /animation engine/i);
  assert.match(context.instructions, /Templates/);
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
  assert.ok(status.stories.some(story => story.path === "stories/free-left.json"));
  assert.ok(status.exports.some(output => output.path === "exports/free-left.html"));
});

test("file access excludes traversal, secrets, unshared trees, links and binary content", async t => {
  const fixture = await mkdtemp(join(tmpdir(), "animation-mcp-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const root = join(fixture, "project");

  for (const path of ["assets", "stories/.git", "stories/node_modules", "mcp-server"]) {
    await mkdir(join(root, path), { recursive: true });
  }
  for (const path of [
    "README.md", "stories/.env", "stories/.env.local", "stories/credentials.json",
    "stories/service-account.json", "stories/id_rsa", "stories/.git/config.txt",
    "stories/node_modules/private.json", "mcp-server/private.txt", "assets/image.png",
  ]) {
    await writeFile(join(root, path), "test data");
  }
  await writeFile(join(root, "stories/binary.txt"), Buffer.from([0, 255]));
  await writeFile(join(root, "stories/big.txt"), Buffer.alloc(512 * 1024 + 1, 65));
  await writeFile(join(fixture, "outside.txt"), "private outside content");
  await symlink(join(fixture, "outside.txt"), join(root, "stories/symlink.txt"));
  await symlink(fixture, join(root, "stories/shortcut"));
  await symlink(join(root, "README.md"), join(root, "stories/inside-link.md"));
  await link(join(fixture, "outside.txt"), join(root, "stories/hardlink.txt"));
  const { client } = await connect(t, root);

  for (const path of [
    "../outside.txt", "stories/../../outside.txt", "stories/%2e%2e/README.md",
    "stories\\..\\outside.txt", join(fixture, "outside.txt"),
    "stories/.env", "stories/.env.local", "stories/credentials.json", "stories/id_rsa",
    "stories/.git/config.txt", "stories/node_modules/private.json", "stories/service-account.json",
    "stories/symlink.txt", "stories/shortcut/outside.txt", "stories/inside-link.md",
    "stories/hardlink.txt", "stories/binary.txt", "stories/big.txt", "assets/image.png",
    "mcp-server/private.txt", "stories/missing.txt",
  ]) {
    const response = await client.callTool({ name: "read_project_file", arguments: { path } });
    assert.equal(response.isError, true, path);
    assert.doesNotMatch(JSON.stringify(response), /private outside content|\bENOENT\b/);
  }

  const { entries } = await call(client, "get_folder_structure", { depth: 6 });
  assert.deepEqual(entries.map(entry => entry.path).sort(), [
    "README.md", "assets", "assets/image.png", "stories", "stories/big.txt", "stories/binary.txt",
  ]);
  assert.equal((await client.callTool({
    name: "get_folder_structure", arguments: { path: "stories/shortcut" },
  })).isError, true);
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
