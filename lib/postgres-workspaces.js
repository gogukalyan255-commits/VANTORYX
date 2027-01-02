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
    CREATE TABLE IF NOT EXISTS vantoryx.conversations (
      workspace_id uuid NOT NULL REFERENCES vantoryx.workspaces(id) ON DELETE CASCADE,
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
      pinned boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now(),
      revision bigint NOT NULL DEFAULT 0,
      PRIMARY KEY (workspace_id, id)
    );
    CREATE INDEX IF NOT EXISTS conversations_recent_idx
      ON vantoryx.conversations (workspace_id, pinned DESC, updated_at DESC, id DESC);
    DO $migrate$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_attribute
        WHERE attrelid = 'vantoryx.workspace_turns'::regclass AND attname = 'conversation_id') THEN
        ALTER TABLE vantoryx.workspace_turns
          ADD COLUMN conversation_id uuid,
          ADD COLUMN sources jsonb NOT NULL DEFAULT '[]'::jsonb,
          ADD FOREIGN KEY (workspace_id, conversation_id)
            REFERENCES vantoryx.conversations(workspace_id, id) ON DELETE CASCADE;
      END IF;
    END $migrate$;
    CREATE INDEX IF NOT EXISTS conversation_turns_idx
      ON vantoryx.workspace_turns (workspace_id, conversation_id, id DESC);
    CREATE INDEX IF NOT EXISTS workspace_turns_legacy_idx
      ON vantoryx.workspace_turns (workspace_id) WHERE conversation_id IS NULL;

    -- Old deployments may still finish requests during rollout. Map every legacy
    -- turn to one deterministic chat per workspace, without copying its text.
    INSERT INTO vantoryx.conversations (workspace_id, id, title, updated_at)
      SELECT workspace_id, workspace_id, 'Previous chat', max(created_at)
      FROM vantoryx.workspace_turns WHERE conversation_id IS NULL GROUP BY workspace_id
      ON CONFLICT DO NOTHING;
    UPDATE vantoryx.workspace_turns SET conversation_id = workspace_id WHERE conversation_id IS NULL;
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

const fail = (status, message) => Object.assign(new Error(message), { status });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function checkIds(workspaceId, id, allowNew = false) {
  if (typeof workspaceId !== "string" || !uuid.test(workspaceId)) throw fail(400, "Choose a valid workspace.");
  if (allowNew && (id == null || id === "")) return;
  if (typeof id !== "string" || !uuid.test(id)) throw fail(400, "Choose a valid chat.");
}

function requireChat(rows) {
  if (!rows.length) throw fail(404, "Chat not found in this workspace.");
  return rows[0];
}

export async function validateConversation(userId, workspaceId, id) {
  checkIds(workspaceId, id, true);
  if (!id) return getOwnedWorkspace(userId, workspaceId);
  return requireChat(await query(`
    SELECT c.id FROM vantoryx.conversations c JOIN vantoryx.workspaces w ON w.id = c.workspace_id
    WHERE w.owner_id = $1 AND w.id = $2 AND c.id = $3
  `, [userId, workspaceId, id]));
}

export async function listConversations(userId, workspaceId) {
  checkIds(workspaceId, null, true);
  const rows = await query(`
    SELECT c.id, c.title, c.updated_at, c.pinned
    FROM vantoryx.workspaces w LEFT JOIN vantoryx.conversations c ON c.workspace_id = w.id
    WHERE w.owner_id = $1 AND w.id = $2 ORDER BY c.pinned DESC, c.updated_at DESC, c.id DESC
  `, [userId, workspaceId]);
  return requireWorkspace(rows).filter(row => row.id);
}

export async function loadConversationMessages(userId, workspaceId, id) {
  checkIds(workspaceId, id);
  const rows = await query(`
    SELECT t.id, t.prompt, t.reply, t.sources, t.created_at
    FROM vantoryx.workspaces w JOIN vantoryx.conversations c ON c.workspace_id = w.id
    LEFT JOIN vantoryx.workspace_turns t ON t.workspace_id = w.id AND t.conversation_id = c.id
    WHERE w.owner_id = $1 AND w.id = $2 AND c.id = $3 ORDER BY t.id DESC LIMIT 50
  `, [userId, workspaceId, id]);
  requireChat(rows);
  return rows.reverse().flatMap(({ id, prompt, reply, sources, created_at }) => id === null ? [] : [
    { role: "user", content: prompt, created_at },
    { role: "assistant", content: reply, created_at, ...(sources.length ? { sources } : {}) }
  ]);
}

export async function changeConversation(userId, { workspaceId, id, action, title, pinned }) {
  checkIds(workspaceId, id);
  const params = [userId, workspaceId, id];
  if (action === "delete") {
    requireChat(await query(`
      DELETE FROM vantoryx.conversations c USING vantoryx.workspaces w
      WHERE w.owner_id = $1 AND w.id = $2 AND c.workspace_id = w.id AND c.id = $3 RETURNING c.id
    `, params));
    return;
  }
  if (action === "rename") {
    title = typeof title === "string" ? title.trim() : "";
    if (!title || [...title].length > 100 || title.includes("\0")) throw fail(400, "Use a title of 1–100 characters.");
  } else if (action !== "pin" || typeof pinned !== "boolean") {
    throw fail(400, "Choose a valid chat action.");
  }
  requireChat(await query(`
    UPDATE vantoryx.conversations c SET title = COALESCE($4, c.title), pinned = COALESCE($5, c.pinned)
    FROM vantoryx.workspaces w
    WHERE w.owner_id = $1 AND w.id = $2 AND c.workspace_id = w.id AND c.id = $3 RETURNING c.id
  `, [...params, action === "rename" ? title : null, action === "pin" ? pinned : null]));
}

