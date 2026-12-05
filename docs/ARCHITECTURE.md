# Architecture

ChipShop is independent, not an official TapeOut product. See `docs/SECURITY.md` for trust assumptions.

## Components

| Component | Path | What it is |
|---|---|---|
| License circuits | `circuits/` | TAP-02 netlist encoder/decoder/evaluator (TS port of TAPs' `reference.py`), the "ChipShop Standard License v1" template (T1, 92 NAND gates), and the per-shop REF wrapper builder |
| Market contract | `contracts/src/ChipShopMarket.sol` | Escrow, licensing via live `eval()` calls, and payout on delivery. No upgradeability |
| Crypto | `packages/crypto/` | Buyer-key derivation (`personal_sign` → HKDF → X25519), framed XChaCha20-Poly1305 file encryption, ECIES key-sealing |
| Server | `server/src/` | Hono API: sponsor (gasless shop mint), upload (DeWEB fallback storage), relay (gasless buy), x402, `.well-known/tapeapi.json`, and the delivery worker |
| MCP server | `server/mcp/` | The 4 agent tools (`search_products`, `get_product`, `quote`, `buy`), stdio + streamable HTTP |
| App | `app/src/` | Vite + React + TypeScript, hash-routed, no wagmi — plain injected EIP-1193. Reads chain data directly; "try without a wallet" always works |

## System overview

```mermaid
flowchart LR
    buyer["Buyer / seller<br/>(browser wallet)"]
    agent["AI agent<br/>(MCP or raw x402)"]
    app["App<br/>(Vite/React, DeWEB-hosted)"]
    server["Server<br/>(Hono API + delivery worker)"]
    market["ChipShopMarket.sol"]
    processor["TapeOut processor<br/>(shop + template circuits)"]
    usdt0["USD₮0<br/>(EIP-3009)"]
    registry["DeWEB SiteRegistry<br/>(ciphertext storage)"]

    buyer <--> app
    agent <--> server
    app -- "reads: quote/products/receipts<br/>writes: sign only, no gas" --> market
    app -- "relay buy / sponsor mint / upload" --> server
    server -- "submits on buyer/seller's behalf" --> market
    server -- "watches Purchased, calls deliver" --> market
    market -- "eval() the shop's license circuit" --> processor
    market -- "receiveWithAuthorization" --> usdt0
    server -- "putFile / appendChunk / read" --> registry
    app -- "read ciphertext directly" --> registry
```

## The buy flow (human or agent)

Both paths end the same way: a receipt in escrow, then delivery, then a decrypt the buyer's browser (or the agent's own process) verifies against the on-chain `cipherSha256`.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant A as App / MCP client
    participant S as Server (relayer)
    participant M as ChipShopMarket
    participant U as USD₮0

    B->>A: personal_sign (derive buyerKey)
    B->>A: eth_signTypedData_v4 (USD0 ReceiveWithAuthorization)
    A->>S: POST /api/relay/buy (or x402 X-PAYMENT)
    S->>S: recompute nonce independently (never trust client's)
    S->>M: buyWithAuthorization(...)
    M->>M: eval() the shop's license circuit (fail-closed, gas-capped)
    M->>U: receiveWithAuthorization (buyer pays, no gas)
    M-->>S: Purchased(receiptId, ...)
    S->>S: delivery worker: unseal sealedKeyForService, reseal to buyerKey
    S->>M: deliver(receiptId, sealedKey)
    M-->>M: pay treasury (5%), template author (1%), shop owner (94%)
    A->>A: unseal with buyerKey, read ciphertext, decrypt, check SHA-256
```

## The sponsored mint flow

Two signatures, because `registerShopFor`'s EIP-712 message has to include `shopId`, and `shopId` doesn't exist until after the shop circuit is taped out. See `server/src/routes/sponsor.ts` and `docs/ADDRESSES.md` for how this was found and verified.

```mermaid
sequenceDiagram
    participant O as Owner (seller)
    participant S as Server (relayer)
    participant P as TapeOut processor
    participant M as ChipShopMarket

    O->>S: sign CreateShop{owner,policy,meta,salt} (off-chain gate only)
    S->>P: tapeout(shopNetlist) paying TAPEOUT_FEE()
    P-->>S: TapedOut(shopId, ...)
    S->>P: transferFrom(relayer, owner, shopId)
    S-->>O: {shopId, deadline}
    O->>S: sign RegisterShop{shopId,owner,metaHash,deadline} (matches the contract's own EIP-712 domain)
    S->>M: registerShopFor(shopId, owner, meta, deadline, sig)
    M->>M: re-verify ownerOf(shopId) == owner, re-verify signature
```

## Why a circuit, not a config row

The license isn't a database row the market contract trusts blindly — it's a separate, immutable TapeOut circuit the market calls into via a gas-capped, strict-decoding `eval()`. If that call doesn't return exactly one byte, the market reverts rather than guessing. This is what makes the terms portable: anyone, including ChipShop's own verifier page, can re-run `eval()` against the same circuit forever, independent of this codebase.

## Data that lives where

- **On chain (ChipShopMarket + processor):** shop policy, product price/hashes/sales, receipts, the sealed key *event log only* — never in contract storage.
- **On chain (DeWEB SiteRegistry):** encrypted file bytes, chunked. The HQ container hosts the app itself, all product ciphertext, and `tapeapi.json`.
- **Off chain (SQLite, server):** an event-log cache (last processed block, sponsor rate limits/replay salts) — rebuildable from chain at any time, never a source of truth.
- **Off chain (browser localStorage):** per-page event-scan checkpoints (`app/src/lib/eventCache.ts`) — same rebuildable-cache role, client side.

## Repo layout

```
circuits/   TAP-02 port, T1 template, shop wrapper builder + exhaustive tests
contracts/  ChipShopMarket.sol (Foundry) + fork tests
packages/
  crypto/   buyer-key derivation, file encryption, ECIES sealing
server/
  src/      Hono routes, delivery worker, DB
  mcp/      MCP server (stdio + HTTP)
app/        Vite/React frontend, hash-routed
scripts/    one-off mainnet operations (tape-outs, DeWEB publish, verification)
docs/       this file, ADDRESSES.md (live readouts), SECURITY.md, JUDGES.md, MAINNET_PLAYBOOK.md
```
