# TapeOut on X Layer: Developer Integration Brief

Compiled 2026-12-03 for the X Layer TapeOut Accelerate hackathon (deadline 2026-12-07 23:59 UTC, which the organizer calls provisional).

**Sources.** TapeOutProtocol/TAPs at commit `527477e`. TapeOutProtocol/TapeKit at HEAD. tapeout.link/guide. Six hackathon repos (TapePool, tapeout-forge, netlist, zhen, tapelens, bbbfi-tapeguard). Two FabX repos (runesleo/fabx-miner-desk, 854771076/fabx-minter).

**What was verified.** I recomputed every function selector below with an independent keccak implementation. All of them match TAP-02 and TAP-10.

**What was not verified.** This session could not reach any X Layer RPC (`rpc.xlayer.tech` is blocked by the proxy). Live values below come from dated reads that other repos recorded. Read the live value again before you send any transaction.

Confidence tags used below:
- **[SPEC]**: from a TAP or TapeKit.
- **[TX]**: seen in a real mainnet transaction record.
- **[3P]**: reported by a third-party repo or the guide.
- **[?]**: uncertain.

---

## 1. Core architecture

| Piece | What it is |
|---|---|
| **Processor factory** | UUPS proxy. `createCPU(string name, string symbol, string story, uint256 transistorSupply, uint256 mintPrice) payable returns (address transistors, address circuits)` (sel `0x47f9b5fd`). Other functions: `deployFee()`, `protocolFee()`, `cpuCount()` `0xa94da8a7`, `cpuAt(uint256)` `0x4bc7cbbd`, `isCPU(address)` `0x5f5a364f`, `isSealed()`. Event: `CPUCreated(address indexed circuits, address indexed transistors, address indexed creator, string name, uint256 supply, uint256 mintPrice)`. Processor numbers are the `cpuAt` index, which starts at 0, only grows and is never reused. There is no reverse lookup, so you have to scan. |
| **Transistors** | One **ERC-1155** contract per processor, behind a beacon proxy. Token ids come from `NAND()` (=0) and `LATCH()` (=1). Mint with `mint(uint256 id, uint256 amount) payable` (`0x1b2ef1ca`). The value must be `protocolFee() + mintPrice() * amount`. The protocol fee is charged once per transaction. Also exposes `supplyCap()`, `minted()` and `balanceOf(addr,id)`. Transistors only work on their own processor. |
| **Processor = "Circuits" contract** | One **ERC-721** contract per processor (a beacon proxy). It stores the netlists and evaluates them. Circuit ids start at 1 on each processor. |
| **Tape-out** | `tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256 id)` (`0x7bd3ac1d`). `msg.value` must equal `TAPEOUT_FEE()` exactly. The order of operations is: fee check (reverts `tapeout fee`), then the TAP-02 well-formedness checks, then a **burn** of the caller's top-level NAND and LATCH transistors, then storage in 24,000-byte SSTORE2 chunks, then the ERC-721 mint. Event: `TapedOut(uint256 indexed id, address indexed author, uint32 gateCount, uint32 nState)`, topic0 `0xc11215e417669c143c8a07aeb778034c0a0a85ebdf305d64a629b19a7a9ce031`. I brute-forced that signature from topic0 myself. The guide puts the practical netlist limit near **40,000 bytes** per transaction [3P]. |
| **Container** | An ERC-6551 account per circuit, derived from `opener.accountOf(circuits, id)`. Whoever holds the circuit NFT controls the container. It can hold assets, host a DeWEB site and act as a TapeSend inbox. It has to be **opened** once, for a fee, before it can be used. While the circuit is listed on the market, its container is frozen. |
| **Freeze status** | On 2026-10-22 the processor beacons on BSC, X Layer and Base were made ownerless, so the code of processors that already exist can no longer change. The factory itself is still upgradeable and **not sealed** [SPEC, TapeKit README]. |

### Netlist encoding (TAP-02)

