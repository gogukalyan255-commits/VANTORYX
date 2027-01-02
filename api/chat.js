import { usePostgres } from "../lib/postgres.js";
import { validateConversation, saveConversationTurn } from "../lib/postgres-workspaces.js";
import { createAssistantAnswer } from "../lib/ai.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";
import { getOwnedWorkspace, saveWorkspaceTurn } from "../lib/workspaces.js";

export const config = { maxDuration: 60 };

const MAX_BODY_BYTES = 96 * 1024;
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

  const controller = new AbortController();
  let streaming = false;
  const send = payload => {
    if (!controller.signal.aborted) res.write(JSON.stringify(payload) + "\n");
  };
  try {
    const body = getBody(req);
    const workspaceId = body.workspaceId || "";
    const conversationId = body.conversationId || "";
    const replaceLast = body.replaceLast === true;
    const threaded = usePostgres() && Object.hasOwn(body,"conversationId");
    const isId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    let user;
    if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });
    if ((conversationId && (!threaded || !workspaceId || !isId(conversationId))) || (replaceLast && !conversationId)) {
      return res.status(400).json({error: "Select a saved conversation."});
    }
    if (workspaceId) {
      if (!isId(workspaceId)) return res.status(400).json({error:"Choose a valid workspace."});
      user = await getAuthenticatedUser(req, res);
      if (conversationId) await validateConversation(user.id, workspaceId, conversationId);
      else await getOwnedWorkspace(user.id, workspaceId);
    }
    streaming = body.stream === true && typeof res.write === "function" && typeof res.end === "function";
    if (streaming) {
      res.setHeader("Content-Type","application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control","no-store, no-transform");
      res.once?.("close", () => controller.abort());
      send({status: "Preparing answer"});
    }
    const answer = await createAssistantAnswer(body.messages, {
      style: ["concise","detailed"].includes(body.style) ? body.style : "balanced",
      research: body.research === true,
      signal: controller.signal,
      onDelta: streaming ? delta => send({delta}) : undefined,
      onStatus: streaming ? status => send({status}) : undefined
    });
    if (controller.signal.aborted) return;
    const result = {...answer, saved: false};
    if (user) {
      const prompt = body.messages.at(-1).content.trim();
      try {
        if (threaded) {
          result.conversation = await saveConversationTurn(user.id, workspaceId, conversationId, prompt, answer.answer, {
            replaceLast, sources: answer.sources
          });
        } else {
          await saveWorkspaceTurn(user.id, workspaceId, prompt, answer.answer);
        }
        result.saved = true;
      } catch (error) {
        console.error("Could not save conversation", error.status || 500);
      }
    }
    if (!streaming) return res.status(200).json(result);
    send(result);
    res.end();
  } catch (error) {
    if (controller.signal.aborted) return;
    const problem = {error: error.status ? error.message : "Please retry your question."};
    if (!streaming) return res.status(error.status || 500).json(problem);
    send(problem);
    res.end();
  }
}
