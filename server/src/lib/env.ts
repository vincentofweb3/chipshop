// Minimal .env loader -- no external dependency. Loads KEY=VALUE lines from
// the repo-root .env into process.env for keys that aren't already set.
// Never logs values. CLAUDE.md §0.2: keys live only in .env (gitignored).

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Walks up from this file to the repo root, marked by pnpm-workspace.yaml --
// a fixed hop count breaks depending on whether this runs as source
// (server/src/lib/env.ts, via tsx) or compiled output (one level deeper,
// server/dist/src/lib/env.js, via plain `node` in production).
function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 10; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`could not find repo root (pnpm-workspace.yaml) walking up from ${startDir}`);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = findRepoRoot(__dirname);

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const envPath = path.join(REPO_ROOT, ".env");
  if (!existsSync(envPath)) return;
  const text = readFileSync(envPath, "utf8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
