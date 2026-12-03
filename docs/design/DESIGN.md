# ChipShop design spec ("Datasheet")

Live canvas with six interactive screens: https://claude.ai/artifact/TWouSdsgWMBZxx47ZcfD5b
The `*.dc.html` files in this folder are the canvas source. They use a Design-Component runtime (`support.js`, `<x-dc>`, `{{holes}}`, `<sc-for>`, `<sc-if>`), so they won't render on their own. Read them as **layout, copy and style references**, and rebuild the screens in React.

## Concept
Every shop gets a chip datasheet: part numbers in monospace, pinout diagrams for the license, LEDs for rights. The style is warm paper with ink and copper accents. It should look precise and engineered, and still friendly.

## Tokens
| Token | Value | Use |
|---|---|---|
| paper | `#F3F0E8` | page background |
| paper-raised | `#F8F6F0` | cards |
| paper-sunk | `#ECE7DC` | strips, table headers |
| ink | `#141414` | text, borders, primary dark |
| ink-2 | `#3A3A3A` / `#5A5A5A` | secondary text (AA on paper) |
| rule | `#D8D2C4` | hairlines |
| copper | `#C46A26` | primary CTA background (text is ink on copper), accents, lit pins |
| copper-soft | `#F3C79A` | lit pin text on dark |
| solder-green | `#1E6B47` | verified / success; tint `#E3EFE7` |
| amber | `#D9A21B` / text `#8A6A12` | pending / delivering |
| dark | `#111111` with silkscreen text `#EDE7DA`, muted `#A89E8A` | datasheet panels |

- **Type:** Space Grotesk (UI, 400/500/700) and JetBrains Mono (part numbers, hashes, bits, prices; 400/600). **Bundle both as local woff2 subsets.** DeWEB forbids off-chain URLs.
- **Scale:** 88 hero, 44 section heads, 22–28 card heads, 17 body-large, 15–16 body, 12–13 labels.
- **Shape:** radius 2 px (chips are sharp); 1 px hairlines; an 8 px grid; no gradients, glass or shadows.
- **Signature elements:**
  1. **Chip card:** a square with a notched top-left corner (a small square in the paper colour, with borders).
  2. **Pinout:** input labels on the left (`USE ━`, `AGENT ━`, `SEATS ━`), the chip in the middle, outputs on the right (`━ OK ●`, `━ PRICE ×3`, `━ COMMERCIAL ●`…). Lit pins are copper; unlit are grey.
  3. **Eval readout:** a dark strip showing `eval(<shopId>, 0x<in>) → 0x<out>` and pin chips.
  4. **Hash chips:** a monospace shortened hash with a copy button.
- **Accessibility:** touch targets of at least 44 px, visible focus rings, real buttons and labels, and `aria-pressed` on segmented buttons. Respect `prefers-reduced-motion`. Mobile-first.

## Screens (see the matching `.dc.html`)
| File | Screen | Must have |
|---|---|---|
| `Main.dc.html` | Landing `#/` | Hero "Your shop is a chip.", a chip datasheet figure, a live stats strip (read from chain; never fake numbers), 3 steps, Why a chip / For AI agents (dark), an on-chain vs operated trust table, and a footer saying "independent, not official TapeOut" |
| `Product.dc.html` | Product `#/p/:id` | A cover in a chip frame, specs (file, SHA-256, storage), a license configurator (Use × Seats; disabled options show why), a live eval readout, the price with its multiplier, a buy CTA, and the shop's burned-in terms |
| `Checkout.dc.html` | Checkout stepper (mobile) | Sign → Paid (tx) → Key delivered (tx, seconds) → Decrypting → Verified ✓ → Save. The escrow and refund note is always visible |
| `Sell.dc.html` | Sell wizard step 2 (mobile) | 3 policy toggles, the "personal always included / agents can't buy personal" note, a live 55-byte netlist preview with the policy constants highlighted, and Mint (sponsored) |
| `Verify.dc.html` | Public verifier `#/verify/:receiptId` | A plain-English headline of the right, "Re-checked live on X Layer", receipt facts, a rights grid, and share / OKLink actions |
| `Dashboard.dc.html` | Seller dashboard | KPI tiles, recent sales (license, buyer or agent, amount, delivery status), product cards plus a drop zone, the "Your chip" card (ownership = the business), TapeSend alerts, and the DeWEB storefront |

### Site footer (on every page; designed in `Main.dc.html`)
- **Layout:** a dark band (`#111`) with four columns that stack on mobile:
  1. **Brand:** logo, a one-line pitch, and a live network pill (`● X Layer mainnet · chain 196 · block N`, read from RPC every 15 s; the dot turns amber or red if the RPC fails).
  2. **Product:** Explore, Open a shop, Library, Verify a license, Fees: 5%.
  3. **Developers:** AI agents (x402), MCP server, tapeapi.json, GitHub, Security model.
  4. **On-chain · verify everything:** Market contract, Processor `CHIP #N`, License template `circuit #T1 · 256/256 proven`, This site on DeWEB `<HQ>.2.<PROC>.tape`, and USD₮0. Every value is a shortened monospace address that links to OKLink (or the tapekit.org gateway).
- **Data source:** every on-chain value comes from `deployments/xlayer.json` at build time; **no hard-coded addresses in components**. A value that is still `null` (before Phase 1) shows "pending deploy" in muted text, never a fake address.
- **Bottom bar:** "© 2026 ChipShop. An independent project built on TapeOut and X Layer, not affiliated with or endorsed by TapeOut, OKX or Tether." plus Terms · Privacy · Status links. Terms and Privacy are short honest pages; Status shows delivery-service health from `/api/health`.

Screens still to design in code with the same system: Explore grid, Storefront `#/s/:shopId` (a datasheet header plus product grid), Library, the add-product drawer (drop → encrypt progress → upload → price → list), the Agents page, and empty, error and loading states.

## Copy rules
Short and concrete. Say "Get paid in dollars, in seconds." and avoid "revolutionary decentralized". Prices are always shown as `27.00 USD₮0`. Every on-chain action shows a tx link. No yield or token language.
