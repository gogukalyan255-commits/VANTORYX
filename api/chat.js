import { createAssistantAnswer } from "../lib/ai.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";
import { getOwnedWorkspace, saveWorkspaceTurn } from "../lib/workspaces.js";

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
    let workspaceUser = null;
    const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : "";
    if (workspaceId) {
      if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
        return res.status(400).json({ error: "Choose a valid workspace." });
      }
      workspaceUser = await getAuthenticatedUser(req, res);
      await getOwnedWorkspace(workspaceUser.id, workspaceId);
    }
    const answer = await createAssistantAnswer(body.messages);
    if (workspaceUser) {
      const lastUserMessage = Array.isArray(body.messages)
        ? [...body.messages].reverse().find((message) => message?.role === "user" && typeof message.content === "string")
        : null;
      if (!lastUserMessage) return res.status(400).json({ error: "A user message is required." });
      try {
        await saveWorkspaceTurn(workspaceUser.id, workspaceId, lastUserMessage.content.trim(), answer.answer);
        return res.status(200).json({ ...answer, saved: true });
      } catch (saveError) {
        console.error("Workspace reply could not be saved:", saveError.message);
        return res.status(200).json({ ...answer, saved: false });
      }
    }
    return res.status(200).json({ ...answer, saved: false });
  } catch (error) {
    const status = error.status || 500;
    if (!error.status) console.error("Chat request failed:", error);
    return res.status(status).json({ error: error.status ? error.message : "Internal server error." });
  }
}
