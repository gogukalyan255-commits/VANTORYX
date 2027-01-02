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
const authIntro = document.querySelector("#auth-intro");
const authEmail = document.querySelector("#account-email");
const authPassword = document.querySelector("#account-password");
const passwordToggle = document.querySelector("#password-toggle");
const providerButtons = document.querySelectorAll("[data-provider]");
const continueGuest = document.querySelector("#continue-guest");
const accountTitle = document.querySelector("#account-title");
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
let authMode = "login";
let accountReady = false;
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
  if (text && accountDialog.open) accountMessage.scrollIntoView({ block: "nearest" });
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

function showPassword(visible) {
  authPassword.type = visible ? "text" : "password";
  passwordToggle.textContent = visible ? "Hide" : "Show";
  passwordToggle.setAttribute("aria-label", visible ? "Hide password" : "Show password");
}

function updateAuthForm() {
  if (!accountReady) return;
  const methods = config.accountsEnabled ? config.authProviders || {} : {};
  const emailEnabled = Boolean(methods.email);
  const socialEnabled = Boolean(methods.google || methods.azure);
  const canSignUp = emailEnabled && config.emailSignupEnabled !== false;
  if (!canSignUp) authMode = "login";
  const signingUp = authMode === "signup";
  accountTitle.textContent = signingUp ? "Create your account" : "Sign in";
  if (!emailEnabled && !socialEnabled) {
    authIntro.textContent = "Sign-in is unavailable right now. You can still chat as a guest.";
  } else if (!emailEnabled) {
    authIntro.textContent = "Choose an available provider. Email and password sign-in is unavailable.";
  } else if (!socialEnabled) {
    authIntro.textContent = "Use your email and password. Google and Microsoft are unavailable.";
  } else if (signingUp) {
    authIntro.textContent = "Choose a provider or create an account with your email.";
  } else if (methods.google && methods.azure) {
    authIntro.textContent = "Use Google, Microsoft or your email and password.";
  } else {
    authIntro.textContent = `Use ${methods.google ? "Google" : "Microsoft"} or your email and password.`;
  }
  for (const button of providerButtons) {
    const enabled = Boolean(methods[button.dataset.provider]);
    button.disabled = busy || !enabled;
    button.title = enabled ? "" : "This sign-in method is unavailable.";
  }
  continueGuest.hidden = emailEnabled || socialEnabled;
  document.querySelector("#email-unavailable").hidden = emailEnabled;
  authForm.hidden = !emailEnabled;
  document.querySelector(".auth-divider").textContent = socialEnabled ? "or use email" : "Email and password";
  authModeToggle.hidden = !canSignUp;
  for (const control of [authModeToggle, authSubmit, authEmail, authPassword, passwordToggle]) {
    control.disabled = busy || !emailEnabled;
  }
  authPassword.autocomplete = signingUp ? "new-password" : "current-password";
  authPassword.minLength = signingUp ? 12 : 1;
  document.querySelector("#password-hint").hidden = !signingUp;
  authSubmit.textContent = signingUp ? "Create account" : "Sign in";
  authModeToggle.textContent = signingUp ? "Already have an account? Sign in" : "New here? Create an account";
}

