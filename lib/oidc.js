import { createRemoteJWKSet, jwtVerify } from "jose";

const microsoft = "https://login.microsoftonline.com";
const providers = {
  google: {
    prefix: "GOOGLE",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    keys: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
  },
  azure: {
    prefix: "MICROSOFT",
    authorize: `${microsoft}/common/oauth2/v2.0/authorize`,
    token: `${microsoft}/common/oauth2/v2.0/token`,
    keys: createRemoteJWKSet(new URL(`${microsoft}/common/discovery/v2.0/keys`))
  }
};

function credentials(provider) {
  if (provider !== "google" && provider !== "azure") return null;
  const config = providers[provider];
  const clientId = process.env[`${config.prefix}_CLIENT_ID`]?.trim();
  const secret = process.env[`${config.prefix}_CLIENT_SECRET`]?.trim();
  return clientId && secret ? { ...config, clientId, secret } : null;
}

export function directProviders() {
  return { google: Boolean(credentials("google")), azure: Boolean(credentials("azure")) };
}

function requireProvider(provider) {
  const config = credentials(provider);
  if (!config) throw Object.assign(new Error("This sign-in method is unavailable."), { status: 503 });
  return config;
}

export function authorizationUrl(provider, callbackUrl, { state, nonce, challenge }) {
  const config = requireProvider(provider);
  if (!state || !nonce || !challenge) throw new Error("Missing sign-in parameters.");
  const url = new URL(config.authorize);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "openid profile email",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256"
  });
  return url.toString();
}

function microsoftSubject(claims, kid) {
  const { tid, iss, sub } = claims;
  if (typeof tid !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(tid)
      || iss !== `${microsoft}/${tid}/v2.0`) {
    throw new Error("Invalid Microsoft tenant.");
  }
  // The common discovery endpoint includes both tenant-specific and shared signing keys.
  const keys = providers.azure.keys.jwks().keys.filter((key) => key.kid === kid);
  if (!kid || keys.length !== 1 || keys[0].issuer?.replace("{tenantid}", tid) !== iss) {
    throw new Error("Invalid Microsoft signing key issuer.");
  }
  return `${tid.toLowerCase()}:${sub}`;
}

export async function exchangeIdentity(provider, callbackUrl, { code, nonce, verifier }) {
  const config = requireProvider(provider);
  if (!code || !nonce || !verifier) throw new Error("Missing sign-in parameters.");
  const response = await fetch(config.token, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.secret,
      redirect_uri: callbackUrl,
      code,
      code_verifier: verifier
    })
  });
  if (!response.ok) throw new Error("The sign-in provider rejected this request.");
  const { id_token: idToken } = await response.json();
  const { payload, protectedHeader } = await jwtVerify(idToken, config.keys, {
    algorithms: ["RS256"],
    audience: config.clientId,
    issuer: provider === "google" ? ["https://accounts.google.com", "accounts.google.com"] : undefined,
    requiredClaims: ["iss", "sub", "iat", "exp", "nonce"]
  });
  if (payload.nonce !== nonce || payload.aud !== config.clientId
      || (payload.azp !== undefined && payload.azp !== config.clientId)
      || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255
      || payload.iat > Date.now() / 1000 + 60) {
    throw new Error("Invalid sign-in claims.");
  }
  const email = typeof payload.email === "string" && payload.email.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) ? payload.email : "";
  if (provider === "google") {
    if (!email || (payload.email_verified !== true && payload.email_verified !== "true")) {
      throw new Error("Sign in with a verified Google email address.");
    }
    return { subject: payload.sub, email };
  }
  // Microsoft email addresses can change or be absent. Only the tenant and subject identify a user.
  return { subject: microsoftSubject(payload, protectedHeader.kid), email };
}
