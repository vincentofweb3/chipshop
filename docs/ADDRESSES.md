# ChipShop — on-chain addresses and live values (X Layer mainnet, chainId 196)

All values below were read live from `https://rpc.xlayer.tech` on 2026-12-03 (block ~77,543,243) as part of Spike S0. Re-read fee values before any transaction that spends OKB — owners can change them, and `deployFee()` already differs sharply from the dated `[TX]` value in `docs/research/tapeout_tech_brief.md`.

## Core contracts (from CLAUDE.md §1, unchanged)

| Contract | Address |
|---|---|
| TapeOut Processor factory (UUPS) | `0x1f09DAeFA827f02CBb40967cc91b259763760761` |
| Container opener | `0x536adD8F30f03b69f6fbF29d425A816A0dC50106` |
| SiteRegistry (DeWEB) | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` |
| DomainBinding | `0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9` |
| TapeSend hub | `0xe61A9C7213a6Aa616C246a2B569e555B417b25ee` |
| ERC-6551 registry | `0x000000006551c19487814612e58FE06813775758` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| USD₮0 (6 decimals) | `0x779Ded0c9e1022225f8E0630b35a9b54bE713736` |

## Live-read fees and constants (Spike S0)

| Function | Contract | Value (wei) | Value (OKB) | Note |
|---|---|---|---|---|
| `deployFee()` | Factory `0x1f09…` | `10000000` (1e7) | `0.00000001` | **Differs from the tech brief's dated `[TX]` value of 0.0066 OKB by ~660,000x.** Re-read immediately before `createCPU`. |
| `cpuCount()` | Factory | `480` | — | Processor numbers 0–479 exist as of this read. |
| `isSealed()` | Factory | `false` | — | Factory is still upgradeable, confirms CLAUDE.md §0.1 / tech brief §10.1. |
| `TAPEOUT_FEE()` | Circuits (checked on processor #30 "OrderGuard" and #479) | `1300000000000000` (1.3e15) | `0.0013` | Matches the tech brief. Consistent across two independent processors — looks like a beacon-level constant, not per-deployer. |
| `protocolFee()` | Transistors (OrderGuard, `0x8e71FC…`) | `660000000000000` (6.6e14) | `0.00066` | Matches the tech brief. |
| `mintPrice()` | Transistors (OrderGuard) | `100000000000000` (1e14) | `0.0001` | Seller-set per processor; OrderGuard's own value, not a global constant. |
| `opener.FEE()` | Opener `0x536a…` | `80000000000000000` (8e16) | `0.08` | Matches the tech brief / guide. |
| `DomainBinding.monthlyFee()` | DomainBinding `0x6880…` | `0` | `0` | Matches the tech brief. |

**Selectors reconfirmed live:** `cpuAt(uint256)` is `0x4bc7cbbd` and returns a single `address` (the circuits contract only, not a tuple) — confirmed against processor #479 (`0x8d574785bf20248f6343ada7e651f798cd7d98a1`), which `isCPU()` returns `true` for. `isCPU(address)` is `0x5f5a364f`.

**Action for Phase 1:** re-read `deployFee()`, `TAPEOUT_FEE()`, `protocolFee()` and `mintPrice()` again immediately before `CreateProcessor.s.sol` and `TapeOutTemplate.s.sol` run, per CLAUDE.md §0.3. Do not reuse the numbers in this file as hardcoded constants in any script — read them live at call time.

## USD₮0 (`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`)

| Call | Result |
|---|---|
| `name()` | `"USD₮0"` |
| `symbol()` | `"USD₮0"` |
| `decimals()` | `6` |
| `totalSupply()` | `161099588222676` → ~161,099,588.22 USD₮0 |
| `version()` | **reverts** — no such function |
| `DOMAIN_SEPARATOR()` | `0xd591d9baf744328d9400b923cb02c9474d367d591ca1ab24d8c4068be527599d` |
| `RECEIVE_WITH_AUTHORIZATION_TYPEHASH()` | `0xd099cc98ef71107a616c4f0f941f04c322d8e254fe26b3c6668db87aae413de8` — matches the independently-recomputed standard EIP-3009 `keccak256("ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)")` exactly |
| `TRANSFER_WITH_AUTHORIZATION_TYPEHASH()` | `0x7c7c6cdb67a18743f49ec6fa9b35f50d52ed05cbed4cc592e13b44501c1a2267` — matches the standard `TransferWithAuthorization` typehash exactly |
| `PERMIT_TYPEHASH()` | **reverts** — no such function (public getter absent; treat EIP-2612 `permit()` as unsupported since the standard-path signal is absent) |
| `nonces(address)` | returns `0` for the zero address without reverting (exists, but not corroborated by a `PERMIT_TYPEHASH`, so not relied upon) |
| `authorizationState(address,bytes32)` | returns `false` for a zero/zero probe — confirms the function exists and behaves as expected |
| `paused()` | reverts — no such function |

**Decision (Spike S0, per CLAUDE.md §9 S0 pass condition): use EIP-3009 `receiveWithAuthorization` as the payment path.** USD₮0 is a standard FiatToken-style EIP-3009 implementation on X Layer; both typehashes were independently recomputed and match on-chain values exactly. No fallback to permit or approve is needed for the primary buy flow (`buyWithAuthorization`); `buy()` with `transferFrom` after `approve` stays in as CLAUDE.md's required fallback for flows with no relayer.

## Wallets

`.env` currently has **placeholder text, not real keys**, in `DEPLOYER_PK`, `RELAYER_PK`, `DELIVERY_PK`, `AGENT_PK` and `DELIVERY_X25519_SK` (confirmed by inspecting value shape, never printed). These need to be generated and funded with OKB before any spending transaction (S3/S4, Phase 1 deploys). No OKB has been spent yet — this entire spike was read-only.

## Spike S1 — netlist TS port, T1, shop wrapper (done, off-chain only)

- `circuits/src/netlist.ts`: TAP-02 decode/encode/load/beat port. Passes all 29 cases in `reference/TAPs/assets/tap-02/vectors.json` (18 netlist cases + 2 more describe blocks for T1/shop below use the same harness style).
- `circuits/src/template.ts` + `circuits/src/builder.ts`: T1 "ChipShop Standard License v1" built from NAND gates. **92 gates** (target was ≤120), nIn=8, nOut=8, nState=0. All 256 rows match `circuits/src/spec.ts` exhaustively (`circuits/test/template.test.ts`).
- `circuits/src/shop.ts`: 55-byte REF-only shop wrapper builder/loader. All 8 policies × 32 rows (256 total) match the spec through the REF composition, verified off-chain with our own `load()`/`beat()` (`circuits/test/shop.test.ts`).
- Full suite: `pnpm -C circuits test` → **29/29 tests pass.**

## Spike S2 — anvil fork: tape-out, REF-only acceptance, eval (done, with one blocker)

Ran against `anvil --fork-url https://rpc.xlayer.tech --chain-id 196` (local, port 8545), using anvil's well-known dev test keys (public Foundry defaults, fake funds, zero real-world value — not used for anything beyond this local fork).

