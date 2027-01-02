// The workspace and main composer share one draft. Never put credentials in chat or storage.
const accountHub = (() => {
  const byId = id => document.getElementById(id);
  const sections = [...accountDialog.querySelectorAll("[data-page]")];
  const draft = byId("desk-draft");
  const passwordOptions = byId("password-options");
  const passwordForm = byId("password-form");
  const status = byId("password-status");
  const updatePassword = byId("update-password");
  let page = "identity", owner = null, changing = false;

  function clearPasswords() {
    passwordForm.reset();
    status.textContent = "";
    passwordOptions.open = false;
    authPassword.value = "";
    showPassword(false);
  }

  function preferences() {
    for (const option of accountDialog.querySelectorAll("[data-appearance]")) {
      option.setAttribute("aria-pressed", option.dataset.appearance === document.documentElement.dataset.theme);
    }
    for (const option of accountDialog.querySelectorAll("[data-reply]")) {
      option.setAttribute("aria-pressed", option.dataset.reply === style);
    }
    byId("style-description").textContent = {
      balanced: "Nexus adapts the length of its answers to your question.",
      concise: "Nexus keeps answers short and direct.",
      detailed: "Nexus includes more explanation and examples."
    }[style];
  }

  function leave(action) {
    accountDialog.close();
    action();
  }

  function draftLength() {
    byId("draft-status").textContent = draft.value.length + " / " + draft.maxLength;
    byId("desk-continue").disabled = draft.value.length > draft.maxLength;
  }

  function workspace() {
    const current = workspaces.find(w => w.id === activeWorkspaceId);
    byId("desk-title").textContent = current?.name || (owner ? "Your workspace" : "Guest workspace");
    const available = !owner || cloud();
    const count = chats.length;
    const pinned = chats.filter(c => c.pinned).length;
    byId("desk-stats").textContent = !chatReady ? "Loading your chats…" : available
      ? count + (count === 1 ? " saved chat" : " saved chats") + " · " + pinned + " pinned"
      : legacy() ? "Shared workspace history" : "History unavailable";
    draft.maxLength = research ? 400 : 6000;
    draft.value = promptBox.value;
    draft.placeholder = research ? "Draft a research question…" : "What would you like to work on?";
    draftLength();
    const recent = byId("desk-recents");
    recent.replaceChildren();
    if (!chatReady || !available || !count) {
      recent.append(element("p","",!chatReady ? "Fetching conversations…" : !available
        ? "Return to chat to view your conversation."
        : "Start a conversation and it will appear here."));
    } else {
      for (const chat of chats.slice(0,4)) {
        const row = button(chat.title, () => leave(() => openChat(chat)), chat.pinned ? "pin" : "chat");
        row.title = chat.title;
        recent.append(row);
      }
    }
  }

  function sync(name, canChangePassword = false) {
    const id = signedInUser?.id || null;
    if (id !== owner) {
      owner = id;
      clearPasswords();
      byId("desk-recents").replaceChildren();
      draft.value = "";
      byId("desk-title").textContent = "";
      byId("desk-stats").textContent = "";
    }
    byId("hub-name").textContent = id ? name : "Guest account";
    byId("hub-avatar").replaceChildren(id ? Array.from(name)[0].toUpperCase() : icon("user"));
    byId("hub-summary").textContent = id
      ? (isPro ? "Pro" : "Free") + " plan · " + (activeWorkspaceId ? "Workspace connected" : "Signed in")
      : "Local history · This browser";
    byId("identity-label").textContent = id ? "Profile" : "Sign in";
    passwordOptions.hidden = !canChangePassword;
    byId("password-email").value = canChangePassword ? signedInUser.email : "";
    if (page === "workspace" && accountDialog.open) workspace();
  }

  function open(target) {
    closeSidebar();
    if (page !== target && page === "identity") {
      clearPasswords();
      if (!busy) setAccountMessage("");
    }
    page = target;
    for (const tab of sections) {
      const active = tab.dataset.page === page;
      tab.setAttribute("aria-pressed", active);
      byId(tab.getAttribute("aria-controls")).hidden = !active;
    }
    profilePanel.sync();
    if (page === "preferences") preferences();
    if (page === "workspace") workspace();
    if (!accountDialog.open) accountDialog.showModal();
    accountDialog.scrollTop = 0;
  }

  for (const tab of sections) tab.onclick = () => open(tab.dataset.page);
  byId("quick-account").onclick = () => open("workspace");
  byId("desk-new").onclick = () => leave(() => byId("new-chat").click());
  byId("desk-temp").onclick = () => leave(() => startChat(true));
  byId("desk-search").onclick = () => leave(searchChats);
  byId("desk-library").onclick = () => leave(() => library());
  byId("desk-privacy").onclick = () => leave(about);
  draft.oninput = () => {
    promptBox.value = draft.value;
    resize();
    draftLength();
  };
  byId("desk-continue").onclick = () => leave(() => { resize(); promptBox.focus(); });
  for (const option of accountDialog.querySelectorAll("[data-appearance]")) {
    option.onclick = () => {
      applyTheme(option.dataset.appearance);
      writeLocal("theme", option.dataset.appearance);
      preferences();
    };
  }
  for (const option of accountDialog.querySelectorAll("[data-reply]")) {
    option.onclick = () => {
      setStyle(option.dataset.reply);
      writeLocal("style", style);
      preferences();
    };
  }

  passwordForm.onsubmit = async event => {
    event.preventDefault();
    if (changing || !owner || passwordOptions.hidden) return;
    const current = byId("current-password");
    const next = byId("new-password");
    const confirm = byId("repeat-password");
    status.className = "error";
    if (current.value === next.value) {
      status.textContent = "Choose a different password.";
      return next.focus();
    }
    if (next.value !== confirm.value) {
      status.textContent = "The new passwords do not match.";
      return confirm.focus();
    }
    const expectedOwner = owner;
    const payload = JSON.stringify({action:"change-password",currentPassword:current.value,newPassword:next.value});
    changing = true;
    status.className = "";
    status.textContent = "Changing password…";
    updatePassword.disabled = byId("sign-out").disabled = true;
    for (const field of [current,next,confirm]) { field.value = ""; field.disabled = true; }
    try {
      await requestJson("/api/auth", {method:"POST", body:payload});
      if (expectedOwner === owner) {
        passwordOptions.open = false;
        setAccountMessage("Password changed. Other devices were signed out.", "success");
      }
    } catch (error) {
      if (expectedOwner === owner) {
        status.className = "error";
        status.textContent = error.message;
        if (!passwordOptions.open) setAccountMessage(error.message, "error");
      }
    } finally {
      changing = false;
      updatePassword.disabled = byId("sign-out").disabled = false;
      for (const field of [current,next,confirm]) field.disabled = false;
    }
  };
  passwordOptions.ontoggle = () => {
    if (!passwordOptions.open) {
      passwordForm.reset();
      status.textContent = "";
    }
    byId("password-email").value = passwordOptions.hidden ? "" : signedInUser?.email || "";
  };
  accountDialog.addEventListener("close", () => {
    clearPasswords();
    draft.value = "";
    byId("desk-recents").replaceChildren();
  });
  return {open,sync};
})();
