# Security model and trust assumptions

> Template. Claude Code completes this in Phase 3 and keeps it truthful. Delete this line.

## What is trust-minimized
- **License terms and price:** an immutable TapeOut circuit. The market rejects any shop netlist that isn't the exact 55-byte REF to template #[T1].
- **Funds:** held by `ChipShopMarket` in escrow. They are released only by `deliver`; after 2 h the buyer can call `refund`. The owner role can set the deliverer and pause new listings, nothing else.
- **Purchase binding:** the EIP-3009 nonce commits to `(market, productId, inputs, buyerKey, salt)`, so a signature can't be redirected.
- **File integrity:** SHA-256 of the ciphertext and plaintext are committed on-chain; the browser checks both.

## What you trust
| Component | Assumption | Mitigation / roadmap |
|---|---|---|
| Delivery service | Holds `DELIVERY_X25519_SK`, which can open every product's content key | Funds are paid only on on-chain delivery; auto-refund; threshold/TEE delivery in M3 |
| TapeOut factory, beacon, TapeSend hub | Upgradeable and not audited | We pin the processor code hash and the template netlist hash |
| TapeRelay | 0.1.0 test preview with team-run nodes | Ciphertext only; hash-checked; fallback to the DeWEB SiteRegistry |
| Relayer | Can delay but cannot redirect or steal a signed purchase | Buyers can always use the direct `buy` path |

## Out of scope
Not audited (hackathon build). Not affiliated with or endorsed by TapeOut, OKX or Tether.
