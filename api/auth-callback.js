import { clearFlow, completeFlow } from "../lib/auth-flow.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
  let outcome = "error";
  try {
    outcome = await completeFlow(req, res);
  } catch {
    // Codes, identity tokens and provider error details must stay out of logs and redirects.
  }
  clearFlow(req, res);
  res.setHeader("Location", "/?auth=" + outcome);
  return res.status(303).send("");
}
