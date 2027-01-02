import { databaseRequest } from "./supabase.js";
import { usePostgres } from "./postgres.js";
import * as postgres from "./postgres-workspaces.js";

const ACTIVE_STATUSES = new Set(["active", "trialing"]);

export async function getSubscription(userId) {
  if (usePostgres()) return { subscription: null, isPro: false };
  const rows = await databaseRequest("billing_subscriptions", {
    query: {
      select: "stripe_customer_id,stripe_subscription_id,status,plan_key,current_period_end,cancel_at_period_end,updated_at",
      user_id: `eq.${userId}`,
      order: "updated_at.desc",
      limit: "100"
    }
  });
  const subscription = Array.isArray(rows)
    ? rows.find((row) => ACTIVE_STATUSES.has(row.status) && ["monthly", "yearly"].includes(row.plan_key)) || rows[0] || null
    : null;
  return {
    subscription,
    isPro: Boolean(subscription && ACTIVE_STATUSES.has(subscription.status) && ["monthly", "yearly"].includes(subscription.plan_key))
  };
}

export async function listWorkspaces(userId) {
  if (usePostgres()) return postgres.listWorkspaces(userId);
  const rows = await databaseRequest("workspaces", {
    query: {
      select: "id,name,created_at",
      owner_id: `eq.${userId}`,
      order: "created_at.asc"
    }
  });
  return Array.isArray(rows) ? rows : [];
}

export async function getOwnedWorkspace(userId, workspaceId) {
  if (usePostgres()) return postgres.getOwnedWorkspace(userId, workspaceId);
  const rows = await databaseRequest("workspaces", {
    query: {
      select: "id,name,owner_id",
      id: `eq.${workspaceId}`,
      owner_id: `eq.${userId}`,
      limit: "1"
    }
  });
  const workspace = Array.isArray(rows) ? rows[0] : null;
  if (!workspace) throw Object.assign(new Error("Workspace not found for this account."), { status: 404 });
  return workspace;
}

export async function createWorkspace(userId, name) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (cleanName.length < 1 || cleanName.length > 80) {
    throw Object.assign(new Error("Workspace names must be 1–80 characters."), { status: 400 });
  }
  if (usePostgres()) return postgres.createWorkspace(userId, cleanName);
  const created = await databaseRequest("rpc/create_workspace_for_user", {
    method: "POST",
    body: { p_user_id: userId, p_name: cleanName },
    prefer: "return=representation"
  });
  if (!Array.isArray(created) || !created[0]) {
    throw Object.assign(new Error("The free account includes one workspace. Pro unlocks unlimited workspaces."), { status: 403 });
  }
  return created[0];
}

export async function loadWorkspaceMessages(userId, workspaceId) {
  if (usePostgres()) return postgres.loadWorkspaceMessages(userId, workspaceId);
  await getOwnedWorkspace(userId, workspaceId);
  const rows = await databaseRequest("workspace_messages", {
    query: {
      select: "role,content,created_at",
      workspace_id: `eq.${workspaceId}`,
      user_id: `eq.${userId}`,
      order: "created_at.desc",
      limit: "100"
    }
  });
  return Array.isArray(rows) ? rows.reverse() : [];
}

export async function saveWorkspaceTurn(userId, workspaceId, userMessage, assistantMessage) {
  if (usePostgres()) return postgres.saveWorkspaceTurn(userId, workspaceId, userMessage, assistantMessage);
  await getOwnedWorkspace(userId, workspaceId);
  const rows = await databaseRequest("workspace_messages", {
    method: "POST",
    body: [
      { workspace_id: workspaceId, user_id: userId, role: "user", content: userMessage },
      { workspace_id: workspaceId, user_id: userId, role: "assistant", content: assistantMessage }
    ],
    prefer: "return=minimal"
  });
  return rows;
}
