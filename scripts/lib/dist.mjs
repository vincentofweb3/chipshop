// MIT License, Copyright (c) 2026 kann420 — adapted from TapePool/TapePool-Dapp
// (reference/TapePool/app/scripts/lib/dist.mjs; see /NOTICE.md). Changes for ChipShop:
// BUDGET_BYTES raised to CLAUDE.md §8's 1.5 MB, and the RPC/host allowlists and fork-leak
// scanners trimmed down to what this repo actually needs.
//
// What a build folder is made of: its files, their hashes and content types, how DeWEB
// would chunk them, and what that costs. No network, no signing.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** DeWEB writes a file in chunks of at most this many bytes: `putFile` carries the first, `appendChunk` each later one (TAP-10 Appendix A). */
export const CHUNK_BYTES = 24_000;
/** A file has at most 350 chunks, and a shell refuses to read more than 8,400,000 bytes (TAP-10 §7.1). */
export const MAX_CHUNKS = 350;
/** CLAUDE.md §8: keep the whole app bundle under 1.5 MB. */
export const BUDGET_BYTES = 1_500_000;

/** Gas model, in the same shape TapePool measured on a fork (we re-measure for our own rehearsal before relying on it). */
export const GAS = {
  putFixed: 300_000,
  appendFixed: 170_000,
  perByte: 217,
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
};

/** The content type DeWEB stores for a path; an unknown extension is an error, never a guess. */
export function contentTypeOf(p) {
  const t = TYPES[path.posix.extname(p).toLowerCase()];
  if (!t) throw new Error(`no content type for ${p}: add its extension to scripts/lib/dist.mjs`);
  return t;
}

/** TAP-10 §7.1 step 6: what a shell makes of a stored content type. */
export function shellContentType(stored) {
  const clean = stored.replace(/[^A-Za-z0-9_.+/;= -]/g, "").slice(0, 100);
  return /^[^/\s;]+\/[^/\s;]+/.test(clean) ? clean : "application/octet-stream";
}

/** Gateway-reserved paths (TapeKit sw-gateway): a site file there would never be read. */
export function isReservedPath(p) {
  return p === "sw.js" || p === ".tape" || p.startsWith(".tape/");
}

function checkPath(p) {
  if (!/^[A-Za-z0-9._\-/]+$/.test(p) || p.startsWith("/") || p.endsWith("/") || p.split("/").some((s) => s === "" || s === "." || s === "..")) {
    throw new Error(`bad file path in the build: ${JSON.stringify(p)}`);
  }
  if (isReservedPath(p)) throw new Error(`${p} is a path the DeWEB gateway keeps for itself; a site file there is never served`);
}

export const sha256Hex = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/** The chunk ranges of a file of `size` bytes: [{ index, offset, length }]. An empty file is one empty chunk. */
export function chunkRanges(size, chunkBytes = CHUNK_BYTES) {
  if (!Number.isInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > CHUNK_BYTES) throw new Error(`chunk size must be 1 to ${CHUNK_BYTES} bytes`);
  const n = Math.max(1, Math.ceil(size / chunkBytes));
  return Array.from({ length: n }, (_, index) => ({ index, offset: index * chunkBytes, length: Math.min(chunkBytes, size - index * chunkBytes) }));
}

/** Estimated gas of one chunk transaction: the first chunk is a `putFile`, each later one an `appendChunk`. */
export function chunkGas(length, first) {
  return (first ? GAS.putFixed : GAS.appendFixed) + GAS.perByte * length;
}

/** Estimated gas to write one file with the given chunk size. */
export function fileGas(size, chunkBytes = CHUNK_BYTES) {
  return chunkRanges(size, chunkBytes).reduce((sum, c) => sum + chunkGas(c.length, c.index === 0), 0);
}

/**
 * Every file of a build folder, in upload order: assets first, `index.html` last, so that
 * nothing a visitor can open is ever half uploaded (the page that points at the assets
 * arrives after them).
 * @returns {{ path: string, size: number, sha256: string, contentType: string, chunks: number, data: Buffer }[]}
 */
export function readDist(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`${dir} is not a folder; build first`);
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isSymbolicLink()) throw new Error(`${full} is a symbolic link`);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) {
        const rel = path.relative(root, full).split(path.sep).join("/");
        checkPath(rel);
        const data = fs.readFileSync(full);
        const chunks = chunkRanges(data.length).length;
        if (chunks > MAX_CHUNKS) throw new Error(`${rel} has ${chunks} chunks; DeWEB allows ${MAX_CHUNKS}`);
        out.push({ path: rel, size: data.length, sha256: sha256Hex(data), contentType: contentTypeOf(rel), chunks, data });
      }
    }
  };
  walk(root);
  if (!out.some((f) => f.path === "index.html")) throw new Error(`${dir} has no index.html`);
  const total = out.reduce((s, f) => s + f.size, 0);
  if (total > BUDGET_BYTES) throw new Error(`build is ${total} bytes, over the ${BUDGET_BYTES}-byte budget (CLAUDE.md §8)`);
  const rank = (f) => (f.path === "index.html" ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Every 20-byte address written in a text, once each — used by the DeWEB-purity checks below. */
export const addressesIn = (text) => [...new Set(text.match(/0x[0-9a-fA-F]{40}\b/g) ?? [])];

/* ───────── "100% on-chain" static scan (TAP-10 §9) ───────── */

const ATTR = /\b(?:src|href|action|poster|data|formaction|background)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const SRCSET = /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi;
const CSS_IMPORT = /@import\s+(?:"([^"]*)"|'([^']*)')/gi;
const META_REFRESH = /<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*content\s*=\s*["'][^"']*url=([^"'>\s]+)/gi;
const isExternal = (u) => /^(?:https?|wss?|ftp):/i.test(u.trim()) || u.trim().startsWith("//");

/**
 * What a shell's static scan finds in the HTML and CSS of a site: references to something
 * off chain. A shell that finds any does not call the site "100% on-chain" (TAP-10 §9).
 * CLAUDE.md §0.12 requires zero findings before we publish.
 * @returns {{ file: string, url: string }[]}
 */
export function purityScan(files) {
  const out = [];
  for (const f of files) {
    const html = /\.html?$/i.test(f.path);
    const css = /\.css$/i.test(f.path);
    if (!html && !css) continue;
    const text = f.data.toString("utf8");
    const res = html ? [ATTR, SRCSET, CSS_URL, CSS_IMPORT, META_REFRESH] : [CSS_URL, CSS_IMPORT];
    for (const re of res) {
      for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
        const v = (m[1] ?? m[2] ?? m[3] ?? "").trim();
        if (!v) continue;
        for (const c of re === SRCSET ? v.split(",").map((s) => s.trim().split(/\s+/)[0]) : [v]) if (isExternal(c)) out.push({ file: f.path, url: c.slice(0, 120) });
      }
    }
  }
  return out;
}
