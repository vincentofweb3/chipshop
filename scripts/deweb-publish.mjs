#!/usr/bin/env node
// DeWEB publisher for ChipShop (CLAUDE.md §8). Adapted from TapePool/TapePool-Dapp's
// scripts/deweb.mjs (MIT, see /NOTICE.md and scripts/lib/deweb.mjs's header) — simplified
// to three commands and pointed at whichever processor/HQ circuit deployments/xlayer.json
// names, instead of a hardcoded one.
//
//   node scripts/deweb-publish.mjs plan    --dir app/dist --months 12 [--chunk-bytes N] [--prune]
//   node scripts/deweb-publish.mjs verify  --dir app/dist
//   node scripts/deweb-publish.mjs publish --dir app/dist --months 12 [--chunk-bytes N] [--prune]
//
// `plan` and `verify` only read the chain — no key needed. `publish` is the only command
// that sends real transactions, signed by DEPLOYER_PK from .env (never printed, never
// logged). Per CLAUDE.md's standing rule, don't run `publish` without first running `plan`
// and getting a human go-ahead on the total OKB cost it reports.

import dotenv from "dotenv";
import path from "node:path";
import { createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sendTransaction, waitForTransactionReceipt } from "viem/actions";
import { buildTarget, loadDeployments, REPO_ROOT } from "./lib/config.mjs";

dotenv.config({ path: path.join(REPO_ROOT, ".env") });
import { readDist, purityScan, chunkRanges, CHUNK_BYTES } from "./lib/dist.mjs";
import { buildPlan, gatewayHost, gatewayOpenHost, l1FeeFor, makeClient, planTotals, readPrices, readState, verifyFiles } from "./lib/deweb.mjs";

