import { getStripeSettings } from "../lib/billing.js";
import { getSupabaseSettings } from "../lib/supabase.js";
import { usePostgres } from "../lib/postgres.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed." });
  }
  return res.status(200).json({
    status: "ok",
    service: "VANTORYX NEXUS",
    aiConfigured: true,
    aiProvider: "AI Horde anonymous free tier",
    accountsConfigured: usePostgres() || getSupabaseSettings().authEnabled,
    billingConfigured: !usePostgres() && getSupabaseSettings().enabled && getStripeSettings().enabled
  });
}
