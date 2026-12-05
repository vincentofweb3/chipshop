import { useEffect, useState } from "react";
import HashChip from "../components/HashChip.js";
import EvalReadout from "../components/EvalReadout.js";
import { hex2 } from "../lib/license.js";
import { oklinkAddressUrl, shortenAddress } from "../lib/deployments.js";
import { formatUsd0, STATUS_LABEL, verifyReceipt, type VerifiedReceipt } from "../lib/verify.js";

export default function Verify({ receiptId }: { receiptId: string }) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: VerifiedReceipt | null }>({
    loading: true,
    error: null,
    data: null,
  });

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, error: null, data: null });
    let id: bigint;
    try {
      id = BigInt(receiptId);
    } catch {
      setState({ loading: false, error: `"${receiptId}" isn't a valid receipt id`, data: null });
      return;
    }
    verifyReceipt(id)
      .then((data) => {
        if (!cancelled) setState({ loading: false, error: null, data });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({ loading: false, error: err instanceof Error ? err.message : String(err), data: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [receiptId]);

  return (
    <main className="container" style={{ padding: "32px 0 64px", maxWidth: 720 }}>
      <p className="mono" style={{ fontSize: 13, color: "var(--ink-3)", marginBottom: 20 }}>Verify / receipt #{receiptId}</p>

      {state.loading ? <VerifyLoading /> : null}
      {state.error ? <VerifyError receiptId={receiptId} message={state.error} /> : null}
      {state.data ? <VerifyResult data={state.data} /> : null}
    </main>
  );
}

function VerifyLoading() {
  return (
    <div style={{ border: "1px solid var(--rule)", borderRadius: "var(--radius)", padding: 32, textAlign: "center" }}>
      <p className="mono" style={{ fontSize: 14, color: "var(--ink-3)" }}>Re-checking live on X Layer…</p>
    </div>
  );
}

function VerifyError({ receiptId, message }: { receiptId: string; message: string }) {
  return (
    <div style={{ border: "1px solid var(--amber)", background: "var(--amber-tint, #FBF2DF)", borderRadius: "var(--radius)", padding: 24 }}>
      <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't verify receipt #{receiptId}</h1>
      <p style={{ margin: 0, fontSize: 15, color: "var(--ink-2)" }}>{message}</p>
      <p style={{ margin: "12px 0 0", fontSize: 14, color: "var(--ink-3)" }}>
        This could mean the receipt doesn't exist, the market contract isn't deployed in this build, or the RPC is
        unreachable right now. Nothing here is cached -- every load re-reads the chain.
      </p>
    </div>
  );
}

function VerifyResult({ data }: { data: VerifiedReceipt }) {
  const price = formatUsd0(data.paid);
  const paidDate = new Date(Number(data.paidAt) * 1000);
  const statusLabel = STATUS_LABEL[data.status] ?? "unknown";
  const statusColor = data.status === 2 ? "var(--solder)" : data.status === 3 ? "var(--amber-text, #8A6A12)" : "var(--ink-2)";

  const pins = [
    { label: "OK", lit: data.rights.allowed },
    { label: `×${[1, 2, 3, 5, 8, 12, 20, 40][data.rights.multCode]}`, lit: data.rights.allowed },
    { label: "COMMERCIAL", lit: data.rights.commercial },
    { label: "AI-TRAIN", lit: data.rights.aiTraining },
    { label: "RESALE", lit: data.rights.redistribute },
    { label: "ATTRIBUTION", lit: data.rights.attribution },
  ];

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          margin: "0 0 4px",
          fontSize: 13,
          color: data.matches ? "var(--solder)" : "var(--amber-text, #8A6A12)",
        }}
        className="mono"
      >
        <span>{data.matches ? "✓" : "⚠"}</span>
        <span>Re-checked live on X Layer, just now{data.matches ? " -- matches the receipt exactly" : " -- MISMATCH"}</span>
      </div>

      <h1 style={{ margin: "4px 0 20px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>
        {data.rights.allowed ? headline(data) : "This license was not granted"}
      </h1>

      <dl
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          border: "1px solid var(--rule)",
          marginBottom: 24,
        }}
      >
        <Fact label="Receipt">#{data.receiptId.toString()}</Fact>
        <Fact label="Product">#{data.productId.toString()}</Fact>
        <Fact label="Shop (chip)">
          <a href={`#/s/${data.shopId}`}>CHIP-{data.shopId.toString()}</a>
        </Fact>
        <Fact label="Buyer">
          <a href={oklinkAddressUrl(data.buyer)} target="_blank" rel="noreferrer" className="mono">
            {shortenAddress(data.buyer)}
          </a>
        </Fact>
        <Fact label="Paid">{price} USD₮0</Fact>
        <Fact label="When">{paidDate.toISOString().slice(0, 16).replace("T", " ")} UTC</Fact>
        <Fact label="Status">
          <span style={{ color: statusColor }}>{statusLabel}</span>
        </Fact>
        <Fact label="Base price">{formatUsd0(data.basePrice)} USD₮0</Fact>
      </dl>

      <h2 style={{ fontSize: 16, margin: "0 0 10px" }}>Rights this receipt holds, right now</h2>
      <ul style={{ fontSize: 15, lineHeight: 1.9, marginBottom: 24 }}>
        <RightLine on={data.rights.commercial} label="Commercial use" />
        <RightLine on={data.rights.aiTraining} label="AI training" />
        <RightLine on={data.rights.redistribute} label="Redistribution" />
        <RightLine on={data.rights.attribution} label="Attribution required" />
      </ul>

      <EvalReadout shopId={data.shopId.toString()} inHex={hex2(data.inputs)} outHex={hex2(data.liveOutputs)} pins={pins} />
      {!data.matches ? (
        <p style={{ color: "var(--amber-text, #8A6A12)", fontSize: 14, marginTop: 8 }}>
          The live eval output (0x{hex2(data.liveOutputs)}) differs from what the receipt recorded (0x
          {hex2(data.recordedOutputs)}). That shouldn't happen for an unmodified shop circuit -- flag this.
        </p>
      ) : null}

      <div style={{ display: "flex", gap: 12, marginTop: 28, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn"
          onClick={() => navigator.clipboard?.writeText(window.location.href)}
        >
          Copy share link
        </button>
        <a
          className="btn"
          href={oklinkAddressUrl(data.buyer)}
          target="_blank"
          rel="noreferrer"
        >
          Buyer on OKLink ↗
        </a>
      </div>
      <p style={{ marginTop: 20, fontSize: 13, color: "var(--ink-3)" }}>
        This page re-ran <code className="mono">eval()</code> on the shop's own TapeOut circuit on X Layer just now --
        it isn't trusting a cached database. Anyone can repeat this check forever, independent of ChipShop.
      </p>
    </div>
  );
}

function headline(data: VerifiedReceipt): string {
  const rights: string[] = [];
  if (data.rights.commercial) rights.push("commercial use");
  if (data.rights.aiTraining) rights.push("AI training");
  if (data.rights.redistribute) rights.push("redistribution");
  if (rights.length === 0) return "Personal use only";
  return `Licensed for ${rights.join(", ")}`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: "12px 14px", borderRight: "1px solid var(--rule)", borderBottom: "1px solid var(--rule)" }}>
      <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>{label}</dt>
      <dd className="mono" style={{ margin: "4px 0 0", fontSize: 14 }}>
        {children}
      </dd>
    </div>
  );
}

function RightLine({ on, label }: { on: boolean; label: string }) {
  return (
    <li>
      <span style={{ color: on ? "var(--solder)" : "#8A8173" }}>{on ? "●" : "○"}</span> {label}
      {!on ? <span style={{ color: "var(--ink-3)" }}> -- not included</span> : null}
    </li>
  );
}
