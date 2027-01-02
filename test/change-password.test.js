import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import auth from "../api/auth.js";
import { getPool } from "../lib/postgres.js";
import { issueSession, passwordAccount, providerAccount } from "../lib/password-auth.js";

function response() {
  const headers = new Map();
  return {
    setHeader: (key, value) => headers.set(key, value),
    getHeader: key => headers.get(key),
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; }
  };
}

function sessionCookie(res) {
  const session = res.getHeader("Set-Cookie")?.find(value => value.startsWith("vantoryx_session="));
  return session?.split(";")[0];
}

async function request(cookie, body, status = 200, headers = {}) {
  const req = {
    method: body ? "POST" : "GET", body, url: "/api/auth",
    headers: { cookie, host: "localhost", origin: "http://localhost", "content-type": "application/json", ...headers }
  };
  const res = response();
  await auth(req, res);
  assert.equal(res.code, status, res.data.error);
  if (status >= 400) assert.deepEqual(Object.keys(res.data), ["error"]);
  return res;
}

test("change an authenticated email account password", async t => {
  const env = process.env;
  process.env = { STORAGE_DATABASE_URL: "postgres://localhost:1/test" };
  const db = await PGlite.create();
  const pool = getPool();
  t.mock.method(pool, "connect", () => assert.fail("Unexpected external database connection"));
  let beforeChange;
  t.mock.method(pool, "query", async (sql, values) => {
    if (beforeChange && sql.includes("SET password_hash=")) await beforeChange();
    return values ? db.query(sql, values) : db.exec(sql);
  });
  t.after(async () => {
    process.env = env;
    await pool.end();
    await db.close();
  });
  const email = "sample@example.org";
  const currentPassword = "example current passphrase";
  const newPassword = "example replacement passphrase";
  const change = { action: "change-password", currentPassword, newPassword };
  const login = { action: "login", email, password: currentPassword };
  const created = await request("", { ...login, action: "signup" }, 201);
  const user = created.data.user;
  const first = sessionCookie(created);
  const other = sessionCookie(await request("", login));
  const social = await providerAccount("google", { subject: "external", email });
  const provider = response();
  await issueSession({ headers: {} }, provider, social);
  const google = sessionCookie(provider);
  const getUser = async cookie => (await request(cookie)).data.user;

  await t.test("rejects anonymous, cross-origin, social and invalid changes without altering sessions", async () => {
    await request("", change, 401);
    await request(first, change, 403, { origin: "https://elsewhere.example" });
    await request(first, change, 403, { origin: "", "sec-fetch-site": "cross-site" });
    await request(first, change, 415, { "content-type": "text/plain" });
    await request(google, change, 403);
    await request(first, { ...change, userId: social.id }, 400);
    await request(first, { ...change, email }, 400);
    await request(first, { ...change, currentPassword: "incorrect" }, 403);
    await request(first, { ...change, currentPassword: null }, 400);
    for (const value of [null, "", "x".repeat(11), "x".repeat(257), currentPassword]) {
      await request(first, { ...change, newPassword: value }, 400);
    }
    assert.deepEqual(await getUser(first), user);
    assert.deepEqual(await getUser(other), user);
    assert.deepEqual(await getUser(google), social);
  });

  await t.test("a logout between verification and commit prevents the password change", async () => {
    const temporary = sessionCookie(await request("", login));
    beforeChange = async () => request(temporary, { action: "logout" });
    const rejected = await request(temporary, change, 401);
    beforeChange = null;
    assert.equal(sessionCookie(rejected), undefined);
    assert.equal(await getUser(temporary), null);
    assert.deepEqual(await getUser(first), user);
  });

  await t.test("rotates the browser session and rejects prior passwords, cookies and in-flight sign-ins", async () => {
    const stale = await passwordAccount({ headers: {} }, "login", email, currentPassword);
    const changed = await request(first, change);
    assert.deepEqual(changed.data, { ok: true });
    const rotated = sessionCookie(changed);
    assert.notEqual(rotated, first);
    assert.match(changed.getHeader("Set-Cookie")[0], /HttpOnly; SameSite=Lax/);
    assert.deepEqual(await getUser(rotated), user);
    assert.equal(await getUser(first), null);
    assert.equal(await getUser(other), null);
    assert.deepEqual(await getUser(google), social);
    await assert.rejects(issueSession({ headers: {} }, response(), stale), { status: 401 });
    const { rows } = await db.query(`
      SELECT a.password_hash,s.token_hash FROM vantoryx.accounts a
      JOIN vantoryx.sessions s ON s.account_id=a.id WHERE a.id=$1
    `, [user.id]);
    assert.equal(rows.length, 1);
    assert.match(rows[0].password_hash, /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);
    assert.equal(rows[0].token_hash, createHash("sha256").update(rotated.split("=")[1]).digest("hex"));
    await request("", login, 401);
    const signedIn = await request("", { ...login, password: newPassword });
    assert.deepEqual(signedIn.data.user, user);
    await db.query("UPDATE vantoryx.auth_limits SET attempts=12 WHERE bucket=$1",
      [createHash("sha256").update("email:" + email).digest("hex")]);
    await request(rotated, { ...change, currentPassword: newPassword, newPassword: currentPassword }, 429);
    assert.deepEqual(await getUser(rotated), user);
  });
});
