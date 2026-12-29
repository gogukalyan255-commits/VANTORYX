import { createAssistantAnswer } from "../lib/ai.js";

export const config = { maxDuration: 60 };

const MAX_BODY_BYTES = 32 * 1024;
const configuredRateLimit = Number.parseInt(process.env.MAX_REQUESTS_PER_MINUTE || "20", 10);
const RATE_LIMIT = Number.isFinite(configuredRateLimit) ? Math.max(1, configuredRateLimit) : 20;
const requestBuckets = new Map();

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

function getBody(req) {
  const body = req.body;
  if (body == null) return {};
  if (Buffer.isBuffer(body)) {
    if (body.byteLength > MAX_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
    try {
      return JSON.parse(body.toString("utf8"));
    } catch {
      throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
    }
  }
  if (typeof body === "string") {
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
    try {
      return JSON.parse(body || "{}");
    } catch {
      throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
    }
  }
  if (Buffer.byteLength(JSON.stringify(body), "utf8") > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Request body is too large."), { status: 413 });
  }
  return body;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || "unknown";
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  }

  try {
    const body = getBody(req);
    const answer = await createAssistantAnswer(body.messages);
    return res.status(200).json(answer);
  } catch (error) {
    const status = error.status || 500;
    if (!error.status) console.error("Chat request failed:", error);
    return res.status(status).json({ error: error.status ? error.message : "Internal server error." });
  }
}
