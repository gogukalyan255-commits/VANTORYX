import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import profile from "../api/profile.js";
import { getPool } from "../lib/postgres.js";
import { issueSession, providerAccount } from "../lib/password-auth.js";

async function request(cookie, body, status = 200, headers = {}) {
  const req = {
    method: body === undefined ? "GET" : "POST", body, url: "/api/profile",
    headers: { cookie, host: "localhost", origin: "http://localhost", "content-type": "application/json", ...headers }
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(payload) { this.payload = JSON.parse(JSON.stringify(payload)); }
  };
  await profile(req, res);
  assert.equal(res.code, status);
  assert.match(res.headers["Cache-Control"], /no-store/);
  assert.deepEqual(Object.keys(res.payload), [status === 200 ? "profile" : "error"]);
  return res.payload.profile;
}

async function session(user) {
  let cookie;
  await issueSession({ headers: {} }, {
    setHeader(name, values) { cookie = values[0].split(";")[0]; }
  }, user);
  return cookie;
}

test("private display names on existing Postgres accounts", async t => {
  const env = process.env;
  process.env = { STORAGE_DATABASE_URL: "postgres://localhost:1/test" };
  const db = await PGlite.create();
  const pool = getPool();
  t.mock.method(pool, "connect", () => assert.fail("Unexpected external database connection"));
  t.mock.method(pool, "query", (sql, values) => values ? db.query(sql, values) : db.exec(sql));
  t.after(async () => {
    process.env = env;
    await pool.end();
    await db.close();
  });
  const email = "shared@example.org";
  const first = await providerAccount("google", { subject: "first", email });
  const second = await providerAccount("azure", { subject: "second", email });
  const alice = await session(first);
  const bob = await session(second);

  await t.test("signed-in accounts with the same email keep separate names across sessions", async () => {
    const initial = await request(alice);
    assert.deepEqual(initial, { displayName: "", email, provider: "google", createdAt: initial.createdAt, editable: true });
    assert.ok(Number.isFinite(Date.parse(initial.createdAt)));
    const updated = await request(alice, { displayName: "  Renée 李 🌞  " });
    assert.deepEqual(updated, { ...initial, displayName: "Renée 李 🌞" });
    assert.deepEqual(await request(await session(first)), updated);
    assert.equal((await request(bob)).displayName, "");
    assert.equal((await request(bob)).provider, "azure");
    const name = "🌞".repeat(60);
    assert.equal((await request(bob, { displayName: name })).displayName, name);
    assert.deepEqual(await request(alice, { displayName: "" }), initial);
    assert.equal((await request(bob)).displayName, name);
    const fresh = await import("../lib/profile.js?new-process");
    assert.equal((await fresh.accountProfile(second)).displayName, name);
  });

  await t.test("rejects anonymous requests, foreign origins, forbidden fields and invalid Unicode", async () => {
    const valid = { displayName: "Mallory" };
    await request("", undefined, 401);
    await request("", valid, 401);
    await request(alice, valid, 403, { origin: "https://example.org" });
    await request(alice, valid, 403, { origin: "", "sec-fetch-site": "cross-site" });
    await request(alice, valid, 415, { "content-type": "text/plain" });
    for (const body of [null, [], {}, { ...valid, userId: second.id }, { ...valid, email }, { ...valid, editable: true }]) {
      await request(alice, body, 400);
    }
    for (const displayName of [null, 123, {}, "   ", "🌞".repeat(61), "A\0B", "\nName", "A\u007f", "A\u202e", "\ud800"]) {
      await request(alice, { displayName }, 400);
    }
    assert.equal((await request(alice)).displayName, "");
    assert.equal((await request(bob)).displayName, "🌞".repeat(60));
  });
});

test("Supabase returns only public profile fields and remains read-only", async t => {
  const env = process.env;
  process.env = { ACCOUNT_STORE: "supabase", SUPABASE_URL: "https://example.org", SUPABASE_PUBLISHABLE_KEY: "test" };
  t.after(() => { process.env = env; });
  const createdAt = "2026-01-01T00:00:00Z";
  const email = "example@example.org";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://example.org/auth/v1/user");
    assert.equal(options.method, "GET");
    return Response.json({
      id: "private-id", email, created_at: createdAt, app_metadata: { provider: "google" },
      user_metadata: { full_name: "Test Name", other: "private" }
    });
  });
  const token = "vantoryx_access=" + "x".repeat(50);
  assert.deepEqual(await request(token), { displayName: "Test Name", email, provider: "google", createdAt, editable: false });
  await request(token, { displayName: "New Name" }, 403);
});
