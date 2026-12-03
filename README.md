# ChipShop — start here

**Your shop is a chip.** Sell digital files to people and AI agents. Paid in USD₮0 on X Layer, licensed by a TapeOut circuit.
This is the build kit for the X Layer TapeOut Accelerate hackathon (deadline 2026-12-07 23:59 UTC).

## What's in this folder
| Path | What it is |
|---|---|
| `KICKOFF_PROMPT.md` | **The prompt to paste into Claude Code**, plus the phase-to-phase follow-up prompt |
| `CLAUDE.md` | The build brief: architecture, specs, phases, gates, definition of done. Claude Code reads it automatically |
| `docs/STRATEGY.md` | Pitch, users, revenue, competition, build plan, demo video script, submission answers, milestones, risks |
| `docs/DECISIONS.md` | Decisions so far and why |
| `docs/MAINNET_PLAYBOOK.md` | Wallets, OKB and USD₮0 budget, every transaction and its cost, approval rule |
| `deployments/xlayer.json` | Single source of truth for on-chain addresses; feeds the app footer and verifier |
| `docs/JUDGES.md`, `docs/SECURITY.md`, `NOTICE.md` | Templates Claude Code completes before submission |
| `docs/design/` | `DESIGN.md` (tokens, components, screens) and the six mockup sources (`*.dc.html`) |
| `docs/research/` | Three research reports: TapeOut technical brief, competitive landscape (~160 entries), organizer priorities |
| `reference/` | Read-only snapshots of licensed TapeOut repos (specs, TapeKit, working tape-out and DeWEB scripts) |
| `.env.example`, `.gitignore` | Secrets template. Never commit `.env` |

Live versions: the design canvas is at https://claude.ai/artifact/TWouSdsgWMBZxx47ZcfD5b and the strategy doc at https://claude.ai/artifact/22LMf7UNyYDpP2KYzyNyGr.

## Quick start (WSL2)
```bash
# copy the folder into the Linux filesystem (faster than /mnt/c)
cp -r /mnt/c/Users/<you>/Downloads/chipshop ~/chipshop    # or unzip chipshop.zip into ~
cd ~/chipshop
cp .env.example .env    # then fill in the wallet keys yourself, never paste them into chat
claude                  # start Claude Code here, then paste the prompt from KICKOFF_PROMPT.md
```

## Your jobs (the human on the team)
1. Create 4 fresh wallets (deployer, relayer, delivery, agent) and fund them exactly as `docs/MAINNET_PLAYBOOK.md` §1 says: 0.15 OKB plus 15 USD₮0 in total.
2. Approve each OKB-spending transaction Claude Code proposes.
3. At each gate, paste Claude Code's report to the orchestrator chat, then paste the review back.
4. Recruit 5 real Lagos creators (Dec 4) and 5+ buyers (Dec 5–6).
5. Record the voiceover (Dec 7, script in `docs/STRATEGY.md`) and submit the form by 18:00 UTC.
