import { getPublicPlans, getStripeSettings } from "../lib/billing.js";
import { getSupabaseSettings } from "../lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  const [billing, supabase] = await Promise.all([getPublicPlans(), Promise.resolve(getSupabaseSettings())]);
  return res.status(200).json({
    accountsEnabled: supabase.enabled,
    billingEnabled: billing.enabled,
    billingMode: getStripeSettings().mode,
    plans: billing.plans
  });
}
