import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { databaseRequest, getRequestOrigin } from "./supabase.js";
import { getSubscription } from "./workspaces.js";

const PRICE_ENV = {
  monthly: "STRIPE_PRICE_PRO_MONTHLY",
  yearly: "STRIPE_PRICE_PRO_YEARLY"
};

export function getStripeSettings(env = process.env) {
  const secretKey = typeof env.STRIPE_SECRET_KEY === "string" ? env.STRIPE_SECRET_KEY.trim() : "";
  const webhookSecret = typeof env.STRIPE_WEBHOOK_SECRET === "string" ? env.STRIPE_WEBHOOK_SECRET.trim() : "";
  const monthlyPriceId = typeof env[PRICE_ENV.monthly] === "string" ? env[PRICE_ENV.monthly].trim() : "";
  const yearlyPriceId = typeof env[PRICE_ENV.yearly] === "string" ? env[PRICE_ENV.yearly].trim() : "";
  const isTest = secretKey.startsWith("sk_test_");
  const liveAllowed = secretKey.startsWith("sk_live_") && env.STRIPE_LIVE_PAYMENTS_ENABLED === "true";
  const modeAllowed = isTest || liveAllowed;
  return {
    secretKey,
    webhookSecret,
    prices: { monthly: monthlyPriceId, yearly: yearlyPriceId },
    mode: isTest ? "test" : liveAllowed ? "live" : "disabled",
    enabled: Boolean(modeAllowed && webhookSecret && monthlyPriceId && yearlyPriceId)
  };
}

async function stripeRequest(path, { method = "GET", form, idempotencyKey } = {}) {
  const settings = getStripeSettings();
  if (!settings.mode || settings.mode === "disabled" || !settings.secretKey) {
    throw Object.assign(new Error("Stripe checkout is not configured for this deployment."), { status: 503 });
  }
  const headers = {
    Authorization: `Basic ${Buffer.from(`${settings.secretKey}:`).toString("base64")}`,
    ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
  };
  let response;
  try {
    response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers,
      ...(form ? { body: form.toString() } : {}),
      signal: AbortSignal.timeout(12_000)
    });
  } catch (error) {
    console.error("Stripe request failed:", error.message);
    throw Object.assign(new Error("Stripe is temporarily unavailable. Try again shortly."), { status: 503 });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Stripe returned:", response.status, data?.error?.code || data?.error?.type || "Unknown error");
    throw Object.assign(new Error("Stripe could not complete this billing request."), { status: 502 });
  }
  return data;
}

function formatPrice(amount, currency, interval) {
  try {
    const formatter = new Intl.NumberFormat("en", { style: "currency", currency: currency.toUpperCase() });
    const fractionDigits = formatter.resolvedOptions().maximumFractionDigits;
    const value = Number(amount) / (10 ** fractionDigits);
    const formatted = formatter.format(value);
    return `${formatted}/${interval === "year" ? "year" : "month"}`;
  } catch {
    return `${(Number(amount) / 100).toFixed(2)} ${currency.toUpperCase()}/${interval === "year" ? "year" : "month"}`;
  }
}

export async function getPublicPlans() {
  const settings = getStripeSettings();
  if (!settings.enabled) return { enabled: false, mode: settings.mode, plans: [] };
  try {
    const planEntries = await Promise.all(Object.entries(settings.prices).map(async ([key, priceId]) => {
      const price = await stripeRequest(`prices/${encodeURIComponent(priceId)}`);
      const expectedInterval = key === "yearly" ? "year" : "month";
      if (!price.active || price.type !== "recurring" || price.recurring?.interval !== expectedInterval
        || !Number.isFinite(Number(price.unit_amount)) || Number(price.unit_amount) <= 0 || !price.currency) {
        throw new Error(`Configured Stripe price for ${key} is not an active ${expectedInterval} recurring price.`);
      }
      return {
        id: key,
        name: key === "yearly" ? "Pro yearly" : "Pro monthly",
        amount: Number(price.unit_amount),
        currency: price.currency.toUpperCase(),
        interval: expectedInterval,
        displayPrice: formatPrice(price.unit_amount, price.currency, expectedInterval)
      };
    }));
    return { enabled: true, mode: settings.mode, plans: planEntries };
  } catch (error) {
    console.error("Stripe plan lookup failed:", error.message);
    return { enabled: false, mode: settings.mode, plans: [] };
  }
}

