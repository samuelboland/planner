import * as Sentry from "@sentry/node";
import { trace } from "@opentelemetry/api";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import cors from "cors";
import express from "express";
import { buildMcpServer } from "./mcp/server";
import { api, apiErrorHandler } from "./rest";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");

export function createApp(): express.Express {
  const app = express();

  // Express auto-instrumentation can't patch under tsx's ESM loader, so the
  // http-level span is named after the matched route here instead.
  app.use((req, res, next) => {
    const span = trace.getActiveSpan();
    if (span) {
      res.on("finish", () => {
        const route = req.route?.path ? req.baseUrl + req.route.path : req.path;
        span.updateName(`${req.method} ${route}`);
        span.setAttribute("http.route", route);
      });
    }
    next();
  });

  // Expose the MCP session header so browser-based clients can read it back.
  app.use(cors({ exposedHeaders: ["Mcp-Session-Id"] }));
  app.use(express.json({ limit: "4mb" }));

  // REST API consumed by the web UI.
  app.use("/api", api);

  // --- MCP Streamable HTTP (stateful sessions) -----------------------------
  // One transport + server per session, keyed by the Mcp-Session-Id header.
  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.post("/mcp", async (req, res) => {
    try {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      let transport = sessionId ? transports.get(sessionId) : undefined;

      if (!transport && isInitializeRequest(req.body)) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            transports.set(sid, transport!);
          },
        });
        transport.onclose = () => {
          if (transport!.sessionId) transports.delete(transport!.sessionId);
        };
        await buildMcpServer().connect(transport);
      }

      if (!transport) {
        res.status(400).json({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: "Bad Request: initialize first, or send a valid Mcp-Session-Id.",
          },
          id: null,
        });
        return;
      }

      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("[mcp] request error:", err);
      Sentry.captureException(err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });

  // GET = open SSE stream for server->client notifications; DELETE = end session.
  const handleSession = async (req: express.Request, res: express.Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    const transport = sessionId ? transports.get(sessionId) : undefined;
    if (!transport) {
      res.status(400).send("Invalid or missing Mcp-Session-Id");
      return;
    }
    await transport.handleRequest(req, res);
  };
  app.get("/mcp", handleSession);
  app.delete("/mcp", handleSession);

  // Serve the built web app in production (run `npm run build` first).
  const webDist = join(repoRoot, "dist");
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/mcp")) {
        return next();
      }
      res.sendFile(join(webDist, "index.html"));
    });
  }

  // Translate repository/validation errors into HTTP status codes. Must be last.
  app.use(apiErrorHandler);
  return app;
}
