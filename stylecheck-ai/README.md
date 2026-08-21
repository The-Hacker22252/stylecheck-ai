# StyleCheck AI — real AI analysis, run locally

This now does a **real** analysis of the uploaded photo using Claude's
vision API. Every upload gets a genuinely different score, style label, and
checklist — it's not hardcoded anymore.

## How it works
- **Frontend** (`src/StyleCheckAI.jsx`): uploads the photo, plays the
  scanning animation, and calls `POST /api/analyze` with the image.
- **Backend** (`server/index.js`): a small Express server that receives the
  image, sends it to the Claude API with a prompt asking for a structured
  JSON verdict, and returns that JSON to the frontend.

The backend exists because your API key **cannot live in frontend code** —
anyone could open dev tools and steal it. The key only ever lives on the
server, in an untracked `.env` file.

## 1. Get an API key
Create a key at https://console.anthropic.com/settings/keys (you'll need a
billing method on the account — vision calls cost a small amount per image).

## 2. Add the key
```bash
cd server
cp .env.example .env
```
Open `server/.env` and paste your key in place of `sk-ant-your-key-here`.

## 3. Install & run
From the project root:
```bash
npm install
npm run dev
```
This starts **both** the Vite frontend (http://localhost:5173) and the
Express backend (http://localhost:3001) together. Open the frontend URL —
uploads made there are automatically proxied to the backend.

If you'd rather run them separately (two terminals):
```bash
npm run dev:server   # backend on :3001
npm run dev:client   # frontend on :5173
```

## Files that matter
- `src/StyleCheckAI.jsx` — the whole UI (hero, processing, results, error
  screens). The paywall screen's code is still in here but currently
  unreachable — processing goes straight to results.
- `server/index.js` — the backend endpoint that calls the Claude API.
- `server/.env` — your API key (never commit this — it's git-ignored below).

## Moving to Lovable / Replit
Both the frontend component and the backend endpoint need to move together
now — the app won't do real analysis without the backend:
1. Create the frontend project (React + Vite + Tailwind) and drop in
   `src/StyleCheckAI.jsx`. Install `lucide-react`.
2. Add a backend function/server (Replit: a Node server works as-is; Lovable:
   use its backend/edge-function feature) running the logic in
   `server/index.js`.
3. Set `ANTHROPIC_API_KEY` as a secret/environment variable on that platform
   — never hardcode it in the frontend.
4. Point the frontend's `fetch("/api/analyze")` call at wherever that
   platform hosts the backend (may need a full URL instead of a relative
   path, depending on the platform).

## Re-enabling the paywall
In `src/StyleCheckAI.jsx`, inside the processing `useEffect`, the success
path currently does:
```js
setTimeout(() => {
  if (!cancelled) setStep("results");
}, 350);
```
Change `setStep("results")` to `setStep("paywall")` (and set
`setSecondsLeft(299)` alongside it) to route through the paywall again
before showing results.

## .gitignore
If you put this in git, make sure `server/.env` and `node_modules/` are
ignored so your API key never gets committed.
