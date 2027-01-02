import http from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { createAssistantAnswer } from "./lib/ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(__dirname, ".env");
if (existsSync(envFile)) loadEnvFile(envFile);

const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const MAX_BODY_BYTES = 32 * 1024;
const configuredRateLimit = Number.parseInt(process.env.MAX_REQUESTS_PER_MINUTE || "20", 10);
const RATE_LIMIT = Number.isFinite(configuredRateLimit) ? Math.max(1, configuredRateLimit) : 20;

const requestBuckets = new Map();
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

function isRateLimited(ip) {
  const now = Date.now();
  const bucket = requestBuckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= 60_000) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  requestBuckets.set(ip, bucket);
  if (requestBuckets.size > 5000) {
    for (const [key, value] of requestBuckets) {
      if (now - value.start > 120_000) requestBuckets.delete(key);
    }
  }
  return bucket.count > RATE_LIMIT;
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

async function handleAi(req, res) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  if (isRateLimited(ip)) return sendJson(res, 429, { error: "Too many requests. Please wait a minute and try again." });

  const body = await readJson(req);
  const answer = await createAssistantAnswer(body.messages);
  return sendJson(res, 200, answer);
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
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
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
    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(res, 200, {
        status: "ok",
        service: "VANTORYX NEXUS",
        aiConfigured: true,
        aiProvider: "AI Horde anonymous free tier"
      });
    }
    if (req.method === "POST" && url.pathname === "/api/chat") {
      return await handleAi(req, res);
    }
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