function parseArgs(argv) {
  const o = { flags: new Set(), kv: {} };
  const bool = new Set(["prune", "help"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error(`unexpected argument ${a}`);
    const k = a.slice(2);
    if (bool.has(k)) o.flags.add(k);
    else {
      const v = argv[++i];
      if (v === undefined) throw new Error(`--${k} needs a value`);
      o.kv[k] = v;
    }
  }
  return o;
}

const comma = (n) => Number(n).toLocaleString("en-US");
const okb = (wei) => `${formatEther(BigInt(wei))} OKB`;
const short = (a) => `${a.slice(0, 8)}…${a.slice(-6)}`;
const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

function filesTable(files, chunkBytes) {
  const lines = [`  ${pad("file", 40)}${padL("bytes", 9)}${padL("chunks", 7)}  sha256`];
  for (const f of files) lines.push(`  ${pad(f.path, 40)}${padL(comma(f.size), 9)}${padL(chunkRanges(f.size, chunkBytes).length, 7)}  ${f.sha256.slice(0, 12)}…`);
  return lines.join("\n");
}

async function cmdPlan(o, { client, target }) {
  const dir = o.kv.dir ?? "app/dist";
  const chunkBytes = Number(o.kv["chunk-bytes"] ?? CHUNK_BYTES);
  const months = o.kv.months === undefined ? undefined : Number(o.kv.months);
  const files = readDist(dir);

  const purity = purityScan(files);
  if (purity.length) {
    console.log("DeWEB purity scan FAILED (CLAUDE.md §0.12 — no off-chain URLs in HTML/CSS):");
    for (const p of purity) console.log(`  ${p.file}: ${p.url}`);
    process.exitCode = 1;
    return null;
  }

  const state = await readState(client, target);
  const plan = buildPlan({ files, state, target, months, chunkBytes, prune: o.flags.has("prune") });
  const tot = planTotals(plan);
  const prices = await readPrices(client, state.holder);
  const l1 = plan.txs.length ? await l1FeeFor(client, plan.txs.reduce((m, t) => (t.data.length > m.data.length ? t : m)).data, target) : null;

  const warnings = [];
  if (!state.processorOk) warnings.push(`cpuAt(${target.processorNumber}) is not the circuits contract: the name would not belong to this circuit`);
  if (!state.registryImplOk) warnings.push("the site store proxy runs an implementation docs/research/tapeout_tech_brief.md does not list");
  if (!state.bindingImplOk) warnings.push("the payment proxy runs an implementation docs/research/tapeout_tech_brief.md does not list");
  const bind = plan.txs.find((t) => t.kind === "bind");
  if (chunkBytes < CHUNK_BYTES) warnings.push(`chunks of ${chunkBytes} bytes (the protocol allows up to ${CHUNK_BYTES}): more transactions, same result`);

  console.log(`DeWEB plan for ${dir}   (read-only: nothing is signed or sent)\n`);
  console.log(`  site name     ${state.name}`);
  console.log(`  address       https://${gatewayHost(target)}/     compatibility tier https://${gatewayOpenHost(target)}/`);
  console.log(`  circuit       ${target.circuits} id ${target.circuitId}, held by ${state.holder}`);
  console.log(`  container     ${state.container}   ${state.opened ? "opened" : "NOT opened yet"}   live: ${state.live ? "yes" : "no"}   monthlyFee: ${okb(state.monthlyFee)}`);
  console.log(`  on chain now  ${state.files.size} file(s)\n`);
  console.log(filesTable(files, chunkBytes));
  if (plan.skipped.length) console.log(`\n  already on chain, unchanged (skipped): ${plan.skipped.join(", ")}`);
  if (plan.stale.length) console.log(`\n  on chain but not in this build: ${plan.stale.join(", ")}   ${o.flags.has("prune") ? "(removeFile steps added)" : "(use --prune to remove them)"}`);
  console.log(`\n  transactions, in this order, all signed by the deployer (${plan.txs.length}):`);
  for (const t of plan.txs) console.log(`  ${padL(t.n, 3)}  ${pad(t.fn.split("(")[0], 12)}${pad(short(t.to), 16)}${pad(t.value ? okb(t.value) : "-", 14)}${padL(comma((t.data.length - 2) / 2), 9)} B  ${t.label}`);
  console.log(`\n  transactions ${tot.txs}, calldata ${comma(tot.calldataBytes)} B, estimated gas ${comma(tot.gas)}`);
  const gasCost = BigInt(tot.gas) * prices.gasPrice;
  const needed = tot.value + (gasCost * 3n) / 2n;
  console.log(`  gas price now ${Number(prices.gasPrice) / 1e9} gwei: gas ≈ ${okb(gasCost)}; values sent ${okb(tot.value)}`);
  console.log(`  L1 data fee   ${l1 === null ? "could not be read" : l1 === 0n ? "0 (none charged today)" : `${okb(l1)} for the largest transaction: add it for every chunk`}`);
  console.log(`  deployer balance ${okb(prices.holderBalance)}; this plan needs about ${okb(needed)} (values + 1.5x gas)  ->  ${prices.holderBalance >= needed ? "enough" : "NOT ENOUGH"}`);
  if (bind) console.log(`  bind: ${bind.args[2]} month(s), live until ${new Date(bind.expiresAt * 1000).toISOString().slice(0, 10)}; the fee is re-read when you plan again`);
  for (const w of warnings) console.log(`  WARNING: ${w}`);
  return plan;
}

async function cmdVerify(o, { client, target }) {
  const dir = o.kv.dir ?? "app/dist";
  const files = readDist(dir);
  const state = await readState(client, target);
  const problems = [];
  if (!state.opened) problems.push("the container is not opened");
  else {
    const r = await verifyFiles(client, files, state.container, target);
    problems.push(...r.problems);
    for (const c of r.checked) console.log(`  ok  ${pad(c.path, 40)}${padL(comma(c.size), 9)} B  ${c.chunks} chunk(s)  via ${c.via}`);
    if (state.fallback !== "index.html") problems.push(`fallback is ${JSON.stringify(state.fallback)}, expected "index.html"`);
    if (!state.live) problems.push(`${state.name} is not live (isLive false)`);
  }
  console.log(problems.length ? `\nFAILED:\n  ${problems.join("\n  ")}` : `\nverified: ${files.length} files match ${dir} byte for byte; ${state.name} is live at https://${gatewayHost(target)}/`);
  if (problems.length) process.exitCode = 1;
}

async function sendAndWait(walletClient, client, account, tx, label, n, total) {
  console.log(`  [${n}/${total}] ${label}`);
  const hash = await sendTransaction(walletClient, { account, to: tx.to, data: tx.data, value: tx.value ?? 0n });
  const receipt = await waitForTransactionReceipt(client, { hash });
  if (receipt.status !== "success") throw new Error(`transaction ${n} (${label}) reverted: ${hash}`);
  console.log(`         ${hash}  (gas used ${comma(receipt.gasUsed)})`);
  return hash;
}

async function cmdPublish(o, { client, target }) {
  const plan = await cmdPlan(o, { client, target });
  if (!plan) return; // purity scan already failed and printed why
  if (!plan.txs.length) {
    console.log("\nnothing to send: the container already matches this build.");
    return;
  }
  const pk = process.env.DEPLOYER_PK;
  if (!pk || !pk.trim().startsWith("0x")) throw new Error("DEPLOYER_PK is not set in .env to a real private key — refusing to publish");
  const account = privateKeyToAccount(pk.trim());
  const walletClient = createWalletClient({ account, transport: http(target.publicRpc) });

  console.log(`\nPUBLISHING as ${account.address} — this sends ${plan.txs.length} real transactions on X Layer mainnet.\n`);
  const hashes = [];
  for (const t of plan.txs) hashes.push(await sendAndWait(walletClient, client, account, t, t.label, t.n, plan.txs.length));

  console.log("\nverifying the published site reads back byte for byte...");
  await cmdVerify(o, { client, target });
  console.log(`\ngateway URL: https://${gatewayHost(target)}/`);
  console.log(`tx hashes:\n${hashes.map((h, i) => `  ${i + 1}. ${h}`).join("\n")}`);
}

const USAGE = "usage: node scripts/deweb-publish.mjs <plan|verify|publish> --dir app/dist [--months N] [--chunk-bytes N] [--prune]";

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "--help") {
    console.log(USAGE);
    return;
  }
  if (!["plan", "verify", "publish"].includes(cmd)) throw new Error(USAGE);
  const o = parseArgs(rest);
  const target = buildTarget(loadDeployments());
  const client = makeClient(target.publicRpc);
  if (cmd === "plan") await cmdPlan(o, { client, target });
  else if (cmd === "verify") await cmdVerify(o, { client, target });
  else if (cmd === "publish") await cmdPublish(o, { client, target });
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
