import { accountProfile, profileUpdate } from "../lib/profile.js";
import { getAuthenticatedUser, isSameOrigin } from "../lib/supabase.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "Method not allowed." });
  if (!isSameOrigin(req) || ["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])) {
    return res.status(403).json({ error: "Open VANTORYX to access your profile." });
  }
  if (req.method === "POST" && !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
    return res.status(415).json({ error: "Use a JSON request." });
  }
  try {
    const user = await getAuthenticatedUser(req, res);
    const name = req.method === "POST" ? profileUpdate(req.body) : undefined;
    const profile = await accountProfile(user, name);
    return res.status(200).json({ profile });
  } catch (error) {
    if ([400, 401, 403].includes(error.status)) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: "Your profile is temporarily unavailable. Try again shortly." });
  }
}
