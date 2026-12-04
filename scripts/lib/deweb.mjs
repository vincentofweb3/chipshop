// MIT License, Copyright (c) 2026 kann420 — adapted from TapePool/TapePool-Dapp
// (reference/TapePool/app/scripts/lib/deweb.mjs; see /NOTICE.md). Changes for ChipShop:
// TARGET is no longer a hardcoded constant — it's built from deployments/xlayer.json by
// scripts/lib/config.mjs, so this file works for whichever processor/HQ circuit we end up
// on. The rehearse/update-probe/fee-test machinery TapePool used for its own test suite was
// dropped; `scripts/deweb-publish.mjs` adds a real `publish` command instead (TapePool's own
// publishing is the holder's job via a generated cast script, which we do differently).
//
// Sources: TAP-10 (Appendix A, §6, §7) and the contracts' own selectors. Nothing in this
// file signs a transaction.

import { createClient, encodeFunctionData, getAddress, http, parseAbi } from "viem";
import { call, getBalance, getBlock, getGasPrice, getStorageAt, readContract } from "viem/actions";
import { CHUNK_BYTES, chunkGas, chunkRanges, sha256Hex } from "./dist.mjs";

const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

export const ABI = {
  opener: parseAbi([
    "function open(address circuits, uint256 id) payable",
    "function FEE() view returns (uint256)",
    "function accountOf(address circuits, uint256 id) view returns (address)",
    "function isOpened(address circuits, uint256 id) view returns (bool)",
  ]),
  registry: parseAbi([
    "function putFile(address container, string path, string contentType, bytes32 sha256Hash, bytes data)",
    "function appendChunk(address container, string path, uint256 expectIndex, bytes data)",
    "function removeFile(address container, string path)",
    "function setFallback(address container, string path)",
    "function setOperator(address container, address op, uint256 ttl)",
    "function fileInfo(address container, string path) view returns (uint32 size, string contentType, bytes32 sha256Hash, uint40 updatedAt, uint256 chunkCount)",
    "function read(address container, string path) view returns (bytes)",
    "function readRange(address container, string path, uint256 offset, uint256 len) view returns (bytes)",
    "function pathCount(address container) view returns (uint256)",
    "function pathsRange(address container, uint256 from, uint256 n) view returns (string[])",
    "function fallbackPath(address container) view returns (string)",
  ]),
  binding: parseAbi([
    "function bind(string name, address container, uint256 months) payable",
    "function monthlyFee() view returns (uint256)",
    "function isLive(string name, address container) view returns (bool)",
    "function isContainerLive(address container) view returns (bool)",
    "function containerPaidUntil(address container) view returns (uint40)",
  ]),
  factory: parseAbi(["function cpuAt(uint256 i) view returns (address)"]),
  circuits: parseAbi(["function ownerOf(uint256 id) view returns (address)"]),
  oracle: parseAbi(["function getL1Fee(bytes data) view returns (uint256)"]),
};

export const STEP_GAS = { open: 170_000, setFallback: 115_000, bind: 195_000, removeFile: 110_000 };
export const MONTH_SECONDS = 30 * 86_400;

export const bindExpiry = (state, months) => Math.max(state.now, Number(state.paidUntil)) + months * MONTH_SECONDS;

export const nameOf = (t) => `${t.circuitId}.${t.areaCode}.${t.processorNumber}.tape`;
export const gatewayHost = (t) => `${t.circuitId}-${t.areaCode}-${t.processorNumber}.${t.gatewayDomain}`;
export const gatewayOpenHost = (t) => `${t.circuitId}-${t.areaCode}-${t.processorNumber}-open.${t.gatewayDomain}`;

export const makeClient = (url) => createClient({ transport: http(url, { timeout: 60_000, retryCount: 3 }) });

/**
 * Read-only: everything a publish plan depends on. `files` maps each path the container
 * holds to its `fileInfo`. Nothing here needs a key; it works against the public RPC.
 */
