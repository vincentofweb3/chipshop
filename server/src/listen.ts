// Real HTTP bootstrap for Railway/Render (CLAUDE.md §6). Kept separate from
// index.ts, which stays a pure `export default app` -- tests call its
// exported route/lib functions directly and never need a bound port.
import { serve } from "@hono/node-server";
import app from "./index.js";

const port = Number(process.env.PORT ?? 8787);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`[chipshop-server] listening on http://localhost:${info.port}`);
});
