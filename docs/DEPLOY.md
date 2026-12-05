# Deploying ChipShop

Two separate deploys: the **server** (API + delivery worker + MCP, Node, needs to run continuously) and the **app** (static frontend). Do these yourself — the server's env vars include private keys, and per our own security rule (`docs/SECURITY.md`), those should never pass through anyone else's hands, including mine.

## 1. Server — Railway or Render

Either works; both run a long-lived Node process for free/cheap on a hobby tier.

**Railway:**
1. https://railway.app → New Project → Deploy from GitHub repo → pick `vincentofweb3/chipshop`.
2. Settings → set the root directory to `server/`.
3. Build command: `pnpm install --frozen-lockfile && pnpm build`. Start command: `pnpm start` (runs `node dist/src/listen.js`).
4. Add every variable below under Variables.
5. Deploy. Railway gives you a public URL like `https://chipshop-production.up.railway.app` — that's your `PUBLIC_BASE_URL`. Add that var and redeploy once you have it (it needs to know its own URL to build correct links).

**Render** is the same shape: New → Web Service → connect the repo → root directory `server/` → same build/start commands → add the same env vars → the service gets a `https://<name>.onrender.com` URL, which is your `PUBLIC_BASE_URL`.

### Environment variables to set (values only you should type in)

```
CHAIN_ID=196
RPC_URL=https://rpc.xlayer.tech
RPC_URL_FALLBACK=https://xlayerrpc.okx.com
DEPLOYER_PK=
RELAYER_PK=
DELIVERY_PK=
DELIVERY_X25519_SK=
AGENT_PK=
PORT=8787
PUBLIC_BASE_URL=        # fill in after the first deploy gives you a URL
```

Pull the exact private keys from your own `.env` (never from chat, never from me) — paste each into the host's dashboard directly. Don't commit `.env`; it already isn't (`.gitignore`).

### Verify it's live
```bash
curl https://<your-host>/api/health
curl https://<your-host>/.well-known/tapeapi.json
```
`api/health` should show `"marketConfigured": true` and `"deliveryWorker": {"running": true}`.

## 2. App — Vercel or Cloudflare Pages

**Vercel:**
1. https://vercel.com/new → import `vincentofweb3/chipshop`.
2. Root directory: `app/`. Framework preset: Vite. Build command: `pnpm build`. Output directory: `dist`.
3. Environment variable: `VITE_API_BASE=https://<your-hosted-server-url>` (from step 1).
4. Deploy. You get a `https://chipshop-<hash>.vercel.app` URL — that's the "web host" link for `docs/JUDGES.md` and the submission form.

**Cloudflare Pages** is equivalent: Workers & Pages → Create → connect the repo → root directory `app/` → build command `pnpm build` → output `dist` → same `VITE_API_BASE` env var.

Either way, update `docs/JUDGES.md`'s "Try it" line with the real URL once it's live.

## 3. DeWEB (the on-chain copy)

Already partly done — a hello-world is live at https://32-2-272.tapekit.org/. Publishing the full built app:
```bash
cd app && pnpm build && cd ..
node scripts/deweb-publish.mjs plan     # dry run, shows what would change and the gas cost
node scripts/deweb-publish.mjs publish  # actually writes to SiteRegistry, paid by DEPLOYER_PK
node scripts/deweb-publish.mjs verify   # reads every file back and checks its hash
```
This spends a small amount of the deployer wallet's OKB (chunked `putFile`/`appendChunk` calls) — run `plan` first and check the number before `publish`.
