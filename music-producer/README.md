# Side A

A standalone voice-directed music studio. The Cloudflare Worker serves the browser app and opens the OpenRouter Realtime connection on behalf of the signed-in listener.

## Try it

[Open the studio in GitHub Codespaces](https://github.com/codespaces/new?repo=666505577&ref=feat%2Fmusic-producer&devcontainer_path=.devcontainer%2Fmusic-producer%2Fdevcontainer.json). Create the codespace, then open Side A on the Ports tab if it doesn’t open automatically. Use the sample to try playback without signing in. Sign in with OpenRouter for live voice and generation.

To personalize it, change the producer instructions in `src/coaching.ts`, the record animation in `src/Turntable.tsx`, or the cover direction in `src/generation.ts`. Run `npm run build` and refresh.

## Run locally

Use Node 24 and npm in this directory.

```sh
npm ci
npm run dev
```

Open the local address printed by Wrangler. Sign in with OpenRouter, select a workspace with credits, and review the suggested $5 limit and one-hour expiry. The workspace pays for voice, coaching, song generation and artwork.

Choose Normal to direct Gemini Live or Coach for a guided session. Try “Make a dreamy instrumental for a night drive. Let the piano lead.” Review the brief and press **Make a take** to generate music with Lyria 4 and artwork with Nano Banana 3. In Coach, play a section and ask how to improve it. Gemini Live gets your microphone, a song plan and playback position. Each take is a fresh generation. Download favorites before leaving the page.

## Deploy

Sign in to Cloudflare with a user who can publish Workers and SQLite-backed Durable Objects.

```sh
npx wrangler login
npm run deploy
```

The app derives the OAuth callback from its own origin. Use HTTPS on a phone. A static host alone cannot run the relay.

## How it works

The Worker exchanges a one-time OpenRouter OAuth code using PKCE and checks the returned state. The browser holds an opaque HTTP-only session cookie. A Durable Object stores the grant server-side for up to an hour and clears it on sign-out. Sign-out clears the studio session. Manage the underlying grant in OpenRouter. Avoid logging OAuth callback queries or user audio.

The Worker authenticates the WebSocket upgrade with the user's grant, forwarding only to Gemini Live. It also streams song generation, cover art and typed coaching through a fixed list of models. Typed coaching uses Gemini 4 Neon. Voice tools can prepare a brief, and the listener confirms generation.

## Check

```sh
npm run check
npm test
npm run build
npx wrangler deploy --dry-run
```

The tests use synthetic authorization responses and local audio fixtures. A live test requires signing in and using workspace credits.