- **No framing.** A netlist is a plain concatenation of records, all big-endian, with no header and no terminator. `nIn` and `nOut` are not in the netlist bytes; they are stored separately.
- **Signals.** Signal `0` is constant 0 and signal `1` is constant 1. Signals `2 .. 2+nIn-1` are the inputs. After that, each element appends the signals it produces.
- **NAND** = `0x00 | a:u24 | b:u24` (7 bytes). `a` and `b` must be less than the gate's own index, so references only go backwards.
- **LATCH** = `0x01 | d:u24` (4 bytes). `d` may point forward to any signal below S; this is how feedback works. A LATCH outputs the bit stored in the **previous** beat, and its new state is `s[d]`.
- **REF** = `0x02 | cpu:20B | id:u64 | nIns:u8 | nOuts:u8 | ins:u24×nIns` (31+3n bytes). It calls another circuit, which must have ≤255 inputs and ≤255 outputs and live on a registered processor. REF circuits are **not eligible for PoD**.
- **Outputs** are the last `nOut` signals: outputs must come from elements, never directly from inputs or constants. The tapeout.net canvas adds buffer NANDs (2 per output) when its outputs are not distinct leaf NANDs. That is canvas behaviour, not something the contract does. tapeout-forge's "contract appends 2 buffers" note is wrong according to TAP-02.
- **Limits.** `0 ≤ nIn ≤ 65,536` and `1 ≤ nOut ≤ 65,536`. Total signals `S ≤ 2^24`, total state ≤ 2^24 bits, and gates (including REF) ≤ 2^32−1.
- **Revert strings:** `bad opcode`, `no outputs`, `too many pins`, `too few signals for outputs`, `NAND: future signal`, `REF: future signal`, `LATCH d out of range`, `REF: target not a registered CPU`, `REF: pin mismatch`, `REF size`, `size overflow`.

### Evaluation (read-only, no gas)

| Function | Selector | Notes |
|---|---|---|
| `eval(uint256 id, bytes inputs) → bytes` | `0x934d06ea` | Combinational circuits only. Reverts `has latch: use step` if `nState > 0`. |
| `step(uint256 id, bytes state, bytes inputs) → (bytes newState, bytes outputs)` | `0xe8281a1a` | One beat, with state supplied by the caller. |
| `circuitInfo(uint256) → (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)` | `0x084d60f1` | `gateCount` includes gates inside REFs. |
| `netlist(uint256) → bytes` | `0x3fc4be56` | |
| `nextId()` | `0x61b8ce8c` | [?] TAP-02 says this is the next id. zhen measured it as the *last* id minted. Use the id returned by `tapeout` or the `TapedOut` event instead. |
| `beat(address cpu, uint256 id, bytes inputs)` | `0x1fc0021d` | Keeps state on chain (TAP-02 §6, which gives no further detail). |

**Bit packing.** Bit *i* is bit `i%8` of byte `i/8` (LSB first). Outputs are exactly `ceil(n/8)` bytes. Missing input bytes are read as 0.

Example: a 4-input circuit with inputs 1,1,1,1 is sent as `0x0f`. bbbfi's TapeGuard sends `abi.encodePacked(bytes1(checks))` and expects back `0x01`.

**Gas.** On X Layer, `eval` costs about **43,783 + 1,952 × gates** [3P, tapeout-forge]. On BSC it is about 2,317 per gate. On BSC, public RPC `eth_call` limits allow roughly 21k–239k gates per call.

Minimal JS encoder (from TAP-02):

```js
const u24 = n => [n>>16&255, n>>8&255, n&255];
const NAND  = (a,b) => [0x00, ...u24(a), ...u24(b)];
const LATCH = d => [0x01, ...u24(d)];
// XOR of inputs 2,3 (nIn=2): s4=NAND(2,3) s5=NAND(2,4) s6=NAND(3,4) s7=NAND(5,6) -> nOut=1, output = s7
const nl = Uint8Array.from([...NAND(2,3), ...NAND(2,4), ...NAND(3,4), ...NAND(5,6)]);
```

