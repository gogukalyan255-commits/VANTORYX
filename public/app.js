const form = document.querySelector("#chat-form");
const input = document.querySelector("#prompt");
const sendButton = document.querySelector("#send");
const messagesEl = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");
const statusText = document.querySelector("#service-status");
const history = [];

function addMessage(role, content, extraClass = "") {
  const node = document.createElement("div");
  node.className = `message ${role} ${extraClass}`.trim();
  node.textContent = content;
  messagesEl.appendChild(node);
  node.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return node;
}

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    statusText.textContent = data.aiConfigured ? "AI service ready" : "Server online · AI setup needed";
    document.querySelector(".status-dot").classList.toggle("ok", Boolean(data.aiConfigured));
  } catch {
    statusText.textContent = "Service unavailable";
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-20) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The request could not be completed.");
    loading.textContent = data.answer;
    history.push({ role: "assistant", content: data.answer });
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

checkHealth();