export async function readState(client, t) {
  const rc = (address, abi, functionName, args = []) => readContract(client, { address, abi, functionName, args });
  const [block, holder, cpu, container, opened, openFee, monthlyFee, regImpl, bindImpl] = await Promise.all([
    getBlock(client),
    rc(t.circuits, ABI.circuits, "ownerOf", [t.circuitId]),
    rc(t.factory, ABI.factory, "cpuAt", [BigInt(t.processorNumber)]),
    rc(t.opener, ABI.opener, "accountOf", [t.circuits, t.circuitId]),
    rc(t.opener, ABI.opener, "isOpened", [t.circuits, t.circuitId]),
    rc(t.opener, ABI.opener, "FEE"),
    rc(t.binding, ABI.binding, "monthlyFee"),
    getStorageAt(client, { address: t.registry, slot: IMPL_SLOT }),
    getStorageAt(client, { address: t.binding, slot: IMPL_SLOT }),
  ]);
  const impl = (slot) => getAddress(`0x${(slot ?? "0x").slice(-40).padStart(40, "0")}`);
  const name = nameOf(t);
  const state = {
    now: Number(block.timestamp),
    holder: getAddress(holder),
    processorOk: getAddress(cpu) === getAddress(t.circuits),
    container: getAddress(container),
    opened,
    openFee,
    monthlyFee,
    registryImplOk: impl(regImpl) === getAddress(t.registryImpl),
    bindingImplOk: impl(bindImpl) === getAddress(t.bindingImpl),
    name,
    live: false,
    containerLive: false,
    paidUntil: 0n,
    fallback: "",
    files: new Map(),
  };
  if (opened) {
    const [live, containerLive, paidUntil, fallback, count] = await Promise.all([
      rc(t.binding, ABI.binding, "isLive", [name, state.container]),
      rc(t.binding, ABI.binding, "isContainerLive", [state.container]).catch(() => false),
      rc(t.binding, ABI.binding, "containerPaidUntil", [state.container]).catch(() => 0n),
      rc(t.registry, ABI.registry, "fallbackPath", [state.container]),
      rc(t.registry, ABI.registry, "pathCount", [state.container]),
    ]);
    Object.assign(state, { live, containerLive, paidUntil: BigInt(paidUntil), fallback });
    for (let from = 0n; from < count; from += 50n) {
      const page = await rc(t.registry, ABI.registry, "pathsRange", [state.container, from, 50n]);
      for (const p of page) {
        const [size, contentType, hash, updatedAt, chunkCount] = await rc(t.registry, ABI.registry, "fileInfo", [state.container, p]);
        state.files.set(p, { size, contentType, sha256: hash.slice(2), updatedAt: BigInt(updatedAt), chunkCount: Number(chunkCount) });
      }
    }
  }
  return state;
}

/** The balance and prices a publish is judged against: read-only calls to a real RPC. */
export async function readPrices(client, holder) {
  const [gasPrice, balance] = await Promise.all([getGasPrice(client), getBalance(client, { address: holder })]);
  return { gasPrice, holderBalance: balance };
}

/** `getL1Fee` of the oracle for some calldata: 0 when X Layer charges no data fee. */
export async function l1FeeFor(client, dataHex, t) {
  try {
    const data = encodeFunctionData({ abi: ABI.oracle, functionName: "getL1Fee", args: [dataHex] });
    const r = await call(client, { to: t.l1Oracle, data });
    return r.data ? BigInt(r.data) : null;
  } catch {
    return null;
  }
}

const enc = (abi, functionName, args) => encodeFunctionData({ abi, functionName, args });
const chunkHex = (data, c) => `0x${data.subarray(c.offset, c.offset + c.length).toString("hex")}`;