export async function createCheckoutSession(user, planKey, req) {
  const settings = getStripeSettings();
  const priceId = settings.prices[planKey];
  if (!settings.enabled || !priceId) {
    throw Object.assign(new Error("Paid plans are not configured yet."), { status: 503 });
  }
  const publicPlans = await getPublicPlans();
  if (!publicPlans.enabled || !publicPlans.plans.some((plan) => plan.id === planKey)) {
    throw Object.assign(new Error("The Stripe price for this plan is unavailable."), { status: 503 });
  }
  if (!user?.email) throw Object.assign(new Error("Your account needs a confirmed email before checkout."), { status: 400 });
  if (!user.email_confirmed_at && !user.confirmed_at) {
    throw Object.assign(new Error("Confirm your email address before starting a subscription."), { status: 403 });
  }

  const { subscription } = await getSubscription(user.id);
  if (subscription && ["active", "trialing"].includes(subscription.status)) {
    throw Object.assign(new Error("This account already has an active Pro subscription. Use Manage subscription."), { status: 409 });
  }

  const origin = process.env.SITE_URL?.trim().replace(/\/+$/, "") || getRequestOrigin(req);
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("success_url", `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${origin}/?checkout=cancelled`);
  if (subscription?.stripe_customer_id) form.set("customer", subscription.stripe_customer_id);
  else form.set("customer_email", user.email);
  form.set("client_reference_id", user.id);
  form.set("metadata[app_user_id]", user.id);
  form.set("metadata[plan_key]", planKey);
  form.set("subscription_data[metadata][app_user_id]", user.id);
  form.set("subscription_data[metadata][plan_key]", planKey);
  const session = await stripeRequest("checkout/sessions", { method: "POST", form, idempotencyKey: randomUUID() });
  if (typeof session.url !== "string" || !session.url.startsWith("https://checkout.stripe.com/")) {
    throw Object.assign(new Error("Stripe did not return a valid checkout link."), { status: 502 });
  }
  return { url: session.url };
}

export async function createBillingPortalSession(userId, req) {
  const { subscription } = await getSubscription(userId);
  if (!subscription?.stripe_customer_id) {
    throw Object.assign(new Error("There is no Stripe subscription to manage for this account."), { status: 404 });
  }
  const origin = process.env.SITE_URL?.trim().replace(/\/+$/, "") || getRequestOrigin(req);
  const form = new URLSearchParams({ customer: subscription.stripe_customer_id, return_url: `${origin}/` });
  const session = await stripeRequest("billing_portal/sessions", { method: "POST", form, idempotencyKey: randomUUID() });
  if (typeof session.url !== "string" || !session.url.startsWith("https://billing.stripe.com/")) {
    throw Object.assign(new Error("Stripe did not return a valid subscription-management link."), { status: 502 });
  }
  return { url: session.url };
}

function signatureIsValid(rawBody, header, secret, now = Date.now()) {
  if (typeof header !== "string" || !secret) return false;
  const fields = header.split(",").map((part) => part.split("=", 2));
  const timestamp = fields.find(([key]) => key === "t")?.[1];
  const signatures = fields.filter(([key]) => key === "v1").map(([, value]) => value);
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Math.floor(now / 1000) - seconds) > 300 || signatures.length === 0) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const supplied = Buffer.from(signature, "hex");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

function subscriptionRow(subscription, fallbackUserId) {
  const priceId = subscription.items?.data?.[0]?.price?.id || "";
  const settings = getStripeSettings();
  const planKey = priceId === settings.prices.yearly ? "yearly" : priceId === settings.prices.monthly ? "monthly" : "unknown";
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
  return {
    user_id: subscription.metadata?.app_user_id || fallbackUserId,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    status: planKey === "unknown" ? "unrecognized_price" : subscription.status,
    price_id: priceId,
    plan_key: planKey,
    current_period_end: subscription.current_period_end ? new Date(subscription.current_period_end * 1000).toISOString() : null,
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    updated_at: new Date().toISOString()
  };
}

async function storeSubscription(subscription, fallbackUserId) {
  const row = subscriptionRow(subscription, fallbackUserId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.user_id || "")) return;
  if (!row.stripe_customer_id || !row.stripe_subscription_id || !row.price_id) {
    throw new Error("Stripe subscription is missing the user or customer reference.");
  }
  await databaseRequest("billing_subscriptions", {
    method: "POST",
    query: { on_conflict: "stripe_subscription_id" },
    body: row,
    prefer: "resolution=merge-duplicates,return=minimal"
  });
}

export async function processStripeWebhookEvent(event) {
  const object = event?.data?.object;
  if (["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(event?.type)
    && object?.id && object.metadata?.app_user_id) {
    const subscription = await stripeRequest(`subscriptions/${encodeURIComponent(object.id)}`);
    await storeSubscription(subscription, object.metadata.app_user_id);
  } else if (event?.type === "checkout.session.completed" && object?.mode === "subscription" && object.metadata?.app_user_id) {
    const subscriptionId = typeof object.subscription === "string" ? object.subscription : object.subscription?.id;
    if (subscriptionId) {
      const subscription = await stripeRequest(`subscriptions/${encodeURIComponent(subscriptionId)}`);
      await storeSubscription(subscription, object.metadata?.app_user_id || object.client_reference_id);
    }
  }
}

export function verifyStripeWebhook(rawBody, signatureHeader) {
  const settings = getStripeSettings();
  return signatureIsValid(rawBody, signatureHeader, settings.webhookSecret);
}
