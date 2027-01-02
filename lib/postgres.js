import pg from "pg";

let pool;

function connectionString() {
  return [
    process.env.STORAGE_DATABASE_URL_POOLED,
    process.env.STORAGE_POSTGRES_URL,
    process.env.STORAGE_DATABASE_URL
  ].find(value => /^postgres(?:ql)?:\/\//i.test(value || ""));
}

export function usePostgres() {
  // Keep identities in a single store, even if another integration is added later.
  return Boolean(connectionString()) && process.env.ACCOUNT_STORE !== "supabase";
}

export function getPool() {
  if (!usePostgres()) throw new Error("Account database unavailable.");
  if (!pool) {
    const url = new URL(connectionString());
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      url.searchParams.set("sslmode", "verify-full");
    }
    pool = new pg.Pool({
      connectionString: url.toString(), max: 3, idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000, query_timeout: 12000, allowExitOnIdle: true
    });
    pool.on("error", error => console.error("Database connection closed", error.code));
  }
  return pool;
}
