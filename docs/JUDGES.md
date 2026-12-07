# ChipShop for judges

**Try it:** https://chipshop-alpha.vercel.app (live, Vercel) · server: https://chipshop-server-production.up.railway.app (live, Railway) · On-chain copy (DeWEB): the real app, published 2026-12-06 (re-published 2026-12-07 with the Dashboard/Library fix), live at https://32-2-272.tapekit.org/ (bound 12 months, until 2029-11-18) · Video: 2:06 narrated demo, `video/renders/video_2026-12-06_09-05-49.mp4` -- every number and tx hash in it is real, pulled from `deployments/xlayer.json` · No wallet needed to browse, quote or verify -- buying and selling now work end to end for real visitors too.

| Criterion | What we built | Evidence |
|---|---|---|
| User value and commercial potential | Creators sell files and get paid in USD₮0 in seconds, with a 5% fee; buyers get provable licenses; agents can buy | 6 real receipts so far, all delivered, across 2 real products (`deployments/xlayer.json` → `exampleReceipts`/`exampleProducts`) — still 1 real buyer wallet and 0 outside sellers, both still needed before submission · revenue model in STRATEGY.md |
| Innovation | Licenses as circuits: an exhaustively proven template plus a 55-byte REF wrapper per shop; the NFT is the business; payment is released on on-chain key delivery | Template circuit #33 (256/256 rows) · shops #34 and #37 (the latter minted through the real sponsored two-phase flow), both on OrderGuard (processor #272, `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`) |
| Ecosystem integration | TapeOut circuits + REF, NFT ownership, containers, DeWEB/TapeKit, TAP-11/13/15/17, a real MCP server and x402 settle path (TapeRelay deliberately not used — see docs/SECURITY.md) | Processor `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` · HQ container `0x4b7389abE3C5119614901eBF321bEB7F53C20663` (live at https://32-2-272.tapekit.org/) · tapeapi.json served live at `https://chipshop-server-production.up.railway.app/.well-known/tapeapi.json` |
| Product readiness and UX | One-signature gasless checkout (USD0 EIP-3009 `ReceiveWithAuthorization`, relayer pays gas), automatic delivery, in-browser decrypt + SHA-256 check, mobile-first | Market `0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC` — verified on Sourcify (exact match, https://repo.sourcify.dev/196/0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC); OKLink's own verify API rejected every attempt with an undocumented error · 6 real receipts across 2 real products and 2 real shops, all delivered and byte-for-byte decrypted; receipt #2 was the first real gasless EIP-3009 buy, receipt #3 a real x402/MCP agent purchase (AI-training license), receipt #5 and product #2 a final re-verification run through the actual shipped `buy.ts`/`addProduct.ts` code (not scripts), receipt #6 the first real purchase against the live public server (not localhost). Sponsored shop #37 minted + registered for real through both signature phases |
| Demo video | Problem → mint → list → buy → agent buy → verify → trust model → fees → business | 2:06, fully narrated, real tx proof and real on-screen numbers throughout -- `video/renders/video_2026-12-06_09-05-49.mp4` |

## Addresses
See `docs/ADDRESSES.md` and `deployments/xlayer.json`.

## Trust assumptions
See `docs/SECURITY.md`.