/** Is the file on chain exactly the one in the build? Size, hash, content type, fully uploaded. */
export function sameFile(on, f) {
  return Boolean(on) && on.size === f.size && on.sha256 === f.sha256 && on.contentType === f.contentType && on.chunkCount >= 1;
}

/**
 * The ordered transactions that put `files` (from `readDist`, assets first and `index.html`
 * last) in the container: open (only if not opened yet), each changed file chunk by chunk,
 * setFallback, bind (only while the name is not live, or when `months` is given), and with
 * `prune` a removeFile for every on-chain path the build no longer has. Unchanged files are
 * skipped, so a re-publish only sends what changed (CLAUDE.md §8).
 */
export function buildPlan({ files, state, target, months, chunkBytes = CHUNK_BYTES, prune = false, stepGas = STEP_GAS }) {
  const txs = [];
  const skipped = [];
  const add = (t) => txs.push({ n: txs.length + 1, value: 0n, ...t });
  const container = state.container;

  if (!state.opened) {
    add({
      kind: "open",
      label: "open the container of the HQ circuit",
      to: target.opener,
      fn: "open(address,uint256)",
      args: [target.circuits, target.circuitId.toString()],
      value: state.openFee,
      data: enc(ABI.opener, "open", [target.circuits, target.circuitId]),
      gas: stepGas.open,
    });
  }

  for (const f of files) {
    if (sameFile(state.files.get(f.path), f)) {
      skipped.push(f.path);
      continue;
    }
    const ranges = chunkRanges(f.size, chunkBytes);
    for (const c of ranges) {
      const hex = chunkHex(f.data, c);
      if (c.index === 0) {
        add({
          kind: "putFile",
          label: `${f.path}  chunk 1/${ranges.length}`,
          to: target.registry,
          fn: "putFile(address,string,string,bytes32,bytes)",
          args: [container, f.path, f.contentType, `0x${f.sha256}`, `<${c.length} bytes>`],
          data: enc(ABI.registry, "putFile", [container, f.path, f.contentType, `0x${f.sha256}`, hex]),
          gas: chunkGas(c.length, true),
          file: f.path,
          chunkIndex: 0,
        });
      } else {
        add({
          kind: "appendChunk",
          label: `${f.path}  chunk ${c.index + 1}/${ranges.length}`,
          to: target.registry,
          fn: "appendChunk(address,string,uint256,bytes)",
          args: [container, f.path, String(c.index), `<${c.length} bytes>`],
          data: enc(ABI.registry, "appendChunk", [container, f.path, BigInt(c.index), hex]),
          gas: chunkGas(c.length, false),
          file: f.path,
          chunkIndex: c.index,
        });
      }
    }
  }

  if (state.fallback !== "index.html") {
    add({
      kind: "setFallback",
      label: "single-page fallback: unknown paths without an extension serve index.html",
      to: target.registry,
      fn: "setFallback(address,string)",
      args: [container, "index.html"],
      data: enc(ABI.registry, "setFallback", [container, "index.html"]),
      gas: stepGas.setFallback,
    });
  }

  if (!state.live || months !== undefined) {
    if (months === undefined) throw new Error("months is required: how long the name stays live is a decision, not a default");
    if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error("months must be a whole number from 1 to 120");
    const m = BigInt(months);
    add({
      kind: "bind",
      label: `bind ${state.name} to the container for ${m} month(s)`,
      to: target.binding,
      fn: "bind(string,address,uint256)",
      args: [state.name, container, m.toString()],
      value: m * state.monthlyFee,
      data: enc(ABI.binding, "bind", [state.name, container, m]),
      gas: stepGas.bind,
      expiresAt: bindExpiry(state, Number(m)),
      note: "value = months x monthlyFee(), read when the plan was made; read it again right before signing",
    });
  }

  const stale = [...state.files.keys()].filter((p) => !files.some((f) => f.path === p));
  if (prune) {
    for (const p of stale) {
      add({ kind: "removeFile", label: `remove ${p} (no longer in the build)`, to: target.registry, fn: "removeFile(address,string)", args: [container, p], data: enc(ABI.registry, "removeFile", [container, p]), gas: stepGas.removeFile });
    }
  }
  return { txs, skipped, stale, chunkBytes, name: state.name, container };
}

