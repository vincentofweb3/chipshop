# ChipShop — Product Strategy & Submission Plan

Live doc (editable and commentable): https://claude.ai/artifact/22LMf7UNyYDpP2KYzyNyGr. This file is a snapshot from 2026-12-03.

## Pitch
**ChipShop: your shop is a chip.** Creators sell digital files (UI kits, presets, ebooks, sample packs, datasets, reports) to people and AI agents, and get paid in USD₮0 on X Layer within seconds. Every license is computed by a TapeOut circuit that nobody can change after a sale.

**Problem.** Creators in Nigeria, Southeast Asia and Latin America struggle to get paid through Stripe, PayPal and Gumroad-style platforms. Payouts take days, fees run near 10%, and chargebacks are one-sided. Buyers have the opposite problem: license terms live in a PDF the seller can quietly edit, so nobody can prove what rights they bought. AI agents now buy data and content too, but they have no way to pay or to check usage rights.

**Solution.** Every shop is a TapeOut circuit NFT on X Layer:
- **Terms:** the shop's license policy is burned into the chip at mint.
- **Price and rights:** a buyer picks a use (personal, commercial, AI-training, redistribution) and a seat count. The chip computes the price multiplier and rights live on X Layer.
- **Payment:** the buyer signs once, with no gas. USD₮0 sits in escrow until the decryption key is delivered on-chain.
- **Files:** encrypted in the seller's browser and stored on TapeRelay. The buyer's browser decrypts them and checks the SHA-256.
- **AI agents:** they buy over x402 and through MCP tools, and receive an on-chain AI-training right.
- **Ownership:** payouts go to whoever holds the shop NFT, so transferring the chip sells the whole business.

## Target users and how we reach them
| Segment | Their pain | Why ChipShop | First channel |
|---|---|---|---|
| Emerging-market digital creators | Payout friction, about 10% fees, days to settle | 5% fee, instant USD₮0, no OKB needed to start | Team's Lagos network, X and Telegram creator groups |
| Dataset and research sellers | No standard way to license content for AI training | AI-training right as a verifiable license bit; agents buy directly | Dataset communities, Hugging Face authors, X |
| AI agent builders | Agents can't pay for or check usage rights | x402 endpoint plus MCP tools, settled in USD₮0 | Onchain OS and x402 builders, the OKX agent marketplace |
| TapeOut and X Layer community | Few reasons to use circuits beyond mining | Every shop is a real circuit; listed in TapeTape Plaza and DeWEB | tapeout.link, TapeTape, X Layer Telegram |

**Hackathon traction goal:** at least 3 outside sellers, at least 10 real purchases from at least 5 wallets, and 1 agent purchase on mainnet.

## Revenue model
| Stream | Price | Notes |
|---|---|---|
| Sales fee | 5% of each delivered sale | Charged only when the key is delivered |
| License-template royalty | 1% | Paid to the template chip's holder |
| Sovereign shop upgrade | about $15 one-time | The shop's own container: `tape://` storefront, TapeRelay storage, TapeSend inbox (covers the 0.08 OKB opening fee) |
| Storage above the free quota | resold TapeRelay plans plus a margin | Plans are paid in BEM, so heavy use creates BEM demand |
| Agent API | free quotes; the same 5% on purchases | Volume tiers later |

**Why users pay and stay.** Sellers pay half the typical 10% plus $0.50 and get paid instantly; verifiable terms help conversion. Buyers pay no gas, are refunded automatically if a file isn't delivered, and keep a license proof. A shop's reputation travels with its chip.

**Cost per sale.** Relayer and delivery transactions cost fractions of a cent (gas is about 0.02 gwei). A sponsored mint costs about 0.002 OKB. At a $20 average order, the $1 fee covers the sponsorship after roughly one sale.

**Illustrative scale (an assumption, not a forecast):** 1,000 sellers × $300 a month = $300k GMV a month, which is $15k a month in revenue.

