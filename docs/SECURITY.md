# Security model and trust assumptions

## What is trust-minimized
- **License terms and price:** an immutable TapeOut circuit. The market rejects any shop netlist that isn't the exact 55-byte REF to template #33 (on OrderGuard, `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` — our own processor is blocked on a BEM fee we don't hold; see docs/ADDRESSES.md).
- **Funds:** held by `ChipShopMarket` in escrow. They are released only by `deliver`; after 2 h the buyer can call `refund`. The owner role can set the deliverer and pause new listings, nothing else.
- **Purchase binding:** the EIP-3009 nonce commits to `(market, productId, inputs, buyerKey, salt)`, so a signature can't be redirected.
- **File integrity:** SHA-256 of the ciphertext and plaintext are committed on-chain; the browser checks both.

## What you trust
| Component | Assumption | Mitigation / roadmap |
|---|---|---|
| Delivery service | Holds `DELIVERY_X25519_SK`, which can open every product's content key | Funds are paid only on on-chain delivery; auto-refund; threshold/TEE delivery in M3 |
| TapeOut factory, beacon, TapeSend hub | Upgradeable and not audited | We pin the processor code hash and the template netlist hash |
| Storage (DeWEB `SiteRegistry`, not TapeRelay) | Encrypted files live in the HQ container's on-chain storage, read through the TapeKit gateway | Ciphertext only, hash-checked by the buyer's browser against the on-chain `cipherSha256`. We chose this over TapeRelay because bootstrapping TapeRelay (picking nodes, generating a developer key) is a human console step by the service's own design, not something we automate; see docs/ADDRESSES.md "Spike S3" |
| Relayer | Submits gasless buys, sponsored shop mints, and x402 settlements, but can't forge any of them | Every signature it submits is independently re-verified on chain (`buyWithAuthorization`'s nonce, `registerShopFor`'s EIP-712 signer) or off-chain before submission (x402's authorization vs. the live quote) — the relayer can delay or refuse to submit, never redirect funds or ownership. Buyers can always use the direct `buy` path instead |

## Out of scope
Not audited (hackathon build). Not affiliated with or endorsed by TapeOut, OKX or Tether.
