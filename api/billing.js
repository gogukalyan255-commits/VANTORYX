import { createBillingPortalSession, createCheckoutSession, getPublicPlans } from "../lib/billing.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";
import { usePostgres } from "../lib/postgres.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (usePostgres()) return res.status(503).json({ error: "Subscriptions are unavailable on this deployment." });
  if (req.method === "GET") {
    const config = await getPublicPlans();
    return res.status(200).json(config);
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });

  try {
    const user = await getAuthenticatedUser(req, res);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.action === "checkout") {
      if (body.plan !== "monthly" && body.plan !== "yearly") {
        return res.status(400).json({ error: "Choose a monthly or yearly Pro plan." });
      }
      return res.status(200).json(await createCheckoutSession(user, body.plan, req));
    }
    if (body.action === "portal") {
      return res.status(200).json(await createBillingPortalSession(user.id, req));
    }
    return res.status(400).json({ error: "Choose checkout or subscription management." });
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message || "The billing service is temporarily unavailable." });
  }
}
