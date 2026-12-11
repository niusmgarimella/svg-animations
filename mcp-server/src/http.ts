import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { openProject } from "./project.js";
import { createMcpServer } from "./tools.js";

export const host = "127.0.0.1";
export const port = 3100;
const maxBodyBytes = 64 * 1024;

function sendError(response: ServerResponse, status: number, code: number, message: string) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }));
}

export function createHttpServer(project: Awaited<ReturnType<typeof openProject>>) {
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (request, response) => {
    void handleRequest(request, response).catch(() => {
      if (!response.headersSent) sendError(response, 500, -32603, "Internal server error.");
      else if (!response.writableEnded) response.destroy();
    });
  });

  async function handleRequest(request: IncomingMessage, response: ServerResponse) {
    const address = server.address();
    const authority = typeof address === "object" && address ? `${host}:${address.port}` : "";
    const { host: requestHost, origin } = request.headers;
    if (requestHost !== authority || (origin !== undefined && origin !== `http://${authority}`)) {
      return sendError(response, 403, -32000, "Host or Origin is not allowed.");
    }
    if (request.url !== "/mcp") return sendError(response, 404, -32000, "Endpoint not found.");
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      return sendError(response, 405, -32000, "Use POST for this stateless MCP endpoint.");
    }
    if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return sendError(response, 415, -32000, "Use Content-Type: application/json.");
    }

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxBodyBytes) {
        response.setHeader("Connection", "close");
        return sendError(response, 413, -32000, "Request body exceeds 64 KiB.");
      }
      chunks.push(chunk);
    }

    let message: unknown;
    try {
      message = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size)));
    } catch {
      return sendError(response, 400, -32700, "Invalid JSON request body.");
    }

    const mcp = createMcpServer(project);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.once("close", () => { void mcp.close(); });
    await mcp.connect(transport);
    await transport.handleRequest(request, response, message);
  }

  return server;
}
