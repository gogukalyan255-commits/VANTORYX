# VANTORYX NEXUS

VANTORYX NEXUS is a small AI workspace with a browser chat interface and a server-side AI API. It uses AI Horde's anonymous, free OpenAI-compatible chat endpoint. No provider key, account, card, or paid fallback is used.

## Run locally

Requirements: Node.js 20.12 or newer.

1. Copy `.env.example` to `.env` if you want to change the local port or request limit.
2. Start the app:

   ```bash
   npm start
   ```

3. Open `http://localhost:3000`.

Node loads `.env` with its built-in environment file support. No AI API key is needed.

## Deploy on Vercel

Import the repository into Vercel with the project root set to the repository root. Vercel serves the files in `public/` and deploys the handlers in `api/` as Node.js Functions. The endpoints are `GET /api/health` and `POST /api/chat`.

No Vercel AI secret is needed. The app uses only AI Horde's anonymous free chat service; it never calls OpenAI or sends requests to paid models. AI Horde is community-powered, so workers can be busy, replies may take longer, and service availability can change.

You can deploy the same project to another Node.js host by running `npm start`.

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Local or Node service port | `3000` |
| `MAX_REQUESTS_PER_MINUTE` | In-memory per-IP request limit | `20` |

## Checks

```bash
npm run check
npm test
```

## Current scope

This is a working single-session AI workspace. It does not include user accounts, saved server-side conversations, payment processing, subscriptions, or usage billing. The in-memory rate limiter is a basic MVP guard; it is not a per-customer quota and can reset or differ across serverless instances. Do not start charging users until account security, persistent usage limits, billing, privacy terms, and monitoring are added.

Prompts are sent to AI Horde and may be handled by volunteer-run workers. Avoid entering sensitive personal or business information.
