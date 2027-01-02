import assert from "node:assert/strict";
import test from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { authorizationUrl, directProviders, exchangeIdentity } from "../lib/oidc.js";

const callback = "https://example.org/api/auth-callback";
const flow = { state: "test-state", nonce: "test-nonce", challenge: "test-challenge" };
const exchange = { code: "test-code", nonce: flow.nonce, verifier: "test-verifier" };
const microsoft = "https://login.microsoftonline.com";
const work = "12345678-1234-4321-8888-123456789abc";
const personal = "9188040d-6c67-4c5b-b112-36a304b66dad";

test("direct OpenID providers", async (t) => {
  const originalEnv = process.env;
  process.env = {
    ...originalEnv,
    GOOGLE_CLIENT_ID: "google-id",
    GOOGLE_CLIENT_SECRET: "google-secret",
    MICROSOFT_CLIENT_ID: "azure-id",
    MICROSOFT_CLIENT_SECRET: "azure-secret"
  };
  t.after(() => { process.env = originalEnv; });

  await t.test("requires configured credentials and keeps secrets out of the browser", () => {
    assert.deepEqual(directProviders(), { google: true, azure: true });
    for (const [provider, endpoint] of [
      ["google", "https://accounts.google.com/o/oauth2/v2/auth"],
      ["azure", `${microsoft}/common/oauth2/v2.0/authorize`]
    ]) {
      const url = new URL(authorizationUrl(provider, callback, flow));
      assert.equal(url.origin + url.pathname, endpoint);
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        client_id: `${provider}-id`, redirect_uri: callback, response_type: "code",
        scope: "openid profile email", state: flow.state, nonce: flow.nonce,
        code_challenge: flow.challenge, code_challenge_method: "S256"
      });
    }
    assert.throws(() => authorizationUrl("__proto__", callback, flow));
    process.env.GOOGLE_CLIENT_SECRET = " ";
    assert.deepEqual(directProviders(), { google: false, azure: true });
    assert.throws(() => authorizationUrl("google", callback, flow));
    process.env.GOOGLE_CLIENT_SECRET = "google-secret";
  });

  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  const now = Math.floor(Date.now() / 1000);
  const google = {
    iss: "https://accounts.google.com", aud: "google-id", sub: "google-sub",
    iat: now, exp: now + 600, nonce: flow.nonce,
    email: "example@example.org", email_verified: true
  };
  const azure = {
    iss: `${microsoft}/${work}/v2.0`, aud: "azure-id", sub: "ms-sub",
    iat: now, exp: now + 600, nonce: flow.nonce, tid: work
  };
  let idToken;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [{ ...jwk, kid: "google" }] });
    }
    if (url === `${microsoft}/common/discovery/v2.0/keys`) {
      return Response.json({ keys: [
        { ...jwk, kid: "azure", issuer: `${microsoft}/{tenantid}/v2.0` },
        { ...jwk, kid: "personal", issuer: `${microsoft}/${personal}/v2.0` }
      ] });
    }
    const provider = url === "https://oauth2.googleapis.com/token" ? "google" : "azure";
    if (provider === "azure") assert.equal(url, `${microsoft}/common/oauth2/v2.0/token`);
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.deepEqual(Object.fromEntries(options.body), {
      grant_type: "authorization_code", client_id: `${provider}-id`, client_secret: `${provider}-secret`,
      redirect_uri: callback, code: exchange.code, code_verifier: exchange.verifier
    });
    return idToken ? Response.json({ id_token: idToken }) : Response.json({ error: "invalid_grant" }, { status: 400 });
  });

  async function signIn(provider, claims, kid = provider, signingKey = privateKey) {
    idToken = await new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid }).sign(signingKey);
    return exchangeIdentity(provider, callback, exchange);
  }

  await t.test("checks Google signature, issuer, audience, expiry, nonce and verified email", async () => {
    assert.deepEqual(await signIn("google", google), { subject: google.sub, email: google.email });
    const wrongKey = await generateKeyPair("RS256");
    await assert.rejects(signIn("google", google, "google", wrongKey.privateKey), { code: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" });
    for (const claims of [
      { iss: "https://example.org" }, { aud: "another-id" }, { azp: "another-client" },
      { exp: now - 1 }, { exp: undefined }, { iat: now + 3600 }, { sub: "" },
      { nonce: "other" }, { email_verified: false }, { email_verified: "false" }, { email: undefined }
    ]) {
      await assert.rejects(signIn("google", { ...google, ...claims }));
    }
  });

  await t.test("scopes Microsoft identities to the tenant and signing key issuer", async () => {
    assert.deepEqual(await signIn("azure", azure), { subject: `${work}:ms-sub`, email: "" });
    const consumer = { ...azure, tid: personal, iss: `${microsoft}/${personal}/v2.0`, email: google.email };
    assert.deepEqual(await signIn("azure", consumer, "personal"), {
      subject: `${personal}:ms-sub`, email: google.email
    });
    await assert.rejects(signIn("azure", azure, "personal"), /signing key issuer/);
    await assert.rejects(signIn("azure", { ...azure, tid: personal }), /tenant/);
    await assert.rejects(signIn("azure", { ...azure, tid: "common", iss: `${microsoft}/common/v2.0` }), /tenant/);
  });

  await t.test("rejects failed token exchanges without exposing the response", async () => {
    idToken = null;
    await assert.rejects(exchangeIdentity("google", callback, exchange), /provider rejected/);
  });
});