export const planTotals = (plan) => ({
  txs: plan.txs.length,
  gas: plan.txs.reduce((s, t) => s + (t.measuredGas ?? t.gas), 0),
  value: plan.txs.reduce((s, t) => s + t.value, 0n),
  calldataBytes: plan.txs.reduce((s, t) => s + (t.data.length - 2) / 2, 0),
  largest: plan.txs.reduce((m, t) => ((t.data.length - 2) / 2 > m ? (t.data.length - 2) / 2 : m), 0),
});

/* ───────── checks after a publish (read-only) ───────── */

/** TAP-10 §7.2 step 4: where a request path lands, given the paths the container holds and its fallback. */
export function landing(requestPath, paths, fallback) {
  let p;
  try {
    p = decodeURIComponent(requestPath.split(/[?#]/)[0]).normalize("NFC").replace(/\/{2,}/g, "/");
  } catch {
    return null;
  }
  if (/[ -]/.test(p) || p.split("/").some((s) => s === "." || s === "..")) return null;
  if (p === "" || p.endsWith("/")) p += "index.html";
  p = p.replace(/^\//, "");
  const set = new Set(paths);
  if (set.has(p)) return p;
  const last = p.split("/").pop() ?? "";
  const hasExt = last.includes(".");
  if (!hasExt && set.has(`${p}/index.html`)) return `${p}/index.html`;
  if (!hasExt && fallback && set.has(fallback)) return fallback;
  return null;
}

/**
 * Read every file back the way a shell does (TAP-10 §7.1): `fileInfo`, then `read` for
 * files up to 96 KiB and `readRange` segments of 98,304 bytes for larger ones, comparing
 * length and SHA-256 with the build. CLAUDE.md §8 requires this after every publish.
 */
export async function verifyFiles(client, files, container, target, { chunkBytes } = {}) {
  const problems = [];
  const checked = [];
  const rc = (functionName, args) => readContract(client, { address: target.registry, abi: ABI.registry, functionName, args: [container, ...args] });
  for (const f of files) {
    const [size, contentType, hash, , chunkCount] = await rc("fileInfo", [f.path]);
    const want = chunkBytes ? chunkRanges(f.size, chunkBytes).length : undefined;
    if (size !== f.size) problems.push(`${f.path}: size on chain ${size}, build ${f.size}`);
    if (contentType !== f.contentType) problems.push(`${f.path}: content type on chain ${JSON.stringify(contentType)}, build ${JSON.stringify(f.contentType)}`);
    if (hash.slice(2) !== f.sha256) problems.push(`${f.path}: declared hash differs from the build`);
    if (want !== undefined && Number(chunkCount) !== want) problems.push(`${f.path}: ${chunkCount} chunks on chain, expected ${want}`);
    let bytes;
    let via;
    if (f.size <= 98_304) {
      bytes = Buffer.from((await rc("read", [f.path])).slice(2), "hex");
      via = "read";
    } else {
      const parts = [];
      for (let off = 0; off < f.size; off += 98_304) parts.push(Buffer.from((await rc("readRange", [f.path, BigInt(off), 98_304n])).slice(2), "hex"));
      bytes = Buffer.concat(parts);
      via = `readRange x${parts.length}`;
    }
    if (bytes.length !== f.size) problems.push(`${f.path}: read ${bytes.length} bytes, expected ${f.size}`);
    else if (sha256Hex(bytes) !== f.sha256) problems.push(`${f.path}: SHA-256 of the bytes read differs from the build`);
    checked.push({ path: f.path, size: f.size, chunks: Number(chunkCount), via });
  }
  return { problems, checked };
}
