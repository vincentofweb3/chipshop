# ChipShop for judges

> Template. Claude Code fills in every [bracket] with real links and tx hashes before submission. Delete this line.

**Try it:** [web URL] · On-chain copy (DeWEB): [https://HQ-2-PROC.tapekit.org/] · Video: [YouTube, 2:50] · No wallet needed to browse, quote or verify.

| Criterion | What we built | Evidence |
|---|---|---|
| User value and commercial potential | Creators sell files and get paid in USD₮0 in seconds, with a 5% fee; buyers get provable licenses; agents can buy | [N] real purchases from [N] wallets, [N] outside sellers · revenue model in STRATEGY.md |
| Innovation | Licenses as circuits: an exhaustively proven template plus a 55-byte REF wrapper per shop; the NFT is the business; payment is released on on-chain key delivery | Template circuit #33 (256/256 rows) · shop #34 netlist, both on OrderGuard (processor #272, `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`) |
| Ecosystem integration | TapeOut circuits + REF, NFT ownership, containers, DeWEB/TapeKit, TAP-11/13/15/17 (TapeRelay deliberately not used — see docs/SECURITY.md) | Processor `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` · HQ container `0x4b7389abE3C5119614901eBF321bEB7F53C20663` (live at https://32-2-272.tapekit.org/) · tapeapi.json [link] |
| Product readiness and UX | Gasless checkout with one signature, key delivered in ~[N] s, in-browser decrypt + SHA-256 check, mobile-first | Market `0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC` (not yet verified on OKLink) · sample receipt /verify/[ID] |
| Demo video | Problem → mint → list → buy → agent buy → verify → business | [link] |

## Addresses
See `docs/ADDRESSES.md` and `deployments/xlayer.json`.

## Trust assumptions
See `docs/SECURITY.md`.