The reference decoder, encoder, checker and evaluator is `TAPs/assets/tap-02/reference.py` (about 140 lines). Test vectors are in `assets/tap-02/vectors.json`.

---

## 2. X Layer mainnet addresses (chainId 196, native coin OKB)

Base uses the **same addresses**: the same deployer deployed them in the same order. Because of that, a bare `processor#id` is ambiguous between Base and X Layer. Always use the area code. Source: TAP-10 Deployments, checked read-only on 2026-09-27, plus TapeKit `kernel/src/config.js`.

| Contract | Address |
|---|---|
| Processor factory (UUPS proxy) | `0x1f09DAeFA827f02CBb40967cc91b259763760761` |
| Factory implementation | `0xb41c1e7602eb5734be2430b72178ccb814a5293d` since 2026-10-22, per TapeKit config. TAP-10 still lists `0x74956236Ab64eD143933040B4137E8A352e4d17b`. [?] Read the ERC-1967 slot yourself. |
| Circuit beacon | `0xf70d1ed4f62CF3780157B0b421b7E2F45bD0991C` |
| Circuit (processor) implementation | `0x977f217887E085D298Cb3819cDAD5A0ee35F29B2` (source visible on OKLink) |
| Processor proxy codehash | `0x57aa306fd0be97087da3534e03398f5ff4efd533b5be4e45a405ce86fa6717d5` |
| Container opener ("Circuit Container") | `0x536adD8F30f03b69f6fbF29d425A816A0dC50106` |
| ERC-6551 registry | `0x000000006551c19487814612e58FE06813775758` |
| Container implementation | `0xAC4F791353eE9F06e2C50Ae4C34680D28Ea52a57` |
| Container payments table | `0x13b8AFa4Fd1b29B09D23A57A75ba8D3078d44858` |
| **SiteRegistry ("Website Repository")** proxy / impl | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` / `0xa85c4143d1D4A77f54b8e4ecC9E6D1418Afea45f` |
| **DomainBinding** (name activation payments) proxy / impl | `0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9` / `0x5eBF29b80789e548907C707530C3C7607C4347Df` |
| **TapeSend / DeWEB hub** proxy (same on every chain) | `0xe61A9C7213a6Aa616C246a2B569e555B417b25ee` |
| Hub implementation on X Layer (v3) | `0xdCC57797089eBD9f26e686379A4323f353a3F9C6` |
| Hub boot implementation / owner | `0xC0D28CA8689248B0bed26cC0aa328CF16Aa4401e` / `0x571d447f4f24688eC35Ccf07f1D6993655F6aF15` |
| CREATE2 deployer | `0x4e59b44847b379578588920cA78FbF26c0B4956C` |

**FabX / PoD on X Layer** [3P; not in any TAP]:

| Item | Address |
|---|---|
| FAB-Genisis PoD processor | `0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6` (processor **#323**, names `N.2.323`) |
| FabX PodMining | `0x4f6a2312d80753bdafd35ddb1bf4bb14c43f8265` |
| FAB-Genesis NAND collection (ERC-1155) | `0xbe6f94115d32f3ac3252bc4626573e739beeb714` (sold out, 1M/1M) |
| Rig market | `0x0bc37f95ae57bb20e995d425d46d6df9f22bd7a1` |
| NAND/LATCH market | `0x7f955c233fdb17e98fb26f330d778d3e30fe6ee6` |

FAB/BEM trades on Uniswap v4 (PoolManager `0x360e68faccca8ca495c1b759fd9eee466db9fb32`). Off-chain API: `https://api.fabx.tech`, with `/v1/processors`, `/v1/pod/taskbank?chainId=196`, `/v1/pod/tasks/{id}/vectors?chainId=196`, `/v1/pod/miners?chainId=196` and `POST /v1/pod/verify?chainId=196 {taskId, netlist}`. The API sends no CORS headers, so call it from a server or relay.

