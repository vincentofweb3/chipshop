import { useState } from "react";
import EvalReadout from "../components/EvalReadout.js";
import Segmented from "../components/Segmented.js";
import HashChip from "../components/HashChip.js";
import SampleRibbon from "../components/SampleRibbon.js";
import { allowedForUse, evaluateLicense, hex2, type Seats, type UseTier } from "../lib/license.js";
import { MOCK_PRODUCT } from "../lib/mock.js";

const USE_OPTIONS: { key: UseTier; label: string; sub: string }[] = [
  { key: 0, label: "Personal", sub: "Just me" },
  { key: 1, label: "Commercial", sub: "Client & product work" },
  { key: 2, label: "AI training", sub: "Train or fine-tune models" },
  { key: 3, label: "Redistribution", sub: "Not offered by this shop" },
];

const SEAT_OPTIONS: { key: Seats; label: string }[] = [
  { key: 0, label: "1" },
  { key: 1, label: "≤5" },
  { key: 2, label: "≤25" },
  { key: 3, label: "∞" },
];

export default function Product() {
  const product = MOCK_PRODUCT;
  const [use, setUse] = useState<UseTier>(1);
  const [seats, setSeats] = useState<Seats>(0);

  const result = evaluateLicense(use, seats, false, product.shop.policy);
  const price = (product.basePrice * result.mult).toFixed(2);

  const pins = [
    { label: "OK", lit: result.allowed },
    { label: `×${result.mult}`, lit: true },
    { label: "COMMERCIAL", lit: result.rCommercial },
    { label: "AI-TRAIN", lit: result.rAITraining },
    { label: "RESALE", lit: result.rRedistribute },
  ];

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <div style={{ marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <SampleRibbon>-- this listing is demo content, not a real chain read</SampleRibbon>
        <span className="mono" style={{ fontSize: 13, color: "var(--ink-3)" }}>
          Explore / {product.shop.name} / {product.title}
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 36 }}>
        <section style={{ flex: "1 1 540px", minWidth: 0 }}>
          <div
            className="chip-frame"
            style={{
              aspectRatio: "16/10",
              background: "#E6DFD0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span className="mono" style={{ fontSize: 14, color: "#6B5E48" }}>[{product.coverLabel}]</span>
          </div>

          <h1 style={{ margin: "24px 0 6px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>{product.title}</h1>
          <p style={{ fontSize: 16, color: "var(--ink-2)" }}>
            by <a href="#/s/7">{product.shop.name}</a> ·{" "}
            <span className="mono" style={{ fontSize: 13 }}>{product.shop.partNumber}</span>
          </p>
          <p style={{ margin: "16px 0 0", fontSize: 16, lineHeight: 1.6, maxWidth: 600 }}>{product.description}</p>

          <dl style={{ margin: "24px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", border: "1px solid var(--rule)" }}>
            <div style={{ padding: "12px 14px", borderRight: "1px solid var(--rule)" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>File</dt>
              <dd className="mono" style={{ margin: "4px 0 0", fontSize: 13 }}>{product.fileName} · {product.fileSize}</dd>
            </div>
            <div style={{ padding: "12px 14px", borderRight: "1px solid var(--rule)" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>Plaintext SHA-256</dt>
              <dd style={{ margin: "4px 0 0" }}><HashChip value={product.plainSha256} label="plaintext SHA-256" /></dd>
            </div>
            <div style={{ padding: "12px 14px" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>Stored on</dt>
              <dd className="mono" style={{ margin: "4px 0 0", fontSize: 13 }}>{product.storage}</dd>
            </div>
          </dl>
        </section>

        <aside aria-label="Choose a license" style={{ flex: "1 1 400px", minWidth: 0, maxWidth: 480 }}>
          <div style={{ border: "1px solid var(--ink)", background: "var(--paper-raised)", padding: 24, borderRadius: "var(--radius)" }}>
            <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Choose a license</h2>
            <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--ink-3)" }}>Priced live by this shop's chip on X Layer.</p>

            <Segmented
              legend="How will you use it?"
              options={USE_OPTIONS.map((o) => ({
                key: String(o.key),
                label: o.label,
                sub: o.sub,
                disabled: !allowedForUse(o.key, product.shop.policy),
                disabledReason: !allowedForUse(o.key, product.shop.policy) ? "Not offered by this shop" : undefined,
              }))}
              value={String(use)}
              onChange={(k) => setUse(Number(k) as UseTier)}
            />

            <Segmented
              legend="Seats"
              options={SEAT_OPTIONS.map((o) => ({ key: String(o.key), label: o.label }))}
              value={String(seats)}
              onChange={(k) => setSeats(Number(k) as Seats)}
              columns={4}
              center
            />

            <EvalReadout shopId={product.shop.shopId} inHex={hex2(result.inByte)} outHex={hex2(result.outByte)} pins={pins} />

            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", margin: "22px 0 6px" }}>
              <span style={{ fontSize: 15 }}>Price</span>
              <span className="mono" style={{ fontSize: 32, fontWeight: 600 }}>
                {result.allowed ? `${price} USD₮0` : "--"}
              </span>
            </div>
            <p className="mono" style={{ margin: "0 0 18px", fontSize: 13, color: "var(--ink-3)", textAlign: "right" }}>
              base {product.basePrice.toFixed(2)} × {result.mult}
            </p>

            <button type="button" className="btn btn-primary btn-block" disabled title="ChipShopMarket is not deployed yet (Phase 1) -- buying is disabled in this preview.">
              {result.allowed ? "Buy with one signature" : "Not available under this license"}
            </button>
            <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-3)", textAlign: "center" }}>
              Coming in Phase 1 · no gas needed · refunded automatically if the key isn't delivered within 2 hours
            </p>
          </div>

          <div style={{ marginTop: 16, border: "1px solid var(--rule)", padding: 18, borderRadius: "var(--radius)" }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>This shop's terms, burned in at mint</h3>
            <ul style={{ fontSize: 15, lineHeight: 1.9 }}>
              <PolicyLine on={product.shop.policy.pc} label="Commercial use allowed" />
              <PolicyLine on={product.shop.policy.pa} label="AI training allowed" />
              <PolicyLine on={product.shop.policy.pr} label="Redistribution allowed" negLabel="Redistribution not allowed" />
            </ul>
            <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-3)" }}>Template: ChipShop Standard License v1 (REF #3)</p>
          </div>
        </aside>
      </div>
    </main>
  );
}

function PolicyLine({ on, label, negLabel }: { on: boolean; label: string; negLabel?: string }) {
  return (
    <li>
      <span style={{ color: on ? "var(--solder)" : "#8A8173" }}>{on ? "●" : "○"}</span>{" "}
      {on ? label : negLabel ?? label}
    </li>
  );
}
