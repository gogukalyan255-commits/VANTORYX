import assert from "node:assert/strict";
import test from "node:test";
import { searchReferences } from "../lib/research.js";

test("Wikipedia uses one bounded plain-text API request for each normalized subject", async (t) => {
  const queries = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.origin + url.pathname, "https://en.wikipedia.org/w/api.php");
    assert.equal(url.searchParams.get("generator"), "search");
    assert.equal(url.searchParams.get("explaintext"), "1");
    assert.equal(url.searchParams.get("gsrnamespace"), "0");
    assert.equal(options.redirect, "error");
    assert.match(options.headers["User-Agent"], /VANTORYX/);
    assert.ok(options.signal instanceof AbortSignal);
    queries.push(url.searchParams.get("gsrsearch"));
    return Response.json({ batchcomplete: true });
  });
  for (const query of [
    "Who was Ada Lovelace?", "Could you explain how photosynthesis works in simple words?",
    "How do solar panels work?", "Where is Mount Everest located?", "The Who", "C++ & programming"
  ]) {
    assert.deepEqual(await searchReferences(query), []);
  }
  assert.deepEqual(queries, ["Ada Lovelace", "photosynthesis", "solar panels", "Mount Everest", "The Who", "C++ & programming"]);
});

test("results follow search rank, use fixed Wikipedia links and omit ambiguous or duplicate pages", async (t) => {
  const page = (index, title, extract = "Article introduction.") => ({ ns: 0, index, title, extract });
  const pages = [
    page(9, "Another"), page(8, "Fifth"),
    { ...page(1, "Ambiguous"), pageprops: { disambiguation: "" } },
    { ...page(2, "Wrong namespace"), ns: 1 }, null, page(3, "Empty", ""),
    { ...page(4, "R&D", "A <b>short</b>\nsummary."), fullurl: "http://invalid.example/" },
    page(5, "R&D"), page(6, "Long article", "First sentence. A very " + "long ".repeat(200)),
    page(7, "São Paulo", "💡".repeat(300))
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json({ query: { pages } }));
  const results = await searchReferences("research");
  assert.deepEqual(results.map((r) => r.title), ["R&D", "Long article", "São Paulo", "Fifth"]);
  assert.deepEqual(results[0], { title: "R&D", url: "https://en.wikipedia.org/wiki/R%26D", excerpt: "A short summary." });
  assert.equal(results[1].excerpt, "First sentence.");
  assert.equal(results[2].url, "https://en.wikipedia.org/wiki/S%C3%A3o_Paulo");
  assert.ok(results[2].excerpt.length <= 440 && results[2].excerpt.isWellFormed());
});

test("invalid questions and caller cancellation skip the request", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const invalid of [null, "   ", "?!", "a".repeat(401)]) {
    await assert.rejects(searchReferences(invalid), { status: 400 });
  }
  await assert.rejects(searchReferences("water", { signal: AbortSignal.abort() }), { name: "AbortError" });
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("failures and timeouts stay distinct from empty search results", async (t) => {
  const replies = [
    new Response("", { status: 429 }), new Response("", { status: 500 }),
    Response.json({ error: { code: "maxlag" } }), Response.json({}), new Response("invalid"),
    new Response("x".repeat(100_000)), new DOMException("slow", "TimeoutError")
  ];
  t.mock.method(globalThis, "fetch", async () => {
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  for (const status of [503, 502, 503, 502, 502, 502, 504]) {
    await assert.rejects(searchReferences("water"), { status });
  }
});

test("in-flight caller cancellation interrupts the network request", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  const controller = new AbortController();
  const pending = searchReferences("water", { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});
