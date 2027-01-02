const form = document.querySelector("#chat-form");
const input = document.querySelector("#prompt");
const sendButton = document.querySelector("#send");
const messagesEl = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");
const statusText = document.querySelector("#service-status");
const accountButton = document.querySelector("#account-button");
const accountDialog = document.querySelector("#account-dialog");
const accountMessage = document.querySelector("#account-message");
const authPanel = document.querySelector("#auth-panel");
const signedInPanel = document.querySelector("#signed-in-panel");
const authForm = document.querySelector("#auth-form");
const authSubmit = document.querySelector("#auth-submit");
const authModeToggle = document.querySelector("#auth-mode-toggle");
const workspaceBar = document.querySelector("#workspace-bar");
const workspaceSelect = document.querySelector("#workspace-select");
const workspaceForm = document.querySelector("#workspace-form");
const workspaceName = document.querySelector("#workspace-name");
const workspaceCreate = document.querySelector("#workspace-create");
const workspacePlanStatus = document.querySelector("#workspace-plan-status");
const subscriptionSummary = document.querySelector("#subscription-summary");
const planOptions = document.querySelector("#plan-options");
const manageSubscriptionButton = document.querySelector("#manage-subscription");

let history = [];
let authMode = "signup";
let config = { accountsEnabled: false, billingEnabled: false, plans: [] };
let signedInUser = null;
let workspaces = [];
let activeWorkspaceId = null;
let isPro = false;
let busy = false;

function addMessage(role, content, extraClass = "") {
  const node = document.createElement("div");
  node.className = `message ${role} ${extraClass}`.trim();
  node.textContent = content;
  messagesEl.appendChild(node);
  node.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return node;
}

function setAccountMessage(text = "", kind = "") {
  accountMessage.textContent = text;
  accountMessage.className = `account-message ${kind}`.trim();
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}

async function checkHealth() {
  try {
    const data = await requestJson("/api/health");
    statusText.textContent = data.aiConfigured ? "Free AI enabled" : "AI service unavailable";
    document.querySelector(".status-dot").classList.toggle("ok", Boolean(data.aiConfigured));
  } catch {
    statusText.textContent = "Service unavailable";
  }
}

function updateAuthForm() {
  const signingUp = authMode === "signup";
  document.querySelector("#account-title").textContent = signingUp ? "Create your account" : "Sign in";
  document.querySelector("#account-password").autocomplete = signingUp ? "new-password" : "current-password";
  authSubmit.textContent = signingUp ? "Create account" : "Sign in";
  authModeToggle.textContent = signingUp ? "Already have an account? Sign in" : "New here? Create an account";
}

function updateSignedInPanel() {
  const authenticated = Boolean(signedInUser);
  authPanel.hidden = authenticated || !config.accountsEnabled;
  signedInPanel.hidden = !authenticated;
  accountButton.textContent = authenticated ? "Account" : "Sign in";

  if (!config.accountsEnabled && !authenticated) {
    authForm.hidden = true;
    authModeToggle.hidden = true;
    setAccountMessage("Account setup is pending. The site owner needs to connect Supabase Auth and workspace storage.");
    return;
  }
  authForm.hidden = false;
  authModeToggle.hidden = false;

  if (!authenticated) {
    setAccountMessage("");
    updateAuthForm();
    return;
  }

  document.querySelector("#signed-in-email").textContent = signedInUser.email || "";
  workspaceBar.hidden = false;
  const active = workspaces.find((workspace) => workspace.id === activeWorkspaceId);
  workspacePlanStatus.textContent = isPro ? "Pro" : "Free";
  subscriptionSummary.textContent = isPro
    ? `Pro ${signedInPanel.dataset.plan || "subscription"} · unlimited saved workspaces`
    : "Free plan · 1 saved workspace";
  workspaceCreate.disabled = busy || (!isPro && workspaces.length >= 1);
  workspaceName.disabled = busy || (!isPro && workspaces.length >= 1);
  if (!isPro && workspaces.length >= 1) {
    workspaceName.placeholder = "Pro unlocks more workspaces";
  } else {
    workspaceName.placeholder = "Workspace name";
  }

  planOptions.hidden = isPro;
  manageSubscriptionButton.hidden = !isPro;
  for (const button of document.querySelectorAll("[data-plan]")) {
    const plan = config.plans.find((item) => item.id === button.dataset.plan);
    button.disabled = !config.billingEnabled || busy;
    button.textContent = plan ? `${plan.name} · ${plan.displayPrice}` : `${button.dataset.plan === "yearly" ? "Yearly" : "Monthly"} · Setup pending`;
  }
  if (active) workspacePlanStatus.textContent = isPro ? "Pro workspace" : "Free workspace";
}

