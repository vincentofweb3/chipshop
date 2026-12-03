# X Layer TapeOut Accelerate: What the organizers and judges care about

*Research date: 2026-12-03. Deadline: **Dec 7, 2026, 23:59 UTC**. The official page calls this date provisional.*
*Sources are listed at the end. Items marked (C) come from community or third-party posts and are not official statements.*

---

## 0. TL;DR

- **The rubric is about products, not circuits.** The official rubric is: user value and commercial potential, innovation, ecosystem integration, product readiness and UX, and a demo video of 3 minutes or less. The Chinese launch headline is "推动链上应用创新与商业化", which means "drive on-chain app innovation **and commercialization**." The FAQ says no revenue is required, but you must explain target users, the problem, and the revenue model.
- **X Layer wants real usage and real money.** In its OKX.AI Genesis hackathon, X Layer said **no "Revenue Rocket" entry met the benchmark for qualified revenue performance**, so that prize went unawarded. Earlier tracks rewarded x402 payments, agent commerce, and Onchain OS use. Payments settle in **USDT0/USDG**, with zero-gas stablecoin transfers on X Layer.
- **TapeOut needs reasons for people to use circuits, beyond mining.** BEM fell from about $84 (Aug 25) to about $8.2 (Dec 2), and market cap is about $5.2M. Most activity is mining and speculation. Processor growth on X Layer is slow (458 processors on Nov 29, +2 in two days). The core team is moving everything to X Layer. What TapeOut needs most is apps that create **non-speculative demand** for circuits, DeWEB, TapeRelay/TapeSend, and BEM sinks.
- **What to build:** a real app on X Layer mainnet that charges in USDT0/USDG (ideally via x402 or the Onchain OS Payment SDK). A TapeOut circuit should do real work in the core logic, such as pricing, rules, gating, or verifiable state. Host it on DeWEB (`tape://`) and use TapeSend/TapeRelay where it fits naturally. Ship it live with real users.

---

## 1. The hackathon itself (official facts)