function updateSignedInPanel() {
  const authenticated = Boolean(signedInUser);
  authPanel.hidden = authenticated;
  signedInPanel.hidden = !authenticated;
  accountButton.textContent = authenticated ? "Account" : "Sign in";

  if (!authenticated) {
    updateAuthForm();
    return;
  }

  accountTitle.textContent = "Your account";
  document.querySelector("#signed-in-email").textContent = signedInUser.email || "Microsoft account";
  const storageEnabled = config.storageEnabled !== false;
  workspaceBar.hidden = !storageEnabled;
  workspaceForm.hidden = !storageEnabled;
  if (!storageEnabled) {
    subscriptionSummary.textContent = "Workspace storage is unavailable. Your chats won’t be saved.";
    planOptions.hidden = manageSubscriptionButton.hidden = true;
    return;
  }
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
  if (!signedInUser || config.storageEnabled === false) {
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
  await loadWorkspaces();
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

async function startOAuth(provider) {
  if (busy || !config.accountsEnabled || !config.authProviders?.[provider]) return;
  busy = true;
  authPassword.value = "";
  showPassword(false);
  updateAuthForm();
  setAccountMessage(`Opening ${provider === "google" ? "Google" : "Microsoft"}…`);
  try {
    const { url } = await requestJson("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "oauth", provider })
    });
    const destination = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"];
    const localDev = local.includes(window.location.hostname) && local.includes(destination.hostname);
    if (destination.protocol !== "https:" && !(localDev && destination.protocol === "http:")) {
      throw new Error("Cannot open the sign-in page. Try again later.");
    }
    window.location.assign(destination.href);
  } catch (error) {
    busy = false;
    updateAuthForm();
    setAccountMessage(error.message, "error");
  }
}

async function submitAccount(event) {
  event.preventDefault();
  if (busy || authForm.hidden) return;
  busy = true;
  showPassword(false);
  updateAuthForm();
  setAccountMessage(authMode === "signup" ? "Creating account…" : "Signing in…");
  try {
    const data = await requestJson("/api/auth", {
      method: "POST",
      body: JSON.stringify({
        action: authMode,
        email: authEmail.value.trim(),
        password: authPassword.value
      })
    });
    authPassword.value = "";
    if (data.confirmationRequired) {
      authMode = "login";
      setAccountMessage("Check your inbox. Open the confirmation link in this browser to finish signing in.", "success");
    } else {
      if (!data.user?.id) throw new Error("Sign-in could not be confirmed. Please try again.");
      authForm.reset();
      authMode = "login";
      signedInUser = data.user;
      setAccountMessage("Signed in.", "success");
      await loadWorkspaces();
    }
  } catch (error) {
    setAccountMessage(error.message, "error");
  } finally {
    busy = false;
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
continueGuest.addEventListener("click", () => accountDialog.close());
accountDialog.addEventListener("close", () => {
  authPassword.value = "";
  showPassword(false);
  if (!busy) {
    setAccountMessage("");
    authMode = "login";
    updateSignedInPanel();
  }
});
for (const button of providerButtons) {
  button.addEventListener("click", () => startOAuth(button.dataset.provider));
}
passwordToggle.addEventListener("click", () => showPassword(authPassword.type === "password"));
authForm.addEventListener("submit", submitAccount);
authModeToggle.addEventListener("click", () => {
  authMode = authMode === "signup" ? "login" : "signup";
  authPassword.value = "";
  showPassword(false);
  setAccountMessage("");
  updateAuthForm();
  authEmail.focus();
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
  const current = new URL(window.location.href);
  const auth = current.searchParams.get("auth");
  const checkout = current.searchParams.get("checkout");
  // Never accept session credentials from a URL. Clear any old confirmation links.
  const legacy = /(?:^#|&)(?:access_token|refresh_token|error_description)=/.test(current.hash);
  if (auth || checkout || legacy) {
    current.searchParams.delete("auth");
    current.searchParams.delete("checkout");
    if (legacy) current.hash = "";
    window.history.replaceState({}, "", current.href);
  }
  checkHealth();
  await loadConfig();
  let syncFailed = false;
  try {
    await syncAccount();
  } catch {
    syncFailed = true;
  } finally {
    accountReady = true;
    updateSignedInPanel();
  }
  if (syncFailed && signedInUser) {
    workspaceBar.hidden = true;
    setAccountMessage("You’re signed in, but your workspaces could not load. Reload to try again.", "error");
  } else if (auth === "success" && signedInUser) {
    setAccountMessage("Signed in successfully.", "success");
  } else if (auth === "confirmed" && !signedInUser) {
    setAccountMessage("If you confirmed your email in another browser, sign in with your password here.");
  } else if (auth === "cancelled") {
    setAccountMessage("Sign-in was cancelled. You can try again.");
  } else if (auth === "error" || auth === "success" || legacy) {
    setAccountMessage("Sign-in could not be completed. Try again in this browser.", "error");
  } else if (checkout === "success") {
    setAccountMessage("Checkout completed. Pro access will appear after Stripe confirms the subscription.", "success");
    await syncAccount().catch(() => {});
  } else if (checkout === "cancelled") {
    setAccountMessage("Checkout was cancelled. No subscription was started.");
  } else {
    return;
  }
  if (!accountDialog.open) accountDialog.showModal();
}

window.addEventListener("pageshow", (event) => {
  // Going back from a provider may restore the page with its buttons still disabled.
  if (event.persisted && busy && !signedInUser) {
    busy = false;
    setAccountMessage("");
    updateAuthForm();
  }
});

initialize();
