import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getPool } from "./postgres.js";
import { cookie, isSecureRequest, parseCookies } from "./cookies.js";

const derive = promisify(scrypt);
const digest = value => createHash("sha256").update(value).digest("hex");
const failure = (status, message) => Object.assign(new Error(message), { status });
const sessionName = req => isSecureRequest(req) ? "__Host-vantoryx_session" : "vantoryx_session";
const sessionToken = req => parseCookies(req.headers.cookie)[sessionName(req)];
let ready;

export async function ensureAccounts() {
  // One implicit transaction per cold start, including the schema lock.
  ready ??= getPool().query(`
    SELECT pg_advisory_xact_lock(hashtextextended('vantoryx.accounts.schema', 0));
    CREATE SCHEMA IF NOT EXISTS vantoryx;
    CREATE TABLE IF NOT EXISTS vantoryx.accounts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      provider text NOT NULL CHECK (provider IN ('email','google','azure')),
      subject text NOT NULL,
      email text NOT NULL,
      password_hash text,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(provider, subject),
      CHECK ((provider = 'email') = (password_hash IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS vantoryx.sessions (
      token_hash text PRIMARY KEY,
      account_id uuid NOT NULL REFERENCES vantoryx.accounts(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
    );
    CREATE INDEX IF NOT EXISTS sessions_expiration ON vantoryx.sessions(expires_at);
    CREATE TABLE IF NOT EXISTS vantoryx.auth_limits (
      bucket text PRIMARY KEY, attempts int NOT NULL, expires_at timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS limits_expiration ON vantoryx.auth_limits(expires_at);
  `).catch(error => {
    ready = undefined;
    console.error("Account schema unavailable", error.code);
    throw failure(503, "Account storage is temporarily unavailable.");
  });
  await ready;
}

async function query(sql, params) {
  await ensureAccounts();
  try {
    return (await getPool().query(sql, params)).rows;
  } catch (error) {
    console.error("Account query failed", error.code);
    throw failure(503, "The account service is temporarily unavailable.");
  }
}

async function throttle(req, email) {
  const ip = (process.env.VERCEL && req.headers["x-forwarded-for"]?.split(",")[0]?.trim())
    || req.socket?.remoteAddress || "unknown";
  const rows = await query(`
    INSERT INTO vantoryx.auth_limits AS l (bucket, attempts, expires_at)
    VALUES ($1,1,now()+interval '10 minutes'), ($2,1,now()+interval '10 minutes')
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN l.expires_at <= now() THEN 1 ELSE l.attempts + 1 END,
      expires_at = CASE WHEN l.expires_at <= now() THEN EXCLUDED.expires_at ELSE l.expires_at END
    RETURNING bucket, attempts`, [digest("ip:"+ip), digest("email:"+email)]);
  if (rows.some(row => row.attempts > (row.bucket === digest("ip:"+ip) ? 45 : 12))) {
    throw failure(429, "Too many attempts. Try again in 10 minutes.");
  }
}

async function passwordKey(password, salt) {
  return derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}

export async function passwordAccount(req, action, email, password) {
  await throttle(req, email);
  if (action === "signup") {
    const salt = randomBytes(16).toString("hex");
    const key = await passwordKey(password, salt);
    const [created] = await query(`
      INSERT INTO vantoryx.accounts(provider, subject, email, password_hash)
      VALUES ('email', $1, $1, $2) ON CONFLICT DO NOTHING RETURNING id,email`,
    [email, "scrypt-v1:" + salt + ":" + key.toString("hex")]);
    if (!created) throw failure(409, "Unable to create this account. Try signing in instead.");
    return created;
  }
  const [user] = await query(`
    SELECT id,email,password_hash FROM vantoryx.accounts
    WHERE provider='email' AND subject=$1`, [email]);
  const [version, salt, expected] = user?.password_hash?.split(":") || [];
  const key = await passwordKey(password, salt || randomBytes(16).toString("hex"));
  if (version !== "scrypt-v1" || !timingSafeEqual(key, Buffer.from(expected, "hex"))) {
    throw failure(401, "Email or password is incorrect.");
  }
  return { id: user.id, email: user.email };
}

export async function providerAccount(provider, identity) {
  // An email supplied at password signup is unverified. Never join identities by email.
  const [user] = await query(`
    INSERT INTO vantoryx.accounts(provider, subject, email) VALUES ($1,$2,$3)
    ON CONFLICT (provider, subject) DO UPDATE SET email=EXCLUDED.email
    RETURNING id,email`, [provider, identity.subject, identity.email]);
  return user;
}

export async function issueSession(req, res, user) {
  const token = randomBytes(32).toString("base64url");
  const old = sessionToken(req);
  await query(`
    WITH expired AS (DELETE FROM vantoryx.sessions WHERE expires_at <= now() OR token_hash=$3),
      cleanup AS (DELETE FROM vantoryx.auth_limits WHERE expires_at <= now())
    INSERT INTO vantoryx.sessions(token_hash, account_id) VALUES ($1,$2)`,
  [digest(token), user.id, old ? digest(old) : null]);
  res.setHeader("Set-Cookie", [cookie(sessionName(req), token, 30 * 86400, isSecureRequest(req))]);
}

export async function readSession(req, res, required) {
  const token = sessionToken(req);
  if (token && /^[\w-]{43}$/.test(token)) {
    const [user] = await query(`
      SELECT a.id,a.email FROM vantoryx.accounts a
      JOIN vantoryx.sessions s ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now()`,
    [digest(token)]);
    if (user) return user;
    res.setHeader("Set-Cookie", [cookie(sessionName(req), "", 0, isSecureRequest(req))]);
  }
  if (required) throw failure(401, "Sign in to continue.");
  return null;
}

export async function revokeSession(req, res) {
  const token = sessionToken(req);
  if (token) await query("DELETE FROM vantoryx.sessions WHERE token_hash=$1", [digest(token)]);
  res.setHeader("Set-Cookie", [cookie(sessionName(req), "", 0, isSecureRequest(req))]);
}
