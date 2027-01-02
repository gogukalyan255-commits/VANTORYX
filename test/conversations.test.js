import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import conversations from "../api/conversations.js";
import { issueSession, providerAccount } from "../lib/password-auth.js";
import { getPool } from "../lib/postgres.js";
import {
  createWorkspace, ensureWorkspaceSchema, loadWorkspaceMessages, saveConversationTurn, validateConversation
} from "../lib/postgres-workspaces.js";

test("private conversation storage and API", async t => {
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
  const alice = await providerAccount("google", { subject: "alice", email: "alice@example.org" });
  const bob = await providerAccount("google", { subject: "bob", email: "bob@example.org" });
  let cookie;
  await issueSession({ headers: {} }, {
    setHeader(name, values) { cookie = values[0].split(";")[0]; }
  }, alice);

  // Seed the original schema with turns that predate conversation support.
  await db.exec(`
    CREATE TABLE vantoryx.workspaces (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL UNIQUE REFERENCES vantoryx.accounts(id) ON DELETE CASCADE,
      name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE vantoryx.workspace_turns (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      workspace_id uuid NOT NULL REFERENCES vantoryx.workspaces(id) ON DELETE CASCADE,
      prompt text NOT NULL, reply text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  const { rows: [workspace] } = await db.query(
    "INSERT INTO vantoryx.workspaces (owner_id, name) VALUES ($1, 'My workspace') RETURNING id", [alice.id]
  );
  const workspaceId = workspace.id;
  await db.query(`
    INSERT INTO vantoryx.workspace_turns (workspace_id, prompt, reply) VALUES ($1, 'A', 'B'), ($1, 'C', 'D')
  `, [workspaceId]);
  await ensureWorkspaceSchema();
  const coldStart = await import("../lib/postgres-workspaces.js?cold-start");
  await coldStart.ensureWorkspaceSchema();
  const other = await createWorkspace(bob.id, "Bob");
  const foreign = await saveConversationTurn(bob.id, other.id, null, "Bob's question", "Bob's answer");

  async function api({ id, workspace = workspaceId, body, origin = "http://localhost", auth = cookie, status = 200 } = {}) {
    const params = new URLSearchParams({ workspace_id: workspace });
    if (id !== undefined) params.set("id", id);
    const req = {
      method: body ? "POST" : "GET", url: "/api/conversations?" + params,
      headers: { cookie: auth, host: "localhost", origin, "content-type": "application/json" },
      body: body && { workspaceId: workspace, id, ...body }
    };
    const res = {
      setHeader() {},
      status(value) { this.code = value; return this; },
      json(data) { this.data = data; }
    };
    await conversations(req, res);
    assert.equal(res.code, status, JSON.stringify(res.data));
    return res.data;
  }

  await t.test("cold starts preserve old turns exactly once, grouped into their original workspace", async () => {
    const { conversations } = await api();
    assert.equal(conversations.length, 1);
    const history = await api({ id: conversations[0].id });
    assert.deepEqual(history.messages.map(m => m.content), ["A", "B", "C", "D"]);
    assert.deepEqual(await loadWorkspaceMessages(alice.id, workspaceId), history.messages);
  });

  await t.test("invalid, anonymous, cross-origin and foreign chat operations fail", async () => {
    await api({ auth: "", status: 401 });
    await api({ workspace: "bad", status: 400 });
    await api({ id: "bad", status: 400 });
    await api({ workspace: other.id, status: 404 });
    await api({ id: foreign.id, status: 404 });
    await api({ id: foreign.id, workspace: other.id, status: 404 });
    await api({ id: foreign.id, body: { action: "pin", pinned: "yes" }, status: 400 });
    await api({ id: foreign.id, body: { action: "rename", title: "  " }, status: 400 });
    await api({ id: foreign.id, body: { action: "delete" }, origin: "https://example.org", status: 403 });
    for (const body of [{ action: "delete" }, { action: "rename", title: "Other" }, { action: "pin", pinned: true }]) {
      await api({ id: foreign.id, body, status: 404 });
      await api({ id: foreign.id, workspace: other.id, body, status: 404 });
    }
    await assert.rejects(validateConversation(alice.id, workspaceId, foreign.id), { status: 404 });
    await assert.rejects(validateConversation(alice.id, other.id, ""), { status: 404 });
    await assert.rejects(saveConversationTurn(alice.id, other.id, null, "A", "B"), { status: 404 });
    await assert.rejects(saveConversationTurn(alice.id, workspaceId, foreign.id, "A", "B"), { status: 404 });
    await assert.rejects(saveConversationTurn(alice.id, other.id, foreign.id, "Bob's question", "B", { replaceLast: true }), { status: 404 });
  });

  await t.test("chat creation, ordering, pin, rename, regenerate, source persistence and deletion", async () => {
    const save = (id, prompt, reply, options) => saveConversationTurn(alice.id, workspaceId, id, prompt, reply, options);
    const first = await save("", "New\n  question", "First");
    const second = await save(null, "Another chat", "Independent reply");
    assert.equal(first.title, "New question");
    assert.equal((await api()).conversations[0].id, second.id);
    assert.deepEqual(await api({ id: first.id, body: { action: "pin", pinned: true } }), { ok: true });
    await api({ id: first.id, body: { action: "rename", title: "Research" } });
    assert.equal((await api()).conversations[0].id, first.id);
    await api({ id: first.id, body: { action: "pin", pinned: false } });
    assert.equal((await api()).conversations[0].id, second.id);
    const sources = [{ url: "https://example.org/path", title: "Example" }];
    const chat = await save(first.id, "Follow-up", "Original", { sources });
    assert.equal(chat.title, "Research");
    assert.equal((await api()).conversations[0].id, first.id);
    assert.deepEqual((await api({ id: first.id })).messages.at(-1).sources, sources);
    await assert.rejects(save(null, "A", "B", { replaceLast: true }), { status: 409 });
    await assert.rejects(save(first.id, "New\n  question", "Wrong", { replaceLast: true }), { status: 409 });
    const replacement = { url: "https://example.org/new", title: "New source" };
    await save(first.id, "Follow-up", "Replacement", {
      replaceLast: true, sources: [replacement, { url: "javascript:alert(1)", title: "Bad" }]
    });
    const { messages } = await api({ id: first.id });
    assert.deepEqual(messages.map(m => m.content), ["New\n  question", "First", "Follow-up", "Replacement"]);
    assert.deepEqual(messages.at(-1).sources, [replacement]);
    assert.equal((await api({ id: second.id })).messages.length, 2);
    await api({ id: first.id, body: { action: "delete" } });
    await api({ id: first.id, status: 404 });
    await assert.rejects(save(first.id, "Late", "Reply"), { status: 404 });
    const turns = await db.query("SELECT id FROM vantoryx.workspace_turns WHERE conversation_id = $1", [first.id]);
    assert.equal(turns.rows.length, 0);
    assert.equal((await api()).conversations.length, 2);
  });
});
