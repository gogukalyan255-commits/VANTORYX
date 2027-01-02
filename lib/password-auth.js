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
    -- Preserve existing sessions and invalidate any in-flight logins made
    -- against a previous password version when a password is changed.
    DO $migrate$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_attribute
        WHERE attrelid = 'vantoryx.accounts'::regclass AND attname = 'session_version') THEN
        ALTER TABLE vantoryx.accounts ADD COLUMN session_version integer NOT NULL DEFAULT 0;
        ALTER TABLE vantoryx.sessions ADD COLUMN session_version integer NOT NULL DEFAULT 0;
      END IF;
    END $migrate$;
    CREATE INDEX IF NOT EXISTS sessions_account ON vantoryx.sessions(account_id);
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

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await passwordKey(password, salt);
  return "scrypt-v1:" + salt + ":" + key.toString("hex");
}

async function passwordMatches(password, hash) {
  const [version, salt, expected] = hash?.split(":") || [];
  const key = await passwordKey(password, salt || randomBytes(16).toString("hex"));
  return version === "scrypt-v1" && /^[a-f0-9]{64}$/.test(expected) && timingSafeEqual(key, Buffer.from(expected, "hex"));
}

export async function passwordAccount(req, action, email, password) {
  await throttle(req, email);
  if (action === "signup") {
    const [created] = await query(`
      INSERT INTO vantoryx.accounts(provider, subject, email, password_hash)
      VALUES ('email', $1, $1, $2) ON CONFLICT DO NOTHING RETURNING id,email,session_version`,
    [email, await hashPassword(password)]);
    if (!created) throw failure(409, "Unable to create this account. Try signing in instead.");
    return created;
  }
  const [user] = await query(`
    SELECT id,email,password_hash,session_version FROM vantoryx.accounts
    WHERE provider='email' AND subject=$1`, [email]);
  if (!await passwordMatches(password, user?.password_hash)) {
    throw failure(401, "Email or password is incorrect.");
  }
  return { id: user.id, email: user.email, session_version: user.session_version };
}

export async function providerAccount(provider, identity) {
  // An email supplied at password signup is unverified. Never join identities by email.
  const [user] = await query(`
    INSERT INTO vantoryx.accounts(provider, subject, email) VALUES ($1,$2,$3)
    ON CONFLICT (provider, subject) DO UPDATE SET email=EXCLUDED.email
    RETURNING id,email`, [provider, identity.subject, identity.email]);
  return user;
}

function setSessionCookie(req, res, token) {
  res.setHeader("Set-Cookie", [cookie(sessionName(req), token, 30 * 86400, isSecureRequest(req))]);
}

export async function issueSession(req, res, user) {
  const token = randomBytes(32).toString("base64url");
  const old = sessionToken(req);
  const [issued] = await query(`
    WITH eligible AS (
      SELECT id,session_version FROM vantoryx.accounts WHERE id=$2 AND session_version=$4
    ), expired AS (
      DELETE FROM vantoryx.sessions WHERE expires_at <= now() OR (token_hash=$3 AND EXISTS (SELECT FROM eligible))
    ),
      cleanup AS (DELETE FROM vantoryx.auth_limits WHERE expires_at <= now())
    INSERT INTO vantoryx.sessions(token_hash, account_id, session_version)
      SELECT $1,id,session_version FROM eligible RETURNING account_id`,
  [digest(token), user.id, old ? digest(old) : null, user.session_version ?? 0]);
  if (!issued) throw failure(401, "Sign in again with your current password.");
  setSessionCookie(req, res, token);
}

export async function readSession(req, res, required) {
  const token = sessionToken(req);
  if (token && /^[\w-]{43}$/.test(token)) {
    const [user] = await query(`
      SELECT a.id,a.email FROM vantoryx.accounts a
      JOIN vantoryx.sessions s ON a.id=s.account_id AND a.session_version=s.session_version
      WHERE s.token_hash=$1 AND s.expires_at>now()`,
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

export async function changePassword(req, res, currentPassword, newPassword) {
  const user = await readSession(req, res, true);
  if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > 256) {
    throw failure(400, "Enter your current password.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 256) {
    throw failure(400, "Use a new password between 12 and 256 characters.");
  }
  const [account] = await query(`
    SELECT email,password_hash FROM vantoryx.accounts WHERE id=$1 AND provider='email'
  `, [user.id]);
  if (!account) throw failure(403, "Only email and password accounts can change their password here.");
  await throttle(req, account.email);
  if (!await passwordMatches(currentPassword, account.password_hash)) {
    throw failure(403, "Your current password is incorrect.");
  }
  if (Buffer.from(currentPassword).equals(Buffer.from(newPassword))) {
    throw failure(400, "Choose a different password.");
  }

  const newHash = await hashPassword(newPassword);
  const token = randomBytes(32).toString("base64url");
  // Recheck the account first, then lock the still-active browser session.
  // Changing the hash, invalidating all sessions and issuing a fresh one
  // succeed or fail together, even during a concurrent logout or change.
  const [issued] = await query(`
    WITH owner AS (
      SELECT id,session_version FROM vantoryx.accounts
      WHERE id=$1 AND provider='email' AND password_hash=$2 FOR UPDATE
    ), active AS (
      SELECT s.account_id FROM owner a JOIN vantoryx.sessions s
        ON s.account_id=a.id AND s.session_version=a.session_version
      WHERE s.token_hash=$3 AND s.expires_at>clock_timestamp() FOR UPDATE OF s
    ), changed AS (
      UPDATE vantoryx.accounts a SET password_hash=$4, session_version=a.session_version+1
      FROM active WHERE a.id=active.account_id RETURNING a.id,a.session_version
    ), revoked AS (
      DELETE FROM vantoryx.sessions s USING changed WHERE s.account_id=changed.id
    )
    INSERT INTO vantoryx.sessions(token_hash,account_id,session_version)
      SELECT $5,id,session_version FROM changed RETURNING account_id
  `, [user.id, account.password_hash, digest(sessionToken(req)), newHash, digest(token)]);
  if (!issued) throw failure(401, "Your sign-in changed. Sign in again and retry.");
  setSessionCookie(req, res, token);
}