async function loadWorkspaceMessages(workspaceId) {
  activeWorkspaceId = workspaceId;
  history = [];
  messagesEl.replaceChildren();
  if (!workspaceId) {
    welcome.hidden = false;
    return;
  }
  try {
    const data = await requestJson(`/api/workspace-messages?workspace_id=${encodeURIComponent(workspaceId)}`);
    history = (data.messages || []).map(({ role, content }) => ({ role, content }));
    for (const message of history) addMessage(message.role, message.content);
    welcome.hidden = history.length > 0;
  } catch (error) {
    welcome.hidden = true;
    addMessage("assistant", error.message, "error");
  }
}

async function loadWorkspaces() {
  if (!signedInUser) {
    workspaceBar.hidden = true;
    workspaces = [];
    activeWorkspaceId = null;
    return;
  }
  const data = await requestJson("/api/workspaces");
  workspaces = data.workspaces || [];
  isPro = Boolean(data.isPro);
  signedInPanel.dataset.plan = data.subscription?.plan || "subscription";
  if (workspaces.length === 0) {
    const created = await requestJson("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name: "My workspace" })
    });
    workspaces = [created.workspace];
  }
  workspaceSelect.replaceChildren();
  for (const workspace of workspaces) {
    const option = document.createElement("option");
    option.value = workspace.id;
    option.textContent = workspace.name;
    workspaceSelect.appendChild(option);
  }
  if (!workspaces.some((workspace) => workspace.id === activeWorkspaceId)) {
    activeWorkspaceId = workspaces[0]?.id || null;
  }
  workspaceSelect.value = activeWorkspaceId || "";
  updateSignedInPanel();
  await loadWorkspaceMessages(activeWorkspaceId);
}

async function syncAccount() {
  const data = await requestJson("/api/auth");
  config.accountsEnabled = Boolean(data.accountsEnabled);
  signedInUser = data.user || null;
  updateSignedInPanel();
  if (signedInUser) await loadWorkspaces();
  else await loadWorkspaces();
}

async function loadConfig() {
  try {
    config = await requestJson("/api/config");
    updateSignedInPanel();
  } catch {
    config = { accountsEnabled: false, billingEnabled: false, plans: [] };
  }
}

async function submitPrompt(text) {
  const clean = text.trim();
  if (!clean || sendButton.disabled) return;
  welcome.hidden = true;
  addMessage("user", clean);
  history.push({ role: "user", content: clean });
  input.value = "";
  sendButton.disabled = true;
  sendButton.querySelector("span").textContent = "Thinking";
  const loading = addMessage("assistant", "NEXUS is working…");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-20), ...(signedInUser && activeWorkspaceId ? { workspaceId: activeWorkspaceId } : {}) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The request could not be completed.");
    loading.textContent = data.answer;
    history.push({ role: "assistant", content: data.answer });
    if (signedInUser && activeWorkspaceId && !data.saved) {
      addMessage("assistant", "This reply could not be saved to your workspace. You can still copy it from this page.", "error");
    }
  } catch (error) {
    loading.classList.add("error");
    loading.textContent = error.message || "Something went wrong. Please try again.";
    history.pop();
  } finally {
    sendButton.disabled = false;
    sendButton.querySelector("span").textContent = "Send";
    input.focus();
  }
}

async function submitAccount(event) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  updateSignedInPanel();
  authSubmit.disabled = true;
  setAccountMessage(authMode === "signup" ? "Creating account…" : "Signing in…");
  try {
    const data = await requestJson("/api/auth", {
      method: "POST",
      body: JSON.stringify({
        action: authMode,
        email: document.querySelector("#account-email").value,
        password: document.querySelector("#account-password").value
      })
    });
    authForm.reset();
    if (data.confirmationRequired) {
      authMode = "login";
      updateAuthForm();
      setAccountMessage(data.message || "Check your email, then sign in.", "success");
    } else {
      signedInUser = data.user;
      setAccountMessage("Signed in.", "success");
      await loadWorkspaces();
    }
    updateSignedInPanel();
  } catch (error) {
    setAccountMessage(error.message, "error");
  } finally {
    busy = false;
    authSubmit.disabled = false;
    updateSignedInPanel();
  }
}

