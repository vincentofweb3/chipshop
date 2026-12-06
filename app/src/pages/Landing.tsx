import { useEffect, useState } from "react";
import Pinout from "../components/Pinout.js";
import Reveal from "../components/Reveal.js";
import { getLatestBlockNumber } from "../lib/chain.js";
import { fetchLandingStats, formatUsd0, type LandingStats } from "../lib/landing.js";
import { useCountUp } from "../lib/motion.js";
import { DEPLOYMENTS, oklinkTxUrl } from "../lib/deployments.js";

const STEPS = [
  {
    tag: "01 · MINT",
    title: "Mint your shop chip",
    body: "Choose what buyers may do: commercial use, AI training, resale. We tape it out as your circuit. You own the NFT. We pay the setup.",
  },
  {
    tag: "02 · DROP",
    title: "Drop your file",
    body: "It is encrypted in your browser, then stored on DeWEB. Nobody sees the file until someone pays, including us.",
  },
  {
    tag: "03 · GET PAID",
    title: "Get paid on delivery",
    body: "The buyer signs once, gas-free. The key is delivered on-chain in seconds and 94% lands in your wallet in USD₮0.",
  },
];

const TRUST_ROWS = [
  { piece: "License terms and price", where: "TapeOut circuit · X Layer", trust: "Immutable, anyone can evaluate" },
  { piece: "Payment and escrow", where: "ChipShopMarket · X Layer", trust: "Auto-refund if not delivered in 2h" },
  { piece: "Encrypted files", where: "DeWEB SiteRegistry · X Layer", trust: "SHA-256 checked on every read" },
  { piece: "Key delivery", where: "ChipShop delivery service", trust: "Seller-delegated; delivery recorded on-chain" },
  { piece: "This website", where: "Vercel, mirrored to DeWEB · tape:// on X Layer", trust: "Every byte hash-verified on the DeWEB copy" },
];

function useLandingStats() {
  const [stats, setStats] = useState<LandingStats | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetchLandingStats()
      .then((s) => !cancelled && setStats(s))
      .catch(() => !cancelled && setStats(null));
    return () => {
      cancelled = true;
    };
  }, []);
  return stats;
}

