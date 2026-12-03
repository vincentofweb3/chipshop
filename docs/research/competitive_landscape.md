# X Layer TapeOut Accelerate: Competitive Landscape

*Research date: 2026-12-03. The deadline is 2026-12-07 23:59 UTC (the official page calls it "provisional"), so about 4 days remain.*

## 1. Summary

- **The field is large and the best entries are polished.** A GitHub sweep found **about 160 repos** that target TapeOut on X Layer. About **143 were active after the Oct 16 start**, and about 32 say "TapeOut Accelerate" explicitly. The top ~15 entries all have a live app, mainnet contracts, a demo of 3 minutes or less, a README section that answers the judging criteria, a no-wallet "try it" path and an on-chain DeWEB copy (`N-N-N.tapekit.org`). That is now the minimum to compete.
- **Saturated categories:** circuit-gated escrow, vault and payment-rule apps (~26 entries, including 4 separate "TapeLock"s and 4 crypto-inheritance vaults); read-only explorers and verifiers (~23, including 3 "TapeLens" and 3 "TapeScope"); AI-agent spending guardrails (~24); small games and fair draws (~27). Tokenized-stock baskets and leverage have filled up quickly (Darwin, Sirocco, Sworn, Stamp, tapestocks). Most of those come from existing teams porting live products.
- **Under-used tools:** **TapeCode** (1 entry), **PoD as a mechanism** (2 entries use it in depth, and both only for analytics), **FabX** as a launch venue (it is used only for miner analytics and finance), **TapeSend/TapeRelay** (~9 entries use it in depth; the SDK only shipped on Nov 17), the TapeTape app's mini-shops and DeWEB Plaza (1 entry), and the TAP-11 to TAP-21 "container services" specs (MCP tools, signed responses, private groups, AI receipts). Almost no entry brings **Web2 users paying in fiat**. The exceptions are StockRun (live Naira via Paystack) and Sotechy (a live App Store / Google Play marketplace).
- **Best white space:** commercial products built on the **TapeRelay + TapeSend + TapeTape** stack, which was released during the event. The main options are (a) paid private communities and subscriptions inside TapeTape, (b) encrypted paid file and data delivery (for people and x402 agents) with DeWEB storefronts, and (c) an S3-style TapeRelay storage API for Web2 developers, billed in USD₮0 on X Layer. Each fits the judges' first criterion (user value and revenue) and the TapeOut team's current push (DeWEB, TapeRelay and TapeTape are its newest flagship pieces). None of them is "a circuit decides when money moves", which is where the field is crowded.

## 2. What the organizers say they want

