# Third-party notices

ChipShop is MIT-licensed. Code adapted from these projects keeps its original license header:

| Project | License | What we adapted (Claude Code keeps this list current) |
|---|---|---|
| TapeOutProtocol/TAPs | see repo | TAP-02 reference evaluator logic and test vectors |
| TapeOutProtocol/TapeKit | MIT | Read for reference only (kernel selectors, SPEC.md, TapeSend module) -- no code copied into this repo. `scripts/lib/dist.mjs` cites one TapeKit fact (its gateway-reserved path list) but doesn't reuse its code. |
| TapePool/TapePool-Dapp | MIT | `scripts/lib/dist.mjs` and `scripts/lib/deweb.mjs`: build-folder chunking/hashing/gas model and the DeWEB plan/verify logic, adapted from `app/scripts/lib/dist.mjs` and `app/scripts/lib/deweb.mjs` (TARGET is now read from `deployments/xlayer.json` instead of hardcoded; the rehearse/update-probe/fee-test harness was dropped) |
| davieslennox0/tapeout-forge | Apache-2.0 | Read for reference only (its cast-based DeWEB publisher) -- our `scripts/deweb-publish.mjs` is adapted from TapePool-Dapp instead, so no tapeout-forge code was copied. |
| RunlaiDeng/bbbfi-tapeguard-xlayer | MIT | Read for reference only (its fail-closed `eval()` calling pattern) -- `ChipShopMarket.sol`'s own gas-capped staticcall was written independently against CLAUDE.md §0.4's spec, not copied from this repo. |
| bunnyyxtan/zhen | MIT | Read for reference only (its TAP-02 decoder/evaluator) -- `circuits/src/netlist.ts` is ported from TapeOutProtocol/TAPs's `reference.py` instead, so no zhen code was copied. |
