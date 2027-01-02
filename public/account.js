// Private profile fields are kept in memory and cleared on every account change.
const profilePanel = (() => {
  const get = id => document.getElementById(id);
  const field = get("display-name");
  const save = get("save-name");
  const status = get("profile-message");
  const retry = get("retry-profile");
  const form = get("profile-form");
  const providers = {email: "Email and password", google: "Google", azure: "Microsoft", supabase: "Supabase"};
  let owner = null, details = null, request = null;

  function message(text, error = false) {
    status.textContent = text;
    status.className = error ? "error" : "";
    retry.hidden = !error;
  }

  function render() {
    const email = details?.email || signedInUser?.email || "";
    const name = details?.displayName || email.split("@")[0] || "Vantoryx member";
    const initial = Array.from(name)[0]?.toUpperCase() || "V";
    get("details-avatar").textContent = initial;
    get("details-name").textContent = name;
    get("signed-in-email").textContent = email || "No email shared";
    get("profile-name").textContent = name;
    get("avatar").textContent = initial;
    get("login-method").textContent = providers[details?.provider] || "—";
    get("account-id").textContent = owner;
    const date = details?.createdAt && new Date(details.createdAt);
    get("member-since").textContent = date && Number.isFinite(date.valueOf())
      ? date.toLocaleDateString(undefined, {day:"numeric", month:"short", year:"numeric"}) : "—";
    get("profile-space").textContent = workspaces.find(w=>w.id===activeWorkspaceId)?.name || "—";
    get("profile-plan").textContent = isPro ? "Pro" : "Free";
    get("profile-count-row").hidden = !config.conversationsEnabled || !activeWorkspaceId || !chatReady;
    get("profile-count").textContent = String(chats.length);
    form.hidden = !details?.editable;
    accountHub.sync(name, details?.editable && details?.provider === "email");
    save.disabled = !!request || !details?.editable || field.value.trim() === details.displayName;
  }

  async function load(update = false) {
    if (!owner || request) return;
    const current = new AbortController();
    request = current;
    field.disabled = save.disabled = true;
    message(update ? "Saving…" : "Loading profile…");
    try {
      const { profile } = await requestJson("/api/profile", {
        signal: current.signal,
        ...(update ? { method: "POST", body: JSON.stringify({displayName:field.value.trim()}) } : {})
      });
      if (current !== request) return;
      details = profile;
      field.value = profile.displayName;
      message(update ? "Display name saved." : "");
    } catch (error) {
      if (current === request) message(error.message, true);
    } finally {
      if (current === request) {
        request = null;
        field.disabled = false;
        render();
      }
    }
  }

  function sync() {
    const id = signedInUser?.id || null;
    if (owner !== id) {
      request?.abort();
      request = null;
      owner = id;
      details = null;
      field.value = "";
      message("");
      form.hidden = true;
      for (const key of ["signed-in-email","details-avatar","details-name","login-method","member-since","profile-space","profile-count","profile-plan","account-id"]) get(key).textContent = "";
    }
    if (!id) { accountHub.sync(); return; }
    render();
    if (!details && !request && retry.hidden) load();
  }

  retry.onclick = () => load(!!details);
  field.oninput = () => { message(""); render(); };
  form.onsubmit = event => {
    event.preventDefault();
    if (!save.disabled) load(true);
  };
  accountDialog.addEventListener("close", () => {
    if (request || !details) return;
    field.value = details.displayName;
    message("");
  });
  return {sync};
})();
