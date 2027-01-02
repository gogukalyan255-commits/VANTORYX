const API_BASE = "https://oai.aihorde.net/v1";
const MAX_CONVERSATION_CHARS = 16_000;
const MIN_CONTEXT_LENGTH = 8_192;
const MAX_COMPLETION_TOKENS = 512;
const MAX_MODEL_CHOICES = 5;

export function cleanMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
    throw Object.assign(new Error("Send between 1 and 20 messages."), { status: 400 });
  }
  const allowedRoles = new Set(["user", "assistant"]);
  const clean = messages.map((message) => {
    if (!message || !allowedRoles.has(message.role) || typeof message.content !== "string") {
      throw Object.assign(new Error("Each message needs a valid role and text content."), { status: 400 });
    }
    const content = message.content.trim();
    if (!content || content.length > 6000) {
      throw Object.assign(new Error("Each message must contain 1–6000 characters."), { status: 400 });
    }
    return { role: message.role, content };
  });

  let totalChars = clean.reduce((total, message) => total + message.content.length, 0);
  while (totalChars > MAX_CONVERSATION_CHARS && clean.length > 1) {
    totalChars -= clean.shift().content.length;
  }
  return clean;
}

async function getAvailableModels() {
  let response;
  try {
    response = await fetch(`${API_BASE}/models`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000)
    });
  } catch (error) {
    console.error("AI Horde model lookup failed:", error.message);
    throw Object.assign(new Error("Could not check the free AI workers. Please try again shortly."), { status: 503 });
  }

  if (!response.ok) {
    console.error("AI Horde model lookup returned:", response.status);
    throw Object.assign(new Error("The free AI worker list is temporarily unavailable. Please try again shortly."), { status: 503 });
  }

  const data = await response.json().catch(() => ({}));
  const models = Array.isArray(data?.data) ? data.data : [];
  const choices = models
    .filter((item) => {
      const workers = Number(item?.x_horde?.workers || 0);
      const contextLength = Number(item?.context_length || 0);
      const maxCompletion = Number(item?.top_provider?.max_completion_tokens || 0);
      const inputModes = item?.architecture?.input_modalities || [];
      return typeof item?.id === "string"
        && workers > 0
        && contextLength >= MIN_CONTEXT_LENGTH
        && maxCompletion >= MAX_COMPLETION_TOKENS
        && inputModes.includes("text");
    })
    .sort((left, right) => {
      const leftLoad = Number(left?.x_horde?.queued || 0) / Number(left?.x_horde?.workers || 1);
      const rightLoad = Number(right?.x_horde?.queued || 0) / Number(right?.x_horde?.workers || 1);
      return leftLoad - rightLoad;
    })
    .slice(0, MAX_MODEL_CHOICES)
    .map((item) => item.id);

  if (choices.length === 0) {
    throw Object.assign(new Error("No free AI workers are available right now. Please try again later."), { status: 503 });
  }
  return choices;
}

export async function createAssistantAnswer(messages) {
  const clean = cleanMessages(messages);
  const models = await getAvailableModels();
  const systemPrompt = [
    "You are VANTORYX NEXUS, a practical AI work assistant.",
    "Help with business planning, writing, research synthesis, brainstorming, and productivity.",
    "Be accurate, clearly distinguish facts from assumptions, and never invent sources or claim actions you did not perform.",
    "For current facts, tell the user when live verification is needed."
  ].join(" ");

  let upstream;
  try {
    upstream = await fetch(`${API_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Title": "VANTORYX NEXUS"
      },
      body: JSON.stringify({
        models,
        messages: [{ role: "system", content: systemPrompt }, ...clean],
        temperature: 0.6,
        max_tokens: MAX_COMPLETION_TOKENS
      }),
      signal: AbortSignal.timeout(50_000)
    });
  } catch (error) {
    console.error("AI Horde request failed:", error.message);
    const timedOut = error.name === "TimeoutError";
    throw Object.assign(new Error(timedOut
      ? "Free AI workers are taking too long. Please try again later."
      : "Could not reach the free AI service. Please try again."), { status: timedOut ? 504 : 502 });
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    console.error("AI Horde returned:", upstream.status, data?.error?.message || data?.message || "Unknown error");
    const busy = upstream.status === 402 || upstream.status === 429;
    const unavailable = upstream.status === 503 || upstream.status === 400;
    const message = busy
      ? "The anonymous free AI queue is busy. Wait a little and try again; this app does not use paid requests."
      : unavailable
        ? "No free AI worker can take this request right now. Please try again later."
        : "The free AI service could not complete the request. Please try again shortly.";
    throw Object.assign(new Error(message), { status: busy ? 429 : unavailable ? 503 : 502 });
  }

  const answer = data?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw Object.assign(new Error("The free AI service returned an empty response."), { status: 502 });
  }
  return { answer: answer.trim(), model: data.model || models[0] };
}
