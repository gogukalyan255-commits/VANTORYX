import { loadWorkspaceMessages } from "../lib/workspaces.js";
import { getAuthenticatedUser } from "../lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  try {
    const user = await getAuthenticatedUser(req, res);
    const url = new URL(req.url, "http://localhost");
    const workspaceId = url.searchParams.get("workspace_id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
      return res.status(400).json({ error: "Choose a valid workspace." });
    }
    const messages = await loadWorkspaceMessages(user.id, workspaceId);
    return res.status(200).json({ messages });
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message || "Saved messages could not be loaded." });
  }
}

