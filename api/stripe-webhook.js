import { processStripeWebhookEvent, verifyStripeWebhook } from "../lib/billing.js";

export const config = { api: { bodyParser: false } };

const MAX_WEBHOOK_BYTES = 1_000_000;

async function getRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_WEBHOOK_BYTES) throw Object.assign(new Error("Webhook body is too large."), { status: 413 });
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  try {
    const rawBody = await getRawBody(req);
    const signature = req.headers["stripe-signature"];
    if (!verifyStripeWebhook(rawBody.toString("utf8"), signature)) {
      return res.status(400).json({ error: "Invalid Stripe webhook signature." });
    }
    const event = JSON.parse(rawBody.toString("utf8"));
    await processStripeWebhookEvent(event);
    return res.status(200).send("ok");
  } catch (error) {
    console.error("Stripe webhook failed:", error.message);
    return res.status(error.status || 400).json({ error: error.status ? error.message : "Webhook could not be processed." });
  }
}
