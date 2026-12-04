import { useState } from "react";
import { DEPLOYMENTS } from "../lib/deployments.js";
import { buildShopNetlistPreview } from "../lib/license.js";
import { useWallet } from "../lib/wallet.js";

const TOGGLE_DEFS: { key: "pc" | "pa" | "pr"; label: string; sub: string }[] = [
  { key: "pc", label: "Commercial use", sub: "Clients, products, ads" },
  { key: "pa", label: "AI training", sub: "Models may learn from your file" },
  { key: "pr", label: "Redistribution", sub: "Buyers may resell or share copies" },
];

export default function Sell() {
  const wallet = useWallet();
  const [policy, setPolicy] = useState({ pc: true, pa: false, pr: false });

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
          <div>Step 1 (connect) is skipped in this preview -- you can still try the policy toggles below.</div>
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
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled
          title="The sponsor endpoint (POST /api/shops/sponsor) isn't live yet -- this will mint for free once Phase 1 ships."
        >
          Mint my shop chip
        </button>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--ink-3)", textAlign: "center" }}>
          Free. ChipShop pays the tape-out fee and sends the NFT to your wallet. Coming in Phase 1.
        </p>
      </div>
    </main>
  );
}
