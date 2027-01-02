const ACCESS_COOKIE = "vantoryx_access";
const REFRESH_COOKIE = "vantoryx_refresh";

export function getSupabaseSettings(env = process.env) {
  const url = typeof env.SUPABASE_URL === "string" ? env.SUPABASE_URL.trim().replace(/\/+$/, "") : "";
  const apiKey = (env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "").trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, apiKey, serviceRoleKey, enabled: Boolean(url && apiKey && serviceRoleKey) };
}

function parseCookies(header = "") {
  const cookies = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = "";
    }
  }
  return cookies;
}

function isSecureRequest(req) {
  return process.env.NODE_ENV === "production"
    || req.headers["x-forwarded-proto"]?.split(",")[0]?.trim() === "https"
    || Boolean(req.socket?.encrypted);
}

function cookie(name, value, maxAge, secure) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function setSessionCookies(req, res, session) {
  if (!session?.access_token || !session?.refresh_token) return;
  const secure = isSecureRequest(req);
  const accessAge = Math.max(60, Math.min(Number(session.expires_in) || 3600, 86_400));
  res.setHeader("Set-Cookie", [
    cookie(ACCESS_COOKIE, session.access_token, accessAge, secure),
    cookie(REFRESH_COOKIE, session.refresh_token, 30 * 24 * 60 * 60, secure)
  ]);
}

export function clearSessionCookies(req, res) {
  const secure = isSecureRequest(req);
  res.setHeader("Set-Cookie", [
    cookie(ACCESS_COOKIE, "", 0, secure),
    cookie(REFRESH_COOKIE, "", 0, secure)
  ]);
}

export function getRequestOrigin(req) {
  const forwardedProto = req.headers["x-forwarded-proto"]?.split(",")[0]?.trim();
  const protocol = forwardedProto || (req.socket?.encrypted ? "https" : "http");
  const host = req.headers["x-forwarded-host"]?.split(",")[0]?.trim() || req.headers.host || "localhost:3000";
  return `${protocol}://${host}`;
}

export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === new URL(getRequestOrigin(req)).host.toLowerCase();
  } catch {
    return false;
  }
}

async function authRequest(path, { method = "GET", body, accessToken } = {}) {
  const settings = getSupabaseSettings();
  if (!settings.url || !settings.apiKey) {
    throw Object.assign(new Error("Accounts are not configured yet. Add the Supabase settings on the server."), { status: 503 });
  }
  let response;
  try {
    response = await fetch(`${settings.url}/auth/v1${path}`, {
      method,
      headers: {
        apikey: settings.apiKey,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000)
    });
  } catch (error) {
    console.error("Supabase Auth request failed:", error.message);
    throw Object.assign(new Error("The account service is temporarily unavailable. Try again shortly."), { status: 503 });
  }
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function publicAuthError(data, fallback) {
  const text = data?.msg || data?.message || data?.error_description || data?.error;
  if (typeof text !== "string") return fallback;
  const normalized = text.toLowerCase();
  if (normalized.includes("invalid login credentials")) return "Email or password is incorrect.";
  if (normalized.includes("email not confirmed")) return "Confirm your email, then sign in.";
  if (normalized.includes("already registered") || normalized.includes("already been registered")) return "That email may already have an account. Try signing in.";
  if (normalized.includes("password") && normalized.includes("characters")) return "Choose a longer password.";
  if (normalized.includes("rate limit")) return "Too many attempts. Wait a little before trying again.";
  return fallback;
}

export async function signUpWithEmail(email, password, redirectTo) {
  const path = `/signup?redirect_to=${encodeURIComponent(redirectTo)}`;
  return authRequest(path, { method: "POST", body: { email, password } });
}

export async function signInWithEmail(email, password) {
  return authRequest("/token?grant_type=password", { method: "POST", body: { email, password } });
}

export async function signOut(accessToken) {
  if (!accessToken) return;
  try {
    await authRequest("/logout?scope=global", { method: "POST", accessToken });
  } catch {
    // Local cookies are cleared even if Supabase is temporarily unreachable.
  }
}

export async function verifyAccessToken(accessToken) {
  if (typeof accessToken !== "string" || accessToken.length < 40 || accessToken.length > 8192) return null;
  const { response, data } = await authRequest("/user", { accessToken });
  return response.ok && data?.id ? data : null;
}

export function getCookieTokens(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  return { accessToken: cookies[ACCESS_COOKIE] || "", refreshToken: cookies[REFRESH_COOKIE] || "" };
}

export async function getAuthenticatedUser(req, res, { required = true } = {}) {
  const settings = getSupabaseSettings();
  if (!settings.url || !settings.apiKey) {
    throw Object.assign(new Error("Accounts are not configured yet. Add the Supabase settings on the server."), { status: 503 });
  }
  const tokens = getCookieTokens(req);
  if (!tokens.accessToken && !tokens.refreshToken) {
    if (!required) return null;
    throw Object.assign(new Error("Sign in to continue."), { status: 401 });
  }

  if (tokens.accessToken) {
    const { response, data } = await authRequest("/user", { accessToken: tokens.accessToken });
    if (response.ok && data?.id) return data;
  }

  if (tokens.refreshToken) {
    const { response, data } = await authRequest("/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: tokens.refreshToken }
    });
    if (response.ok && data?.access_token && data?.user?.id) {
      setSessionCookies(req, res, data);
      return data.user;
    }
  }

  clearSessionCookies(req, res);
  if (!required) return null;
  throw Object.assign(new Error("Your sign-in expired. Please sign in again."), { status: 401 });
}

export async function databaseRequest(table, { method = "GET", query = {}, body, prefer } = {}) {
  const settings = getSupabaseSettings();
  if (!settings.enabled) {
    throw Object.assign(new Error("Workspace storage is not configured yet. Add the Supabase server settings."), { status: 503 });
  }
  const url = new URL(`${settings.url}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        apikey: settings.serviceRoleKey,
        Authorization: `Bearer ${settings.serviceRoleKey}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(prefer ? { Prefer: prefer } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000)
    });
  } catch (error) {
    console.error("Supabase database request failed:", error.message);
    throw Object.assign(new Error("Workspace storage is temporarily unavailable. Try again shortly."), { status: 503 });
  }
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Supabase database request returned:", response.status, data?.message || data?.details || "Unknown error");
    throw Object.assign(new Error("Workspace storage could not complete the request."), { status: 503 });
  }
  return data;
}

export function authErrorMessage(data, fallback) {
  return publicAuthError(data, fallback);
}
