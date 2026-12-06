# Deploying ChipShop

Two separate deploys: the **server** (API + delivery worker + MCP, Node, needs to run continuously) and the **app** (static frontend). Both are live:

- Server: **https://chipshop-server-production.up.railway.app** (Railway)
- App: **https://chipshop-alpha.vercel.app** (Vercel)

## 1. Server — Railway

Deployed via the Railway CLI (`railway up`) from the repo root, not the dashboard's GitHub-connect flow. Three real bugs surfaced doing this for the first time — see the commit `7a38325` message and `docs/ADDRESSES.md` for the full story; the short version:

- Railway's current builder (**Railpack**, not the deprecated Nixpacks/`railway.json` combo) looks for `build`/`start` **scripts in the root `package.json`**, not a subdirectory setting. There is no "set root directory to server/" step — the whole monorepo ships, and root `package.json` has:
  ```json
  "scripts": {
    "build": "pnpm --filter @chipshop/circuits run build && pnpm --filter @chipshop/crypto run build && pnpm --filter server run build",
    "start": "node server/dist/src/listen.js"
  }
  ```
- `server/package.json` pins `"engines": { "node": "22.x" }` — `better-sqlite3`'s native bindings don't compile on bleeding-edge Node (this is also why the Vercel app build is scoped away from `server` entirely; see below).
- `@chipshop/circuits` and `@chipshop/crypto` needed real `tsc` builds (they never had one before this; dev always ran through `tsx`, which doesn't need compiled output). Each now has a `tsconfig.build.json` (src/ only, explicit `rootDir`) and a `build` script.

To redeploy: `railway up --ci --yes --service chipshop-server` from the repo root (CLI must be logged in, `railway link` to the project first if needed).

### Environment variables (already set on the live service)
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
PUBLIC_BASE_URL=https://chipshop-server-production.up.railway.app
```
Set via `railway variable set KEY --stdin --service chipshop-server` (pipes the value in, never prints it, never appears as a CLI arg). The domain's **target port must be set explicitly** (`railway domain update <id> --port 8787`) — a freshly generated domain doesn't know which port to route to by default and 502s until you do.

A persistent **volume** is mounted at `/app/server/data` (`railway volume add --mount-path /app/server/data`), so the SQLite event-cache/checkpoint survives redeploys — without it, every redeploy replays the entire Purchased-event history from the deploy block before the delivery worker catches up, which took several minutes on a cold run.

### Verify it's live
```bash
curl https://chipshop-server-production.up.railway.app/api/health
curl https://chipshop-server-production.up.railway.app/.well-known/tapeapi.json
```
`api/health` should show `"marketConfigured": true` and `"deliveryWorker": {"running": true}`.

### Render, if you'd rather use it instead
Same shape, dashboard-driven since there's no official npm-distributed CLI (install via `curl -fsSL https://raw.githubusercontent.com/render-oss/cli/refs/heads/main/bin/install.sh | sh` if you want one): New → Web Service → connect the repo → root directory left as the repo root → build command `pnpm run build` → start command `pnpm run start` → same env vars → the service gets a `https://<name>.onrender.com` URL for `PUBLIC_BASE_URL`.

## 2. App — Vercel

Already deployed (`vincentofweb3s-projects/chipshop` project). Also CLI-driven, also needed a monorepo-specific fix: Vercel's default `npm install` (scoped to whatever directory you run it from) breaks immediately here, so the repo-root `vercel.json` scopes the install to just the app's own dependency tree:
```json
{
  "installCommand": "pnpm install --frozen-lockfile --filter app...",
  "buildCommand": "pnpm --filter app build",
  "outputDirectory": "app/dist"
}
```
`--filter app...` matters beyond "use pnpm correctly" — an unscoped install pulls in `server`'s `better-sqlite3`, which doesn't compile on Vercel's Node version at all (same class of issue as the Railway Node-version pin, opposite fix: here we just don't need that dependency in the frontend build).

`VITE_API_BASE=https://chipshop-server-production.up.railway.app` is set as a Vercel env var (Production) so the built app points at the real server.

To redeploy: `vercel --yes --prod` **from the repo root** (not `app/`) — running it from `app/` re-links to a different, broken stray project instead of the real one (`vincentofweb3s-projects/chipshop`). If in doubt, `cat .vercel/project.json` and confirm `projectName` before deploying.

## 3. DeWEB (the on-chain copy)

Already partly done — a hello-world is live at https://32-2-272.tapekit.org/. Publishing the full built app:
```bash
cd app && pnpm build && cd ..
node scripts/deweb-publish.mjs plan     # dry run, shows what would change and the gas cost
node scripts/deweb-publish.mjs publish  # actually writes to SiteRegistry, paid by DEPLOYER_PK
node scripts/deweb-publish.mjs verify   # reads every file back and checks its hash
```
This spends a small amount of the deployer wallet's OKB (chunked `putFile`/`appendChunk` calls) — run `plan` first and check the number before `publish`.
