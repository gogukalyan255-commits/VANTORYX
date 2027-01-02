import http from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import accountHandler from "./api/auth.js";
import callbackHandler from "./api/auth-callback.js";
import billingHandler from "./api/billing.js";
import chatHandler from "./api/chat.js";
import configHandler from "./api/config.js";
import conversationsHandler from "./api/conversations.js";
import healthHandler from "./api/health.js";
import profileHandler from "./api/profile.js";
import stripeWebhookHandler from "./api/stripe-webhook.js";
import workspaceMessagesHandler from "./api/workspace-messages.js";
import workspacesHandler from "./api/workspaces.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(__dirname, ".env");
if (existsSync(envFile)) loadEnvFile(envFile);

const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const MAX_BODY_BYTES = 96 * 1024;
const apiHandlers = new Map([
  ["GET /api/health", healthHandler],
  ["GET /api/config", configHandler],
  ["GET /api/auth", accountHandler],
  ["POST /api/auth", accountHandler],
  ["GET /api/auth-callback", callbackHandler],
  ["GET /api/profile", profileHandler],
  ["POST /api/profile", profileHandler],
  ["GET /api/workspaces", workspacesHandler],
  ["GET /api/conversations", conversationsHandler],
  ["POST /api/conversations", conversationsHandler],
  ["POST /api/workspaces", workspacesHandler],
  ["GET /api/workspace-messages", workspaceMessagesHandler],
  ["GET /api/billing", billingHandler],
  ["POST /api/billing", billingHandler],
  ["POST /api/chat", chatHandler],
  ["POST /api/stripe-webhook", stripeWebhookHandler]
]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(raw || "{}");
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

function apiResponse(res) {
  return {
    setHeader: (name, value) => res.setHeader(name, value),
    getHeader: name => res.getHeader(name),
    write: chunk => res.write(chunk),
    end: () => res.end(),
    once: (event, fn) => res.once(event, fn),
    status(code) {
      res.statusCode = code;
      return this;
    },
    json(payload) {
      if (!res.headersSent) res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(payload));
      return this;
    },
    send(payload) {
      if (!res.headersSent) res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(payload);
      return this;
    }
  };
}

async function dispatchApi(req, res, url) {
  const handler = apiHandlers.get(`${req.method} ${url.pathname}`);
  if (!handler) return sendJson(res, 404, { error: "API route not found." });
  if (req.method === "POST" && url.pathname !== "/api/stripe-webhook") {
    req.body = await readJson(req);
  }
  return handler(req, apiResponse(res));
}

async function serveStatic(urlPath, res, method) {
  let requested;
  try {
    requested = decodeURIComponent(urlPath);
  } catch {
    return sendJson(res, 400, { error: "Invalid URL path." });
  }

  const relativePath = requested === "/" ? "index.html" : requested.replace(/^[/\\]+/, "");
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  const fromPublic = path.relative(PUBLIC_DIR, filePath);
  if (fromPublic === ".." || fromPublic.startsWith(`..${path.sep}`) || path.isAbsolute(fromPublic)) {
    return sendJson(res, 403, { error: "Forbidden." });
  }
  try {
    const content = await readFile(filePath);
    const type = mimeTypes[path.extname(filePath)] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
      "Content-Security-Policy": "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; base-uri 'self'; frame-ancestors 'none'"
    });
    res.end(method === "HEAD" ? undefined : content);
  } catch {
    sendJson(res, 404, { error: "Not found." });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await dispatchApi(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Method not allowed." });
    }
    return await serveStatic(url.pathname, res, req.method);
  } catch (error) {
    if (!error.status) console.error("Request error:", error);
    return sendJson(res, error.status || 500, { error: error.status ? error.message : "Internal server error." });
  }
});

server.listen(PORT, () => {
  console.log(`VANTORYX NEXUS running at http://localhost:${PORT}`);
});

export { server };
