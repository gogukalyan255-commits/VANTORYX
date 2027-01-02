import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

test("account and workspace API with in-memory Postgres", async t => {
  // Ensure the test cannot pick up a developer's Vercel secrets or .env file.
  const env = process.env;
  process.env = { PORT: "0", NODE_ENV: "test", STORAGE_DATABASE_URL: "postgres://localhost:1/test" };
  const loadEnv = t.mock.method(process, "loadEnvFile", () => {});
  syncBuiltinESMExports();
  t.after(() => {
    process.env = env;
    loadEnv.mock.restore();
    syncBuiltinESMExports();
  });

  const db = await PGlite.create();
  const { getPool } = await import("../lib/postgres.js");
  const pool = getPool();
  t.mock.method(pool, "connect", () => assert.fail("Unexpected external database connection"));
  t.mock.method(pool, "query", (sql, values) => values ? db.query(sql, values) : db.exec(sql));
  const localFetch = globalThis.fetch;
  const upstream = t.mock.method(globalThis, "fetch", async url => {
    if (url === "https://oai.aihorde.net/v1/models") {
      return Response.json({ data: [{
        id: "test", x_horde: { workers: 1 }, context_length: 8192,
        top_provider: { max_completion_tokens: 512 }, architecture: { input_modalities: ["text"] }
      }] });
    }
    if (url === "https://oai.aihorde.net/v1/chat/completions") {
      return Response.json({ choices: [{ message: { content: "Mock reply" } }] });
    }
    throw new Error("Unexpected network request");
  });
  const { server } = await import("../server.js");
  if (!server.listening) await once(server, "listening");
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await pool.end();
    await db.close();
  });
  const base = "http://127.0.0.1:" + server.address().port;
  async function request(path, { cookie = "", body, status = 200, origin = base } = {}) {
    const res = await localFetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "manual"
    });
    assert.equal(res.status, status, path + " HTTP status");
    const cookies = res.headers.getSetCookie();
    return {
      data: status === 303 ? null : await res.json(),
      location: res.headers.get("location"),
      cookies,
      cookie: cookies.map(item => item.split(";")[0]).filter(item => !item.endsWith("=")).join("; ")
    };
  }

  await t.test("email sign-up, session revocation, password sign-in and private saved chat", async () => {
    const signup = { action: "signup", email: "Alice@example.org", password: "Sample passphrase 2026!" };
    await request("/api/auth", { body: signup, origin: "https://elsewhere.example", status: 403 });
    await request("/api/auth", { body: { ...signup, password: "short" }, status: 400 });
    const alice = await request("/api/auth", { body: signup, status: 201 });
    assert.equal(alice.data.user.email, "alice@example.org");
    assert.deepEqual(Object.keys(alice.data.user).sort(), ["email", "id"]);
    assert.match(alice.cookie, /^vantoryx_session=[\w-]{43}$/);
    assert.match(alice.cookies[0], /HttpOnly; SameSite=Lax/);
    const token = alice.cookie.split("=")[1];
    const { rows: [session] } = await db.query("SELECT token_hash FROM vantoryx.sessions");
    assert.equal(session.token_hash, createHash("sha256").update(token).digest("hex"));
    await request("/api/auth", { body: { ...signup, email: "alice@example.org" }, status: 409 });
    const bob = await request("/api/auth", { body: { ...signup, email: "bob@example.org" }, status: 201 });
    const { rows: hashes } = await db.query("SELECT password_hash FROM vantoryx.accounts");
    assert.equal(hashes.length, 2);
    assert.notEqual(hashes[0].password_hash, hashes[1].password_hash);
    for (const row of hashes) assert.match(row.password_hash, /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);

    const create = { cookie: alice.cookie, body: { name: "Private workspace" } };
    const { data: { workspace } } = await request("/api/workspaces", { ...create, status: 201 });
    await request("/api/workspaces", { ...create, status: 403 });
    const history = "/api/workspace-messages?workspace_id=" + workspace.id;
    assert.deepEqual((await request(history, { cookie: alice.cookie })).data.messages, []);
    const turn = { workspaceId: workspace.id, messages: [{ role: "user", content: "Private prompt" }] };
    assert.equal((await request("/api/chat", { cookie: alice.cookie, body: turn })).data.saved, true);
    assert.deepEqual((await request("/api/workspaces", { cookie: bob.cookie })).data.workspaces, []);
    await request(history, { cookie: bob.cookie, status: 404 });
    await request("/api/chat", { cookie: bob.cookie, body: turn, status: 404 });
    assert.equal(upstream.mock.callCount(), 2);

    const logout = await request("/api/auth", { cookie: alice.cookie, body: { action: "logout" } });
    assert.match(logout.cookies[0], /Max-Age=0/);
    assert.equal((await request("/api/auth", { cookie: alice.cookie })).data.user, null);
    await request(history, { cookie: alice.cookie, status: 401 });
    const login = { ...signup, action: "login" };
    await request("/api/auth", { body: { ...login, password: "wrong password" }, status: 401 });
    const { cookie } = await request("/api/auth", { body: login });
    assert.notEqual(cookie, alice.cookie);
    assert.deepEqual((await request("/api/auth", { cookie })).data.user, alice.data.user);
    assert.deepEqual((await request("/api/workspaces", { cookie })).data.workspaces, [workspace]);
    const { data: { messages } } = await request(history, { cookie });
    assert.deepEqual(messages.map(m => [m.role, m.content]), [["user", "Private prompt"], ["assistant", "Mock reply"]]);
  });

  await t.test("unconfigured providers stay disabled and an incorrect callback state never exchanges a code", async () => {
    const { data } = await request("/api/config");
    assert.deepEqual(data.authProviders, { email: true, google: false, azure: false });
    const before = upstream.mock.callCount();
    for (const [provider, prefix, host] of [["google", "GOOGLE", "accounts.google.com"], ["azure", "MICROSOFT", "login.microsoftonline.com"]]) {
      const body = { action: "oauth", provider };
      await request("/api/auth", { body, status: 503 });
      process.env[prefix + "_CLIENT_ID"] = "test-client";
      process.env[prefix + "_CLIENT_SECRET"] = "fake-secret";
      const start = await request("/api/auth", { body });
      const url = new URL(start.data.url);
      assert.equal(url.host, host);
      assert.equal(url.searchParams.get("redirect_uri"), base + "/api/auth-callback");
      assert.equal(url.searchParams.get("code_challenge_method"), "S256");
      assert.match(url.searchParams.get("state"), /^[\w-]{43}$/);
      assert.ok(!url.href.includes("fake-secret"));
      const result = await request("/api/auth-callback?code=example&state=wrong", { cookie: start.cookie, status: 303 });
      assert.equal(result.location, "/?auth=error");
      assert.equal(result.cookie, "");
    }
    assert.equal(upstream.mock.callCount(), before);
  });

  await t.test("a verified Google identity cannot inherit a password account with the same address", async () => {
    const email = "shared@example.org";
    const passwordUser = await request("/api/auth", {
      body: { action: "signup", email, password: "Example account passphrase!" }, status: 201
    });
    process.env.GOOGLE_CLIENT_ID = "test-client";
    process.env.GOOGLE_CLIENT_SECRET = "fake-secret";
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    const start = await request("/api/auth", { body: { action: "oauth", provider: "google" } });
    const params = new URL(start.data.url).searchParams;
    const token = await new SignJWT({ email, email_verified: true, nonce: params.get("nonce") })
      .setProtectedHeader({ alg: "RS256", kid: "example" })
      .setIssuer("https://accounts.google.com").setSubject("unique-id").setAudience("test-client")
      .setIssuedAt().setExpirationTime("5m").sign(privateKey);
    upstream.mock.mockImplementation(async (url, options) => {
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return Response.json({ keys: [{ ...jwk, kid: "example" }] });
      }
      assert.equal(url, "https://oauth2.googleapis.com/token");
      const verifier = options.body.get("code_verifier");
      assert.equal(createHash("sha256").update(verifier).digest("base64url"), params.get("code_challenge"));
      return Response.json({ id_token: token });
    });
    const callback = "/api/auth-callback?code=example&state=" + params.get("state");
    const result = await request(callback, { cookie: start.cookie, status: 303 });
    assert.equal(result.location, "/?auth=success");
    const { data: { user } } = await request("/api/auth", { cookie: result.cookie });
    assert.equal(user.email, email);
    assert.notEqual(user.id, passwordUser.data.user.id);
  });
});
