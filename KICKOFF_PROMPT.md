# Prompt to paste into Claude Code

Run `claude` from inside the `chipshop` folder (in WSL), then paste everything between the lines below.

---

You are the lead engineer on **ChipShop**, our entry for the X Layer TapeOut Accelerate hackathon. The hard deadline is **2026-12-07 23:59 UTC**; our submit target is **18:00 UTC that day**. An orchestrator (Claude on claude.ai) designed the product and will review your work at each gate. I'm the human on the team and I relay between you.

Start by reading, in this order:
1. `CLAUDE.md`: the full build brief. It is the source of truth.
2. `docs/research/tapeout_tech_brief.md`: addresses, selectors, encodings and fees.
3. `docs/design/DESIGN.md` and skim `docs/design/*.dc.html`: the UI to build.
4. `docs/STRATEGY.md`: product context, the demo script and the submission answers.
5. `reference/README.md`: what each reference repo is for. **Never run code from `reference/`.**

Then do this:

**A. Set up (WSL2 Ubuntu).**
- Check for and install whatever is missing: Node 22 (via nvm), pnpm, Foundry (`foundryup`), gitleaks.
- `git init`. Create the monorepo layout from CLAUDE.md §2–§7: `circuits/`, `contracts/`, `packages/crypto/`, `server/`, `app/`, `scripts/`, `docs/`. Use pnpm workspaces.
- Copy `.env.example` to `.env`. **Never** commit `.env` or print private keys; check that `.gitignore` covers both.
- Make the first commit.

**B. Run Phase 0 (spikes S0–S4 in CLAUDE.md §9). This is today's priority.**
- Start an anvil fork of X Layer mainnet for S1 and S2.
- **Read-only checks:** S0 (all on-chain constants and the USD₮0 signature support) needs no keys. Run it first and write the results to `docs/ADDRESSES.md`.
- **Spending OKB:** S3 and S4 need mainnet transactions. Before any transaction that spends OKB, show me the exact call, the value and which wallet sends it, and **wait for my "go"**. For anything over 0.02 OKB, total the spend so far.
- Work through S1 → S2 → S3 → S4. When a spike fails, try the fallback listed in CLAUDE.md before asking me.

**C. Report Gate 0.** Post one message with:
- a table of spike, result, evidence (values read, tx hashes, test output) and the decision taken;
- the chosen payment path (EIP-3009 receive / permit / approve);
- the storage path (TapeRelay / DeWEB fallback);
- whether a REF-only shop netlist works;
- OKB spent so far, and any blockers.

Then stop and wait. I'll paste back the orchestrator's review before Phase 1.

**Working rules for the whole project:**
- Follow CLAUDE.md exactly. If you think something should change, propose it in a short note with your reason. Don't change it silently.
- Use parallel subagents or worktrees for the three workstreams once Phase 1 starts (A: circuits and contracts, B: server and crypto, C: frontend), as CLAUDE.md §9 describes.
- Write tests first for the circuits and contracts. Exhaustive tests for the circuit (256 template rows; 32 rows × 8 policies for shops) and fork tests for the market contract are required.
- Commit small and often, with clear messages. Never commit secrets, and run `gitleaks detect` before every push.
- Be honest in every report: say what is real on mainnet and what is mocked, and never claim a test passed without showing its output.
- At every gate, stop and report with evidence, then wait.

Begin with A, then B.

---

## Later: the prompt to start each new phase
After each gate review, paste:

> Gate N review from the orchestrator: <paste review>. Apply the fixes listed, then start Phase N+1 from CLAUDE.md §9. Same rules: confirm before spending OKB, stop and report with evidence at the gate.
