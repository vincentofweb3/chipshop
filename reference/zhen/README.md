<div align="center">

# Zhen

**The provenance and risk layer for TapeOut on X Layer.**

Before a human or autonomous agent pays for a TapeOut circuit or processor, Zhen traces its on-chain origin, separates common starter templates from duplicates, checks FabX PoD tie-loss risk, and verifies processor deployers.

Live app: **[usezhen.xyz](https://usezhen.xyz)** · Discovery: **[OpenAPI 3.1](https://usezhen.xyz/openapi.json)** · **[llms.txt](https://usezhen.xyz/llms.txt)**

[![CI](https://github.com/bunnyyxtan/zhen/actions/workflows/ci.yml/badge.svg)](https://github.com/bunnyyxtan/zhen/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
![X Layer](https://img.shields.io/badge/X%20Layer-chain%20196-black)
![Node](https://img.shields.io/badge/node-%E2%89%A522.13-black)

</div>

---

## Why

Out of **12,342** taped-out circuits across **460** processors on X Layer (as of block **77,168,427**), **2,302** are distinct designs. Some repeats are PoD reference baselines or starter templates; others are duplicates of earlier Proof-of-Design (PoD) submissions or circuits with tie-loss risk:

- **Every design has an origin:** Listings do not show which circuit taped out a netlist first, or whether a circuit is a common starter template vs. a duplicate of an earlier design.
- **Tie-loss risk costs miners money:** FabX PoD pays only the lowest-cost valid design per task, breaking ties by earliest `start` block. Buying or mining an equal-cost later design can never win.
- **Processor names can repeat:** Look-alike processors reuse trusted names like `FAB-Genisis` from unrelated deployer wallets.

Zhen reads all of it from public X Layer and FabX state and returns a deterministic, verifiable verdict for humans and agents.

## Five Provenance Labels & Explicit Limits

| Label | Code | Severity | Meaning |
|---|---|---|---|
| **Origin** | `ORIGIN` | `info` (`clear`) | Birth certificate for the first public tape-out of this netlist on X Layer. |
| **Reference design** | `REFERENCE_DESIGN` | `info` (`clear`) | Neutral baseline for PoD designs running at the task's exact reference cost (`C = Cref`). |
| **Common template** | `COMMON_TEMPLATE` | `info` (`clear`) | Neutral classification for starter/reference designs (`>= 10` wallets across `>= 2` processors or outside PoD). |
| **Own re-mint** | `OWN_REMINT` | `info` (`clear`) | The wallet that minted the first public tape-out minted the design again; not a copy. Decided by the minting wallet, which never changes. |
| **Tiny design** | `TRIVIAL_DESIGN` | `info` (`clear`) | 4 gates or fewer: too simple for a match to show copying. |
| **Duplicate** | `DUPLICATE` | `caution` | A different wallet taped out the same bytes first. Factual pointer to the earlier origin circuit (`#X`), with neutral wallet concentration. |
| **Tie-loss / Mining risk** | `POD_TIE_LOST`, `POD_NOT_BEST` (`info`), `POD_FAILS_VECTORS` (`caution`) | see left | Mining notes: an earlier block holds the same cost or a cheaper design leads (shown as a separate Mining line, never moves the provenance level); a failing task vector is a caution. |
| **Same name, different deployer** | `IMPERSONATES_KNOWN` | `danger` | Reserved strictly for processors using a known name (`FAB-Genisis`) from a different deployer wallet. |

**What Zhen cannot see:** FabX PoD miners submit sealed `commitDesign` hashes before revealing. Every origin and leader verdict carries `checkedAtBlock` and states that unrevealed commitments cannot be checked until revealed. Enforced by [`docs/claims.md`](docs/claims.md) and [`claims.test.ts`](packages/indexer/test/claims.test.ts).

## Verify on Real X Layer Circuits (`npm test`)

[`packages/indexer/test/real-snapshot.test.ts`](packages/indexer/test/real-snapshot.test.ts) verifies real X Layer circuits directly against the snapshot:

- **`1056.2.323` (`FAB-Genisis #1056`)** -> `DUPLICATE` pointing to origin **`#363`** (`GC-100`, `C = 134,000 < Cref = 144,000`).
- **`1961.2.323` (`FAB-Genisis #1961`)** -> `REFERENCE_DESIGN` + `POD_REFERENCE_COST` (`GC-048`, `C = Cref = 2,500`, `clear`).
- **`80.2.323` (`FAB-Genisis #80`)** -> `ORIGIN` + `POD_LEADER` for FabX task `13`.
- **`48.2.265` (`TAPELIQUID #48`)** -> `COMMON_TEMPLATE` (`clear`, shared across starter circuits).
- **`0x00586a4c37039acbfc6ac135cadd49367abf390a`** -> `IMPERSONATES_KNOWN` (`danger`).

## Reusable Public Good: `@zhen/core` (MIT)

`@zhen/core` has zero database or server lock-in. Any TapeOut builder, wallet, or agent can reuse the TAP-02 decoder, 32-lane bit-sliced evaluator, PoD cost calculator, and truth-table fingerprinter:

```ts
import { decodeNetlist, designCost, functionalFingerprint, linkCircuit, netlistId } from '@zhen/core'

const nid = netlistId(bytes, nIn, nOut)
const circuit = linkCircuit(bytes, nIn, nOut)
const fp = functionalFingerprint(circuit) // exhaustive truth-table (<=20 inputs) or 16,384-vector ZHN1
const cost = designCost(circuit)          // C = (NAND + 6 * LATCH) * max(depth, 1)^3
```

## How it works

```mermaid
flowchart LR
  subgraph XL [X Layer, chain 196]
    F[TapeOut factory] --> P[Processors]
    P --> C[Circuits: netlist, holder]
    R[ZhenRegistry]
  end
  FX[FabX PoD data: tasks, vectors, miners]

  subgraph IX [packages/indexer]
    S[sync: processors, circuits, netlists]
    L[logs: transfers since last read]
    D[creators: deployer of every processor]
    V[verdict engine]
  end
  Core[packages/core: TAP-02 decoder, evaluator, cost, fingerprints]

  P --> S
  C --> S
  C --> L
  F --> D
  FX --> S
  Core --> S
  Core --> V
  S --> DB[(SQLite snapshot)]
  L --> DB
  D --> DB
  DB --> V
  V --> Web[apps/web: app, verdict pages, API]
  Web -- signed verdict --> R
```

1. **`packages/core`** decodes TAP-02 netlists, evaluates them bit-sliced, computes FabX's PoD cost
   (`C = A · max(d, 1)³`, `A = NAND + 6 · LATCH`) and a behaviour fingerprint from the truth table (exhaustive for
   small circuits, sampled for large ones).
2. **`packages/indexer`** reads every processor and circuit from the TapeOut factory over public RPC, joins FabX's
   PoD tasks, test vectors and miner records, runs every revealed design against FabX's vectors, scans transfers
   forward to keep holders current, and finds each processor's deployer. Everything lands in one SQLite file.
3. **The verdict engine** turns a subject into findings and a `verdictHash` over the codes, severities and data.
4. **`apps/web`** serves the app, the verdict pages and the API from a read-only snapshot of that database, and
   signs badge verdicts with an EIP-712 key.
5. **`contracts/ZhenRegistry`** records badges on X Layer after checking the signature, the fee, the seller and,
   for a circuit, the live `ownerOf`.

More detail: [docs/architecture.md](docs/architecture.md).

## On X Layer

| Contract | Address |
|---|---|
| ZhenRegistry (badges) | [`0xba2B0feEce41f64cCbf2432c54C425eAdB2C9819`](https://www.okx.com/web3/explorer/xlayer/address/0xba2B0feEce41f64cCbf2432c54C425eAdB2C9819) |
| ZhenAnchor (Merkle roots of the index) | [`0xb29e3974d4819aa0907205077475449363a8c006`](https://www.okx.com/web3/explorer/xlayer/address/0xb29e3974d4819aa0907205077475449363a8c006) ([Sourcify, exact match](https://repo.sourcify.dev/196/0xb29e3974d4819aa0907205077475449363a8c006)) |
| TapeOut processor factory (read) | [`0x1f09daefa827f02cbb40967cc91b259763760761`](https://www.okx.com/web3/explorer/xlayer/address/0x1f09daefa827f02cbb40967cc91b259763760761) |
| FabX PoD processor, FAB-Genisis (read) | [`0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6`](https://www.okx.com/web3/explorer/xlayer/address/0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6) |

The badge fee is whatever the registry's `fee()` returns, and the site reads it live: 0 (free, gas only) during the launch period, set with `contracts/scripts/set-fee.mjs`. Deployment record and runbook: [contracts/DEPLOY.md](contracts/DEPLOY.md).

## Verify it yourself

Each index snapshot has a Merkle root over the public verdict of every circuit and processor. The root is posted to `ZhenAnchor` on X Layer, so a verdict can be checked against the chain without trusting this server.

```bash
npm install @noble/hashes
curl -O https://usezhen.xyz/verify.mjs   # the same file as scripts/verify.mjs
node verify.mjs 1056.2.323 --anchor 0xb29e3974d4819aa0907205077475449363a8c006
```

`scripts/verify.mjs` re-implements the hashing independently of `@zhen/core`, folds the proof from `/api/v1/check`, and compares the result with `rootAt(snapshotBlock)` on X Layer. Exit code 0 means the verdict is in the anchored root. Always pass `--anchor` with the address above. Every verdict page also has a "Verify this yourself" panel that does the same check in your browser.

A snapshot can be checked once its root has been posted. `refresh.yml` posts it right after each refresh from a dedicated anchorer wallet (not the owner key); `/status` warns when the latest snapshot has gone a few hours without an anchor. Roots already posted stay on-chain, so a proof saved from an anchored snapshot keeps verifying. Format and operation: [docs/anchoring.md](docs/anchoring.md).

## Agent & Machine Discovery

Zhen is open to crawlers, LLM agents, and browser-hosted pages with CORS (`Access-Control-Allow-Origin: *`):

- `GET /openapi.json` — OpenAPI 3.1.0 schema
- `GET /llms.txt` — LLM & agent integration guide
- `GET /.well-known/agent.json` — machine capability card (`eip155:196`)

```bash
curl "https://usezhen.xyz/api/v1/check?name=1961.2.323"
curl "https://usezhen.xyz/api/v1/check?processor=0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6&id=80"
curl "https://usezhen.xyz/api/v1/badge/svg?processor=0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6&id=80"
```

Full reference: [docs/api.md](docs/api.md).

## Run it

Requires Node.js 22.13 or later (for `node:sqlite`).

```bash
npm install
npm run build                      # core, indexer, web, contracts
npm test                           # core, indexer and contract tests

# Build or refresh the index from X Layer (public RPC; the first run takes a while)
npm run refresh                    # sync, transfers, deployers, snapshot, checks, tests

# Run the app on the snapshot
npm run dev -w @zhen/web           # http://localhost:3000
```

The refresh writes `data/zhen.db` (the working index) and `apps/web/data/zhen.db` (the read-only snapshot the app
serves).

| Variable | Used by | Purpose |
|---|---|---|
| `ZHEN_RPC` | indexer, web | X Layer RPC URL (default `https://rpc.xlayer.tech`) |
| `ZHEN_DB` | web | Path to the snapshot (default `apps/web/data/zhen.db`) |
| `ZHEN_SITE_URL` | web | Public origin for absolute link-preview URLs |
| `ZHEN_SIGNER_KEY` | web | Badge signing; without it the badge button stays hidden. See [contracts/DEPLOY.md](contracts/DEPLOY.md) |
| `ZHEN_REGISTRY_ADDRESS` | web | Optional; defaults to the deployed ZhenRegistry |

## Repository

```
apps/web            Next.js app: landing, app (overview, processors, PoD tasks, check), verdict pages, API
packages/core       TAP-02 decoding, canvas compilation, evaluation, PoD cost, behaviour fingerprints
packages/indexer    X Layer and FabX indexer, SQLite schema, verdict engine, CLI (zhen-index)
contracts           ZhenRegistry and ZhenAnchor (Solidity, Hardhat 3, viem), tests and Ignition deployment
cloudflare          Worker and container that serve the app in production ([cloudflare/README.md](cloudflare/README.md))
docs                Architecture, claims policy, API reference
```

## Tests

| Package | Tests |
|---|---|
| `packages/core` | 57, plus 9 live-chain tests skipped offline |
| `packages/indexer` | 88, including the claims policy and Chinese finding text |
| `contracts` | 26, including the badge button's transaction against the contract |

CI runs type checks and all tests on every push and pull request.

## Security

Please report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Zhen is an independent project built for X Layer TapeOut Accelerate. It is not affiliated with TapeOut, FabX or OKX.
