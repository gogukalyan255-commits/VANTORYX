import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import chat from "../api/chat.js";
import { readCompletion } from "../lib/ai.js";

const worker = {
  id: "test-model", x_horde: { workers: 1, queued: 0 }, context_length: 8192,
  top_provider: { max_completion_tokens: 2048 }, architecture: { input_modalities: ["text"] }
};
const article = { index: 1, ns: 0, title: "Ada Lovelace", extract: "Ada Lovelace was a mathematician." };
const sources = [{ title: article.title, url: "https://en.wikipedia.org/wiki/Ada_Lovelace" }];

function event(content, extra = {}) {
  const delta = { content, ...extra };
  return "data: " + JSON.stringify({ model: worker.id, choices: [{ delta }] }) + "\r\n\r\n";
}

function sse(text, splitBytes = false) {
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream({
    start(controller) {
      if (splitBytes) {
        // Split UTF-8 characters, JSON tokens, CRLF delimiters and the final marker.
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      } else controller.enqueue(bytes);
      controller.close();
    }
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
}

function mockServices(t, completion, pages = [article]) {
  const calls = { topics: [], prompts: [] };
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.origin === "https://en.wikipedia.org") {
      calls.topics.push(url.searchParams.get("gsrsearch"));
      return Response.json({ query: { pages } });
    }
    if (url.pathname.endsWith("/models")) return Response.json({ data: [worker] });
    if (url.pathname.endsWith("/chat/completions")) {
      calls.prompts.push(JSON.parse(options.body));
      return completion(options.signal);
    }
    throw new Error("Unexpected external request");
  });
  return calls;
}

async function request(body = {}, res = new EventEmitter()) {
  const headers = new Headers();
  const frames = [];
  Object.assign(res, {
    setHeader: (key, value) => headers.set(key, value),
    status(code) { this.code = code; return this; },
    json(data) { this.result = data; },
    write(line) {
      assert.ok(line.endsWith("\n"));
      frames.push(JSON.parse(line));
      return true;
    },
    end() { this.ended = true; }
  });
  await chat({
    method: "POST", headers: { host: "localhost", "content-type": "application/json" },
    body: { stream: true, messages: [{ role: "user", content: "Who was Ada Lovelace?" }], ...body }
  }, res);
  return { headers, frames, res };
}

test("NDJSON emits progress, visible Unicode deltas and a complete final answer", async (t) => {
  const calls = mockServices(t, () => sse(
    ": keepalive\r\n\r\n" + event(null, { reasoning_content: "secret" }) +
    event("Café 🌍\n", { reasoning: "secret" }) + event("नमस्ते") + "data: [DONE]\r\n\r\n", true
  ));
  const { headers, frames, res } = await request();
  assert.match(headers.get("content-type"), /^application\/x-ndjson/);
  assert.ok(res.ended && frames[0].status);
  assert.deepEqual(frames.filter(f => f.delta).map(f => f.delta), ["Café 🌍\n", "नमस्ते"]);
  assert.deepEqual(frames.at(-1), { answer: "Café 🌍\nनमस्ते", model: worker.id, sources: [], saved: false });
  assert.doesNotMatch(JSON.stringify(frames), /secret/);
  assert.equal(calls.prompts[0].stream, true);
  assert.equal(calls.prompts[0].horde.include_reasoning, false);
  assert.deepEqual(calls.topics, []);
});

test("JSON chat receives just the final answer and source links", async (t) => {
  const calls = mockServices(t, () => Response.json({
    model: worker.id, choices: [{ message: { content: "A mathematician [1].", reasoning: "secret" } }]
  }));
  const { res, frames } = await request({
    stream: false, research: true,
    messages: [{ role: "user", content: "Who was Ada Lovelace?\n\n[Attached text: notes.txt]\nPrivate note" }]
  });
  assert.equal(res.code, 200);
  assert.deepEqual(res.result, { answer: "A mathematician [1].", model: worker.id, saved: false, sources });
  assert.deepEqual(frames, []);
  assert.deepEqual(calls.topics, ["Ada Lovelace"]);
  assert.ok(calls.prompts[0].messages[0].content.includes(article.extract));
  assert.equal(calls.prompts[0].stream, false);
});

test("research falls back to attributed excerpts if the worker is busy before any output", async (t) => {
  mockServices(t, () => new Response("", { status: 429 }));
  const { res, frames } = await request({ research: true });
  const result = frames.at(-1);
  assert.ok(res.ended && result.answer.includes(article.extract));
  assert.deepEqual(result.sources, sources);
  assert.match(result.model, /Wikipedia/);
  assert.equal(result.saved, false);
});

test("research without matches does not send a prompt to the worker", async (t) => {
  const calls = mockServices(t, () => assert.fail("No model expected"), []);
  const { res, frames } = await request({ research: true });
  assert.ok(res.ended && frames.at(-1).error);
  assert.deepEqual(calls.prompts, []);
  assert.ok(!frames.some(f => f.answer));
});

test("a broken stream after visible output ends in an error, never a saved answer or a second reply", async (t) => {
  const calls = mockServices(t, () => sse(event("Partial") + 'data: {"error":"upstream detail"}\n\n'));
  const { res, frames } = await request({ research: true });
  assert.ok(res.ended && frames.at(-1).error);
  assert.ok(frames.some(f => f.delta === "Partial"));
  assert.ok(!frames.some(f => f.answer || f.saved));
  assert.doesNotMatch(JSON.stringify(frames), /upstream detail/);
  assert.equal(calls.prompts.length, 1);
});

test("completion parser rejects malformed, truncated and oversized streams", async () => {
  for (const text of ["data: not-json\n\n", event("Unfinished"), event("x".repeat(16_001)) + "data: [DONE]\n\n"]) {
    await assert.rejects(readCompletion(sse(text)));
  }
  const stopped = await readCompletion(sse(event("Complete") + 'data: {"choices":[{"finish_reason":"stop"}]}\n\n'));
  assert.equal(stopped.answer, "Complete");
});

test("disconnect aborts the active worker and suppresses further events and source fallback", async (t) => {
  const response = new EventEmitter();
  let aborted;
  mockServices(t, (signal) => {
    response.emit("close");
    aborted = signal.aborted;
    signal.throwIfAborted();
    throw new Error("Worker remained active");
  });
  const { frames } = await request({ research: true }, response);
  assert.equal(aborted, true);
  assert.ok(frames.length && frames.every(f => f.status));
});
