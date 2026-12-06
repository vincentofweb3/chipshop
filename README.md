# ChipShop

**Your shop is a chip.** Sell digital files to people *and* AI agents. Paid in USD₮0 on X Layer, priced and licensed by a TapeOut circuit. Owned as a circuit NFT.

Built for the **X Layer TapeOut Accelerate** hackathon. ChipShop is independent, not an official TapeOut product — see [Trust assumptions](#trust-assumptions).

**Live:** [chipshop-alpha.vercel.app](https://chipshop-alpha.vercel.app) (Vercel) · [32-2-272.tapekit.org](https://32-2-272.tapekit.org/) (on-chain copy, DeWEB) · Demo video: [YouTube](https://youtu.be/zfvxoHbCCrI) (2:06) or [docs/demo.mp4](docs/demo.mp4) in this repo — every number and tx hash in it is real

## What it does

- **Sellers** mint a shop chip (sponsored — no OKB needed), pick a license policy (commercial / AI-training / redistribution, burned in forever), and list a file. The browser encrypts it; the ciphertext goes to on-chain DeWEB storage.
- **Buyers** pick a license on the product page. The price is computed live by the shop's own circuit on X Layer. One signature, no gas (USD₮0 EIP-3009). The decryption key is delivered on chain within seconds; the file decrypts in the browser with a SHA-256 check.
- **AI agents** use an MCP server or raw [x402](https://github.com/coinbase/x402) — search, quote, and buy, with the "AI-training" license bit recorded on chain the same way a human buyer's is.
- **Anyone** can re-run `eval()` against the shop's circuit at `#/verify/:receiptId` and see exactly which rights a receipt holds — this works even if ChipShop itself disappears.

Why a circuit instead of a database row: the license terms are exhaustively proven (all 256 input rows, in CI and on chain), immutable once minted, and portable — any contract or page can call `eval()` forever, independent of this codebase. See `docs/ARCHITECTURE.md` for the full design and sequence diagrams.

## 中文简介

**你的店铺就是一块芯片。** 面向人类和 AI 代理出售数字文件，使用 X Layer 上的 USD₮0 结算，价格和授权条款由一个 TapeOut 电路实时计算并永久固化。店铺本身就是一枚电路 NFT —— 转让 NFT 等于转让整个生意。卖家免 Gas 铸造店铺芯片；买家一次签名、免 Gas 完成支付（USD₮0 EIP-3009），密钥在链上秒级送达，浏览器端解密并校验 SHA-256。AI 代理可通过 MCP 或 x402 协议搜索、询价、购买。任何人都可以在 `#/verify/:receiptId` 重新调用该店铺的电路，验证购买凭证对应的真实权利。

## Addresses (X Layer mainnet, chainId 196)

Live values are read from `deployments/xlayer.json`, never hardcoded. As of this commit:

| What | Value |
|---|---|
| TapeOut processor | OrderGuard #272, `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` |
| T1 "ChipShop Standard License v1" circuit | #33 (92 NAND gates, exhaustively tested) |
| HQ circuit / DeWEB container | #32, `0x4b7389abE3C5119614901eBF321bEB7F53C20663` — live at https://32-2-272.tapekit.org/ |
| ChipShopMarket | `0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC` — [verified on Sourcify](https://repo.sourcify.dev/196/0x988441AE56e5A66cFDAc660dd60d8AB6b1A78DaC) |
| Example shop | #34 |
| Example product / receipt | product #1, receipt #1 (real purchase, see `docs/ADDRESSES.md`) |

Full readouts, every spike/gate result, and every tx hash: `docs/ADDRESSES.md`.

## Running it

```bash
pnpm install
pnpm test && pnpm typecheck   # circuits, crypto, server (contracts: cd contracts && forge test)
cp .env.example .env          # fill in wallet keys yourself, never commit this file
pnpm -C server dev            # API + delivery worker, http://localhost:8787
pnpm -C app dev               # frontend, http://localhost:5173
```

MCP server: `pnpm -C server mcp:stdio`, or streamable HTTP at `<server base URL>/mcp` once the server is running.

## Repo layout

See `docs/ARCHITECTURE.md`. In short: `circuits/` (TAP-02 + license template), `contracts/` (ChipShopMarket, Foundry), `packages/crypto/` (buyer-key derivation, file encryption, ECIES sealing), `server/` (API + delivery worker + MCP), `app/` (Vite/React frontend), `scripts/` (one-off mainnet operations).

## Trust assumptions

Not audited (hackathon build). Not affiliated with or endorsed by TapeOut, OKX or Tether. Full trust model: `docs/SECURITY.md`.

## Other docs

| Path | What it is |
|---|---|
| `docs/ARCHITECTURE.md` | Components, sequence diagrams, data ownership |
| `docs/SECURITY.md` | Trust assumptions and mitigations |
| `docs/JUDGES.md` | Evidence mapped to each judging criterion |
| `docs/ADDRESSES.md` | Every spike/gate result and tx hash, in order |
| `docs/MAINNET_PLAYBOOK.md` | Wallet roles, budget, transaction/approval rules |
| `docs/STRATEGY.md`, `docs/DECISIONS.md` | Pitch, plan, and the decisions made along the way |
| `docs/design/` | Design tokens, components, mockups |
| `NOTICE.md` | Third-party code attributions |
| `reference/` | Read-only snapshots of licensed TapeOut repos (study material, not runtime code) |