function useLiveBlock() {
  const [block, setBlock] = useState<bigint | null>(null);
  useEffect(() => {
    let cancelled = false;
    getLatestBlockNumber()
      .then((n) => !cancelled && setBlock(n))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return block;
}

const STEP_CENTER_SHIFT = ["calc(100% + 20px)", "0px", "calc(-100% - 20px)"];

export default function Landing() {
  const block = useLiveBlock();
  const stats = useLandingStats();
  const [activeStep, setActiveStep] = useState<number | null>(null);

  return (
    <main>
      <section className="container" style={{ padding: "48px 0 40px", display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
        <div className="hero-in" style={{ flex: "1 1 480px", minWidth: 0 }}>
          <p className="mono" style={{ margin: "0 0 18px", fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "#7A5B3F" }}>
            Digital goods · USD₮0 · X Layer · TapeOut
          </p>
          <h1 style={{ fontSize: "var(--fs-hero)", lineHeight: 0.98, letterSpacing: "-0.03em", fontWeight: 700 }}>
            Your shop
            <br />
            is a chip.
          </h1>
          <p style={{ margin: "24px 0 0", fontSize: 19, lineHeight: 1.45, maxWidth: 560, color: "#2A2A2A" }}>
            Sell files to people and AI agents. Get paid in dollars, in seconds. Your license terms are burned
            into a TapeOut circuit, so nobody can change them after a sale. Not even you.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 32 }}>
            <a href="#/sell" className="btn btn-primary">Open your shop, free</a>
            <a href="#/explore" className="btn">Browse files</a>
          </div>
          <p style={{ margin: "18px 0 0", fontSize: 14, color: "var(--ink-3)" }}>No OKB needed to start · 5% fee · paid on delivery</p>
        </div>

        <div className="hero-in" style={{ ["--hero-delay" as string]: "120ms", flex: "1 1 380px", minWidth: 0, display: "flex", justifyContent: "center" }}>
          <figure className="chip-frame on-dark" style={{ margin: 0, width: "100%", maxWidth: 440, padding: 24, color: "var(--silkscreen)" }}>
            <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 12, letterSpacing: "0.06em", color: "var(--silkscreen-muted)" }}>
              <span>DATASHEET</span>
              <span>REV 1 · X LAYER 196</span>
            </div>
            <div style={{ margin: "14px 0 2px", fontSize: 26, fontWeight: 700 }}>Vincent Studio</div>
            <div className="mono" style={{ fontSize: 13, color: "var(--copper)" }}>CHIP-412-0007</div>
            <div style={{ marginTop: 24 }}>
              <Pinout
                inputLabels={["USE", "AGENT", "SEATS"]}
                dieLabel={
                  <>
                    LICENSE
                    <br />
                    v1
                    <br />
                    <span style={{ color: "var(--copper)" }}>REF #3</span>
                  </>
                }
                outputLabels={[
                  { label: "OK", lit: true },
                  { label: "PRICE ×3", lit: true },
                  { label: "COMMERCIAL", lit: true },
                  { label: "AI-TRAIN", lit: false },
                  { label: "RESALE", lit: false },
                ]}
              />
            </div>
            <figcaption style={{ marginTop: 20, fontSize: 14, lineHeight: 1.5, color: "var(--silkscreen-2)" }}>
              Every shop is a circuit NFT on X Layer. It holds the terms, receives the revenue, and can be sold
              as a whole business.
            </figcaption>
          </figure>
        </div>
      </section>

      <section aria-label="Live from X Layer" style={{ borderTop: "1px solid var(--rule)", borderBottom: "1px solid var(--rule)", background: "var(--paper-sunk)" }}>
        <div className="container" style={{ padding: "20px 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 16 }}>
          <CountUpStatCell target={stats ? Number(stats.shopCount) : null} pending={stats === null} label="shop chips minted" />
          <CountUpStatCell target={stats ? Number(stats.receiptCount) : null} pending={stats === null} label="licenses sold" />
          <CountUpStatCell
            target={stats ? Number(stats.volume) / 1e6 : null}
            pending={stats === null}
            label="USD₮0 paid to creators"
            decimals={2}
          />
          <StatCell value={block !== null ? `#${block}` : "…"} label="current X Layer block (live)" live={block !== null} />
        </div>
        <div className="container" style={{ padding: "0 0 16px", fontSize: 13, color: "var(--ink-3)" }}>
          Read live from{" "}
          <a href={`${DEPLOYMENTS.explorer}/address/${DEPLOYMENTS.chipshop.market.address}`} target="_blank" rel="noreferrer" className="mono">
            ChipShopMarket
          </a>{" "}
          on X Layer mainnet (chain 196) every time this page loads. Real numbers, never invented -- early, because
          we only just launched.
        </div>
      </section>

      <Reveal as="section" style={{ padding: "48px 0" }}>
        <div className="container">
        <p className="mono" style={{ margin: 0, fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "#7A5B3F" }}>
          Real receipts, right now
        </p>
        <h2 style={{ margin: "10px 0 20px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>
          Not a demo. Every one of these is a real transaction on X Layer.
        </h2>
        <div className="stagger-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
          {DEPLOYMENTS.exampleReceipts.map((r, i) => (
            <a
              key={r.receiptId}
              href={`#/verify/${r.receiptId}`}
              className="chip-frame reveal-item"
              style={{ ["--stagger-delay" as string]: `${i * 70}ms`, display: "block", padding: 16, textDecoration: "none", color: "inherit", background: "var(--paper-raised)" }}
            >
              <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>RECEIPT #{r.receiptId}</div>
              <div style={{ fontSize: 15, margin: "6px 0", color: "var(--solder)" }}>✓ {r.status}</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{formatUsd0(BigInt(r.paid))} USD₮0</div>
              {r.buyTx ? (
                <div
                  className="mono"
                  style={{ fontSize: 12, color: "var(--copper)", marginTop: 8 }}
                  onClick={(e) => e.preventDefault()}
                >
                  <a href={oklinkTxUrl(r.buyTx)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                    view tx ↗
                  </a>
                </div>
              ) : null}
            </a>
          ))}
        </div>
        </div>
      </Reveal>

      <Reveal as="section" style={{ padding: "72px 0" }}>
        <div className="container">
        <h2 style={{ fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>Three steps. No payment processor.</h2>
        <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--ink-3)" }}>
          Hover a step for a closer look, or read the <a href="#/faq">FAQ</a> for the rest.
        </p>
        <div className="steps-grid-wrap" style={{ marginTop: 24 }}>
          <div
            className={`steps-grid${activeStep !== null ? " has-active" : ""}`}
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20 }}
          >
            {STEPS.map((s, i) => {
              const roleClass = activeStep === null ? "" : activeStep === i ? " is-active" : " is-dim";
              return (
              <div
                key={s.tag}
                className={`step-card${roleClass}`}
                style={{
                  border: "1px solid var(--ink)",
                  padding: 24,
                  background: "var(--paper-raised)",
                  borderRadius: "var(--radius)",
                  ["--shift-center" as string]: STEP_CENTER_SHIFT[i],
                }}
              >
                <div className="mono" style={{ fontSize: 13, color: "var(--copper)" }}>{s.tag}</div>
                <h3 style={{ margin: "12px 0 8px", fontSize: 22 }}>{s.title}</h3>
                <p style={{ margin: 0, fontSize: 16, lineHeight: 1.55, color: "#333" }}>{s.body}</p>
              </div>
              );
            })}
          </div>
          <div
            className="steps-hit-grid"
            style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20 }}
            onMouseLeave={() => setActiveStep(null)}
          >
            {STEPS.map((s, i) => (
              <div key={`${s.tag}-hit`} className="steps-hit-cell" onMouseEnter={() => setActiveStep(i)} />
            ))}
          </div>
        </div>
        </div>
      </Reveal>

      <Reveal as="section" style={{ background: "var(--dark)", color: "var(--silkscreen)" }}>
        <div className="container" style={{ padding: "72px 0", display: "flex", flexWrap: "wrap", gap: 48 }}>
          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            <p className="mono" style={{ margin: 0, fontSize: 13, color: "var(--copper)", letterSpacing: "0.08em" }}>WHY A CHIP</p>
            <h2 style={{ margin: "12px 0 18px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>A license you can check forever.</h2>
            <ul style={{ padding: "0 0 0 20px", listStyle: "disc", fontSize: 16, lineHeight: 1.7, color: "var(--silkscreen-2)" }}>
              <li>Every possible order (all 256 cases) is proven against the published spec.</li>
              <li>Terms are burned into your chip at mint. They cannot drift.</li>
              <li>Anyone can re-run it on X Layer, even if ChipShop disappears.</li>
              <li>Transfer the chip and you have sold the shop: terms, revenue and identity move together.</li>
            </ul>
          </div>
          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            <p className="mono" style={{ margin: 0, fontSize: 13, color: "var(--copper)", letterSpacing: "0.08em" }}>FOR AI AGENTS</p>
            <h2 style={{ margin: "12px 0 18px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>Agents buy with x402.</h2>
            <pre className="mono" style={{ margin: 0, padding: 18, background: "var(--dark-2)", border: "1px solid #333", fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--silkscreen)" }}>
{`GET /x402/products/42?use=ai-training
← 402 Payment Required
   asset  USD₮0 · eip155:196
   amount 45.00
→ X-PAYMENT: <signed authorization>
← 200  receipt #318 · key sealed to agent
   rights: AI_TRAINING ●  COMMERCIAL ○`}
            </pre>
            <p style={{ margin: "14px 0 0", fontSize: 15, color: "var(--silkscreen-2)" }}>MCP tools: search_products · quote · buy</p>
          </div>
        </div>
      </Reveal>

      <Reveal as="section" style={{ padding: "72px 0" }}>
        <div className="container">
        <h2 style={{ fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>What is on-chain, and what we run</h2>
        <div style={{ marginTop: 28, overflowX: "auto", border: "1px solid var(--ink)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15, minWidth: 600 }}>
            <thead>
              <tr style={{ background: "var(--paper-sunk)", textAlign: "left" }}>
                <th style={{ padding: "12px 16px" }}>Piece</th>
                <th style={{ padding: "12px 16px" }}>Where it lives</th>
                <th style={{ padding: "12px 16px" }}>Trust</th>
              </tr>
            </thead>
            <tbody>
              {TRUST_ROWS.map((r) => (
                <tr key={r.piece} className="trust-row" style={{ borderTop: "1px solid var(--rule)" }}>
                  <td style={{ padding: "12px 16px" }}>{r.piece}</td>
                  <td className="mono" style={{ padding: "12px 16px", fontSize: 13 }}>{r.where}</td>
                  <td style={{ padding: "12px 16px" }}>{r.trust}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      </Reveal>
    </main>
  );
}

function StatCell({ value, label, live }: { value: string; label: string; live?: boolean }) {
  return (
    <div>
      <div className="mono" style={{ fontSize: 26, fontWeight: 600, color: live ? "var(--solder)" : "var(--ink)" }}>{value}</div>
      <div style={{ fontSize: 14, color: "var(--ink-3)" }}>{label}</div>
    </div>
  );
}

function CountUpStatCell({ target, pending, label, decimals = 0 }: { target: number | null; pending: boolean; label: string; decimals?: number }) {
  const animated = useCountUp(target);
  const value = target === null ? (pending ? "—" : "…") : animated.toFixed(decimals);
  return <StatCell value={value} label={label} live={target !== null} />;
}
