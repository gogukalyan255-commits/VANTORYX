# VANTORYX NEXUS

VANTORYX NEXUS is a browser AI workspace. Guest chat uses AI Horde's anonymous free endpoint. Sign-in supports email and password, Google, and Microsoft. The Vercel deployment uses its connected Prisma Postgres database for accounts and private saved workspaces.

## Chat with Nexus

- Select **New chat** to start a conversation. Search titles with Ctrl/Cmd + K, or open a chat’s menu to pin, rename or delete it. Signed-in Postgres accounts support multiple chats per workspace. Each chat loads the most recent 100 messages. Existing messages are preserved in **Previous chat**. Guest history is stored in this browser, subject to local storage limits.
- **Temporary** skips local and workspace history. AI Horde volunteer workers still process the conversation, including attached text. Avoid sending sensitive or private information. The last 20 messages up to 16,000 characters are used for context.
- The **Nexus** menu changes the response style. The composer accepts text, Markdown, CSV and source files up to 10,000 characters. Dictation and read-aloud depend on browser support. Dictation can use an external speech service.
- **Research** searches English Wikipedia with a question of up to 400 characters, provides linked sources and sends matching excerpts to the AI. When AI workers are unavailable you may see the source excerpts directly. This mode does not search the entire web.
- Stop a pending reply, retry a failed request, copy an answer or code block, or download a Markdown transcript. Streamed text may arrive all at once depending on the free worker. The first request to a workspace applies additive Postgres schema changes automatically.

## Account details and plan previews

Use the account card at the top of the sidebar or the account icon on narrow screens. **Workspace** lets guests and members start chats, search saved conversations, try a prompt from the library and continue a draft in the main composer. Typing a draft never sends it. Preferences for appearance and response style are stored in this browser.

Open **Profile** to see your email, account ID, sign-in method, join date, current workspace, saved chat count and plan. For direct Postgres email accounts, **Change password** requires your current password and a different new password of 12 to 256 characters. A successful change rotates the session in this browser and invalidates all earlier sessions. On Postgres, you can save a display name or clear it to use the default. The profile API uses the signed-in session and only accepts changes to the display name. Supabase profiles are read-only.

Open **Plans & payments** from the sidebar or account panel to compare Free, Pro (US$19 monthly or US$190 yearly) and Max (US$49 monthly or US$490 yearly). The proposed annual prices cover twelve months for the cost of ten. This preview shows $0 due today. Choosing a tier leaves the current plan and access unchanged, collects no payment information and never calls checkout. The optional Supabase billing integration below is separate.

## Run locally

Requirements: Node.js 20.12 or newer.

1. Run `npm ci` and copy `.env.example` to `.env`.
2. Set `STORAGE_DATABASE_URL` to a dedicated development Postgres connection string to try accounts locally. Set `SITE_URL=http://localhost:3000`.
3. Start the app with `npm start` and open `http://localhost:3000`.

Guest chat works without account settings. Run `npm test` to exercise sign-in and saved workspaces against an in-memory Postgres database and simulated identity providers.

## Email and password on Vercel

The site reads the first Postgres URL available in `STORAGE_DATABASE_URL_POOLED`, `STORAGE_POSTGRES_URL` or `STORAGE_DATABASE_URL`. The database role needs schema creation rights. The first registration or a visit to `/api/auth?check=1` initializes tables in the dedicated `vantoryx` schema. Check enabled methods at `/api/config`. Use a separate database for untrusted previews.

Choose **Sign in → New here? Create an account**, enter your email and a unique password of at least 12 characters, then choose **Create account**. This signs you in and opens a private free workspace. To return, use the same method. Sessions expire after 30 days and sign-out revokes the current session.

This mode uses email as a login name. It does not verify mailbox ownership or send password resets. Save your password securely. The database stores salted scrypt password hashes and hashed session tokens. No address receives special access. Google and Microsoft identities are separate from password accounts even if they display the same email. Use the same method each time to access your saved workspace.

## Enable Google and Microsoft

Use this exact **Web** redirect URI for both providers on the production site.

```text
https://vantoryx-one.vercel.app/api/auth-callback
```

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), select the VANTORYX project and configure the audience and app branding. Create a **Web application** client with the redirect URI above. For a testing audience, add the intended Google accounts as test users. See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
2. In [Microsoft Entra app registrations](https://entra.microsoft.com/), register a Web app supporting organizational and personal Microsoft accounts. Add the same redirect URI. Create a client secret and copy its **Value**. See [Microsoft OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc).
3. In the Vercel project's **Settings → Environment Variables**, set `SITE_URL` to `https://vantoryx-one.vercel.app`. Add each provider's pair in Production. For Google use `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. For Microsoft use `MICROSOFT_CLIENT_ID` (Application ID) and `MICROSOFT_CLIENT_SECRET`. Never add secrets to the repository or chat.
4. Redeploy. Each connected provider appears enabled independently. Test with the registered account, sign out, then use the same provider again to check that the original workspace loads. The app uses OpenID Connect with PKCE, state and nonce. Provider tokens stay on the server.

## Alternate Supabase installation

Use this for an existing Supabase installation or an empty deployment. The two databases have separate users and workspace IDs. Switching a populated deployment requires a planned migration. Postgres takes precedence when the Vercel storage variables exist, unless `ACCOUNT_STORE=supabase` is selected. The Stripe subscription integration below requires the Supabase schema and stays disabled in direct Postgres mode.

1. Create a Supabase project owned by the adult responsible for the service.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). It creates workspace, saved-message, and subscription tables with row-level security enabled.
3. Enable email/password and confirmation in Supabase Auth. Set the Site URL to the site origin and allow the exact `/api/auth-callback` URL above. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for public email delivery. For social sign-in follow the Supabase [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) and [Microsoft](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure) guides. Register the Supabase callback with each provider and store those credentials in Supabase. This deployment reads enabled methods from Supabase Auth.
4. Add these Vercel environment variables:
   - `SUPABASE_URL`: the project URL.
   - `SUPABASE_PUBLISHABLE_KEY`: the project's publishable key (or set `SUPABASE_ANON_KEY` for an older project).
   - `SUPABASE_SERVICE_ROLE_KEY`: the server-only service-role key. Never expose it in browser code or commit it.
   - `SITE_URL`: `https://vantoryx-one.vercel.app`.

Open the email link in the browser used to sign up. After confirming in a different browser, sign in with your password. Auth needs only the Supabase URL and publishable key. Saved workspaces require the service-role key and schema. Free accounts can keep one workspace. Pro subscriptions unlock unlimited workspaces.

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
