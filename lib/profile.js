import { getPool, usePostgres } from "./postgres.js";

const failure = (status, message) => Object.assign(new Error(message), { status });
const unsafeName = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;
let schemaReady;

function ensureProfileSchema() {
  // Auth has already initialized accounts. Avoid locking the table for ALTER
  // on every subsequent cold start.
  schemaReady ??= getPool().query(`
    SELECT pg_advisory_xact_lock(hashtextextended('vantoryx.accounts.schema', 0));
    DO $migrate$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_attribute
        WHERE attrelid = 'vantoryx.accounts'::regclass AND attname = 'display_name') THEN
        ALTER TABLE vantoryx.accounts ADD COLUMN display_name text NOT NULL DEFAULT ''
          CHECK (char_length(display_name) <= 60);
      END IF;
    END $migrate$;
  `).catch(error => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

function cleanName(value) {
  if (value === "") return "";
  if (typeof value !== "string" || unsafeName.test(value)) return null;
  const name = value.trim().normalize("NFC");
  return name && [...name].length <= 60 ? name : null;
}

export function profileUpdate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
      || !Object.hasOwn(body, "displayName") || Object.keys(body).length !== 1) {
    throw failure(400, "Only the display name can be changed.");
  }
  const name = cleanName(body.displayName);
  if (name === null) throw failure(400, "Enter a name of 1–60 characters or clear the field.");
  return name;
}

export async function accountProfile(user, displayName) {
  if (!usePostgres()) {
    if (displayName !== undefined) throw failure(403, "This account's profile is read-only.");
    const metadata = user.user_metadata || {};
    return {
      displayName: cleanName(metadata.display_name ?? metadata.full_name ?? metadata.name) ?? "",
      email: user.email || "",
      provider: user.app_metadata?.provider || "supabase",
      createdAt: user.created_at || null,
      editable: false
    };
  }

  await ensureProfileSchema();
  const pool = getPool();
  const { rows } = displayName === undefined
    ? await pool.query(`
        SELECT display_name, email, provider, created_at FROM vantoryx.accounts WHERE id = $1
      `, [user.id])
    : await pool.query(`
        UPDATE vantoryx.accounts SET display_name = $2 WHERE id = $1
        RETURNING display_name, email, provider, created_at
      `, [user.id, displayName]);
  const account = rows[0];
  if (!account) throw failure(401, "Sign in to continue.");
  return {
    displayName: account.display_name,
    email: account.email,
    provider: account.provider,
    createdAt: account.created_at,
    editable: true
  };
}
