import { createWorkspace, getSubscription, listWorkspaces } from "../lib/workspaces.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    if (req.method !== "GET" && req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed." });
    }
    if (req.method === "POST" && !isSameOrigin(req)) {
      return res.status(403).json({ error: "This request must come from VANTORYX." });
    }
    const user = await getAuthenticatedUser(req, res);
    if (req.method === "GET") {
      const [workspaces, entitlement] = await Promise.all([
        listWorkspaces(user.id),
        getSubscription(user.id)
      ]);
      return res.status(200).json({
        workspaces,
        isPro: entitlement.isPro,
        subscription: entitlement.subscription ? {
          status: entitlement.subscription.status,
          plan: entitlement.subscription.plan_key,
          currentPeriodEnd: entitlement.subscription.current_period_end,
          cancelAtPeriodEnd: entitlement.subscription.cancel_at_period_end
        } : null
      });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const workspace = await createWorkspace(user.id, body.name);
    return res.status(201).json({ workspace });
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message || "Workspace request could not be completed." });
  }
}

