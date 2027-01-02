import { databaseRequest } from "./supabase.js";

const ACTIVE_STATUSES = new Set(["active", "trialing"]);

export async function getSubscription(userId) {
  const rows = await databaseRequest("billing_subscriptions", {
    query: {
      select: "stripe_customer_id,stripe_subscription_id,status,plan_key,current_period_end,cancel_at_period_end,updated_at",
      user_id: `eq.${userId}`,
      order: "updated_at.desc",
      limit: "1"
    }
  });
  const subscription = Array.isArray(rows) ? rows[0] || null : null;
  return {
    subscription,
    isPro: Boolean(subscription && ACTIVE_STATUSES.has(subscription.status))
  };
}

export async function listWorkspaces(userId) {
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
  const [workspaces, entitlement] = await Promise.all([listWorkspaces(userId), getSubscription(userId)]);
  if (!entitlement.isPro && workspaces.length >= 1) {
    throw Object.assign(new Error("The free account includes one workspace. Pro unlocks unlimited workspaces."), { status: 403 });
  }
  const created = await databaseRequest("workspaces", {
    method: "POST",
    query: { select: "id,name,created_at" },
    body: { owner_id: userId, name: cleanName },
    prefer: "return=representation"
  });
  if (!Array.isArray(created) || !created[0]) {
    throw Object.assign(new Error("Workspace could not be created."), { status: 503 });
  }
  return created[0];
}

export async function loadWorkspaceMessages(userId, workspaceId) {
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
