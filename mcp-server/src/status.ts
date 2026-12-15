import type { Entry, openProject } from "./project.js";

type Project = Awaited<ReturnType<typeof openProject>>;
const registry = "engine/motions/motion-registry.js";
const inventoryLimit = 40;
const recentLimit = 10;

async function motionProviders(project: Project) {
  if (!await project.isProjectFile(registry)) return [];
  const source = await project.readText(registry);
  // Read the checked-in registration declarations without executing project code.
  const table = /for\s*\(const\s*\[name,\s*Engine,\s*version,\s*config\]\s+of\s+\[([\s\S]*?)\]\s*\)/.exec(source)?.[1] ?? "";
  const providers = new Set([
    ...Array.from(table.matchAll(/\[['"]([a-z][a-z0-9-]*)['"],/g), match => match[1]),
    ...Array.from(source.matchAll(/\bindependentMotionRegistry\.register\(['"]([a-z][a-z0-9-]*)['"]/g), match => match[1]),
  ]);
  return [...providers].sort();
}

export async function projectStatus(project: Project) {
  const inventories = {
    engines: { files: [] as Entry[], count: 0, matches: (path: string) => /^engine\/.*\.[cm]?[jt]s$/i.test(path) },
    tests: { files: [] as Entry[], count: 0, matches: (path: string) => /(?:^|\/)(?:__tests__|tests?)\/.*\.[cm]?[jt]s$|(?:^|\/)test(?:-[^/]*)?\.[cm]?[jt]s$|\.(?:test|spec)\.[cm]?[jt]s$/i.test(path) },
    reports: { files: [] as Entry[], count: 0, matches: (path: string) => /^reports\/.*\.(?:md|txt|json|html|log)$/i.test(path) },
    stories: { files: [] as Entry[], count: 0, matches: (path: string) => /^stories\/.*\.json$/i.test(path) },
    exports: { files: [] as Entry[], count: 0, matches: (path: string) => /^exports\/.*\.html$/i.test(path) },
    upgradePrompts: { files: [] as Entry[], count: 0, matches: (path: string) => /^Upgrade\/.*\.(?:md|txt)$/i.test(path) },
  };
  const recentFiles: Entry[] = [];
  let accessibleFileCount = 0;
  for await (const entry of project.walk(".")) {
    if (entry.type !== "file") continue;
    accessibleFileCount++;
    for (const inventory of Object.values(inventories)) {
      if (!inventory.matches(entry.path)) continue;
      inventory.count++;
      if (inventory.files.length < inventoryLimit) inventory.files.push(entry);
    }
    recentFiles.push(entry);
    recentFiles.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt) || a.path.localeCompare(b.path));
    if (recentFiles.length > recentLimit) recentFiles.pop();
  }
  const { engines, tests, reports, stories, exports, upgradePrompts } = inventories;
  return {
    accessibleFileCount,
    engineCount: engines.count, engines: engines.files,
    motionProviders: await motionProviders(project),
    testCount: tests.count, tests: tests.files,
    reportCount: reports.count, reports: reports.files,
    storyCount: stories.count, stories: stories.files,
    exportCount: exports.count, exports: exports.files,
    upgradePromptCount: upgradePrompts.count, upgradePrompts: upgradePrompts.files,
    recentFiles,
    truncated: Object.values(inventories).some(({ files, count }) => files.length < count),
  };
}
