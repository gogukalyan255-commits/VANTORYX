export function cleanMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
    throw Object.assign(new Error("Send between 1 and 20 messages."), { status: 400 });
  }
  const allowedRoles = new Set(["user", "assistant"]);
  return messages.map((message) => {
    if (!message || !allowedRoles.has(message.role) || typeof message.content !== "string") {
      throw Object.assign(new Error("Each message needs a valid role and text content."), { status: 400 });
    }
    const content = message.content.trim();
    if (!content || content.length > 6000) {
      throw Object.assign(new Error("Each message must contain 1–6000 characters."), { status: 400 });
    }
    return { role: message.role, content };
  });
}

export function getOpenRouterApiKey(env = process.env) {
  const value = env.OPENROUTER_API_KEY;
  return typeof value === "string" ? value.trim() : "";
}

export async function createAssistantAnswer(messages) {
  const clean = cleanMessages(messages);
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    throw Object.assign(new Error("Free AI is not configured yet. Add OPENROUTER_API_KEY to your server environment."), { status: 503 });
  }
  // Keep this fixed to OpenRouter's free-only router; never fall back to a paid model.
  const apiBase = "https://openrouter.ai/api/v1";
  const model = "openrouter/free";

  const systemPrompt = [
    "You are VANTORYX NEXUS, a practical AI work assistant.",
    "Help with business planning, writing, research synthesis, brainstorming, and productivity.",
    "Be accurate, clearly distinguish facts from assumptions, and never invent sources or claim actions you did not perform.",
    "For current facts, tell the user when live verification is needed."
  ].join(" ");

  let upstream;
  try {
    upstream = await fetch(`${apiBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://vantoryx-one.vercel.app",
        "X-Title": "VANTORYX NEXUS"
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt }, ...clean],
        temperature: 0.6,
        max_tokens: 1200
      }),
      signal: AbortSignal.timeout(45_000)
    });
  } catch (error) {
    console.error("AI provider request failed:", error.message);
    throw Object.assign(new Error("Could not reach the AI provider. Please try again."), { status: 502 });
  }

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    console.error("AI provider returned:", upstream.status, data?.error?.message || "Unknown error");
    const message = upstream.status === 401
      ? "The free AI provider key was rejected. Check the configured key."
      : upstream.status === 402
        ? "The free AI provider rejected the request because of an account balance restriction. No credits were added."
        : upstream.status === 429
          ? "The free AI provider is busy or its request limit was reached. Try again later."
          : "The free AI provider could not complete the request. Please try again shortly.";
    throw Object.assign(new Error(message), {
      status: upstream.status === 401 ? 401 : upstream.status === 429 ? 429 : 502
    });
  }

  const answer = data?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw Object.assign(new Error("The AI provider returned an empty response."), { status: 502 });
  }
  return { answer: answer.trim(), model: data.model || model };
}
