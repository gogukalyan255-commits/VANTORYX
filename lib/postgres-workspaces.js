import { getPool } from "./postgres.js";

let schemaReady;

export function ensureWorkspaceSchema() {
  // The fixed, multi-statement query runs in one implicit transaction. Serialize
  // concurrent cold starts before PostgreSQL creates the tables and indexes.
  schemaReady ??= getPool().query(`
    SELECT pg_advisory_xact_lock(hashtextextended('vantoryx.workspaces.schema', 0));
    CREATE TABLE IF NOT EXISTS vantoryx.workspaces (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id uuid NOT NULL UNIQUE REFERENCES vantoryx.accounts(id) ON DELETE CASCADE,
      name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS vantoryx.workspace_turns (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      workspace_id uuid NOT NULL REFERENCES vantoryx.workspaces(id) ON DELETE CASCADE,
      prompt text NOT NULL CHECK (char_length(prompt) BETWEEN 1 AND 24000),
      reply text NOT NULL CHECK (char_length(reply) BETWEEN 1 AND 24000),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS workspace_turns_history_idx
      ON vantoryx.workspace_turns (workspace_id, id DESC);
  `).catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

async function query(sql, values) {
  try {
    await ensureWorkspaceSchema();
    const { rows } = await getPool().query(sql, values);
    return rows;
  } catch (error) {
    console.error("Workspace database request failed", error.code);
    throw Object.assign(new Error("Workspace storage is temporarily unavailable. Try again shortly."), { status: 503 });
  }
}

function requireWorkspace(rows) {
  if (!rows.length) throw Object.assign(new Error("Workspace not found for this account."), { status: 404 });
  return rows;
}

export function listWorkspaces(userId) {
  return query("SELECT id, name, created_at FROM vantoryx.workspaces WHERE owner_id = $1", [userId]);
}

export async function createWorkspace(userId, name) {
  const rows = await query(`
    INSERT INTO vantoryx.workspaces (owner_id, name) VALUES ($1, $2)
    ON CONFLICT (owner_id) DO NOTHING RETURNING id, name, created_at
  `, [userId, name]);
  if (!rows.length) throw Object.assign(new Error("The free account includes one workspace."), { status: 403 });
  return rows[0];
}

export async function getOwnedWorkspace(userId, workspaceId) {
  const rows = await query(`
    SELECT id, name, owner_id FROM vantoryx.workspaces WHERE owner_id = $1 AND id = $2
  `, [userId, workspaceId]);
  return requireWorkspace(rows)[0];
}

export async function loadWorkspaceMessages(userId, workspaceId) {
  // An empty owned workspace returns one null turn. A missing or foreign one returns no rows.
  const rows = await query(`
    SELECT t.id, t.prompt, t.reply, t.created_at
    FROM vantoryx.workspaces w LEFT JOIN vantoryx.workspace_turns t ON t.workspace_id = w.id
    WHERE w.owner_id = $1 AND w.id = $2 ORDER BY t.id DESC LIMIT 50
  `, [userId, workspaceId]);
  return requireWorkspace(rows).reverse().flatMap(({ id, prompt, reply, created_at }) => id === null ? [] : [
    { role: "user", content: prompt, created_at },
    { role: "assistant", content: reply, created_at }
  ]);
}

export async function saveWorkspaceTurn(userId, workspaceId, userMessage, assistantMessage) {
  const rows = await query(`
    INSERT INTO vantoryx.workspace_turns (workspace_id, prompt, reply)
    SELECT id, $3, $4 FROM vantoryx.workspaces WHERE owner_id = $1 AND id = $2
    RETURNING id
  `, [userId, workspaceId, userMessage, assistantMessage]);
  requireWorkspace(rows);
  return null;
}
