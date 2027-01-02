export function parseCookies(header = "") {
  const cookies = Object.create(null);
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

export function isSecureRequest(req) {
  return process.env.NODE_ENV === "production"
    || req.headers["x-forwarded-proto"]?.split(",")[0]?.trim() === "https"
    || Boolean(req.socket?.encrypted);
}

export function cookie(name, value, maxAge, secure) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