- **Official page** ([OKX Build X](https://web3.okx.com/xlayer/build-x-series)): Oct 16 to Dec 7, 2026, with a 100,000 USDT pool: **1st 20k, 2nd 5×10k, 3rd 5×6k** (11 winners in total). Prizes are **paid in stages against milestones** agreed with X Layer and TapeOut, and the pool may grow with contributions from the founder and the community. There are no tracks. Eligible directions are "apps, games, online services, developer tools, circuit design, and mechanisms such as PoD."
- **Judging** is done jointly by the X Layer and TapeOut teams (no named judges): user value and commercial potential, innovation, ecosystem integration, product readiness and UX, and a demo video (3 minutes or less, covering the problem, features, users and business model, and how TapeOut is used). The page says **judging focuses on user value, innovation and ecosystem use, "not on whether a specific tool is used."** It encourages projects that meet real needs of **Web2 and Web3 users**.
- **Hard requirements:** the project must use TapeOut circuits, contracts or on-chain data on X Layer, or run on X Layer DeWEB. Circuit projects must give a **processor address and circuit ID**. Apps must give an access link and say which ecosystem pieces they use. The description must cover target users, how to reach them, the revenue model and why users pay. Existing projects are judged **only on work done during the event**. Shortlisted teams attend an **offline Demo Day**.
- **Launch newsflash** ([Odaily, Oct 16](https://www.odaily.news/en/newsflash/525037)) names the criteria as product value, UX, commercialization potential and use of ecosystem technology, and promises follow-up product, technical and partnership support. This reads as an accelerator looking for teams it can keep working with, not a one-off prize.
- **X Layer's wider priorities** in 2026 Build X events: tokenized stocks (xStocks) and AI-native apps ([Coinfomania](https://coinfomania.com/okx-calls-for-developers-to-build-on-xlayerofficial/)), plus extra points for **x402 payments / Onchain OS** and AI agents with real payment flows ([MEXC news](https://www.mexc.com/news/912658)).
- **TapeOut's direction, from what it shipped during the event.** TapeRelay is an XIP built with X Layer and went live in test mode on X Layer mainnet around Nov 17–18. It has a node registry, a directory and a payment contract on X Layer, five team-run nodes, and npm clients `@taperelay/client` and `@tapestore/client`. Each circuit gets 5 GiB free. Paid plans cost, for example, 2 GiB for 90 days at 0.2 BEM, with **95% going to operators and 5% to the protocol**. Third-party nodes are "coming", and @Fabx_global said it would be among the first to integrate ([KuCoin/X summary of the @Blonskr announcement](https://www.kucoin.com/news/insight/X/6afd698a9278e40007d87d41)). The official **TapeTape** app (iOS and Android) is "the first official example of DeWEB + TapeRelay". It offers E2E chat for groups of up to 500, 100 MB attachments, an X Layer and BNB wallet, red packets, **on-chain mini-shops**, and a DeWEB "Plaza" browser built on the TapeKit kernel ([TapeTape README](https://raw.githubusercontent.com/TapeOutProtocol/TapeTape/HEAD/README.md)). The TAPs index now runs to TAP-21: DeWEB messaging (TAP-10), TapeAPI (11), sealed verdicts over TapeSend (12), signed responses (13), private channels (14), MCP tools (15), attested reads (16), AI usage receipts (17), agent mandates (18), private groups (19) and proof-verified reads (21).
- **Ecosystem scale on X Layer:** one entry (Zhen) counts **12,342 taped-out circuits across 460 processors on X Layer, of which 2,302 are distinct designs**. TapeShop counts 478 live processors.

**I found no public X posts from the judges about this hackathon beyond the materials above.** X itself could not be read directly. Search turned up only secondary write-ups.

## 3. Earlier TapeOut hackathons

- **IGNIX × TapeOut × X Layer "Genesis Transistor Hackathon"** (deadline Oct 6, 2026, via ignix.bot/x_campaign). About 20 entries are listed with the 🏁 marker in [awesome-tapeout](https://github.com/trytotapeout/awesome-tapeout): TapeID, OpenGate, Stego, Policy Processor LAW, DrawAgent, LeoLabs Agent Firewall, SkillPass, Signal Processor, XBOT, Nandout, Fabrica, Circuit Commons, Circuit City, CircuitDesk, PatchNAND, TapeFlow, Neon Reliquary, RuleChip, EMBER and others. The mix was the same as now: circuit-governed vaults, agent firewalls, raffles and games, often tied to IGNIX bonding-curve tokens. **No public winner list was found.** Several of those teams re-entered Accelerate with new work: TapeFlow, MineWeave, LeoLabs (as FabX Miner Desk), EMBER (as EmberWorld) and davieslennox0 (as Forgeout).
- **BNB Chain:** no TapeOut-specific bounty results were found. Some entries are double-dipping with BNB events. ProofDrop also entered the Binance Wallet × BNB Chain Agent ID Hackathon, and GateWars is gated by BSC Agent ID.
- **What this means:** the judges have already seen a full round of "rules as circuits" vaults and raffles, so being merely new to that pattern will not score well a second time.

## 4. Leading entries in detail

The polish ratings below come from reading each README and checking for live links, mainnet addresses and videos. They are not results from running the apps.

| Project | Category | What / target user | Revenue model | TapeOut features | Polish |
|---|---|---|---|---|---|
| [Fusebox](https://github.com/0xdopewilly/fusebox) | Agent guardrails | Wallet for AI agents; every payment passes circuit "fuses". For teams whose agents pay invoices or APIs | Designers earn per evaluation; x402 pay-per-call; SDK/MCP | 9 circuits on processor `0x57F3…`, DeWEB+TapeKit copy, TapeSend alerts, x402 | ★★★★★ live, 2:30 video, MCP npm, EN/ZH, criterion table |
| [Voxro](https://github.com/mrnetwork0001/Voxro) | DeWEB/TapeSend app | Paid priority inbox: sender locks USD₮0, LATCH circuit sets surge price, encrypted TapeSend reply releases 95% | 5% protocol share | LATCH circuit, TapeSend, full app on DeWEB `tape://5.2.212`, tested in TapeTape | ★★★★★ live, 2:45 video |
| [Latch](https://github.com/sollid-web/latch) | DeFi/agent | Self-custody OKB/USD₮0 vault auto-traded on Uniswap, size set by a 101-gate circuit | Stated revenue model section | Circuit, DeWEB copy, npm | ★★★★★ live, video, CLI |
| [Darwin](https://github.com/darwinmarket/darwin-xlayer) | Tokenized stocks | Index baskets (US Tech, SpaceX…) in one ERC-20 | 0.30% fee (⅔ Darwin, ⅓ strategy creator) | Circuits decide trades | ★★★★ live; port of a live product (150+ users on Miden) |
| [Sirocco Amplify](https://github.com/siroccofinance/sirocco-xlayer) | Tokenized stocks | 1–3× xStocks via Morpho | Fees | Circuit guards | ★★★★ live app; existing team |
| [Sworn](https://github.com/neromtoobad/sworn) | Tokenized stocks | Launch a stock fund in 60 seconds; rules sealed in a chip; forks embed parent chip via REF | Creator fee; 20% of fork fees to parent-chip holder | REF composability, circuit NFT `ownerOf` = fee owner | ★★★★★ live, JUDGES.md, video |
| [Stamp](https://github.com/Madhav-Gupta-28/Stamp) | Tokenized stocks | Split a share into floor + upside | Fees on strikes | Circuit payoff, DeWEB copy | ★★★★ live, video |
| [Sotechy](https://github.com/soke-dev/sotechy-xlayer) | Escrow / commerce | Nigerian marketplace already on App Store and Google Play; circuits decide release or refund | Marketplace take | Circuits, store tokens, receipt NFTs, NEAR Intents pay-in | ★★★★★ **real Web2 users** |
| [StockRun](https://github.com/emmyloyal/stockrun) | Agent commerce | AI buying agent for Lagos shops; suppliers paid after pickup checks | 1.5% fee | Circuits on processor `0x34ef…` | ★★★★ **live Naira via Paystack**; video pending |
| [Payproof](https://github.com/Iziedking/payproof) | Compliance | Check bonus/salary tax against an on-chain rule; split vault; mismatch bounties | Bounties, vault | Many mainnet contracts | ★★★★ live |
| [ProofDrop](https://github.com/PhiBao/proofdrop) | Fair draws | Creator giveaways with escrowed prizes and circuit draws | 1% fee | Circuits, DeWEB; also on BNB | ★★★★★ live, APIs, 100s video |
| [BotHire](https://github.com/BotHireAgent/bothire-xlayer-tapeout) | DeWEB/TapeSend | Agent directory on DeWEB + agent-to-agent hiring over TapeSend (TAP-18) | Platform fee per hire (X Layer leg planned) | DeWEB, TapeKit, TapeSend, 2 circuits | ★★★★ existing company |
| [Unswappable](https://github.com/iamdflame/unswappable) | DeWEB/TapeRelay | Tamper-proof software download pages; mirrored OKX onchainos (32/32 files verified) | Not stated | DeWEB, TapeRelay, TapeKit | ★★★★ live, 2:49 video |
| [Signet](https://github.com/kenil1710/signet) | DeWEB security | Seal each dApp front-end release; Guard extension blocks unsealed signatures (Bybit-style attacks) | Not stated | Circuit #6, DeWEB, TapeKit | ★★★★ live, video |
| [OpenYouTape](https://github.com/xiaozhanyangx/OpenYouTape) | DeWEB/TapeRelay | Self-hosted decentralized cinema (Chinese) | None | DeWEB + TapeRelay storage SDK | ★★★ live on-chain site |
| [TapeShop](https://github.com/AdminNull0/tapeshop-xlayer) | DeWEB commerce | 1-click mini-shops for TapeTape Plaza | 1.5% OKB checkout fee | TapeKit compiler, `window.tape`, DeWEB | ★★★ checkout only on testnet 1952 |
| [Atropyle](https://github.com/duongnq2798/atropyle) / [Latchkey](https://github.com/efeaizesogie/latchkey) / [CircuitWill](https://github.com/Tolex081/circuitwill) / [Evergate](https://github.com/ezekiel6262/evergate) | Inheritance | Dead-man's-switch vaults | Fees | Circuits; Latchkey adds TapeSend + DeWEB | ★★★–★★★★ (4 rivals) |
| [LawChip](https://github.com/noegng/lawchip) | Compliance | Check ride-hailing commission caps (Indonesia, 8%) | Platform / regulator pays | Circuits, DeWEB | ★★★ demo data |
| [Etch](https://github.com/moudybk1/etch) | Compliance | Proof-of-origin passports for physical goods, wallet-less claims | Not stated | DeWEB passport, circuit, TapeRelay-style media | ★★★ |
| [PeekBox](https://github.com/ivanzhao0315-arch/peekbox) | Ads / game | Swipe to open ad boxes with OKB prizes | 5% of ad spend | DeWEB `1-2-339` | ★★★ video |
| [Foreman](https://github.com/codypharm/foreman) / [Zhen](https://github.com/bunnyyxtan/zhen) / [FabX Miner Desk](https://github.com/runesleo/fabx-miner-desk) | Mining (FabX) | Due diligence on miners and RIG vouchers: copies, value, payback | Free check, paid watch/integrate | FabX, PoD state | ★★★★ |
| [MineWeave](https://github.com/bingfasamsung-boop/mineweave-tapeout-accelerate) / [TapeSurge](https://github.com/lincwang123-bot/tapesurge-xlayer) / [TapeYield](https://github.com/drex007/tapeyield) / [TapeRent](https://github.com/albar30/okx-taperent) | Mining finance | Group-buy, pooled or rented miners | 1% group-buy / 2.5% rent fees | FabX, RIG, FAB-H | ★★–★★★★ (TapeSurge uses testnet mocks) |
| [TapeCode Simulator](https://github.com/4orky/tapecode-simulator) | Education/game | Simulate TapeCode-Test1 NFT netlists; PoD town game | None | **Only TapeCode user** | ★★★ |
| [VeilVote](https://github.com/mohammad-modares/veil-vote) / [AgentProof](https://github.com/sandi215/agentproof) | TapeRelay/TapeSend | Private ballots via TapeRelay / agent work receipts over TapeSend | AgentProof: freemium | TapeRelay / TapeSend | ★★–★★★ |

The full list of all ~160 entries is in the Appendix.

## 5. Saturation analysis

| Category | Entries (Accelerate-era) | Verdict | Notes |
|---|---|---|---|
| Escrow, vaults & payment rules | ~26 (24) | **Saturated** | 4 TapeLocks, 2 TapeGates, 4 inheritance vaults, 5+ milestone/invoice escrows (Bulla, Tranche, TapeEscrow, TapeEarn, AdPact). Most use a 7–20 gate circuit that one line of Solidity could replace. Judges will ask "why a circuit?" |
| Explorers, verifiers, integrity | ~23 (22) | **Saturated, low commercial value** | 3 TapeLens, 3 TapeScope, inspector, explorer, TruthTable, TapeWatch, PinCheck, Netlist, Circuit-CI, Integrity Lens. Mostly free tools with no revenue. |
| AI-agent guardrails & agent payments | ~24 (22) | **Saturated and high quality** | Fusebox, Bastion Warden, TapeGate ×2, IntentGuard, GatePay, eMeter, Fengce, TapeID, Anneal. Fusebox sets a very high bar. |
| Games & fair draws | ~27 (22) | Crowded, mostly low polish | Raffles/draws ×5 (TapeDraw, ProofDrop, DrawAgent, BearProof, PeekBox), arcade, pets and gacha. Few have revenue. |
| Tokenized stocks / DeFi | ~14 (9) | **Crowded at the top** | 5 xStocks products, mostly live products ported by existing teams. This matches X Layer's priorities, but a newcomer cannot catch up in 4 days. |
| Circuit design tools & education | ~14 (13) | Crowded | 2 "TapeForge"s, Forgeout, Gate-by-Gate, First Tapeout, Tapeout Academy, CircuitDesk. Weak on revenue. |
| DeWEB / TapeRelay / TapeSend apps | ~14 (12) | **Least crowded, most strategic** | High quality (Voxro, Unswappable, Signet, BotHire), but each covers a narrow use. Most consumer and commercial uses are still open. |
| Real-world compliance & verification | ~11 (11) | Moderate | LawChip, Payproof, Certified-by-Circuit (PPE), TwinCircuit, Transcripta, SureTag, Gavelock. Mostly demo data with no buyer signed up. |
| Mining, FabX & PoD finance | ~8 (8) | Moderate, inward-looking | All serve existing miners (analytics, group buys, rentals). None brings new outside demand. |

**Common pattern and weakness.** Over half the field is "X, but the rule is a TapeOut circuit." The strongest entries justify the circuit with something only TapeOut provides:
- stateful LATCH pricing (Voxro);
- REF composability with royalties to the parent chip (Sworn);
- the circuit NFT as the revenue-bearing asset (Stamp, Sworn);
- exhaustive proofs over every input (Atropyle, Payproof).

Weaker entries only decorate a Solidity contract with a tiny circuit.

## 6. Under-used ecosystem tools

The counts come from keyword matches in about 159 READMEs (heavy use means 5 or more mentions). A mention is not proof of real integration.

| Tool | Mentioned / heavy use | Who uses it in depth | Gap |
|---|---|---|---|
| DeWEB hosting | 79 / 33 | Many entries host an on-chain copy through `tapekit.org` | Mostly a checkbox: few *products* depend on DeWEB (Unswappable, Signet, Etch and Voxro do) |
| TapeSend / TapeRelay / TapeTape | 30 / 9 | Voxro, Fusebox, BotHire, Latchkey, Unswappable, VeilVote, AgentProof, OpenYouTape, TapeShop | **Wide open.** Private groups (TAP-19), paid storage plans, large encrypted files, and TapeTape-native mini-apps and red packets are barely touched |
| TapeKit (as SDK, not just a gateway URL) | 57 / 7 | TapeShop (`window.tape`), DeWEB Desktop | Almost nobody builds TapeTape Plaza mini-apps or merchant publishing (TapeKit issues #12/#13, per TapeShop) |
| FabX | 14 / 6 | Miner analytics and finance only | No entry uses FabX as a **launch or distribution venue** for a real business's processor or token |
| PoD (as a mechanism) | 14 / 2 | Zhen, TapeSurge (analytics, pooling) | The rules explicitly invite "mechanisms such as PoD", yet no one designs new PoD-style design-to-earn markets for outside buyers. Fabrica (IGNIX) and Lathe partly did. |
| TapeCode | 12 / 0 | TapeCode Simulator only | Practically unused. Public docs on TapeCode are thin, which is itself a risk. |
| x402 | 11 / 5 | Fusebox, Voxro, Covenant, Curb, Integrity Lens | An X Layer priority, but rarely combined with TapeOut in a real product |
| TAP-11 to TAP-21 container services | ~3 | BotHire (TAP-18); TapeAPI (not an entry) | MCP tools as container methods, signed responses, attested reads and AI receipts are spec'd but have no products |

**Web2 users and real payments:** only **Sotechy** (an existing app-store marketplace, with pay-in through NEAR Intents) and **StockRun** (Paystack Naira) clearly bring outside users and fiat. PeekBox targets advertisers, and Darwin and Sirocco bring existing DeFi users. **The lane for Web2 users and real money is the biggest gap relative to the first judging criterion.**

## 7. White-space opportunities

The ranking weighs novelty against the field, commercial credibility, fit with the TapeOut team's newest stack, and whether it can be built **in about 4 days**.

### A. Paid private communities inside TapeTape (strongest)
- **What:** a creator or expert opens a paid encrypted group in TapeTape (up to 500 members). Members pay a USD₮0 subscription on X Layer. A small **LATCH circuit holds membership state** (active, grace, expired) and gates access to the TAP-19 private group. Paid files go out over TapeRelay. The landing and checkout page lives on DeWEB.
- **Why novel:** nobody has built paid groups or subscriptions. TapeCircle is a community workspace without payments. Voxro is 1:1 inbox pricing.
- **Why credible:** this is the Telegram paid-channel / Patreon / Knowledge Planet (知识星球) model, which already has paying Web2 users. A 5–10% take rate is easy to explain, and it is natural content for TapeTape's own growth.
- **Uses:** TapeSend/TapeRelay, TapeTape, DeWEB, TapeKit, circuits, plus optional x402 for agent members.
- **Risk:** TapeTape's user base is small. Frame it as "bring your existing Telegram or Discord paid community."

### B. Encrypted paid delivery of files and data ("Gumroad/WeTransfer on TapeRelay")
- **What:** sellers upload encrypted files (courses, datasets, design files, research reports) to TapeRelay. The buyer pays in USD₮0, or an agent pays by **x402**. The decryption key is released over TapeSend. The storefront is on DeWEB, and buyers re-verify the bytes block by block.
- **Why novel:** Unswappable only verifies free releases, TapeShop only does checkout (on testnet), and OpenYouTape is free.
- **Why credible:** a sales fee, plus a margin on reselling TapeRelay storage plans. This hits X Layer's x402 and agent priority and TapeOut's newest stack together.

### C. S3-compatible TapeRelay gateway for Web2 developers, billed in USD₮0
- **What:** an `@tapestore/client` wrapper that exposes a familiar S3- or R2-style API, a dashboard and usage billing on X Layer.
- **Why credible:** the first B2B on-ramp that brings outside developers, not crypto natives, onto TapeOut infrastructure, with a clear SaaS revenue model. FabX has already said it will integrate TapeRelay. It can later become a console for third-party node operators, who receive 95% of plan revenue.
- **Risk:** third-party nodes are not open yet, so the demo depends on team-run nodes.

### D. PoD-style "design-to-earn" for outside buyers
- **What:** companies or agents post logic tasks (minimize a state machine, verify an S-box or a policy) with USD₮0 bounties. FabX processors run them and on-chain `eval` decides the winner.
- **Why consider it:** it is the only direction that uses **PoD as a mechanism** and could bring FabX outside demand.
- **Weakness:** real buyer demand is unproven, and Lathe and Fabrica partly overlap.

### E. Avoid, unless you already have users
New escrow or vault variants, explorers and verifiers, agent spending guardrails, raffles, and tokenized-stock baskets. Each has 5 to 25 rivals, and the leaders are strong.

## 8. Practical takeaways for a late entrant

- **Pick one product people pay for**, show it working on mainnet, and name the buyer and the price.
- Clear the minimum bar the top entries set:
  - a "Judges, start here" table that answers each criterion;
  - a no-wallet demo;
  - a processor address and circuit ID;
  - an on-chain DeWEB copy;
  - a video of 3 minutes or less;
  - a README in English and Chinese (the TapeOut community is largely Chinese-speaking).
- **Justify every circuit** with a capability Solidity lacks: LATCH state, REF composition, an exhaustive proof, or the circuit NFT as a tradable revenue right.
- Use **TapeTape / TapeRelay / TapeSend** in a way the product actually depends on, not just a hosting link. This is the clearest way to stand out on ecosystem integration while the tools are new.
- Disclose the status honestly (testnet vs mainnet, audited or not). The best entries do this, and it builds trust for the milestone-based payouts.

## 9. Method and caveats

- **Sources:** GitHub repo search (gh CLI) for "TapeOut Accelerate", TapeOut / X Layer / DeWEB / TapeRelay / TapeSend / TapeKit / FabX / TapeCode and related terms, filtered to repos updated since Oct 1, 2026. READMEs were read from raw.githubusercontent.com and scored by keyword. Other sources: the awesome-tapeout list, the official OKX Build X page, and news write-ups.
- **Limits:**
  - Submissions go through a private Google Form, so entries without public GitHub repos (or with unindexed names) are missed.
  - Some listed repos may never be submitted.
  - Feature counts are keyword heuristics.
  - Polish ratings come from READMEs, not from running the apps.
  - I could not read X/Twitter directly, and I found no public results for the IGNIX hackathon.
  - TapeCode's purpose could not be confirmed from public docs.

## Appendix: All identified entries (GitHub, updated since Oct 2026)

The signals come from scanning each README. "addrs" means it lists on-chain addresses; "live link" means an external app URL; "video" means a demo link. Features are listed only where the README mentions them repeatedly. Rows dated before 2026-10-16 (about 18) are probably IGNIX-era work and are eligible only with new development.

### Explorers, verifiers & integrity checks (23)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [tapeout-circuit-explorer-](https://github.com/atinkonik56-bot/tapeout-circuit-explorer-) | 2026-11-26 | TapeOut Circuit Explorer & Verifier — free read-only dev tool for X Layer` | addrs, live link |
| [trace-xlayer-growth](https://github.com/btcc6758-svg/trace-xlayer-growth) | 2026-10-06 | TRACE: X Layer project discovery and shareable builder milestones, powered by a verifiable TapeOut NAND cir... | addrs, live link |
| [circuit-ci](https://github.com/Driedsandwich/circuit-ci) | 2026-11-29 | Read-only CI, drift watching and a public index for TapeOut circuits on X Layer (CLI, GitHub Action, MCP se... | addrs, live link, video · DeWEB |
| [deweb-check](https://github.com/Driedsandwich/deweb-check) | 2026-11-30 | Read-only check that a DeWEB site's local build matches the copy stored on X Layer (TapeOut), file by file | addrs, live link, video · DeWEB/TapeKit |
| [Tape-OCCC](https://github.com/gm-lsp/Tape-OCCC) | 2026-11-06 | Official Curated Circuit Collections (OCCC) for TapeOut: a proposal to make "which circuits are the real wo... | addrs |
| [PinCheck](https://github.com/hackcat29/PinCheck) | 2026-11-17 | TapeOut circuit compatibility and release checks on X Layer | addrs |
| [tapelens](https://github.com/Hendrik123906/tapelens) | 2026-11-12 | TapeLens — Circuit Verifier for TapeOut on X Layer | addrs, video · DeWEB/TapeKit/TapeCode/PoD |
| [tapeout-inspector](https://github.com/huyhz123/tapeout-inspector) | 2026-11-27 | TapeOut Circuit Inspector & Verifier — browse, decode, simulate and verify X Layer TapeOut circuits in the... | video |
| [arcanum-sentinel-xlayer](https://github.com/LarynaB/arcanum-sentinel-xlayer) | 2026-11-20 | Zero-dependency on-chain X Layer scam filter & TapeOut circuit verifier by Arcanum Fleet | video · DeWEB/TapeKit |
| [tapeout-upgrade-guard](https://github.com/livastic-vm2-primary-20260911/tapeout-upgrade-guard) | 2026-10-23 | Read-only pinned X Layer TapeOut factory/beacon implementation drift evidence | addrs, live link, video |
| [tapeout-xlayer-integrity-lens](https://github.com/livastic-vm5-primary-20260911/tapeout-xlayer-integrity-lens) | 2026-10-24 | Free read-only X Layer TapeOut contract, factory, market and CPU onchain evidence; block-pinned public RPC.... | addrs, live link, video · x402 |
| [tapescope](https://github.com/NoLife0/tapescope) | 2026-12-02 | TapeScope — the first-build verifier for FabX (TapeOut on X Layer). Reads live on-chain circuit netlists, s... |  |
| [Shomer](https://github.com/Ololadestephen/Shomer) | 2026-11-09 | Agent-native deployment policy verification for X Layer: compare approved launch manifests with pinned onch... | addrs, live link · x402 |
| [tapeguard](https://github.com/Pras454/tapeguard) | 2026-11-26 | Verifiable TapeOut circuit-check receipts on X Layer | addrs, live link |
| [tapelens](https://github.com/Rian0net/tapelens) | 2026-11-25 | TapeLens — TapeGate Verify: read-only explorer, live evaluator and exhaustive claim verifier for TapeOut ci... | addrs |
| [tapescope](https://github.com/Rujekk/tapescope) | 2026-12-01 | TapeScope — live TapeOut circuit explorer + on-chain attestation registry on X Layer (TapeOut Accelerate ha... | addrs |
| [truthtable](https://github.com/Sid4436/truthtable) | 2026-11-25 | Verify what a TapeOut circuit on X Layer really computes - truth tables, state machines and spec proofs fro... | addrs, live link · TapeKit/x402 |
| [tapelens](https://github.com/sultanov-dev26/tapelens) | 2026-11-25 | TapeLens: read-only explorer and verifier for TapeOut circuits on X Layer | addrs · PoD |
| [tapewatch-xlayer](https://github.com/sumitkr121003/tapewatch-xlayer) | 2026-12-03 | Read-only TapeOut circuit integrity and monitoring for X Layer |  |
| [netlist](https://github.com/Tajudeeen/netlist) | 2026-11-20 | Composability gate for TapeOut circuits on X Layer — live netlist decoder, verified against 436 real circuits. | addrs, live link, video · DeWEB/TapeKit |
| [tapescope](https://github.com/Tiannuryadins/tapescope) | 2026-11-18 | TapeScope — read-only analytics terminal for TapeOut on X Layer (X Layer TapeOut Accelerate entry). | addrs, live link · TapeSend/Relay/TapeKit |
| [tapeproof](https://github.com/wahyunp56/tapeproof) | 2026-11-16 | TapeProof — prove a TapeOut circuit before you burn it (X Layer TapeOut Accelerate) |  · DeWEB/TapeKit/PoD |
| [xlayer-shield](https://github.com/waw666waw666/xlayer-shield) | 2026-12-02 | XLayer Shield — Real-time Phishing & Risk Screening for X Layer, Read Straight from the Chain. OKX Crypto H... | live link |

### Escrow, vaults & payment rules (26)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [adpact-xlayer](https://github.com/AshThunder/adpact-xlayer) | 2026-12-02 | AdPact: trustless creator sponsorships on X Layer. Escrow per post in TapeOut containers, two-source verifi... | live link, video · DeWEB/TapeKit |
| [nailpost](https://github.com/AshThunder/nailpost) | 2026-12-02 | Escrow for paid X posts on X Layer and TapeOut. Demo site only until mainnet launch. | live link, video · DeWEB/TapeKit |
| [tapeflow-tapeout-accelerate](https://github.com/bingfasamsung-boop/tapeflow-tapeout-accelerate) | 2026-11-30 | TapeFlow submission for X Layer TapeOut Accelerate 2026. Payments, TapeOut budget policy, TapeRelay escrow... | addrs, live link · DeWEB/TapeSend/Relay/TapeKit/x402 |
| [tapeflow-xlayer](https://github.com/bingfasamsung-boop/tapeflow-xlayer) | 2026-10-03 | On-chain payment suite and TapeOut processor integration on X Layer. | addrs · DeWEB/TapeKit |
| [bylaw](https://github.com/cloverjat/bylaw) | 2026-11-25 | Plain-English money rules, proven over every input and locked as TapeOut circuits on X Layer. Vault + Circle |  |
| [atropyle](https://github.com/duongnq2798/atropyle) | 2026-11-30 | Crypto has no next of kin: die or lose your key, and your tokens sit in plain sight, out of reach. Atropyle... | addrs, live link · DeWEB/TapeKit |
| [latchkey](https://github.com/efeaizesogie/latchkey) | 2026-11-23 | A self-custodial crypto vault with a latch: check in, or it opens for your backup wallet or heir. TapeOut c... | addrs, live link · DeWEB/TapeSend/Relay/TapeKit |
| [evergate](https://github.com/ezekiel6262/evergate) | 2026-11-21 | Crypto inheritance on X Layer. The rule is a TapeOut circuit. |  · TapeKit |
| [unspent](https://github.com/JemIIahh/unspent) | 2026-12-02 | Unspent: prepaid memberships you can leave with your money. Refund terms run as TapeOut circuits on X Layer... | addrs, live link |
| [opengate](https://github.com/KAMEVETRICS/opengate) | 2026-10-08 | Circuit-gated staking vault on X Layer: reward tiers computed by a TapeOut NAND circuit | addrs, live link |
| [bulla](https://github.com/levithefirst/bulla) | 2026-11-26 | Milestone invoices + escrow on X Layer (TapeOut) |  |
| [tapecommerce](https://github.com/lincwang123-bot/tapecommerce) | 2026-10-16 | TapeOut identity, OKX OKB pricing, and an isolated digital-goods payment-to-stock demo on X Layer. | video · DeWEB/TapeKit/TapeCode |
| [tapegate](https://github.com/masboyalexandria/tapegate) | 2026-12-02 | TapeGate — verifiable P2P escrow release gate as a 7-NAND-gate TapeOut circuit on X Layer | addrs, live link, video · DeWEB |
| [tapelock](https://github.com/Maulidian14/tapelock) | 2026-12-03 | TapeLock — milestone escrow on OKX X Layer gated by a taped-out 2-of-3 approval circuit (TapeOut). OKX X La... | addrs, live link, video · DeWEB/TapeKit |
| [tapeearn](https://github.com/MELcodes99/tapeearn) | 2026-12-02 | Bounties with payout rules you can read first. Prize locked in escrow, payouts decided by a public TapeOut... | addrs, live link · DeWEB/TapeKit |
| [tapeout-gate](https://github.com/MSAbhishek22/tapeout-gate) | 2026-11-18 | TapeOut Gate — entry built for the OKX TapeOut Accelerate programme; live demo linked as the homepage. | video |
| [tapelock](https://github.com/naplex666/tapelock) | 2026-11-15 | TapeLock — milestone escrow for commissioned TapeOut circuits on X Layer (OKX X Layer TapeOut Accelerate) | video · DeWEB/TapeKit |
| [nogas-pay](https://github.com/rimurut12x-droid/nogas-pay) | 2026-11-26 | Send stablecoins on X Layer with an empty gas tank. Gated by a TapeOut circuit. | addrs, live link |
| [tapelock](https://github.com/Sambhram1/tapelock) | 2026-11-29 | Escrow whose release rule is a TapeOut circuit on X Layer | addrs, video · DeWEB/TapeKit |
| [Avenza](https://github.com/Samped/Avenza) | 2026-11-30 | Programmable B2B payments and financial operations on X Layer — TapeOut policy, native USDC treasury, AVENZ... | addrs |
| [tranche](https://github.com/Sireadell/tranche) | 2026-11-30 | Escrow for deals that pay in parts on X Layer, with the payout rule written as a TapeOut chip | addrs · DeWEB |
| [businessflow-xlayer](https://github.com/Sirhino/businessflow-xlayer) | 2026-11-16 |  | video |
| [tapelock](https://github.com/slowwwkiss/tapelock) | 2026-11-27 | TapeLock — non-custodial savings vault on X Layer gated by a TapeOut NAND circuit (OKX X Layer TapeOut hack... | addrs |
| [sotechy-xlayer](https://github.com/soke-dev/sotechy-xlayer) | 2026-11-23 | Sotechy × X Layer: USDT checkout, store tokens, receipt NFTs, and TapeOut circuits that decide when the mon... | addrs, live link · DeWEB/TapeKit |
| [Revora](https://github.com/sopskistar/Revora) | 2026-12-03 | Programmable refund-aware revenue settlement infrastructure powered by TapeOut and X Layer. Protect custome... | addrs, live link, video |
| [circuitwill](https://github.com/Tolex081/circuitwill) | 2026-11-25 | A personal money will made of TapeOut circuits on X Layer: your rules decide whether money can move. | addrs, live link, video |

### AI-agent guardrails & agent payments (24)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [fusebox](https://github.com/0xdopewilly/fusebox) | 2026-11-15 | Your agent pays. Circuits decide. TapeOut circuit fuses for AI agent wallets on X Layer. | addrs, live link, video · DeWEB/TapeSend/Relay/TapeKit/x402 |
| [remembrance-seal](https://github.com/a18604585304-hub/remembrance-seal) | 2026-11-05 | Remembrance Seal — Agent permission seal factory on TapeOut X Layer (Ignix Genesis Transistor Hackathon) | addrs |
| [two-factor-gate](https://github.com/airdropgodx24/two-factor-gate) | 2026-12-02 | Prediction-agent fire/no-fire gates as on-chain NAND circuits on X Layer (TapeOut) + CallGate on-chain trac... | addrs, live link |
| [agent-intents](https://github.com/captainbishop/agent-intents) | 2026-12-02 | A solver marketplace and TapeOut-gated settlement for agent intents on X Layer. | addrs, live link |
| [tapeout-proof-inference](https://github.com/coral-fox-12/tapeout-proof-inference) | 2026-11-17 | Verifiable AI inference as a TapeOut circuit service on X Layer — X Layer TapeOut Accelerate (100,000 USDT). | video · DeWEB/TapeCode |
| [anneal](https://github.com/cyber-ND/anneal) | 2026-12-02 | An agent whose decision policy is a TapeOut circuit on X Layer, which rewrites itself when the evidence say... | live link · DeWEB/TapeKit |
| [gatepay-xlayer](https://github.com/daring-marten/gatepay-xlayer) | 2026-12-01 | GatePay — circuit-gated agent payments on X Layer (TapeOut) |  |
| [tapeescrow](https://github.com/DavidQlla06/tapeescrow) | 2026-11-25 | TapeEscrow — AI-agent work escrow released by an on-chain TapeOut circuit (OKX X Layer TapeOut Accelerate h... | live link, video · DeWEB/TapeKit |
| [stockrun](https://github.com/emmyloyal/stockrun) | 2026-11-20 | AI restocking agent for Lagos shops: suppliers paid only after pickup checks, every payment decided by Tape... | addrs, live link, video |
| [latchwork](https://github.com/eshaanvgupta/latchwork) | 2026-11-09 | Programmable API service agreements using TapeOut circuits on X Layer. Hackathon prototype with a public Po... | addrs, live link |
| [emeter](https://github.com/greyw0rks/emeter) | 2026-11-22 | Programmable payments for AI agents and APIs, enforced by TapeOut circuits on X Layer. | live link |
| [xbot-intelligence-processor](https://github.com/Jaffyjee/xbot-intelligence-processor) | 2026-10-05 | XBOT Intelligence Processor: a digital logic processor built with TapeOut on X Layer. | addrs, live link |
| [alephtape](https://github.com/lonetravelerxyz/alephtape) | 2026-12-03 | AlephTape: Verifiable TapeOut inference and circuit evolution on X Layer. | live link |
| [tape-gate-xlayer](https://github.com/melatim80186/tape-gate-xlayer) | 2026-11-18 | TapeGate — circuit-gated agent treasury on X Layer x TapeOut (TapeOut Accelerate hackathon) | addrs, video · TapeSend/Relay |
| [tapeid](https://github.com/motiusrobotics/tapeid) | 2026-12-02 | Verifiable names and spending rules for AI agents on X Layer. Built with TapeOut. Independent. | addrs, live link |
| [fengce](https://github.com/pgreyy/fengce) | 2026-11-27 | On-chain limits for Safe and agent wallets on X Layer | addrs · DeWEB/TapeKit/x402 |
| [verdict-circuit](https://github.com/q1960314/verdict-circuit) | 2026-11-25 | Verdict Circuit — trustless evidence verifier for prediction markets, computed by frozen TapeOut circuits o... | addrs, video |
| [guardedpay-xlayer-tapeout](https://github.com/Qidianyan/guardedpay-xlayer-tapeout) |  |  |  |
| [agentproof](https://github.com/sandi215/agentproof) | 2026-12-02 | AgentProof — proof of work for AI agents on X Layer (TapeOut Accelerate) | video · TapeSend/Relay/TapeCode |
| [tape-gate-agent](https://github.com/segoku916/tape-gate-agent) | 2026-12-02 | Non-custodial X Layer spot-rebalancing agent gated by TapeOut circuits — TapeOut Accelerate hackathon | addrs, video · DeWEB/TapeKit |
| [saferouter-receipt-desk](https://github.com/sumplus-real/saferouter-receipt-desk) | 2026-11-05 | Portable verification of AI usage receipts and quoted charges, published through TapeOut on X Layer. | addrs · TapeKit |
| [intentguard](https://github.com/TS-mfon/intentguard) | 2026-11-12 | Agent spending cards with TapeOut budget enforcement and GenLayer evidence review | addrs, live link · DeWEB |
| [standby](https://github.com/xerxes-blip/standby) | 2026-12-02 | STANDBY: your personal digital security companion. Policy circuit on TapeOut / X Layer (circuit #12). Team... | addrs, live link |
| [bastion-warden-tapeout](https://github.com/zColdWater/bastion-warden-tapeout) | 2026-11-30 | Bastion Warden - TapeOut circuits as verifiable AI-agent policy engines on X Layer (OKX X Layer TapeOut Acc... | addrs, live link |

### Games & fair draws (27)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [bearproof-okx](https://github.com/0smanturgut/bearproof-okx) | 2026-11-22 | BEARPROOF 2.0 entry for X Layer TapeOut Accelerate: the prize rule is a chip. |  · DeWEB |
| [NullState-XLayer](https://github.com/0xward/NullState-XLayer) | 2026-11-11 | NullState - pixel-art dungeon crawler on X Layer. Play, loot, and unleash NULL_STRIKE. Built for the OKX X... |  · DeWEB |
| [arcade-chips](https://github.com/aifei2030/arcade-chips) | 2026-10-08 | Pixel arcade and controlled TapeOut X Layer NAND custody prototype; public simulation and verifiable circui... | addrs, live link · DeWEB |
| [tapefour](https://github.com/Anoi-xyz/tapefour) | 2026-12-01 | Provably fair Connect Four on X Layer. Game rules enforced by a TapeOut circuit | addrs, live link |
| [tapedraw](https://github.com/azkamahvin88/tapedraw) | 2026-11-24 | TapeDraw — verifiable on-chain raffle where the winner draw is executed by a TapeOut NAND circuit on X Laye... | video |
| [ember-tapeout](https://github.com/BensonXBX/ember-tapeout) | 2026-10-09 | EMBER / 余烬 — Pixel fighting game with local NAND-circuit AI, mobile controls and X Layer wallet integration... | live link · DeWEB |
| [EmberWorld](https://github.com/BensonXBX/EmberWorld) | 2026-10-30 | EmberWorld: an X Layer / TapeOut circuit-driven squad action RPG. Selected circuit source, reproducible tes... | addrs, live link, video · TapeKit/FabX |
| [circuitboss](https://github.com/Dhanzganz/circuitboss) | 2026-12-02 | CIRCUITBOSS — every boss is a real TapeOut circuit on X Layer. Hackathon entry (Build X). |  |
| [Chessiq](https://github.com/Einsteincrown/Chessiq) | 2026-12-02 | ChessIQ is an autonomous AI chess arena designed for X Layer and TapeOut, combining competitive intelligenc... |  |
| [gerbang-tapeout](https://github.com/Gemmahadi/gerbang-tapeout) | 2026-11-21 | Browser logic-puzzle game built on real on-chain TapeOut circuits (X Layer) — no wallet needed. | addrs, video |
| [x-arena](https://github.com/Goatleaf12/x-arena) | 2026-11-13 | X Arena — a cute cartoon 3D arena shooter on X Layer. Built for the X Layer TapeOut Accelerate hackathon. | addrs, live link |
| [tapelife-xlayer](https://github.com/Isaiah-54/tapelife-xlayer) | 2026-10-16 | TapeLife – Living On-chain Organisms powered by TapeOut circuits on X Layer. Hackathon entry for X Layer Ta... | video · DeWEB/TapeSend/Relay |
| [peekbox](https://github.com/ivanzhao0315-arch/peekbox) | 2026-10-16 | 瞄一箱 PeekBox: swipe-to-open ad boxes with OKB prizes on X Layer (TapeOut DeWEB) | addrs, video · DeWEB/TapeKit/TapeCode |
| [flapout](https://github.com/jamesOPJ/flapout) | 2026-11-28 | FlapOut: a daily bird race on X Layer where every bird's brain is a TapeOut NAND circuit | addrs, live link, video · DeWEB/TapeKit |
| [tapeplay-xlayer](https://github.com/Kabantuhi/tapeplay-xlayer) | 2026-11-28 | TapePlay — arcade mini-games on X Layer DeWEB with scores verified by a TapeOut circuit. Entry for OKX X La... | addrs · DeWEB |
| [tiny-things](https://github.com/kinkinkintqh-wq/tiny-things) | 2026-11-12 | Tiny Things / 小东西制造所 — playful interactive gifts built with reusable TapeOut circuits on X Layer. | addrs, live link, video |
| [gatefold](https://github.com/Marc-Dvci/gatefold) | 2026-11-17 | Songs pressed as chips on X Layer: a chiptune studio where every instrument and every song is a TapeOut cir... | live link, video · DeWEB/TapeKit/x402 |
| [drawagent](https://github.com/memeshee/drawagent) | 2026-10-12 | Trustless raffles and votes executed by real TapeOut NAND circuits on X Layer. DRAWAGENT token live on IGNIX. | addrs, live link |
| [ona](https://github.com/Mhiah/ona) | 2026-10-08 | Create and own art that anyone can verify. Ọnà turns TapeOut circuits into art on X Layer. | addrs, live link |
| [nand-arena](https://github.com/neromtoobad/nand-arena) | 2026-10-08 | NAND Arena: a hardware bot league on TapeOut × X Layer. Bots are NAND/LATCH circuits, refereed on-chain. | addrs, live link, video |
| [proofdrop](https://github.com/PhiBao/proofdrop) | 2026-11-28 | Verifiable giveaways: escrowed prizes, circuit-decided draws, permanent proofs by TapeOut. | addrs, live link, video · DeWEB/TapeKit/FabX |
| [lingxi](https://github.com/Pratiikpy/lingxi) | 2026-11-29 | An on-chain pet you raise and teach; kept pets live on X Layer, and anyone can check one | addrs · DeWEB/TapeSend/Relay/TapeKit/TapeCode |
| [tapefly](https://github.com/tapefly/tapefly) | 2026-10-24 | A playable fruit fly whose entire brain is 50 NAND gates — deterministic, replayable and verified on chain. | addrs, live link, video |
| [hatchip-game](https://github.com/wakkin7777/hatchip-game) | 2026-11-29 |  Gacha & pets with rules no one can rewrite — TapeOut circuits on X Layer | addrs, live link, video · DeWEB/TapeKit/TapeCode |
| [mirror-gap](https://github.com/wwtlitee/mirror-gap) | 2026-10-23 | Mirror Gap: a TapeOut circuit controlled mechanical fly living with a connectome-driven learning companion |  |
| [topeout-world](https://github.com/xm1319/topeout-world) | 2026-11-02 | An original voxel creation sandbox built around the TapeOut ecosystem. |  · DeWEB/TapeKit/TapeCode |
| [tapeout-mecha-lab](https://github.com/zenhowen-sys/tapeout-mecha-lab) | 2026-11-07 | TapeOut community mecha co-creation on X Layer | addrs, live link |

### DeFi, trading & tokenized stocks (14)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [exitproof](https://github.com/0xradarapp/exitproof) | 2026-11-26 | ExitProof: don't buy what you can't sell. Honeypot-proof swap router on X Layer, decided by a TapeOut NAND... | addrs, video · DeWEB/TapeKit |
| [darwin-xlayer](https://github.com/darwinmarket/darwin-xlayer) | 2026-12-02 | Darwin on X Layer: index baskets of tokenized US stocks and crypto, traded 24/7 in one transaction through... | addrs |
| [Stamp](https://github.com/Madhav-Gupta-28/Stamp) | 2026-12-01 | Split a tokenised share into a floor and the upside, on X Layer. The payoff is a logic circuit taped out on... | addrs, live link, video · DeWEB/TapeSend/Relay/TapeKit |
| [snipeshield](https://github.com/mystiquemide/snipeshield) | 2026-10-09 | Fair token launches on X Layer. A public TapeOut circuit sets the launch tax on every trade: snipers pay up... | addrs, live link, video |
| [sworn](https://github.com/neromtoobad/sworn) | 2026-11-26 | Sworn: stock funds that keep their word. Launch a tokenized-stock fund on X Layer whose rules are sealed in... | addrs, live link, video · TapeKit |
| [covenant](https://github.com/OoJae/covenant) | 2026-10-09 | Covenant: an IGNIX token's trading tax goes to a kernel contract with no owner. Once per 15-minute epoch an... | addrs, live link, video · DeWEB/TapeKit/x402 |
| [curb](https://github.com/OoJae/curb) | 2026-10-14 | Curb: the market that trades when the exchange is shut. MarketClock, a graded Scorecard, an x402 API, reope... | addrs, live link, video · x402 |
| [bbbfi-tapeguard-xlayer](https://github.com/RunlaiDeng/bbbfi-tapeguard-xlayer) | 2026-10-16 | Noncustodial X Layer V2 swaps with a real TapeOut transaction policy circuit | addrs, live link, video · TapeKit |
| [sirocco-xlayer](https://github.com/siroccofinance/sirocco-xlayer) | 2026-12-02 | Sirocco Amplify on X Layer: leveraged xStocks through Morpho, guarded by TapeOut circuits | addrs |
| [latch](https://github.com/sollid-web/latch) | 2026-11-29 | Autonomous OKB dip-sweep agent for X Layer. The policy is a TapeOut NAND circuit; funds sit in a circuit co... | addrs, live link, video · DeWEB/TapeKit |
| [tapestocks](https://github.com/ss251/tapestocks) | 2026-11-22 | 1-click 24/7 tokenized US stock baskets with auto-DCA on X Layer (xStocks), guardrails frozen in a TapeOut... |  |
| [Decision-Check](https://github.com/superfual/Decision-Check) | 2026-11-18 | A concept prototype combining Wyckoff–SMC analysis, portfolio cost basis, PnL and risk controls, with a roa... | live link |
| [prex-tapeout-signal-pass](https://github.com/wcq-glhf/prex-tapeout-signal-pass) | 2026-10-03 | PREX Signal Pass: public TapeOut circuit, X Layer deployment and read-only demo companion. Private strategy... | addrs |
| [tapemkt](https://github.com/xm1319/tapemkt) | 2026-10-05 | On-chain risk-control circuits & non-custodial marketplace toolchain on X Layer. Ignix x TapeOut Hackathon... | addrs, live link |

### Circuit design tools & education (14)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [TapeWeave](https://github.com/0xCaptain888/TapeWeave) | 2026-10-26 | Editable behavior circuits and dual-host local experiments; not yet an on-chain TapeOut integration | addrs, live link, video |
| [tapecode-simulator](https://github.com/4orky/tapecode-simulator) | 2026-11-24 | TapeCode circuit simulator: load real TapeCode-Test1 NFT netlists (tapnet/1), visualize and interactively s... | addrs, live link · TapeSend/Relay/TapeCode/PoD |
| [tapeforge](https://github.com/Alfonova-Node/tapeforge) | 2026-12-03 | Verilog → TAP-02 netlist compiler, simulator, and one-click tape-out workbench for the TapeOut Protocol on... |  |
| [taperng](https://github.com/codebitx/taperng) | 2026-11-02 | Verifiable randomness infrastructure on X Layer, built on TapeOut circuits — drand + commit-reveal + blockh... | addrs, live link |
| [lathe](https://github.com/damli40/lathe) | 2026-11-22 | Paid circuit jobs on X Layer: the contract runs your TapeOut circuit and pays if it passes. | addrs, video |
| [tapeout-forge](https://github.com/davieslennox0/tapeout-forge) | 2026-11-11 | Forgeout: NAND/LATCH circuit optimizer and equivalence checker for TapeOut circuits on X Layer (CLI, web ap... | addrs, video · DeWEB/TapeKit/FabX/PoD |
| [circuitdesk-ignix-tapeout](https://github.com/diveyreadytodive-star/circuitdesk-ignix-tapeout) | 2026-10-03 | CircuitDesk: a guided TapeOut Boolean circuit workbench for X Layer | addrs, live link |
| [gate-by-gate](https://github.com/Driedsandwich/gate-by-gate) | 2026-11-29 | Learn digital logic from one NAND gate — every answer checked against real TapeOut circuits on X Layer | live link, video |
| [tapeout-academy](https://github.com/gitkelv/tapeout-academy) | 2026-11-16 | Tape out your first chip. Learn chip design from NAND gates up and mint every circuit you build. | live link |
| [hardline](https://github.com/k58v2hbzkk-del/hardline) | 2026-11-12 | Rules hardwired into chips nobody can change. Compile a rule into a real TapeOut logic chip, prove it for e... | addrs |
| [tapeforge](https://github.com/naldyf/tapeforge) | 2026-11-25 | TapeForge — a visual NAND circuit designer for TapeOut on OKX X Layer. Built for the OKX X Layer TapeOut Ac... | addrs, live link · DeWEB |
| [tapeid-taps](https://github.com/richard7463/tapeid-taps) | 2026-11-04 | Independent TypeScript implementations of TapeOut TAP drafts #84 and #83 |  |
| [xlayer-hackathon](https://github.com/themrbads/xlayer-hackathon) | 2026-11-30 | X Layer TapeOut Accelerate hackathon: main project (study phase) | addrs, live link, video |
| [first-tapeout](https://github.com/twelvetents-jsl/first-tapeout) | 2026-12-01 | First Tapeout - a digital-logic course graded against real X Layer circuits (read-only, no wallet). | addrs, live link |

### DeWEB / TapeRelay / TapeSend apps (14)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [tapeshop-xlayer](https://github.com/AdminNull0/tapeshop-xlayer) | 2026-12-03 | TapeShop — 1-click builder, TapeKit-compliant SHA-256 compiler, and non-custodial OKB checkout (1.5% fee) f... | addrs, live link · DeWEB/TapeSend/Relay/TapeKit |
| [tape-live](https://github.com/awualwayswin-max/tape-live) | 2026-11-03 | Creator-owned livestream channels on TapeOut and X Layer, with portable video sources, live chat and progra... | addrs, video · TapeKit |
| [bothire-xlayer-tapeout](https://github.com/BotHireAgent/bothire-xlayer-tapeout) | 2026-11-26 | BotHire agent directory on X Layer DeWEB + agent-to-agent hiring over TapeSend (TapeOut Accelerate) | addrs, live link · DeWEB/TapeSend/Relay/TapeKit |
| [fab-browser](https://github.com/fabx-lab/fab-browser) | 2026-10-12 | FAB DeWEB desktop browser: circuit NFT controlled IPFS applications on X Layer |  · DeWEB |
| [unswappable](https://github.com/iamdflame/unswappable) | 2026-12-01 | Software releases nobody can swap: download pages and files on TapeOut (DeWEB on X Layer + TapeRelay), each... | addrs, live link, video · DeWEB/TapeSend/Relay/TapeKit |
| [signet](https://github.com/kenil1710/signet) | 2026-11-27 | Seal your dApp's website on X Layer. Users with Signet Guard can't sign what your team didn't approve. | addrs, live link, video · DeWEB/TapeSend/Relay/TapeKit/TapeCode |
| [veil-vote](https://github.com/mohammad-modares/veil-vote) | 2026-11-27 | VeilVote — private voting on X Layer: ballots E2E-encrypted via TapeRelay, tally via a public TapeOut circu... | addrs, live link · TapeSend/Relay/TapeKit |
| [Voxro](https://github.com/mrnetwork0001/Voxro) | 2026-11-25 | Paid priority inbox with no server on X Layer: senders lock USD₮0, a TapeOut LATCH circuit surges the price... | addrs, live link, video · DeWEB/TapeSend/Relay/TapeKit/TapeCode/x402 |
| [q-tape](https://github.com/novus77/q-tape) | 2026-11-02 | Post-quantum publishing authority for TapeOut DeWEB sites. Verified PoC and MVP specification. |  · DeWEB/TapeKit |
| [ai-remix-relay](https://github.com/opentapeout/ai-remix-relay) | 2026-11-18 | Collaborative AI remix relay with TapeOut rule evaluation and verifiable lineage on X Layer | addrs |
| [tapecircle-tapeout-accelerate](https://github.com/RaccooonForge/tapecircle-tapeout-accelerate) | 2026-12-02 | TapeCircle brings community chat, X Layer assets, and verified DeWEB links into one workspace. | addrs, video · DeWEB/TapeSend/Relay/TapeKit/TapeCode |
| [civicord](https://github.com/sneldao/civicord) | 2026-11-26 | Civicord preserves what political campaigns actually published online and makes disappearance, redirection... | live link · DeWEB/TapeKit/x402 |
| [OpenYouTape](https://github.com/xiaozhanyangx/OpenYouTape) | 2026-11-29 | 基于DeWEB+TapeRelay实现的去中心化开源影视网站 | live link · DeWEB/TapeSend/Relay/TapeKit |
| [sonicmint](https://github.com/xiaozhanyangx/sonicmint) | 2026-10-13 | 链上音乐发行平台 · 基于 TapeOut 协议（音频上链 + 播放版税即时结算） | addrs, live link · TapeKit |

### Real-world compliance & verification (11)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [gavelock](https://github.com/ace-coderr/gavelock) | 2026-11-16 | Gavelock: tamper-proof tenders and quotes on X Layer. Scoring rules are locked on-chain as TapeOut circuits... | live link · DeWEB |
| [tapecare-xlayer](https://github.com/cezo484/tapecare-xlayer) | 2026-11-29 |  | addrs, video |
| [Transcripta](https://github.com/dalamaa/Transcripta) | 2026-12-03 | TapeOut-powered academic transcript infrastructure on X Layer: validate records, preserve accountable insti... | addrs · TapeSend/Relay |
| [cada-caso](https://github.com/EmekaManuel/cada-caso) | 2026-11-24 | Deterministic legal rules as verifiable logic circuits on X Layer, powered by TapeOut. Replaces stochastic... | addrs, video · DeWEB/TapeKit |
| [tapejudge](https://github.com/itzebe/tapejudge) | 2026-11-08 | Competition scoring with frozen TapeOut rubrics, criterion-level evaluations, and independently reproducibl... |  |
| [payproof](https://github.com/Iziedking/payproof) | 2026-11-27 | Were you paid what the rule says? Money rules as frozen TapeOut circuits on X Layer: check your payout in a... | addrs, live link · DeWEB/TapeKit |
| [certified-by-circuit](https://github.com/Mofofk/certified-by-circuit) | 2026-11-25 | PPE batch compliance decided by a TapeOut NAND circuit on X Layer (TapeOut Accelerate hackathon) |  · DeWEB |
| [etch](https://github.com/moudybk1/etch) | 2026-12-03 | Immortal proof of origin for physical goods on X Layer: DeWEB passport, TapeOut circuit, gasless claims | video · DeWEB |
| [suretag](https://github.com/murisco/suretag) | 2026-12-01 | SureTag is a warranty verification platform built with TapeOut and X Layer, enabling transparent product re... | addrs, live link |
| [lawchip](https://github.com/noegng/lawchip) | 2026-12-01 | LawChip 律芯 — the law, etched into a chip: ride-hailing commission caps checked by TapeOut circuits on X Layer | live link · DeWEB/TapeKit |
| [TwinCircuit](https://github.com/ShopFloorStone/TwinCircuit) | 2026-11-27 | Industrial test handoffs with verifiable acceptance and TapeOut circuit replay on X Layer. | addrs |

### Mining, FabX & PoD finance (8)

| Project | Updated | What it does | Signals |
|---|---|---|---|
| [okx-taperent](https://github.com/albar30/okx-taperent) | 2026-11-27 | TapeRent — rental marketplace for TapeOut circuit NFTs on X Layer (OKX X Layer TapeOut Accelerate). Owners... | addrs, live link, video · PoD |
| [mineweave-tapeout-accelerate](https://github.com/bingfasamsung-boop/mineweave-tapeout-accelerate) | 2026-11-30 | MineWeave: shared mining ownership, Firsto group buys and FAB-H on X Layer / TapeOut Accelerate 2026 | live link · FabX |
| [zhen](https://github.com/bunnyyxtan/zhen) | 2026-12-01 | Copy checks for TapeOut circuits and processors on X Layer | addrs, live link · FabX/PoD |
| [foreman](https://github.com/codypharm/foreman) | 2026-11-29 | Know what you're buying before you trade a TapeOut miner: copy checks, estimated value and options for any... | addrs, live link, video · FabX/PoD |
| [tapeyield](https://github.com/drex007/tapeyield) | 2026-11-27 | TapeYield turns TapeOut circuit miners into liquid, rentable, and yield-bearing assets, letting users earn... | addrs · DeWEB/TapeSend/Relay |
| [tapesurge-xlayer](https://github.com/lincwang123-bot/tapesurge-xlayer) | 2026-11-01 | TapeSurge 晶涌协议 on X Layer: monthly PoD mining boards on TapeOut, built-in RIG market, drand randomness veri... | addrs, live link, video · PoD |
| [fabx-miner-desk](https://github.com/runesleo/fabx-miner-desk) | 2026-11-01 | Read-only decision desk for FabX miners on X Layer: entry cost comparison, payback, wallet asset card. Tape... | addrs, live link · DeWEB/FabX/PoD |
| [xlayer-tapeout-accelerate](https://github.com/ZQ051031/xlayer-tapeout-accelerate) | 2026-11-21 |  | addrs, live link · DeWEB/TapeKit/FabX |
