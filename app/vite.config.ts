import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repoRoot = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    // allow the dev server to read deployments/xlayer.json at the repo root
    // (app/src/lib/deployments.ts imports it as the single source of truth
    // for on-chain values, per CLAUDE.md §0.9).
    fs: { allow: [repoRoot] },
  },
});
