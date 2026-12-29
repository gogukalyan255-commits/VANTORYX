# VANTORYX NEXUS

VANTORYX NEXUS is a small AI workspace with a browser chat interface and a server-side AI API. The provider key stays out of browser code.

## Run locally

Requirements: Node.js 20.12 or newer.

1. Copy `.env.example` to `.env`.
2. Add your AI provider key to `OPENAI_API_KEY` in `.env`.
3. Start the app:

   ```bash
   npm start
   ```

4. Open `http://localhost:3000`.

Node loads `.env` with its built-in environment file support. You can also set the variables in your terminal or hosting provider. Never commit `.env` or put a provider key in `public/` files.

## Deploy on Vercel

Import the repository into Vercel with the project root set to the repository root. Vercel serves the files in `public/` and deploys the handlers in `api/` as Node.js Functions. The endpoints are `GET /api/health` and `POST /api/chat`.

Add `OPENAI_API_KEY` in the Vercel project's Environment Variables for the deployments you want to use, then redeploy. Keep the key in Vercel's private environment settings. The function also accepts `OPENAI_BASE_URL`, `OPENAI_MODEL`, and `MAX_REQUESTS_PER_MINUTE`.

You can deploy the same project to another Node.js host by running `npm start` and setting the same environment variables.

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `OPENAI_API_KEY` | Secret key for the configured AI provider | Empty |
| `OPENAI_BASE_URL` | OpenAI-compatible API base URL | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | Model name supported by that provider | `gpt-4o-mini` |
| `PORT` | Local or Node service port | `3000` |
| `MAX_REQUESTS_PER_MINUTE` | In-memory per-IP request limit | `20` |

## Checks

```bash
npm run check
npm test
```

## Current scope

This is a working single-session AI workspace. It does not include user accounts, saved server-side conversations, payment processing, subscriptions, or usage billing. The in-memory rate limiter is a basic MVP guard; it is not a per-customer quota and can reset or differ across serverless instances. Do not start charging users until account security, persistent usage limits, billing, privacy terms, and monitoring are added.

Prompts are sent to the AI provider configured by the operator. Avoid entering sensitive personal or business information.