async function createWorkspace(event) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  workspaceCreate.disabled = true;
  try {
    const data = await requestJson("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name: workspaceName.value })
    });
    workspaceName.value = "";
    await loadWorkspaces();
    workspaceSelect.value = data.workspace.id;
    await loadWorkspaceMessages(data.workspace.id);
    setAccountMessage("Workspace created.", "success");
  } catch (error) {
    setAccountMessage(error.message, "error");
  } finally {
    busy = false;
    updateSignedInPanel();
  }
}

async function startCheckout(plan) {
  if (busy) return;
  busy = true;
  updateSignedInPanel();
  setAccountMessage("Opening secure Stripe Checkout…");
  try {
    const data = await requestJson("/api/billing", {
      method: "POST",
      body: JSON.stringify({ action: "checkout", plan })
    });
    window.location.assign(data.url);
  } catch (error) {
    setAccountMessage(error.message, "error");
    busy = false;
    updateSignedInPanel();
  }
}

async function openSubscriptionManager() {
  if (busy) return;
  busy = true;
  setAccountMessage("Opening Stripe subscription management…");
  try {
    const data = await requestJson("/api/billing", {
      method: "POST",
      body: JSON.stringify({ action: "portal" })
    });
    window.location.assign(data.url);
  } catch (error) {
    setAccountMessage(error.message, "error");
    busy = false;
  }
}

accountButton.addEventListener("click", () => accountDialog.showModal());
document.querySelector("#account-close").addEventListener("click", () => accountDialog.close());
authForm.addEventListener("submit", submitAccount);
authModeToggle.addEventListener("click", () => {
  authMode = authMode === "signup" ? "login" : "signup";
  setAccountMessage("");
  updateAuthForm();
});
workspaceForm.addEventListener("submit", createWorkspace);
workspaceSelect.addEventListener("change", () => loadWorkspaceMessages(workspaceSelect.value));
document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await requestJson("/api/auth", { method: "POST", body: JSON.stringify({ action: "logout" }) });
    signedInUser = null;
    isPro = false;
    workspaces = [];
    activeWorkspaceId = null;
    history = [];
    messagesEl.replaceChildren();
    welcome.hidden = false;
    workspaceBar.hidden = true;
    setAccountMessage("Signed out.", "success");
    updateSignedInPanel();
  } catch (error) {
    setAccountMessage(error.message, "error");
  }
});
for (const button of document.querySelectorAll("[data-plan]")) {
  button.addEventListener("click", () => startCheckout(button.dataset.plan));
}
manageSubscriptionButton.addEventListener("click", openSubscriptionManager);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submitPrompt(input.value);
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.dataset.prompt;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
});

async function initialize() {
  await Promise.all([checkHealth(), loadConfig()]);
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  let confirmationMessage = "";
  if (accessToken || refreshToken) {
    if (config.accountsEnabled && accessToken && refreshToken) {
      try {
        await requestJson("/api/auth", {
          method: "POST",
          body: JSON.stringify({ action: "confirm", accessToken, refreshToken })
        });
        confirmationMessage = "Email confirmed. Your account is ready.";
      } catch (error) {
        confirmationMessage = error.message;
      }
    }
    window.history.replaceState({}, "", window.location.pathname + window.location.search);
  }
  try {
    await syncAccount();
  } catch {
    workspaceBar.hidden = true;
    updateSignedInPanel();
  }
  if (confirmationMessage) {
    setAccountMessage(confirmationMessage, confirmationMessage.includes("ready") ? "success" : "error");
    accountDialog.showModal();
  }
  const checkout = new URLSearchParams(window.location.search).get("checkout");
  if (checkout === "success") {
    setAccountMessage("Checkout completed. Pro access will appear after Stripe confirms the subscription.", "success");
    accountDialog.showModal();
    await syncAccount().catch(() => {});
    window.history.replaceState({}, "", window.location.pathname);
  } else if (checkout === "cancelled") {
    setAccountMessage("Checkout was cancelled. No subscription was started.");
    accountDialog.showModal();
    window.history.replaceState({}, "", window.location.pathname);
  }
}

initialize();
