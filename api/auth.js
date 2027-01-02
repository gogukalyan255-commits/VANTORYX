import {
  authErrorMessage,
  clearSessionCookies,
  getAuthenticatedUser,
  getCookieTokens,
  getRequestOrigin,
  getSupabaseSettings,
  isSameOrigin,
  setSessionCookies,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  verifyAccessToken
} from "../lib/supabase.js";

function publicUser(user) {
  return user ? { id: user.id, email: user.email } : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "GET") {
    try {
      const settings = getSupabaseSettings();
      const user = settings.enabled ? await getAuthenticatedUser(req, res, { required: false }) : null;
      return res.status(200).json({ accountsEnabled: settings.enabled, user: publicUser(user) });
    } catch (error) {
      const status = error.status || 503;
      return res.status(status).json({ error: error.message || "The account service is unavailable." });
    }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  if (!isSameOrigin(req)) return res.status(403).json({ error: "This request must come from VANTORYX." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = body.action;
  if (action === "confirm") {
    const user = await verifyAccessToken(body.accessToken);
    if (!user || typeof body.refreshToken !== "string" || body.refreshToken.length < 20 || body.refreshToken.length > 8192) {
      return res.status(401).json({ error: "That email confirmation link is invalid or expired. Sign in after confirming your email." });
    }
    setSessionCookies(req, res, { access_token: body.accessToken, refresh_token: body.refreshToken, expires_in: 3600 });
    return res.status(200).json({ ok: true, user: publicUser(user) });
  }
  if (action === "logout") {
    const { accessToken } = getCookieTokens(req);
    await signOut(accessToken);
    clearSessionCookies(req, res);
    return res.status(200).json({ ok: true });
  }
  if (action !== "signup" && action !== "login") {
    return res.status(400).json({ error: "Choose sign up, sign in, or sign out." });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ error: "Use a password between 8 and 256 characters." });
  }

  try {
    const result = action === "signup"
      ? await signUpWithEmail(email, password, `${getRequestOrigin(req)}/`)
      : await signInWithEmail(email, password);
    if (!result.response.ok) {
      const status = result.response.status === 429 ? 429 : action === "login" ? 401 : 400;
      const fallback = action === "login" ? "Sign in could not be completed." : "Account creation could not be completed.";
      return res.status(status).json({ error: authErrorMessage(result.data, fallback) });
    }

    if (result.data?.access_token && result.data?.refresh_token && result.data?.user?.id) {
      setSessionCookies(req, res, result.data);
      return res.status(action === "signup" ? 201 : 200).json({
        ok: true,
        confirmationRequired: false,
        user: publicUser(result.data.user)
      });
    }

    return res.status(200).json({
      ok: true,
      confirmationRequired: true,
      email: result.data?.user?.email || email,
      message: "Check your email for the confirmation link, then sign in."
    });
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message || "The account service is temporarily unavailable." });
  }
}
