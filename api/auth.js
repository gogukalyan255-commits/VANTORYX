import {
  authErrorMessage,
  clearSessionCookies,
  getAuthenticatedUser,
  getCookieTokens,
  getSupabaseSettings,
  isSameOrigin,
  setSessionCookies,
  signInWithEmail,
  signOut,
  signUpWithEmail
} from "../lib/supabase.js";
import { beginSocial, clearFlow, createFlow } from "../lib/auth-flow.js";
import { usePostgres } from "../lib/postgres.js";
import { changePassword, ensureAccounts, issueSession, passwordAccount, revokeSession } from "../lib/password-auth.js";
import { ensureWorkspaceSchema } from "../lib/postgres-workspaces.js";

function publicUser(user) {
  return user ? { id: user.id, email: user.email } : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "GET") {
    try {
      const accountsEnabled = usePostgres() || getSupabaseSettings().authEnabled;
      if (usePostgres() && new URL(req.url, "http://localhost").searchParams.has("check")) {
        await ensureAccounts();
        await ensureWorkspaceSchema();
      }
      const user = accountsEnabled ? await getAuthenticatedUser(req, res, { required: false }) : null;
      return res.status(200).json({ accountsEnabled, user: publicUser(user) });
    } catch (error) {
      const status = error.status || 503;
      return res.status(status).json({ error: error.status ? error.message : "The account service is unavailable." });
    }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });

  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
    return res.status(415).json({ error: "Use a JSON request." });
  }
  try {
    return await post(req, res);
  } catch (error) {
    return res.status(error.status || 503).json({
      error: error.status ? error.message : "The account service is temporarily unavailable."
    });
  }
}

async function post(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = body.action;
  if (action === "change-password") {
    if (!usePostgres()) return res.status(403).json({ error: "Password changes are unavailable for this account." });
    if (["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])) {
      return res.status(403).json({ error: "Open VANTORYX to change your password." });
    }
    if (Object.keys(body).some(key => !["action", "currentPassword", "newPassword"].includes(key))) {
      return res.status(400).json({ error: "Only the current and new password are needed." });
    }
    await changePassword(req, res, body.currentPassword, body.newPassword);
    clearFlow(req, res);
    return res.status(200).json({ ok: true });
  }
  if (action === "oauth") return beginSocial(req, res, body.provider);
  if (action === "logout") {
    if (usePostgres()) {
      await revokeSession(req, res);
    } else {
      const { accessToken } = getCookieTokens(req);
      await signOut(accessToken);
      clearSessionCookies(req, res);
    }
    clearFlow(req, res);
    return res.status(200).json({ ok: true });
  }
  if (action !== "signup" && action !== "login") {
    return res.status(400).json({ error: "Choose sign up, sign in, or sign out." });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.includes("\0") || email.length > 254) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (!password || password.length > 256 || (action === "signup" && password.length < 12)) {
    return res.status(400).json({ error: action === "signup" ? "Use a password between 12 and 256 characters." : "Enter your password." });
  }

  if (usePostgres()) {
    const user = await passwordAccount(req, action, email, password);
    await issueSession(req, res, user);
    clearFlow(req, res);
    return res.status(action === "signup" ? 201 : 200).json({ ok: true, confirmationRequired: false, user: publicUser(user) });
  }

  const flow = action === "signup" ? createFlow(req, "email") : null;
  const result = action === "signup"
    ? await signUpWithEmail(email, password, flow.redirect, flow.challenge)
    : await signInWithEmail(email, password);
  if (!result.response.ok) {
    const status = result.response.status === 429 ? 429 : action === "login" ? 401 : 400;
    const fallback = action === "login" ? "Sign in could not be completed." : "Account creation could not be completed.";
    return res.status(status).json({ error: authErrorMessage(result.data, fallback) });
  }

  if (result.data?.access_token && result.data?.refresh_token && result.data?.user?.id) {
    setSessionCookies(req, res, result.data);
    clearFlow(req, res);
    return res.status(action === "signup" ? 201 : 200).json({
      ok: true,
      confirmationRequired: false,
      user: publicUser(result.data.user)
    });
  }

  if (!flow) return res.status(401).json({ error: "Sign in could not be completed." });
  res.setHeader("Set-Cookie", [flow.cookie]);
  return res.status(200).json({
    ok: true,
    confirmationRequired: true,
    email: result.data?.user?.email || email,
    message: "Check your email for the confirmation link, then sign in."
  });
}