## How we use TapeOut and X Layer
| Piece | Use | Why the organizers care |
|---|---|---|
| Circuits | License template v1 (about 100 NAND, all 256 inputs proven) plus a 55-byte REF wrapper per shop. The market calls `eval` on every quote and purchase | Each new seller is a tape-out; REF royalties are a pattern only TapeOut offers |
| NFT ownership | Payee = `ownerOf(shopChip)` at delivery | The circuit NFT is a revenue-bearing business |
| Containers and DeWEB | The app is published on chain; sovereign shops get their own storefront | Real DeWEB traffic |
| TapeRelay | Encrypted files; extra storage bought in BEM | Showcases the newest piece; a BEM sink |
| TapeSend | Encrypted sale alerts to the shop inbox (TapeTape) | A daily reason to open TapeTape |
| TAP-11/13/15/17 | Manifest, signed responses, MCP tools, AI receipts | First commercial use of the container-services specs |
| USD₮0 | Gasless checkout, escrow, payouts | X Layer's stablecoin priority |
| x402 + MCP | Agent purchases with an AI-training right | X Layer's agent-commerce priority |

## Competitive position
Of about 160 TapeOut-on-X-Layer repos, none sells encrypted digital goods to people and agents. See `docs/research/competitive_landscape.md`.
| Nearest | What it does | Our difference |
|---|---|---|
| Voxro | Paid priority inbox | Digital goods; a license the buyer holds |
| Unswappable | Free tamper-proof downloads | Paid, encrypted, licensed |
| TapeShop | Mini-shops; checkout on testnet in OKB | Mainnet USD₮0, gasless, escrow, agents |
| Sotechy, StockRun | Nigerian physical commerce | Digital goods, global, agents |
| Circuit Commons | Licensing circuits | Licensing content using circuits |

The bar: a live mainnet app, a video under 3 minutes, JUDGES.md, a try-without-a-wallet mode, and a DeWEB copy.

## Build plan (UTC)
| Day | Contracts | Server | Frontend | Team | Gate |
|---|---|---|---|---|---|
| Wed Dec 3 | Netlist port, T1 on fork | USD₮0 auth test, TapeRelay test | Design done | Fund wallets, line up sellers | G0: spike results (20:00) |
| Thu Dec 4 | Processor, T1 and market on mainnet | Relayer and key delivery | Product, sell, dashboard | 5 Lagos sellers onboarded | G1: first real sale (18:00) |
| Fri Dec 5 | Fork tests, OKLink verify | x402 and MCP agent buyer | Library, verify, DeWEB publish | Seed 8–12 real products | G2: UX review (22:00) |
| Sat Dec 6 | Security pass, SECURITY.md | Error states, monitoring | Mobile polish, empty states | 10+ real buys, 5+ wallets | G3: final review |
| Sun Dec 7 | Code freeze 10:00 | Agent demo rehearsal | Final DeWEB publish | Video by 15:00, submit 18:00 | Submitted |

If Gate 1 slips past Dec 5 at 06:00 UTC, cut TapeSend alerts and sovereign shops.

## Demo video script (2:50)
Show the real mainnet flow only, with an OKLink tab for every tx.
| Time | On screen | Voiceover |
|---|---|---|
| 0:00–0:15 | Adaeze, a Lagos designer, and her payout email | "Adaeze sells UI kits to the world. Getting paid takes a week and costs her 10%. And her buyers can't prove what license they bought." |
| 0:15–0:25 | Landing | "ChipShop turns every shop into a TapeOut chip on X Layer." |
| 0:25–0:55 | Sell wizard, mint, OKLink tape-out tx | "She picks her terms. They're burned into her chip: one reference to our proven license template. We pay the setup." |
| 0:55–1:15 | Drop file, encrypt, TapeRelay upload, set price | "The file is encrypted in her browser and stored on TapeRelay. Nobody sees it until someone pays." |
| 1:15–1:50 | Phone: change the license, eval bits change, sign, Paid → Delivered (~6 s) → Verified ✓ | "A buyer picks a license. The price and rights come from the chip, live on X Layer. One signature, no gas. The key is delivered on-chain in seconds, and the file checks out byte for byte." |
| 1:50–2:15 | Terminal agent: MCP buy → 402 → file | "AI agents buy too, over x402, with an AI-training right recorded on chain." |
| 2:15–2:30 | Verify page, dashboard 94% payout | "Anyone can re-check that license forever. Adaeze got paid the moment it was delivered." |
| 2:30–2:50 | Business slide | "5% fee, instant dollars, licenses you can prove. Built on TapeOut circuits, DeWEB, TapeRelay and TapeSend, on X Layer." |

