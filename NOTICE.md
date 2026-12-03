# NOTICE

ChipShop is an independent project and is not an official TapeOut product.

## Third-party code copied into this repository

Per `CLAUDE.md` §0.6, `reference/` is read-only and is never imported or run at
runtime. When code is adapted from it into our own packages, the source, its
license and the destination are logged here.

| Source | License | Copied into | Notes |
|---|---|---|---|

## Vendored dependencies

| Dependency | License | Location | Notes |
|---|---|---|---|
| forge-std (foundry-rs/forge-std) | MIT/Apache-2.0 | `contracts/lib/forge-std` | Standard Foundry testing library, installed via `forge init` |
