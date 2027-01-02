import { getPublicPlans, getStripeSettings } from "../lib/billing.js";
import { getSupabaseSettings } from "../lib/supabase.js";
import { usePostgres } from "../lib/postgres.js";
import { availableMethods } from "../lib/auth-flow.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  const supabase = getSupabaseSettings();
  const canBill = !usePostgres() && supabase.enabled;
  const [billing, methods] = await Promise.all([
    canBill ? getPublicPlans().catch(() => null) : null,
    availableMethods().catch(() => null)
  ]);
  return res.status(200).json({
    accountsEnabled: usePostgres() || supabase.authEnabled,
    conversationsEnabled: usePostgres(),
    storageEnabled: usePostgres() || supabase.enabled,
    ...methods,
    billingEnabled: Boolean(billing?.enabled),
    billingMode: canBill ? getStripeSettings().mode : "disabled",
    plans: billing?.plans || []
  });
}