## Submission form answers (draft; fill in the brackets from docs/ADDRESSES.md)
| Field | Answer |
|---|---|
| Project name | ChipShop |
| One-liner | Your shop is a chip: sell files to people and AI agents, paid in USD₮0 on X Layer, licensed by a TapeOut circuit. |
| Product | A storefront for digital files. Each shop is a TapeOut circuit NFT whose netlist encodes its license policy. The chip prices every order and decides the buyer's rights. Buyers pay gas-free in USD₮0 into escrow; the decryption key is delivered on-chain; files live encrypted on TapeRelay. |
| Users and reach | Emerging-market creators (Lagos first), dataset sellers, AI-agent builders. Reach: X and Telegram creator communities, TapeTape Plaza, Onchain OS / x402 builders. |
| Revenue | 5% per delivered sale, 1% template royalty, a $15 sovereign upgrade, storage resale |
| Why pay and stay | Half the fees, instant dollars, gas-free checkout, refund protection, provable licenses; reputation travels with the chip |
| TapeOut features | Circuits (template plus REF per shop), NFT ownership, containers, DeWEB/TapeKit, TapeRelay, TapeSend, TAP-11/13/15/17 |
| Processor / circuit ID | Processor [ADDR]; template #[T1]; HQ #[HQ]; shops #[…] |
| Access link | [web URL] and https://[HQ]-2-[PROC].tapekit.org/ |
| Market contract | [ADDR] (verified on OKLink) |
| Video / repo | [YouTube] / [GitHub] |
| New work | All of it; started Dec 3, 2026 |

## Post-hackathon milestones (match the tranche payouts)
| Milestone | By | Deliverables | Metric |
|---|---|---|---|
| M1 Launch | +30 days | Contract review, sovereign shops, TapeSend alerts, EN/ZH UI | 100 sellers, $5k GMV |
| M2 Agents | +60 days | `chipshop-mcp` package, Onchain OS skill, datasets category | 25 agent buyers, $25k GMV |
| M3 Open templates | +90 days | Community REF templates with royalties, threshold/TEE key delivery, a TAP proposal for content licenses | 3 third-party templates, 1,000 sellers |

## Risks and trust assumptions
| Risk | Fallback | Decided by |
|---|---|---|
| TapeRelay is a test preview with team-run nodes | Store encrypted files on chain in the DeWEB SiteRegistry (≤ 8.4 MB) | Spike S3 |
| USD₮0 may lack EIP-3009 receive | Permit via the relayer, then approve + buy | Spike S0 |
| A REF-only netlist may be rejected | Add 16 NAND output buffers | Spike S2 |
| A single delivery service holds keys | Disclosed; escrow until on-chain delivery; auto-refund after 2 h; threshold keys in M3 | SECURITY.md |
| The TapeOut factory and hub are upgradeable and unaudited | Disclosed; pin the code hash and netlist | SECURITY.md |
| Too few users | Recruit 5 Lagos creators Dec 4; $0.50–$5 seed products | Gate 2 |
| Time | Cut order: TapeSend alerts → sovereign shops → MCP package. Never cut x402, delivery or the verifier | Orchestrator |

ChipShop is an independent project, not an official TapeOut product, and makes no yield or token claims.