**Blocker found — `createCPU` currently reverts for any brand-new processor name on live mainnet state**, independent of payment method. Confirmed three independent ways:
1. On the anvil fork, from multiple different sender accounts, with native `value` anywhere from 0 to 1 OKB and 1 wei to deployFee() exactly: always reverts. A `value` of exactly `0` is the only case that returns a decoded reason, custom error `0xfb8f41b2(address,uint256,uint256)` with args `(factory, 0, 10000000)` — not a known OpenZeppelin error; the 4byte-directory name `ERC20InsufficientAllowance` it resolves to is a hash collision, not the real cause (ruled out below).
2. Read-only `eth_call` directly against live mainnet (`rpc.xlayer.tech`, no funds needed), impersonating the real address that successfully created processor #479 ("AgentLock", block 77,540,805, `value=0`): replaying with a **new** name (e.g. "AgentLockTest") fails identically. Replaying with the **exact already-used** name "AgentLock"/"ALOCK" "succeeds" in simulation — but that's almost certainly just the CREATE2-deterministic address replay of an already-deployed pair, not proof a fresh name would work.
3. A clean `forge script` dry-run (`contracts/script/ProbeCreateCPU.s.sol`, not a deliverable — a throwaway probe) against a fresh fork of live mainnet: used `deal()` to give a test address 100 USD₮0 and `approve()`'d the factory for exactly `deployFee()` (10 USD₮0 at 6 decimals) before calling `createCPU` with a brand-new name. **Still reverts with the identical error and args**, even though the allowance (confirmed logged: `10000000`) and balance (`100000000`) are both sufficient — which rules out the ERC20-allowance reading of the error.

Net: `createCPU` looks broken for new processors right now, for everyone, regardless of how the fee is paid. This blocks taping out our own "ChipShop" processor (CLAUDE.md §3.2 step 1) until it's fixed or we get guidance.

**Fallback used to still complete S2's real goal (tape-out + REF-only + eval mechanics):** taped out on **OrderGuard** (processor #30, `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`), whose transistors are still mintable, entirely on the fork:
1. Minted 92 NAND (T1's gate count) on OrderGuard transistors: `mint(0, 92)` for `0.00986 OKB` (`protocolFee()` 6.6e14 + `mintPrice()` 1e14 × 92). Fork tx succeeded.
2. `tapeout(T1 netlist, 8, 8)` for `TAPEOUT_FEE()` = 0.0013 OKB → **circuit #31**. `TapedOut` event: gateCount 92, nState 0. `circuitInfo(31)` = (8, 8, 0, 92). `netlist(31)` byte-for-byte matches our TS encoder's output.
3. **Built the 55-byte REF-only shop wrapper (policy pc=pa=pr=1) and taped it out directly — accepted on the first try, no fallback output buffers needed.** → **circuit #32**, nIn=5, nOut=8. `circuitInfo(32)` = (5, 8, 0, 92) — gateCount correctly includes the 92 gates pulled in through the REF.
4. `eval` on both circuits matches our off-chain spec exactly for every row tested, e.g. `eval(31, 0xff) = 0xdf`, `eval(32, 0x03) = 0xd9` (U=redistribute, allowed, M=4, rCommercial/rRedistribute/rAttribution all set) — hand-checked against the spec bit-by-bit.

**Decision: REF-only netlists are accepted; no output-buffer fallback (CLAUDE.md §3.1's contingency) is needed.** `shop.ts` ships as the plain 55-byte single-REF encoder.

## Open items for S3–S4

- S3 (TapeRelay put/get): pending — needs a `TAPERELAY_DEV_KEY` and, per CLAUDE.md, possibly the HQ container opened on mainnet first. Needs real OKB — will request a go-ahead before spending, and wallets are not yet funded (see below).
- S4 (DeWEB hello-world publish): pending — needs real OKB, same funding gap.
- Phase 1's "tape out T1 and HQ on mainnet, deploy ChipShopMarket" is blocked on the `createCPU` issue above unless we decide to use an existing processor (e.g. OrderGuard) instead of our own, which changes who "owns" the processor-level identity but not the T1/shop circuit NFTs or royalty mechanics (royalty still flows to `processor.ownerOf(templateId)`, same as if it were our own processor).
