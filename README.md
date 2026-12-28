# VANTORYX NEXUS

VANTORYX NEXUS is a small AI workspace with a browser chat interface and a Node.js API server. The server keeps the AI provider key out of browser code.

## Run locally

Requirements: Node.js 20.12 or newer.

1. Copy `.env.example` to `.env`.
2. Put your AI provider key in `OPENAI_API_KEY` in `.env`.
3. Start the app:

   ```bash
   npm start
   ```

4. Open `http://localhost:3000`.

The server loads `.env` using Node's built-in environment file support. You can also set the variables in your terminal or hosting provider. Never commit `.env` or put a provider key in `public/` files.

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `OPENAI_API_KEY` | Secret key for the configured AI provider | Empty |
| `OPENAI_BASE_URL` | OpenAI-compatible API base URL | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | Model name supported by that provider | `gpt-4o-mini` |
| `PORT` | HTTP server port | `3000` |
| `MAX_REQUESTS_PER_MINUTE` | Per-IP request limit in this server process | `20` |

`GET /api/health` reports whether a key is configured. `POST /api/chat` accepts a `messages` array with `user` and `assistant` messages.

## Checks

```bash
npm run check
npm test
```

## Deployment

Deploy the repository as a Node.js web service on a host that supports Node.js 20.12 or newer and runs `npm start`. Set `OPENAI_API_KEY` in the host's private environment settings, keep HTTPS enabled, and use the host-provided `PORT` value.

GitHub stores the source code; it does not run this backend by itself. The app needs a Node.js web service to answer AI requests.

## Current scope

This is a working single-session AI workspace. It does not include user accounts, saved server-side conversations, payment processing, subscriptions, or usage billing. The in-memory rate limiter is intended for a small MVP and resets when the server restarts. Do not start charging users until account security, persistent usage limits, billing, privacy terms, and monitoring are added.

Prompts are sent to the AI provider configured by the operator. Avoid entering sensitive personal or business information.
