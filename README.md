# VANTORYX NEXUS

VANTORYX NEXUS is a browser AI workspace. Guest chat uses AI Horde's anonymous free endpoint. Accounts use Supabase Auth; saved workspaces and subscription records use Supabase Postgres. Pro checkout uses Stripe-hosted Checkout.

## Run locally

Requirements: Node.js 20.12 or newer.

1. Copy `.env.example` to `.env`.
2. Add the Supabase and Stripe settings described below if you want account and subscription features locally.
3. Start the app with `npm start` and open `http://localhost:3000`.

Guest AI chat works without an API key. Account and billing features stay disabled until their server settings and database schema are in place.

## Set up accounts and saved workspaces

1. Create a Supabase project owned by the adult responsible for the service.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). It creates workspace, saved-message, and subscription tables with row-level security enabled.
3. In Supabase Auth, enable email/password sign-up and email confirmation. Add the VANTORYX site URL and local URL to the allowed redirect URLs.
4. Add these Vercel environment variables:
   - `SUPABASE_URL`: the project URL.
   - `SUPABASE_PUBLISHABLE_KEY`: the project's publishable key (or set `SUPABASE_ANON_KEY` for an older project).
   - `SUPABASE_SERVICE_ROLE_KEY`: the server-only service-role key. Never expose it in browser code or commit it.
   - `SITE_URL`: `https://vantoryx-one.vercel.app`.

Users can create an account, confirm their email, sign in, and save chat history inside a workspace. Free accounts can keep one workspace. Pro subscriptions unlock unlimited workspaces.

## Set up Stripe subscriptions

Stripe requires an adult account owner/representative before an under-18 user can accept charges. The adult should own and manage the Stripe account. [Stripe's age requirements](https://support.stripe.com/questions/age-requirement-to-create-a-stripe-account)

1. Start in Stripe **test mode**. Create one Pro product with monthly and yearly recurring prices.
2. Add these Vercel environment variables using values from Stripe:
   - `STRIPE_SECRET_KEY`: the test secret key (`sk_test_...`).
   - `STRIPE_PRICE_PRO_MONTHLY`: the monthly recurring Price ID.
   - `STRIPE_PRICE_PRO_YEARLY`: the yearly recurring Price ID.
3. Create a Stripe webhook endpoint for `https://vantoryx-one.vercel.app/api/stripe-webhook`. Subscribe to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`.
4. Add the endpoint signing secret as `STRIPE_WEBHOOK_SECRET`.
5. Redeploy Vercel. The site reads the actual recurring prices from Stripe, sends buyers to Stripe Checkout, and applies Pro access after a signed webhook confirms the subscription. The Manage Subscription button opens Stripe's billing portal.

The site defaults to test mode. Test-mode checkouts do not collect real payments. Live charges require the adult account owner to add live Price IDs, a live secret key, and a live webhook secret, then explicitly set `STRIPE_LIVE_PAYMENTS_ENABLED=true`. Check the prices, refund/cancellation settings, and applicable business requirements before enabling that flag.

Stripe secret keys, Supabase service-role keys, and webhook secrets belong only in Vercel's private environment settings. Do not paste them into chat or commit them to GitHub.

## Billing behavior

- Guest AI chat remains free and does not use Stripe.
- Pro subscriptions pay for unlimited saved workspaces and chat history; they do not pay for AI inference.
- Stripe Checkout collects payment details on Stripe's hosted page.
- Subscription access is granted from verified Stripe webhooks, not from the browser's success redirect.
- The subscription UI remains disabled if Supabase, Stripe prices, or the webhook secret are missing.

## Checks

```bash
npm run check
npm test
```

The rate limiter in this MVP is in-memory and can reset or differ across serverless instances. Add persistent abuse controls, support and privacy policies, and production monitoring before opening paid sign-ups broadly.