**BEM and rigs on X Layer** [3P, TapePool]:

| Item | Address |
|---|---|
| BEM (bridged via LayerZero OFT; 8 decimals) | `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952` |
| RigVoucher ERC-721 (bridged BSC rigs) proxy | `0x9cfc959cd42B2e1d39a0d850c528210E818AE520` |
| BEM on BSC | `0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a` |
| BSC PodMining (sole minter of BEM) | `0x7E2E0DC66a3bD9103E69b766afA62d9f7b697b46` |
| BEM OFT adapter (BSC) | `0xa84B8D3893De6e9922f2B29bE1e1b115845F5E72` |

**Example processors on X Layer** (useful to test against without creating your own):

| Processor | Address |
|---|---|
| OrderGuard | `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` (transistors `0x8e71FC45ff47E5a7bA1ad2960793ebAdD2739D9e`) |
| TAPELIQUID | `0x69f663931209096037474d7c20402232e5c762ca` (#265) |
| TapePool Policy | `0xdc76f123838b5398A173D215a2c8338Ad189C9a8` (#382) |

**RPC.** The defaults from TapeKit are `https://rpc.xlayer.tech` and `https://xlayerrpc.okx.com` (both run by OKX), `https://xlayer.drpc.org` and `https://196.rpc.thirdweb.com` (a relay of OKX). Use JSON-RPC batches of at most 10 calls. Multicall3 is at `0xcA11bde05977b3631167028862bE2a173976CA11`. Explorer: oklink.com/xlayer.

**Testnet.** X Layer testnet is chainId **1952** (`https://testrpc.xlayer.tech`), but **no TapeOut deployment exists there**. The netlist repo had to deploy mocks. Develop on an anvil fork of mainnet instead, as TapePool did.

---

## 3. Costs on X Layer (all read from chain; owners can change them)

| Action | Value | Source |
|---|---|---|
| `createCPU` (`deployFee()`) | **0.0066 OKB**, about 763k gas | [TX] bbbfi, 2026-10-16 |
| Transistor `protocolFee()` per mint transaction | **0.00066 OKB** (fabx RefBench: 0.00065) | [TX] |
| `mintPrice()` | Set by the processor creator. It can be 0: bbbfi minted 6 NAND for exactly 0.00066. OrderGuard charges 0.0001 OKB per transistor. | [TX] |
| `TAPEOUT_FEE()` | **0.0013 OKB** (send exactly this) | [TX] |
| Container `open(circuits,id)` (`opener.FEE()`) | **0.08 OKB** | [3P] guide, TapePool |
| `DomainBinding.monthlyFee()` | **0** when last read; the owner can change it | [3P] |
| Gas price | About 0.02 gwei, so gas costs are negligible | |
| DeWEB upload | 24 kB chunk ≈ 1 transaction. Example: a 14-transaction update cost 63.8M gas ≈ 0.0013 OKB. | [3P] TapePool |

**Minimum cost to own a circuit on your own processor and host a site there:** about 0.0066 + 0.00066 + 0.0013 + 0.08 ≈ **0.09 OKB**.

Without the site, own processor plus circuit only costs about **0.009 OKB**.

---

## 4. Creating a processor and taping out (contract path)

TapePool's `script/policy/TapeOutPolicy.s.sol` was used on mainnet. In condensed form:

```solidity
uint256 fee = FACTORY.deployFee();
(address transistors, address circuits) =
    FACTORY.createCPU{value: fee}("My CPU","MYCPU","story", 10_000 /*supply*/, 1e13 /*mintPrice wei*/);
ITransistors t = ITransistors(transistors);
t.mint{value: gates * t.mintPrice() + t.protocolFee()}(t.NAND(), gates);   // + LATCH() if needed
uint256 id = ICircuits(circuits).tapeout{value: ICircuits(circuits).TAPEOUT_FEE()}(netlist, nIn, nOut);
```

Hackathon submissions use the **processor address (the `circuits` contract) plus the circuit id**.

**Alternatives:**
- Use the tapeout.net canvas, which simulates in the browser and has a "tape out" button. It also imports BLIF from Yosys/ABC.
- Use the community "container factory" at id.tapeout.link, which runs mint, tape-out and open with 1 NAND.
- Tape out on an existing processor whose transistors are still mintable. OrderGuard is one; tapeout-forge uses `cast send $PROC "tapeout(bytes,uint32,uint32)" $NL $NIN $NOUT --value 1300000000000000`.

**Consuming a circuit from your own contract.** Follow TapePool's CreditPolicy and bbbfi's TapeGuard:
- Call `eval` through a STATICCALL with a gas cap.
- Decode strictly and fail closed.
- Pin the netlist hash, the beacon implementation and the processor codehash.

---

## 5. DeWEB (on-chain websites) and TapeKit

**Model.** A site is a set of files stored in SiteRegistry under (container, path). Each file records its size, content type and the SHA-256 you declare. Readers (TapeKit) check every byte against that hash and only accept reads that **2 independent node operators** agree on, all pinned to one block.

**Names.** On X Layer a name is `<id>.2.<processorNumber>.tape`. The gateway URL is `https://<id>-2-<proc>.tapekit.org/`, with a `-open` variant for browsers without Service Workers. The status page is `/.tape/status`. A live example is TapePool's `https://1-2-382.tapekit.org/`.

**Publishing steps, as the holder or an operator set with `setOperator(container, op, ttl)`:**

1. `opener.open(circuits, id)` with `value = FEE()` (selector `0x0a0e5c9d`). After this, `accountOf` gives the container.
2. For each file: `putFile(container, path, contentType, sha256, firstChunk≤24000B)` (`0xfab2ed82`). Then `appendChunk(container, path, expectIndex=1,2,…, chunk)` (`0xe2b51347`). The maximum is 350 chunks, or 8.4 MB, per file.
3. Optionally `setFallback(container, "index.html")` (`0x4dc21ad0`) for single-page apps.
4. To activate the name: `DomainBinding.bind("1.2.382.tape", container, months)` (`0x69e292ce`) with `value = months × monthlyFee()`. `months` is 1–120. Shells that follow the spec only show sites whose status is `ok`.
5. Upload assets first and `index.html` last.

**Read side:** `fileInfo`, `read`, `readRange` (96 KiB), `pathCount`, `pathsRange` and `fallbackPath`. TapeKit's `kernel/src/selectors.js` lists every selector.

**Ready-made tools (no official CLI yet; it is on the roadmap):**
- `davieslennox0/tapeout-forge/tools/deweb-publish/deweb-publish.sh`: a generic, cast-based publisher. It does a dry run by default and diffs against what is already on chain.
- `TapePool/app/scripts/deweb.mjs`: viem-based plan, rehearse and verify.
- HashPort console (hashport.ai): hosted publishing that asks for 2 wallet signatures.

**Site rules:**
- Static files only, relative paths, NFC file names, a correct MIME type for every file.
- A Service Worker gateway never shows the "100% on-chain" badge.

**TapeKit packages.** The `@tapekit/kernel` and `@tapekit/send` modules (v0.1.0) are **not published on npm**. Import them from the repository source. Kernel API:

```js
createKernel()
await kernel.resolve('1.2.382.tape')
await kernel.openSite(res)
await site.get('index.html')   // returns { status: 'ok' | 'no-hash' | 'incomplete', bytes, sha256 }
```

Other TapeKit pieces: the Service Worker gateway (tapekit.org), an MV3 browser extension (keyword `tape`), a sandboxed viewer, and the TapeSend apps (web, Electron, Capacitor).

---

## 6. TapeSend (TAP-10 messaging)

**What it is.** End-to-end encrypted messages between containers.
- **Endpoint ID** = `uint32(0) ‖ uint64(chainId) ‖ container`.
- **Hub writes:**
  - `send(address circuits, uint256 tokenId, bytes32 to, bytes32 ref, bytes payload)` (`0xa181b579`). The payload is at most 16,000 bytes.
  - `publishKey(circuits, tokenId, uint8 suite=1, uint16 keyIndex, bytes32 x25519Key, uint64 chainsBitmap)` (`0x23e0bbc6`). Bitmap bit 2 = X Layer.
- **Hub reads:** `keyFor` `0x3145c6cb`, `inboxCount` `0x9343ecd9` and `inboxPage` `0x2eec4913` (200 entries per page). Payloads only exist in the `Sent` event; the inbox stores digests.

**Who can send.** The sender must be the holder of an **opened** container. The hub enforces this.

**Crypto.** X25519, HKDF-SHA256 and XChaCha20-Poly1305. The key is derived from a fixed 14-line SIWE text signed with `personal_sign`. That text is fixed: copy it exactly from TAP-10 §14.2.

**Status.** Active on X Layer since 2026-09-19 according to TAP-10 (TapeKit's `send/README` is out of date on this). The hub is **not sealed**.

**Integration.** Use `send/module` (`@tapekit/send`) from source. Community clients built on it include TapeChat (chat.tapeout.link), DeQQ and TAPQQ.

---

## 7. FabX, PoD, $BEM and TapeCode

**$BEM.**
- The only official token, with 8 decimals and a 21M cap.
- Mined **only on BSC** at 7,200 per day, halving about every 4 years. 99% goes to the verified pool, split by hashrate H; 1% goes to the unverified pool.
- X Layer only receives bridged BEM (LayerZero 1:1).

**BSC PoD formulas** (guide):
- Area `A = NAND + 6·LATCH`, `d` = longest combinational path, `C = A·max(d,1)^3`.
- `q = clamp(C_ref/C, ¼, 4)` and `H = (b* + K_task·q)·P`, where `b*` = burned transistors. P = 6 for Behemoth (#1) and 1 for TapeOut (#30).
- Only the **first, lowest-cost design per task** earns the premium `K_task·q`. Everyone else earns `b*·P` only.
- The task bank has 267 tasks.

**FabX** (fabx.tech) is an X Layer design and miner marketplace with its **own PoD**, which emits **FAB** on X Layer: 7,200 per day, 99% to verified miners [3P].

- **Tasks.** 100 tasks (GC-001…GC-100), each with `nIn/nOut/cycles/Cref`. Vectors are **public**. Each vector covers `cycles` beats from the zero state, packed per cycle.
- **Mining flow** (PodMining ABI, reverse-engineered by fabx-minter):
  1. Optionally `commitDesign(address circuits, bytes32 commitment)` (`0xc7b21b6c`), where `commitment = keccak(abi.encode(designer, circuits, netlistHash, salt))`.
  2. `tapeout` on FAB-Genisis.
  3. `arm(circuits, id)` (`0x2a24c84b`) fixes an anchor block, and that block's hash selects which vectors are sampled (`PodLens.sampleIndexes`). At least 3 samples, more for bigger circuits.
  4. `start(circuits, id, taskId, anchorBlock, bytes[] inputs, bytes[] expectedOuts, bytes32[][] proofs, bytes32 salt)` (`0xa3494614`) replays those samples on chain. The guide says you must start within 64 blocks.
  5. `claim(bytes32 key)` / `claimMany`, then `stop` and `reclaim` after a cooldown.
- **Ties.** With equal C, a valid earlier commit wins, then the earlier tape-out ("tie-loss").
- **Challenges.** Anyone can `challenge` or `registerCounterexample` with no stake; an upheld challenge revokes the miner.
- **Caveat.** fabx-minter documents FabX redeploying its whole stack (other factories, `0x82935793…`, `0x138fA3B3…`). The current FAB-Genisis is processor #323 on the official factory. Check FabX's live `assets/config-*.js` before you build on it.

**TapeCode** (tapecode.ai, launched 2026-10-10) is the official AI app generator. You describe an app in text; it generates and audits code, creates a circuit, opens the container and deploys the frontend to DeWEB. It has no public API or SDK, and its AI use is paid in BEM.

**Other:** HashPort (hosted DeWEB publishing), TapeUP (verifiable reads), tapeout.link (ecosystem directory and guide).

---

## 8. TAP index (TapeOutProtocol/TAPs; all Draft)

| TAP | Title | One-line summary |
|---|---|---|
| 01 | TAP Purpose and Process | EIP-1-style process. Types: Standards, Application, Information, Process. |
| 02 | Circuit Netlist Format and Evaluation Semantics | Byte format, well-formedness, beat semantics, packing and selectors (section 1 of this brief). |
| 10 | DeWEB Access and Messaging Layers | tape:// names and area codes, node agreement, SiteRegistry and DomainBinding, the TapeSend hub, crypto, deployments. |
| 11 | TapeAPI Service Manifest and Holder Delegation | A holder publishes a service manifest in the container's site and delegates an off-chain signing key. |
| 12 | Sealed Commitments and Verdicts over TapeSend | Commit, reveal and judge claims, using TAP-10 messages only. |
| 13 | Signed Responses for Container Services | Every service answer (including errors) is signed by the container's key. |
| 14 | Private Channels Between Containers | Channel keys, a triple-DH handshake, encrypted frames over relays or the ChannelBus contract. |
| 15 | MCP Tools as Container Service Methods | MCP tools published as service methods, with definitions pinned by a digest in the manifest. |
| 16 | Attested Reads from Independent Container Services | Accept a chain read only if several signed services agree; keep conflicting answers as evidence. |
| 17 | AI Usage Receipts for Container Services | Price table in the manifest plus a signed receipt per metered AI response. |
| 18 | Container Agent Mandates and Task Messages, Phase 0 | A holder-signed mandate that lets an agent act for a container on one task. |
| 19 | Private Group Conversations Between Containers | End-to-end encrypted groups of up to 32 containers, with an epoch group key. |
| 21 | Proof-Verified Reads | Check RPC reads with EIP-1186 `eth_getProof` against `stateRoot`, plus the storage layouts. |

Open TAP pull requests at the time of writing: #6, #8, #10 and #12 (earlier drafts of TAP-12, 11, 13 and 14), and #14 "Encrypted Private Files in a Container".

---

## 9. Hackathon requirements (from the official page, as quoted by the netlist repo on 2026-11-20)

**What you must do:**
- Use TapeOut circuits, contracts or on-chain data on X Layer, **or** run on X Layer DeWEB.
- Circuit projects must submit the **processor contract address and circuit ID**.
- Apps must submit an access link.

**Judging:** user value and commercial potential, innovation, ecosystem integration (DeWEB, FabX, TapeCode, TapeKit and TapeSend all count; none is required), product readiness, and the demo video (3 minutes or less recommended).

**Where:** submit through the Google Form `forms.gle/EoDNbxQ65dev1wFd9`. Support is on Telegram (`t.me/+-7ouB60aYig2MmM1`).

---

## 10. Known uncertainties

1. Factory implementation on X Layer: TapeKit (`0xb41c…293d`) and TAP-10 (`0x7495…d17b`) disagree. The factory is still upgradeable, and `TAPEOUT_FEE` and the other fees can be changed by their owners. Read them live.
2. What `nextId()` returns is disputed (section 1).
3. The FabX PodMining ABI was taken from the site's frontend bundle (fabx-minter). It is not a verified source, and FabX has redeployed its contracts before.
4. The 0.08 OKB opening fee and `monthlyFee()` = 0 come from third parties. Read `opener.FEE()` and `monthlyFee()` before paying.
5. Nothing is audited, and neither the hub nor the factory is sealed.
