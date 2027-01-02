import { usePostgres } from "../lib/postgres.js";
import { changeConversation, listConversations, loadConversationMessages } from "../lib/postgres-workspaces.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!usePostgres()) return res.status(503).json({ error: "Saved chats are unavailable." });
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "Method not allowed." });
  if (req.method === "POST") {
    if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
      return res.status(415).json({ error: "Use a JSON request." });
    }
  }

  try {
    const user = await getAuthenticatedUser(req, res);
    if (req.method === "POST") {
      await changeConversation(user.id, req.body || {});
      return res.status(200).json({ ok: true });
    }
    const params = new URL(req.url, "http://localhost").searchParams;
    const workspaceId = params.get("workspace_id");
    if (params.has("id")) {
      const messages = await loadConversationMessages(user.id, workspaceId, params.get("id"));
      return res.status(200).json({ messages });
    }
    return res.status(200).json({ conversations: await listConversations(user.id, workspaceId) });
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.status ? error.message : "Could not load this chat." });
  }
}