function safeSources(sources) {
  if (!Array.isArray(sources)) return [];
  return sources.slice(0, 16).flatMap(source => {
    if (typeof source?.url !== "string" || source.url.length > 2048 || !URL.canParse(source.url)) return [];
    const url = new URL(source.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return [];
    const title = typeof source.title === "string" ? source.title.trim().replaceAll("\0", "") : "";
    return [{ url: source.url, title: [...title].slice(0, 500).join("") || url.hostname }];
  });
}

export async function saveConversationTurn(userId, workspaceId, id, prompt, reply, options = {}) {
  checkIds(workspaceId, id, true);
  if ([prompt, reply].some(s => typeof s !== "string" || !s.trim() || s.includes("\0") || [...s].length > 24000)) {
    throw fail(400, "Each message must contain 1–24,000 characters.");
  }
  const sources = JSON.stringify(safeSources(options.sources));
  if (options.replaceLast === true) {
    if (!id) throw fail(409, "Select a saved chat before regenerating a reply.");
    // Checking the revision as we acquire the row lock prevents a concurrent
    // append from changing which turn is last between the read and the write.
    const rows = await query(`
      WITH latest AS (
        SELECT c.revision, t.id, t.prompt FROM vantoryx.workspaces w
        JOIN vantoryx.conversations c ON c.workspace_id = w.id
        JOIN vantoryx.workspace_turns t ON t.workspace_id = w.id AND t.conversation_id = c.id
        WHERE w.owner_id = $1 AND w.id = $2 AND c.id = $3 ORDER BY t.id DESC LIMIT 1
      ), chat AS (
        UPDATE vantoryx.conversations c SET revision = c.revision + 1, updated_at = clock_timestamp()
        FROM latest l WHERE c.workspace_id = $2 AND c.id = $3 AND c.revision = l.revision AND l.prompt = $4
        RETURNING c.id, c.title, c.updated_at, c.pinned, l.id AS turn_id
      )
      UPDATE vantoryx.workspace_turns t SET reply = $5, sources = $6::jsonb
      FROM chat WHERE t.id = chat.turn_id RETURNING chat.id, chat.title, chat.updated_at, chat.pinned
    `, [userId, workspaceId, id, prompt, reply, sources]);
    if (!rows.length) {
      await validateConversation(userId, workspaceId, id);
      throw fail(409, "This chat changed. Reload it before regenerating the last reply.");
    }
    return rows[0];
  }

  const title = [...prompt.trim().replace(/\s+/g, " ")].slice(0, 64).join("");
  // Save a new chat and its first turn in a single statement. Never create an
  // empty chat on a failed save, or recreate a chat deleted during generation.
  const target = id ? `
    UPDATE vantoryx.conversations c SET revision = c.revision + 1, updated_at = clock_timestamp()
    FROM vantoryx.workspaces w
    WHERE w.owner_id = $1 AND w.id = $2 AND c.workspace_id = w.id AND c.id = $3
    RETURNING c.id, c.title, c.updated_at, c.pinned
  ` : `
    INSERT INTO vantoryx.conversations (workspace_id, title)
    SELECT id, $3 FROM vantoryx.workspaces WHERE owner_id = $1 AND id = $2
    RETURNING id, title, updated_at, pinned
  `;
  const rows = await query(`
    WITH chat AS (${target}), saved AS (
      INSERT INTO vantoryx.workspace_turns (workspace_id, conversation_id, prompt, reply, sources)
      SELECT $2, id, $4, $5, $6::jsonb FROM chat
    ) SELECT * FROM chat
  `, [userId, workspaceId, id || title, prompt, reply, sources]);
  return requireChat(rows);
}

// Older clients expect a single transcript. Never mix messages from different chats.
async function latestChat(userId, workspaceId) {
  const rows = await query(`
    SELECT c.id FROM vantoryx.workspaces w LEFT JOIN vantoryx.conversations c ON c.workspace_id = w.id
    WHERE w.owner_id = $1 AND w.id = $2 ORDER BY c.updated_at DESC, c.id DESC LIMIT 1
  `, [userId, workspaceId]);
  return requireWorkspace(rows)[0].id;
}

export async function loadWorkspaceMessages(userId, workspaceId) {
  const id = await latestChat(userId, workspaceId);
  return id ? loadConversationMessages(userId, workspaceId, id) : [];
}

export async function saveWorkspaceTurn(userId, workspaceId, userMessage, assistantMessage) {
  const id = await latestChat(userId, workspaceId);
  await saveConversationTurn(userId, workspaceId, id, userMessage, assistantMessage);
  return null;
}