Source: [web3.okx.com/xlayer/build-x-series](https://web3.okx.com/xlayer/build-x-series)

| Item | Detail |
|---|---|
| Name | X Layer TapeOut Accelerate, also called the "X Layer TapeOut Developer Acceleration Program" |
| Dates | Oct 16 – Dec 7, 2026, 23:59 UTC (provisional) |
| Prizes | 100,000 USDT: 1st prize 1 × 20k; 2nd prize 5 × 10k; 3rd prize 5 × 6k. That is **11 winners** in total. |
| "Stay Tuned" | The pool may grow through contributions from the TapeOut founder, team, and community. No amounts have been published. |
| Judges | The **official X Layer and TapeOut teams**, judging jointly. No individuals are named. |
| Demo Day | Online and offline. Shortlisted teams attend the offline Demo Day. **No location or date has been published.** An earlier "X Layer × TapeOut Live" demo session featured Embers World, TapeLaunch, and LaikaAI. |
| Submission | Google Form with a description and addresses/links. Support is through a Telegram channel. |
| Hard requirements | Build in the TapeOut ecosystem using TapeOut circuits, contracts, or on-chain data **on X Layer**, or run on X Layer DeWEB. Circuit projects must submit a processor address and circuit ID. Apps must give an access link and explain which TapeOut features they use. Existing projects need substantial new work. Age 18+. |
| Categories | Apps, games, online services, dev tools, circuit design, and mechanism projects (e.g., PoD) |
| Judging | (1) User value and commercial potential, (2) Innovation, (3) Ecosystem integration (DeWEB, FabX, TapeCode, TapeKit, TapeSend; using a specific tool is not required), (4) Product readiness and UX, (5) Demo video of 3 minutes or less |
| FAQ | Not everything has to run in a circuit, and you don't need your own processor. Revenue isn't required, but you must explain users, problem, and revenue model. You must use X Layer. The UI doesn't need to be on-chain. |
| Winner benefits | Payment in milestone-based tranches. Official X Layer PR support and collaboration opportunities. |

Launch coverage ([Odaily](https://www.odaily.news/en/newsflash/525037), [KuCoin flash](https://www.kucoin.com/news/flash/x-layer-and-tapeout-launch-two-month-developer-acceleration-program)) adds livestreams, AMAs, and mentor Q&A. It also says strong projects will get follow-up product, technical, and ecosystem support.

**Implication:** Milestone-based payouts and PR support mean the organizers are picking **teams that will keep shipping**, not one-off demos. A credible 30/60/90-day plan helps.

---

## 2. TapeOut: vision, state, and pain points

### Vision
- The founder is Blonskr (@blonskr), who presents himself as a 16-year-old "8th-grade coder." The concept is "blockchain as silicon": tokens act as transistors (NAND = logic, LATCH = memory), and taped-out circuits become immutable circuit NFTs that processors execute. Whitepaper line: *"From these two things, the entire universe can be built."* ([AiCoin/TechFlow](https://www.aicoin.com/en/article/548356))
- **Behemoth** is a 4-bit CPU built from 2,300 gates and modeled on the Intel 4004, running on BNB Chain. It started Aug 15, 2026. PoD mining and $BEM launched Aug 21. ([Odaily](https://www.odaily.news/en/post/5213070), [KuCoin explainer](https://www.kucoin.com/blog/what-is-bem-token-tapeout-protocol-proof-of-design))
- **Proof of Design (PoD):** buy NAND/LATCH, design in the free browser canvas, solve one of 267 published tasks, then tape out. Taping out burns the components and mints the circuit. Rewards depend on "H-weight" (fewer gates and cleaner routing score higher). Emission is about 7,200 BEM per day, with a 21M cap and halvings. The mining contract is sealed. ([KuCoin](https://www.kucoin.com/blog/what-is-bem-token-tapeout-protocol-proof-of-design), [KuCoin/Mo Xin](https://www.kucoin.com/news/insight/BNB/6adcf25eb1e8a70007732235))
- **Roadmap mentions:** Binary Neural Networks (train off-chain, run inference on-chain, burn BEM), RISC-V and micro-Linux experiments, ITO, and "V2". ITO and V2 were still unlaunched as of late November (C). ([tapeout.link/news](https://tapeout.link/news))

### Product stack (as of Dec 2026)
- **DeWEB / `tape://` + TapeKit:** sites are stored in a SiteRegistry contract in 24 KB chunks and verified by SHA-256 against on-chain hashes. Reads require two independent nodes to agree. TapeKit is the open-source kernel, Service Worker gateway, and MV3 extension. It is **not audited** and has no publishing CLI yet. ([TapeKit](https://github.com/TapeOutProtocol/TapeKit)) Storing 1 MB costs about $0.52 on X Layer versus about $8 on BNB Chain. ([KuCoin/Mo Xin](https://www.kucoin.com/news/insight/BNB/6ad436a8c31ba80007320402))
- **TapeSend:** encrypted cross-chain messaging specified in TAP-10 v1.1. It uses a DeWebHub, wallet-derived keys, X25519 + XChaCha20-Poly1305, and the `@tapekit/send` package. It runs on BSC, Base, and X Layer. ([TAP-10 PR](https://github.com/TapeOutProtocol/TAPs/pull/2))
- **TapeRelay:** launched Nov 18 in test mode on X Layer. It stores large files off-chain (up to about 1 PiB per file), offers gas-free messages, and charges BEM for storage. All 5 nodes are team-run. FabX said it will be an early integrator. ([KuCoin/musinoot](https://www.kucoin.com/news/insight/X/6afd698a9278e40007d87d41))
- **FabX:** mining with circuit-NFT "rigs" on X Layer that earn FAB, plus an official rig market priced in OKB. The mining contract is upgradeable, so dilution is a risk. ([fabx-miner-desk](https://github.com/runesleo/fabx-miner-desk))
- **TapeCode:** TapeCode-Test1 is a 10,000-piece circuit NFT collection on X Layer (C: reported as the top X Layer NFT by volume). It is promoted as "making every idea a real product" for Web3 and Web2 creators. ([tapecode-simulator](https://github.com/4orky/tapecode-simulator), [tapeout.link/news](https://tapeout.link/news))
- **TAPs:** an EIP-style standards process. TAP-02 (netlists), 10, 11 (service manifest `/.well-known/tapeapi.json`), 12, 13, and 721 (NFT-to-circuit binding) exist, but **all are still Draft** because the contracts remain upgradeable. ([TAPs](https://github.com/TapeOutProtocol/TAPs))
- **X Layer bridge:** miners can now be sold, rented, split, or used as collateral on X Layer, and BEM can be claimed there. The core team is "moving all projects to X Layer" (C). On X Layer, every tapeout spends real OKB because **there is no testnet** (C). ([tapeout.link/news](https://tapeout.link/news))

### Metrics and BEM trend
| Date | Data point |
|---|---|
| Aug 25 | About $84, up 900%+, market cap about $2.2M ([Odaily](https://www.odaily.news/en/newsflash/512650)) |
| Sep 14 | $74.65. CZ liked/followed Blonskr on Sep 15. |
| Oct 24 | $23.66 (−68%). Supply up 157% to 416k. Market cap about $9.8M. Low about $6.4M on Oct 8. Selling pressure comes from emissions. ([Mo Xin](https://www.kucoin.com/news/insight/BNB/6adcf25eb1e8a70007732235)) |
| Oct 22 | 1,899 processor contracts frozen. Core contracts locked, and some admin rights given up (W44) (C) |
| Nov 22 | Processor creation and transistor minting now cost BEM, with 50% burned. Over 70% of X Layer BEM sits in one Uniswap pool (C). |
| Nov 29 | 458 processors on the X Layer page (+2 in 2 days) ([KuCoin community](https://www.kucoin.com/news/community/X/6b0b8810fe5fdf0007d5da98)) |
| Dec 2 | **About $8.2, −9–10% in 24h, market cap about $5.24M.** 889 TapeOut posts on X in one day. Related assets down about 39% (C) ([tapeout.link/news](https://tapeout.link/news)) |

### Pain points TapeOut has (stated or evident)
1. **Emissions exceed real demand.** About 7,200 BEM is emitted per day, and new BEM-only launches attracted only small amounts. TapeOut needs **BEM sinks and fees from real usage**, not only staking or locking.
2. **Mining and speculation dominate.** Most third-party tools are trading terminals, mining dashboards, launchpads, and OTC desks. Ordinary users have little reason to touch a circuit. AiCoin calls the project "niche, slow, far from ordinary users."
3. **Centralization and trust gaps.** TapeRelay runs only team nodes. Contracts are upgradeable, so TAPs can't reach Final. The gateway behavior contradicts TAP-10. TapeKit is unaudited.
4. **Onboarding friction.** There is no X Layer testnet, so every tapeout costs OKB. Documentation is scattered, and awesome-tapeout notes there are no official docs for FabX, TapeSend, or TapeCode.
5. **The BSC to X Layer split.** Community members are asking for mapping or airdrops for BSC early holders so the two communities don't diverge ([BruceBlue](https://x.com/BruceBlue/status/2109945970570215607)).
6. **Third-party confusion.** Projects such as TAPELIQUID publish "not an official TapeOut product" disclaimers ([KuCoin](https://www.kucoin.com/news/community/USDT/6ae3c078bbcb520007451790)).

---

## 3. X Layer: priorities and patterns

- **Stack:** X Layer launched as a CDK zkEVM, moved OKB to gas in the Aug 2025 PP upgrade, and migrated to the **OP Stack** in Dec 2025 as a standalone chain (not part of the Superchain) ([OurCryptoTalk](https://ourcryptotalk.com/news/okx-x-layer-migration-op-stack)). Chain ID 196.
- **Strategic roadmap** (Star Xu, Oct 2025): (1) stablecoins, USDG and USDT0; (2) blue-chip DeFi such as Uniswap and Chainlink, while being **selective about memecoins**; (3) a $100M Vision Fund ([CryptoMoonPress](https://cryptomoonpress.com/news/okx-unviels-x-layer-roadmap/)).
- **2026 focus: agentic commerce + payments.**
  - Agentic Wallet (Mar 2026): TEE keys and gas-free payments on X Layer ([OKX](https://www.okx.com/en-us/help/okx-wallet-officially-launches-agentic-wallet)).
  - Agent Payments Protocol (Apr 2026): the X Layer Payment SDK supports one-time, batch, and pay-as-you-go payments with zero or low gas. Quote: "the bottleneck shifted from intelligence to commerce" ([The Block](https://www.theblock.co/news/business/2026-04-29-okx-agent-payments-protocol-ai-business-cycles-quotes-disputes-transactions-399490)).
  - OKX AI marketplace (Jun 2026), described as "Upwork for agents," settles in USDT/USDG ([The Block](https://www.theblock.co/news/defi/2026-06-30-okx-ai-unveils-marketplace-for-agents-to-find-work-and-get-paid-in-stablecoins-406704)).
  - Zero-gas USDT/USDC transfers on X Layer via x402 relayer subsidy (Dec 2025) ([OneKey](https://onekey.so/blog/ecosystem/okx-wallet-now-supports-0-gas-usdt-and-usdc-transfers-on-x-layer)).
  - **Onchain OS:** Wallet, Trade (DEX aggregator), Market data, and Payments (APP), packaged as Skills and an MCP server ([docs](https://web3.okx.com/onchainos/dev-docs/home/what-is-onchainos)). The x402 seller API works on `eip155:196` with USDG ([docs](https://web3.okx.com/onchainos/dev-docs/payments/payment-use-seller-api)).
- **Past hackathons and what they rewarded:**
  - Build X S1 (Mar 2026, 200k program): focus on x402 AI payment flows, agent platforms, and Onchain OS Trade/Market trading bots. Entries needed a **mainnet tx hash, a public repo, an X account, and a demo**. Special awards went to agent payments, **real-world adoption**, and ecosystem integration ([MEXC](https://www.mexc.com/news/918573)). There were 100+ entries, and the 1st prize went to @bondoncredit, a credit layer for AI agents.
  - Build X AI (Apr 2026) had two tracks: X Layer Arena for full apps and Skill Arena for reusable Onchain OS modules. All transactions had to go through the Onchain OS API ([plugin](https://web3.okx.com/onchainos/plugins/detail/okx-buildx-hackathon-agent-track)).
  - OKX.AI Genesis (Jul 2026, $100k) asked for "agents that solve real problems and generate real usage." It produced 28 winners, but **no Revenue Rocket entry was awarded** because none met the revenue benchmark.
- **Sentiment (C):** an OKX Orbit post (Dec 2) argues X Layer should strengthen the industry rather than "build skyscrapers from flat ground." It backs TapeOut as creative technical exploration and calls for an X Layer Builders Program ([OKX Orbit](https://www.okx.com/en-us/orbit/insight/94364340908864)).

---

## 4. The competitive field (what others are submitting)

Known entries (from [awesome-tapeout](https://github.com/trytotapeout/awesome-tapeout) and GitHub) include:
- Read-only dashboards: FabX Miner Desk, TapeWatch, Likely2X, Atlas.
- Rental and marketplace tools: TapeRent.
- Circuit-gated agents: tape-gate-agent, LeoLabs Agent Firewall, and AgentProof (not yet deployed).
- Games: EmberWorld, Neon Reliquary, Ant Nest War (1,000+ concurrent users).
- Payments: TapeFlow, BEM Pay, Sworn (USDG).
- Simulators: TapeCode simulator.

**Voxro** is the strongest reference pattern. It is a paid priority inbox: senders pay in USDT0 on X Layer mainnet, a LATCH circuit sets surge pricing, a TapeSend-encrypted reply releases the escrow, the app is hosted on DeWEB, and AI agents can pay via x402 + MCP. The team has placed in three earlier X Layer hackathons ([Voxro](https://github.com/mrnetwork0001/Voxro)). That sets the bar. **Dashboards and mining calculators are crowded and add little demand.**

---

## 5. Judge-pleasing signals

These are the things that would make the X Layer and TapeOut teams say "this is exactly what we needed."

1. **It's live on X Layer mainnet with real transactions and real users.** Show tx hashes, user counts, and revenue. This matters doubly because X Layer withheld its revenue prize when nobody qualified.
2. **It charges in USDT0/USDG on X Layer**, ideally through x402 / the Onchain OS Payment SDK, with zero-gas UX. That ties directly to X Layer's payments and agent agenda.
3. **The circuit is load-bearing, not decorative.** A TapeOut circuit should compute something the business depends on: pricing curves, eligibility or risk rules, game logic, or verifiable state (LATCH). Explain why a verifiable, immutable, composable circuit beats a plain `if` statement: auditability, user trust, and reusability by other apps.
4. **It creates non-speculative demand for TapeOut.** Each use should burn or spend BEM, buy NAND/LATCH, pay TapeRelay storage, or license or rent someone's circuit (giving circuit owners real yield, not just emissions). This is the most valuable thing you can offer TapeOut right now, given the price trend.
5. **It uses several ecosystem pieces naturally.** For example: host the frontend on DeWEB (`tape://`, a "100% on-chain" badge if possible), use TapeSend for encrypted notifications or receipts, TapeRelay for files, and TapeCode NFTs as reusable modules. Breadth of integration is a judging criterion.
6. **It reaches beyond crypto-natives.** A consumer or Web2-creator flow, an AI-agent flow (MCP or Onchain OS Skill), or a game. Ideally someone with no BEM can use it and pay in stablecoins while the TapeOut parts work in the background.
7. **It gives the ecosystem a reusable building block.** Examples: an open-source SDK, a published circuit others can call, a TAP proposal draft, or docs that fill the gaps (FabX, TapeSend, TapeCode). TapeOut's community runs on TAPs, and judges value contributions that others can build on.
8. **It tells a clear business story.** Cover target user, problem, revenue model, unit economics, and a milestone plan that matches the tranche payouts.
9. **The demo video is tight.** Keep it to 3 minutes or less: the problem, a live mainnet flow, the circuit's role, and traction.
10. **It helps bridge BSC and X Layer.** Make it easy for BSC-era miners or holders to come to X Layer, which is the team's stated direction.

## 6. Risks to avoid

- **Another dashboard, mining calculator, or launchpad.** These are crowded, and they feed speculation rather than usage.
- **Token-first designs**, such as a new emissions token, "stake BEM to mine X", or meme launches. These add sell pressure, OKX is "selective about memecoins," and judges have watched BEM fall about 90% from its high.
- **Decorative TapeOut use**, where a circuit ID is tacked onto an ordinary app.
- **Testnet-only or not-yet-deployed submissions.** X Layer has no TapeOut testnet, and prior X Layer events required mainnet tx hashes. Budget a little OKB.
- **Over-claiming decentralization.** TapeRelay is team-run, contracts are upgradeable, and TapeKit is unaudited. State the trust assumptions honestly.
- **Implying official endorsement.** Third-party projects are expected to label themselves as such (see TAPELIQUID).
- **Financial or securities framing**, such as yield promises or mining ROI marketing, and anything involving restricted persons under the X Layer ToS.
- **Building on large file storage in DeWEB.** It is limited to 8.4 MB per file and 96 KB per read. Use TapeRelay for large assets.
- **Missing the deadline details.** The deadline (Dec 7, 23:59 UTC) is provisional, so check Telegram. You need a processor address and circuit ID, an access link, and the demo video.

## 7. Unknowns (could not verify)
- The offline Demo Day location and date, individual judge names, and the size of the "Stay Tuned" extra prizes are not published.
- The OOKC Labs "TapeOut Operability Research Report" and the "Ownable Computation" article are hosted on X, and X blocked fetching, so they could not be read. The TechFlow original also failed to load, so the AiCoin mirror was used.
- No independent price feed could be fetched (CoinGecko and CryptoRank failed). Price figures come from Odaily, KuCoin, and community digests.

---

## Sources
- Official hackathon page: https://web3.okx.com/xlayer/build-x-series
- Launch: https://www.odaily.news/en/newsflash/525037 · https://www.kucoin.com/news/flash/x-layer-and-tapeout-launch-two-month-developer-acceleration-program
- First Demo Live recap: https://www.kucoin.com/news/insight/X/6aef4c2dabae5e0007c55a2e
- TapeOut explainers: https://www.kucoin.com/blog/what-is-bem-token-tapeout-protocol-proof-of-design · https://www.aicoin.com/en/article/548356 · https://www.odaily.news/en/post/5213070 · https://www.odaily.news/en/newsflash/512650
- Market/analysis: https://www.kucoin.com/news/insight/BNB/6adcf25eb1e8a70007732235 · https://www.kucoin.com/news/insight/BNB/6ad436a8c31ba80007320402 · https://www.kucoin.com/news/insight/X/6afd698a9278e40007d87d41 · https://www.kucoin.com/news/community/X/6b0b8810fe5fdf0007d5da98 · https://www.kucoin.com/news/community/USDT/6ae3c078bbcb520007451790
- Ecosystem news hub: https://tapeout.link/news
- Repos: https://github.com/TapeOutProtocol/TapeKit · https://github.com/TapeOutProtocol/TAPs · https://github.com/TapeOutProtocol/TAPs/pull/2 · https://github.com/trytotapeout/awesome-tapeout · https://github.com/mrnetwork0001/Voxro · https://github.com/runesleo/fabx-miner-desk · https://github.com/4orky/tapecode-simulator · https://github.com/sandi215/agentproof
- X Layer / OKX: https://ourcryptotalk.com/news/okx-x-layer-migration-op-stack · https://cryptomoonpress.com/news/okx-unviels-x-layer-roadmap/ · https://www.okx.com/en-us/help/okx-wallet-officially-launches-agentic-wallet · https://www.theblock.co/news/business/2026-04-29-okx-agent-payments-protocol-ai-business-cycles-quotes-disputes-transactions-399490 · https://www.theblock.co/news/defi/2026-06-30-okx-ai-unveils-marketplace-for-agents-to-find-work-and-get-paid-in-stablecoins-406704 · https://onekey.so/blog/ecosystem/okx-wallet-now-supports-0-gas-usdt-and-usdc-transfers-on-x-layer · https://web3.okx.com/onchainos/dev-docs/home/what-is-onchainos · https://web3.okx.com/onchainos/dev-docs/payments/payment-use-seller-api · https://www.mexc.com/news/918573 · https://web3.okx.com/onchainos/plugins/detail/okx-buildx-hackathon-agent-track · https://www.okx.com/en-us/orbit/insight/94364340908864
- X posts (from search snippets only, since X blocks fetching): https://x.com/XLayerOfficial/status/2089261958185009293 · https://x.com/XLayerOfficial/status/2041101165241516382 · https://x.com/BruceBlue/status/2109945970570215607 · https://x.com/93bitmap/status/2107798918889398573
