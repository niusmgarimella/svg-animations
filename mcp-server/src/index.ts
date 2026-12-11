import { fileURLToPath } from "node:url";
import { createHttpServer, host, port } from "./http.js";
import { openProject } from "./project.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const server = createHttpServer(await openProject(root));

server.on("error", (error) => {
  console.error(`Could not start the local MCP server: ${error.message}`);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`SVG Animation Project MCP listening at http://${host}:${port}/mcp`);
});
