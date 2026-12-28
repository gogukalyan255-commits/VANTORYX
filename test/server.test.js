import test from "node:test";
import assert from "node:assert/strict";

test("health endpoint and invalid chat request behave correctly", async () => {
  const { server } = await import("../server.js");
  await new Promise((resolve) => server.listening ? resolve() : server.once("listening", resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const healthResponse = await fetch(`${base}/api/health`);
    const health = await healthResponse.json();
    assert.equal(healthResponse.status, 200);
    assert.equal(health.status, "ok");
    assert.equal(health.service, "VANTORYX NEXUS");

    const chatResponse = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid"
    });
    const chat = await chatResponse.json();
    assert.equal(chatResponse.status, 400);
    assert.match(chat.error, /valid JSON/i);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
