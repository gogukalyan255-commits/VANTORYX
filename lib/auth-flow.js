import { createHash, randomBytes } from "node:crypto";
import { cookie, isSecureRequest, parseCookies } from "./cookies.js";
import { authorizationUrl, directProviders, exchangeIdentity } from "./oidc.js";
import { issueSession, providerAccount } from "./password-auth.js";
import { usePostgres } from "./postgres.js";
import { authRequest, getSupabaseSettings, setSessionCookies } from "./supabase.js";

const random = () => randomBytes(32).toString("base64url");
const cookieName = req => isSecureRequest(req) ? "__Host-vantoryx_flow" : "vantoryx_flow";

export async function availableMethods() {
  if (usePostgres()) {
    return { authProviders: { email: true, ...directProviders() }, emailSignupEnabled: true };
  }
  if (getSupabaseSettings().authEnabled) {
    const { response, data } = await authRequest("/settings");
    if (response.ok && data?.external) {
      const { google, azure, email } = data.external;
      return {
        authProviders: { google: google === true, azure: azure === true, email: email === true },
        emailSignupEnabled: email === true && !data.disable_signup
      };
    }
  }
  return { authProviders: { email: false, google: false, azure: false }, emailSignupEnabled: false };
}

function callbackUrl(req) {
  const protocol = isSecureRequest(req) ? "https" : "http";
  const origin = new URL(protocol + "://" + req.headers.host);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  const site = local && !process.env.VERCEL ? origin : new URL(process.env.SITE_URL || "https://vantoryx-one.vercel.app");
  if (origin.origin !== site.origin || (!local && site.protocol !== "https:")) {
    throw Object.assign(new Error("Open the main VANTORYX site to complete sign-in."), { status: 400 });
  }
  return new URL("/api/auth-callback", site).href;
}

export function createFlow(req, provider) {
  const verifier = random();
  const state = random();
  const nonce = random();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const value = [provider, verifier, state, nonce].join(".");
  return {
    challenge, state, nonce, redirect: callbackUrl(req),
    cookie: cookie(cookieName(req), value, provider === "email" ? 3600 : 600, isSecureRequest(req))
  };
}

export function clearFlow(req, res) {
  const previous = res.getHeader("Set-Cookie") || [];
  res.setHeader("Set-Cookie", [...previous, cookie(cookieName(req), "", 0, isSecureRequest(req))]);
}

export async function beginSocial(req, res, provider) {
  if (provider !== "google" && provider !== "azure") {
    return res.status(400).json({ error: "Choose Google or Microsoft." });
  }
  const { authProviders } = await availableMethods();
  if (!authProviders[provider]) return res.status(503).json({ error: "This sign-in method is unavailable." });
  const flow = createFlow(req, provider);
  let url;
  if (usePostgres()) {
    url = authorizationUrl(provider, flow.redirect, flow);
  } else {
    const endpoint = new URL(getSupabaseSettings().url + "/auth/v1/authorize");
    endpoint.search = new URLSearchParams({
      provider, redirect_to: flow.redirect, code_challenge: flow.challenge,
      code_challenge_method: "s256", ...(provider === "azure" ? { scopes: "email" } : {})
    });
    url = endpoint.href;
  }
  res.setHeader("Set-Cookie", [flow.cookie]);
  return res.status(200).json({ url });
}

export async function completeFlow(req, res) {
  const params = new URL(req.url, "http://localhost").searchParams;
  const code = params.get("code");
  const saved = parseCookies(req.headers.cookie)[cookieName(req)] || "";
  if (!/^(google|azure|email)(\.[\w-]{43}){3}$/.test(saved)) {
    return !usePostgres() && code && !params.has("error") ? "confirmed" : "error";
  }
  const [provider, verifier, state, nonce] = saved.split(".");
  if (usePostgres() && (provider === "email" || params.get("state") !== state)) return "error";
  if (params.has("error")) return params.get("error") === "access_denied" ? "cancelled" : "error";
  if (!code || code.length > 8192 || params.getAll("code").length !== 1) return "error";
  if (usePostgres()) {
    const identity = await exchangeIdentity(provider, callbackUrl(req), { code, nonce, verifier });
    const user = await providerAccount(provider, identity);
    await issueSession(req, res, user);
  } else {
    const { response, data } = await authRequest("/token?grant_type=pkce", {
      method: "POST", body: { auth_code: code, code_verifier: verifier }
    });
    if (!response.ok || !data?.access_token || !data.refresh_token || !data.user?.id) return "error";
    setSessionCookies(req, res, data);
  }
  return "success";
}
