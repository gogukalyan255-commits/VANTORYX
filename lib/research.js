const WIKI = "https://en.wikipedia.org";
const MAX_EXCERPT = 440;
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function problem(message, status) {
  return Object.assign(new Error(message), { status });
}

function topicFor(question) {
  const text = typeof question === "string" ? question.trim().replace(/\s+/g, " ") : "";
  if (!/[\p{L}\p{N}]/u.test(text) || text.length > 400) {
    throw problem("Enter a topic or short research question of up to 400 characters.", 400);
  }
  // Remove conversational wrappers without dropping meaningful words inside article names.
  const topic = text
    .replace(/[?!.]+$/, "")
    .replace(/^(?:please )?(?:(?:can|could|would) you )?(?:please )?/i, "")
    .replace(/^(?:tell me about|give me (?:an overview|a summary) of|search (?:wikipedia )?for|look up|explain|define|describe|research) /i, "")
    .replace(/ (?:in simple (?:terms|words|language)|on wikipedia)$/i, "")
    .replace(/^how (?:do|does) (.+) work$/i, "$1")
    .replace(/^how (.+) works$/i, "$1")
    .replace(/^where (?:is|are) (.+) located$/i, "$1")
    .replace(/^(?:who|what|where|when) (?:is|are|was|were|did) /i, "")
    .trim();
  return /[\p{L}\p{N}]/u.test(topic) ? topic : text;
}

function plainText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/<\/?[a-z][^>]{0,512}>/gi, "")
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[\s\x00-\x1F\x7F]+/g, " ").trim();
}

function excerptFor(value) {
  const text = plainText(value);
  if (text.length <= MAX_EXCERPT) return text;
  let excerpt = "";
  for (const { segment } of sentences.segment(text)) {
    if (excerpt.length + segment.length > MAX_EXCERPT) break;
    excerpt += segment;
  }
  if (excerpt) return excerpt.trim();
  const prefix = text.slice(0, MAX_EXCERPT - 1);
  const end = prefix.lastIndexOf(" ");
  return (end > 0 ? prefix.slice(0, end) : prefix.toWellFormed()) + "…";
}

function references(data) {
  if (data?.error || data?.errors) throw problem("Wikipedia could not complete this search. Try a shorter topic.", 503);
  if (data?.batchcomplete && !data.query) return [];
  const pages = data?.query?.pages;
  if (!Array.isArray(pages)) throw problem("Wikipedia returned an unreadable result. Try again.", 502);
  const result = [];
  const seen = new Set();
  // MediaWiki returns pages in page ID order. Its index is the actual search rank.
  for (const page of pages.sort((a, b) => (a?.index ?? Infinity) - (b?.index ?? Infinity))) {
    if (page?.ns !== 0 || page.missing || page.invalid || page.pageprops?.disambiguation !== undefined) continue;
    const title = plainText(page.title);
    const excerpt = excerptFor(page.extract);
    if (!title || title === "." || title === ".." || title.length > 255 || seen.has(title) || !excerpt) continue;
    const slug = encodeURIComponent(title.toWellFormed().replaceAll(" ", "_"));
    result.push({ title, url: `${WIKI}/wiki/${slug}`, excerpt });
    seen.add(title);
    if (result.length === 4) break;
  }
  return result;
}

export async function searchReferences(question, { signal } = {}) {
  signal?.throwIfAborted();
  const url = new URL("/w/api.php", WIKI);
  // Fetch search results and plain-text article introductions in one public API call.
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2",
    generator: "search", gsrnamespace: "0", gsrsearch: topicFor(question), gsrlimit: "6",
    prop: "extracts|pageprops", ppprop: "disambiguation",
    exintro: "1", explaintext: "1", exchars: "600", exlimit: "6"
  });
  const timeout = AbortSignal.timeout(8_000);
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "VANTORYX/1.0 (https://github.com/gogukalyan255-commits/VANTORYX)"
      },
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw problem("Wikipedia search is unavailable. Please try again shortly.", response.status === 429 ? 503 : 502);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > 96 * 1024) throw problem("Wikipedia returned too much data. Try a narrower topic.", 502);
      chunks.push(chunk);
    }
    return references(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch (error) {
    signal?.throwIfAborted();
    if (timeout.aborted || error.name === "TimeoutError") throw problem("Wikipedia search timed out. Try again.", 504);
    if (error.status === 502 || error.status === 503) throw error;
    throw problem("Could not reach Wikipedia. Please try again shortly.", 502);
  }
}
