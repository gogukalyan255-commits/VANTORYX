import http from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(__dirname, ".env");
if (existsSync(envFile)) loadEnvFile(envFile);

const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const API_BASE = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const MAX_BODY_BYTES = 32 * 1024;
const RATE_LIMIT = Math.max(1, Number.parseInt(process.env.MAX_REQUESTS_PER_MINUTE || "20", 10));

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

function cleanMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
    throw Object.assign(new Error("Send between 1 and 20 messages."), { status: 400 });
  }
  const allowedRoles = new Set(["user", "assistant"]);
  return messages.map((message) => {
    if (!message || !allowedRoles.has(message.role) || typeof message.content !== "string") {
      throw Object.assign(new Error("Each message needs a valid role and text content."), { status: 400 });
    }
    const content = message.content.trim();
    if (!content || content.length > 6000) {
      throw Object.assign(new Error("Each message must contain 1–6000 characters."), { status: 400 });
    }
    return { role: message.role, content };
  });
}

async function handleAi(req, res) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  if (isRateLimited(ip)) return sendJson(res, 429, { error: "Too many requests. Please wait a minute and try again." });

  const body = await readJson(req);
  const messages = cleanMessages(body.messages);

  if (!process.env.OPENAI_API_KEY) {
    return sendJson(res, 503, { error: "AI is not configured yet. Add OPENAI_API_KEY to your server environment." });
  }
  const systemPrompt = [
    "You are VANTORYX NEXUS, a practical AI work assistant.",
    "Help with business planning, writing, research synthesis, brainstorming, and productivity.",
    "Be accurate, clearly distinguish facts from assumptions, and never invent sources or claim actions you did not perform.",
    "For current facts, tell the user when live verification is needed."
  ].join(" ");

  let upstream;
  try {
    upstream = await fetch(`${API_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        temperature: 0.6,
        max_tokens: 1200
      }),
      signal: AbortSignal.timeout(45_000)
    });
  } catch (error) {
    console.error("AI provider request failed:", error.message);
    return sendJson(res, 502, { error: "Could not reach the AI provider. Please try again." });
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    console.error("AI provider returned:", upstream.status, data?.error?.message || "Unknown error");
    const status = upstream.status === 429 ? 429 : 502;
    return sendJson(res, status, {
      error: upstream.status === 401
        ? "The server AI key was rejected. Check the configured API key."
        : "The AI provider could not complete the request. Please try again shortly."
    });
  }

  const answer = data?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    return sendJson(res, 502, { error: "The AI provider returned an empty response." });
  }
  return sendJson(res, 200, { answer: answer.trim(), model: data.model || MODEL });
}

async function serveStatic(urlPath, res) {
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
    res.end(content);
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
        aiConfigured: Boolean(process.env.OPENAI_API_KEY)
      });
    }
    if (req.method === "POST" && url.pathname === "/api/chat") {
      return await handleAi(req, res);
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Method not allowed." });
    }
    return await serveStatic(url.pathname, res);
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("Request error:", error);
    return sendJson(res, error.status || 500, { error: error.status ? error.message : "Internal server error." });
  }
});

server.listen(PORT, () => {
  console.log(`VANTORYX NEXUS running at http://localhost:${PORT}`);
});

export { server };
