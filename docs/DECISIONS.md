# ChipShop — decisions log

**2026-12-03**

- **Project:** ChipShop, chosen for X Layer TapeOut Accelerate. Deadline Dec 7 23:59 UTC; internal submit target 18:00 UTC.
- **Pitch:** "Your shop is a chip." Sell digital files to people and AI agents, paid in USD₮0 on X Layer. Each shop is a TapeOut circuit NFT: a 55-byte REF wrapper around License Template v1, with the shop's policy burned in as constants.
- **Why this over alternatives:**
  - About 160 competing repos. Escrow/vault (~26), agent guardrails (~24), explorers (~23) and games (~27) are saturated.
  - TapeRelay, TapeSend and TAP-11 to TAP-21 are barely used by other entries.
  - Judges want USD₮0 payments, x402 agents, circuits that do real work, and demand for TapeOut that isn't speculative.
- **Alternatives considered:** paid private circles in TapeTape (depends on TapeTape group APIs), PoD design bounties (unproven buyers), an S3 API on TapeRelay (nodes still in test mode).
- **Key addresses:**
  - USD₮0 on X Layer: `0x779Ded0c9e1022225f8E0630b35a9b54bE713736`
  - TapeOut factory: `0x1f09DAeFA827f02CBb40967cc91b259763760761`
  - See CLAUDE.md §1 for the rest.
- **Economics:** 5% fee, 1% template royalty, 94% to the seller. Payment is released on on-chain key delivery, with an auto-refund after 2 hours.
- **Open checks (Phase 0 tests):**
  - Does USD₮0 support EIP-3009 `receiveWithAuthorization`?
  - Does the contract accept a REF-only netlist?
  - Does TapeRelay upload work through the developer key?
  - Does publishing to DeWEB work?
