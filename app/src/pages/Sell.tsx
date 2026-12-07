import { useState } from "react";
import { DEPLOYMENTS } from "../lib/deployments.js";
import { buildShopNetlistPreview } from "../lib/license.js";
import { mintShop, type MintResult, type MintStep } from "../lib/sell.js";
import { useWallet } from "../lib/wallet.js";

const MINT_STAGES: { step: MintStep; label: string }[] = [
  { step: "signing-create", label: "Sign terms" },
  { step: "minting", label: "Minting" },
  { step: "signing-register", label: "Sign ownership" },
  { step: "registering", label: "Registering" },
  { step: "done", label: "Done ✓" },
];

function mintStageIndex(step: MintStep | "idle" | "error"): number {
  const i = MINT_STAGES.findIndex((s) => s.step === step);
  return i;
}

const TOGGLE_DEFS: { key: "pc" | "pa" | "pr"; label: string; sub: string }[] = [
  { key: "pc", label: "Commercial use", sub: "Clients, products, ads" },
  { key: "pa", label: "AI training", sub: "Models may learn from your file" },
  { key: "pr", label: "Redistribution", sub: "Buyers may resell or share copies" },
];

export default function Sell() {
  const wallet = useWallet();
  const [policy, setPolicy] = useState({ pc: true, pa: false, pr: false });
  const [meta, setMeta] = useState("My shop");
  const [mintState, setMintState] = useState<{ phase: MintStep | "idle" | "error"; error?: string; result?: MintResult }>({ phase: "idle" });

  const minting = mintState.phase !== "idle" && mintState.phase !== "error" && mintState.phase !== "done";

  async function handleMint() {
    if (!wallet.address) {
      await wallet.connect();
      return;
    }
    setMintState({ phase: "signing-create" });
    try {
      const result = await mintShop(wallet, policy, meta, (step) => setMintState({ phase: step }));
      setMintState({ phase: "done", result });
    } catch (err) {
      setMintState({ phase: "error", error: err instanceof Error ? err.message : String(err) });
    }
  }

  const templateId = DEPLOYMENTS.chipshop.templateT1.id;
  const processor = DEPLOYMENTS.chipshop.processor.circuits;
  const preview = buildShopNetlistPreview(processor, templateId !== null ? BigInt(templateId) : null, policy);

  const steps = ["Connect", "Terms", "Mint"];
  const stepIndex = 1; // this screen is step 2 of 3, per Sell.dc.html

  return (
    <main className="container" style={{ padding: "32px 0 64px", maxWidth: 560 }}>
      <p className="mono" style={{ margin: 0, fontSize: 12, color: "#7A5B3F", letterSpacing: "0.06em" }}>
        STEP {stepIndex + 1} OF {steps.length} · TERMS
      </p>
      <div style={{ display: "flex", gap: 6, marginTop: 10 }} aria-hidden="true">
        {steps.map((_, i) => (
          <span
            key={i}
            style={{
              flex: 1,
              height: 3,
              background: i < stepIndex ? "var(--ink)" : i === stepIndex ? "var(--copper)" : "var(--rule)",
            }}
          />
        ))}
      </div>

      <h1 style={{ margin: "20px 0 6px", fontSize: 28, lineHeight: 1.1, letterSpacing: "-0.01em" }}>What may buyers do?</h1>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: "var(--ink-2)" }}>
        These terms are burned into your shop chip. They can never change, which is why buyers trust them.
      </p>

      {!wallet.address ? (
        <div style={{ marginTop: 16, padding: 14, border: "1px dashed var(--rule)", borderRadius: "var(--radius)", fontSize: 14, color: "var(--ink-2)" }}>
          <button type="button" className="btn btn-dark" onClick={wallet.connect} disabled={wallet.connecting} style={{ marginBottom: 8 }}>
            {wallet.connecting ? "Connecting…" : "Connect wallet"}
          </button>
          <div>Connect to mint. You can still try the policy toggles below without connecting.</div>
        </div>
      ) : null}

      <div style={{ padding: "16px 0", display: "flex", flexDirection: "column", gap: 10 }}>
        {TOGGLE_DEFS.map((t) => (
          <label
            key={t.key}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: 14,
              border: `1px solid ${policy[t.key] ? "var(--ink)" : "var(--rule)"}`,
              background: "#FFFDF8",
              borderRadius: "var(--radius)",
              minHeight: 44,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={policy[t.key]}
              onChange={() => setPolicy((p) => ({ ...p, [t.key]: !p[t.key] }))}
              style={{ width: 22, height: 22, accentColor: "var(--copper)", margin: 0 }}
            />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 500, fontSize: 16 }}>{t.label}</span>
              <span style={{ display: "block", fontSize: 13, color: "var(--ink-3)" }}>{t.sub}</span>
            </span>
          </label>
        ))}
        <div style={{ padding: 14, border: "1px dashed #B8B0A0", borderRadius: "var(--radius)", fontSize: 13, color: "var(--ink-3)" }}>
          Personal use is always included. AI agents can't buy a personal license.
        </div>
      </div>

      <label style={{ display: "block", marginBottom: 16 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 500, marginBottom: 6 }}>Shop name</span>
        <input
          type="text"
          value={meta}
          onChange={(e) => setMeta(e.target.value)}
          maxLength={80}
          style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--rule)", borderRadius: "var(--radius)", fontSize: 15, background: "#FFFDF8" }}
        />
      </label>

      <div style={{ background: "var(--dark)", color: "var(--silkscreen)", padding: 16, borderRadius: "var(--radius)" }}>
        <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--silkscreen-muted)" }}>
          <span>PREVIEW · CHIP-{DEPLOYMENTS.chipshop.processor.number}-NEW</span>
          <span>{preview.totalBytes} bytes</span>
        </div>
        <div className="mono" style={{ fontSize: 12, marginTop: 10, lineHeight: 1.6, wordBreak: "break-all", color: "var(--silkscreen-2)" }}>
          {preview.groupedHex.split(" · ").map((group, i, arr) => (
            <span key={i} style={i === arr.length - 1 ? { color: "var(--copper-on-dark)" } : undefined}>
              {group}
              {i < arr.length - 1 ? " · " : ""}
            </span>
          ))}
        </div>
        <div style={{ fontSize: 12, marginTop: 8, color: "var(--silkscreen-muted)" }}>
          One REF to the Standard License v1. Your choices are the last three constants (highlighted).
          {preview.templatePending ? " Template ID is pending its mainnet tape-out, so this preview uses a placeholder." : ""}
          {preview.processorPending ? " Processor address is pending too." : ""}
        </div>
      </div>

      <div style={{ marginTop: 24, padding: "16px 0 0", borderTop: "1px solid var(--rule)" }}>
        <button type="button" className="btn btn-primary btn-block" disabled={minting} onClick={handleMint}>
          {!wallet.address
            ? "Connect wallet to mint"
            : minting
              ? `${MINT_STAGES[Math.max(mintStageIndex(mintState.phase), 0)].label}…`
              : mintState.phase === "done"
                ? "Minted ✓ · mint another"
                : "Mint my shop chip"}
        </button>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--ink-3)", textAlign: "center" }}>
          Free. ChipShop pays the tape-out fee and sends the NFT to your wallet. Two signatures, no gas.
        </p>

        {mintState.phase !== "idle" ? (
          <div style={{ marginTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
              {MINT_STAGES.map((s, i) => {
                const active = i <= mintStageIndex(mintState.phase);
                return (
                  <span
                    key={s.step}
                    className="mono"
                    style={{
                      fontSize: 11,
                      textAlign: "center",
                      flex: 1,
                      color: active ? "var(--solder)" : "var(--ink-3)",
                      borderTop: `2px solid ${active ? "var(--solder)" : "var(--rule)"}`,
                      paddingTop: 6,
                    }}
                  >
                    {s.label}
                  </span>
                );
              })}
            </div>
            {mintState.phase === "error" ? (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  border: "1px solid #B3261E",
                  background: "#FDECEA",
                  borderRadius: "var(--radius)",
                }}
              >
                <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#B3261E" }}>Minting failed -- nothing was charged to you.</p>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "#8C1D18" }}>{mintState.error}</p>
                <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8C1D18" }}>Tap "Mint my shop chip" to try again.</p>
              </div>
            ) : null}
            {mintState.phase === "done" && mintState.result ? (
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-2)" }}>
                Shop #{mintState.result.shopId} is live. <a href={`#/s/${mintState.result.shopId}`}>Open your storefront</a> ·{" "}
                <a href={`#/dashboard`}>Go to dashboard</a>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
