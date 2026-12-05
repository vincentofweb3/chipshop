import { useEffect, useState } from "react";
import EvalReadout from "../components/EvalReadout.js";
import Segmented from "../components/Segmented.js";
import HashChip from "../components/HashChip.js";
import SampleRibbon from "../components/SampleRibbon.js";
import { allowedForUse, evaluateLicense, hex2, type Seats, type UseTier, type ShopPolicy } from "../lib/license.js";
import { MOCK_PRODUCT } from "../lib/mock.js";
import { fetchProduct, fetchProductMeta, fetchQuote, formatUsd0, type RealProduct } from "../lib/product.js";
import { buyProduct, type BuyResult, type BuyStep } from "../lib/buy.js";
import { useWallet } from "../lib/wallet.js";

const STEPPER_STAGES = ["Sign", "Paid", "Key delivered", "Decrypting", "Verified ✓"];

function stepperIndex(step: BuyStep | "idle" | "error"): number {
  switch (step) {
    case "signing-key":
    case "signing-payment":
      return 0;
    case "paying":
      return 1;
    case "waiting-delivery":
      return 2;
    case "decrypting":
      return 3;
    case "done":
      return 4;
    default:
      return -1;
  }
}

const USE_OPTIONS: { key: UseTier; label: string; sub: string }[] = [
  { key: 0, label: "Personal", sub: "Just me" },
  { key: 1, label: "Commercial", sub: "Client & product work" },
  { key: 2, label: "AI training", sub: "Train or fine-tune models" },
  { key: 3, label: "Redistribution", sub: "Resell or redistribute" },
];

const SEAT_OPTIONS: { key: Seats; label: string }[] = [
  { key: 0, label: "1" },
  { key: 1, label: "≤5" },
  { key: 2, label: "≤25" },
  { key: 3, label: "∞" },
];

interface LoadState {
  loading: boolean;
  error: string | null;
  data: RealProduct | null;
  meta: { cipherRef: string; meta: string } | null;
}

export default function Product({ productId }: { productId?: string }) {
  const [state, setState] = useState<LoadState>({ loading: Boolean(productId), error: null, data: null, meta: null });
  const [use, setUse] = useState<UseTier>(1);
  const [seats, setSeats] = useState<Seats>(0);
  const [liveQuote, setLiveQuote] = useState<{ allowed: boolean; price: bigint; outputs: number } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const wallet = useWallet();
  const [buyState, setBuyState] = useState<{ phase: BuyStep | "idle" | "error"; error?: string; result?: BuyResult }>({ phase: "idle" });

  // Load the real product once, if an id was given.
  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    setState({ loading: true, error: null, data: null, meta: null });
    fetchProduct(BigInt(productId))
      .then((data) => {
        if (cancelled) return;
        setState({ loading: false, error: null, data, meta: null });
        // Progressive, slower fetch -- don't block the page on it.
        fetchProductMeta(data.productId)
          .then((meta) => !cancelled && setState((s) => ({ ...s, meta })))
          .catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ loading: false, error: err instanceof Error ? err.message : String(err), data: null, meta: null });
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const real = state.data;

  // Re-quote live from the chip whenever the license selection changes (real product only).
  useEffect(() => {
    if (!real) return;
    let cancelled = false;
    const inByte = use | (seats << 3);
    setQuoteError(null);
    fetchQuote(real.productId, inByte)
      .then((q) => !cancelled && setLiveQuote(q))
      .catch((err: unknown) => !cancelled && setQuoteError(err instanceof Error ? err.message : String(err)));
    return () => {
      cancelled = true;
    };
  }, [real, use, seats]);

  if (productId && state.loading) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <p className="mono" style={{ color: "var(--ink-3)" }}>Loading product #{productId} from X Layer…</p>
      </main>
    );
  }

  if (productId && state.error) {
    return (
      <main className="container" style={{ padding: "32px 0 64px" }}>
        <div style={{ border: "1px solid var(--amber)", borderRadius: "var(--radius)", padding: 24, maxWidth: 560 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't load product #{productId}</h1>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>{state.error}</p>
        </div>
      </main>
    );
  }

  const policy: ShopPolicy = real?.policy ?? MOCK_PRODUCT.shop.policy;
  const isReal = Boolean(real);
  const result = evaluateLicense(use, seats, false, policy);
  const inByte = use | (seats << 3);

  // Prefer the live on-chain quote for price/allowed once it lands; the client-side
  // evaluateLicense() is only the instant preview shown while that call is in flight.
  const allowed = isReal && liveQuote ? liveQuote.allowed : result.allowed;
  const outByte = isReal && liveQuote ? liveQuote.outputs : result.outByte;
  const price = isReal && liveQuote ? formatUsd0(liveQuote.price) : (MOCK_PRODUCT.basePrice * result.mult).toFixed(2);
  const basePriceLabel = isReal ? `${formatUsd0(real!.basePrice)} USD₮0` : `${MOCK_PRODUCT.basePrice.toFixed(2)} USD₮0`;

  const buying = buyState.phase !== "idle" && buyState.phase !== "error" && buyState.phase !== "done";

  async function handleBuy() {
    if (!real || !liveQuote) return;
    if (!wallet.address) {
      await wallet.connect();
      return;
    }
    setBuyState({ phase: "signing-key" });
    try {
      const result = await buyProduct(wallet, real.productId, inByte, liveQuote.price, (step) => setBuyState({ phase: step }));
      setBuyState({ phase: "done", result });
      const blob = new Blob([new Uint8Array(result.plaintext)]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBuyState({ phase: "error", error: err instanceof Error ? err.message : String(err) });
    }
  }

  const pins = [
    { label: "OK", lit: allowed },
    { label: `×${[1, 2, 3, 5, 8, 12, 20, 40][(outByte >> 1) & 7]}`, lit: allowed },
    { label: "COMMERCIAL", lit: isReal ? ((outByte >> 4) & 1) === 1 : result.rCommercial },
    { label: "AI-TRAIN", lit: isReal ? ((outByte >> 5) & 1) === 1 : result.rAITraining },
    { label: "RESALE", lit: isReal ? ((outByte >> 6) & 1) === 1 : result.rRedistribute },
  ];

  const title = state.meta?.meta || (isReal ? `Product #${real!.productId}` : MOCK_PRODUCT.title);
  const shopLabel = isReal ? `shop #${real!.shopId}` : MOCK_PRODUCT.shop.name;
  const shopHref = isReal ? `#/s/${real!.shopId}` : "#/s/7";

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <div style={{ marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        {isReal ? (
          <span className="mono" style={{ fontSize: 13, color: "var(--solder)" }}>
            ✓ live on X Layer -- product #{real!.productId.toString()}, not a mock
          </span>
        ) : (
          <SampleRibbon>-- this listing is demo content, not a real chain read</SampleRibbon>
        )}
        <span className="mono" style={{ fontSize: 13, color: "var(--ink-3)" }}>
          Explore / {shopLabel} / {isReal ? title : MOCK_PRODUCT.title}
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
            <span className="mono" style={{ fontSize: 14, color: "#6B5E48" }}>
              [{isReal ? `PRODUCT #${real!.productId}` : MOCK_PRODUCT.coverLabel}]
            </span>
          </div>

          <h1 style={{ margin: "24px 0 6px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>{title}</h1>
          <p style={{ fontSize: 16, color: "var(--ink-2)" }}>
            by <a href={shopHref}>{shopLabel}</a>
            {isReal ? null : (
              <>
                {" "}
                · <span className="mono" style={{ fontSize: 13 }}>{MOCK_PRODUCT.shop.partNumber}</span>
              </>
            )}
          </p>
          {!isReal ? (
            <p style={{ margin: "16px 0 0", fontSize: 16, lineHeight: 1.6, maxWidth: 600 }}>{MOCK_PRODUCT.description}</p>
          ) : null}

          <dl style={{ margin: "24px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", border: "1px solid var(--rule)" }}>
            <div style={{ padding: "12px 14px", borderRight: "1px solid var(--rule)" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>{isReal ? "Cipher ref" : "File"}</dt>
              <dd className="mono" style={{ margin: "4px 0 0", fontSize: 13, wordBreak: "break-all" }}>
                {isReal ? state.meta?.cipherRef ?? "loading…" : `${MOCK_PRODUCT.fileName} · ${MOCK_PRODUCT.fileSize}`}
              </dd>
            </div>
            <div style={{ padding: "12px 14px", borderRight: "1px solid var(--rule)" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>Plaintext SHA-256</dt>
              <dd style={{ margin: "4px 0 0" }}>
                <HashChip value={isReal ? real!.plainSha256 : MOCK_PRODUCT.plainSha256} label="plaintext SHA-256" />
              </dd>
            </div>
            <div style={{ padding: "12px 14px" }}>
              <dt style={{ fontSize: 13, color: "var(--ink-3)" }}>{isReal ? "Sales" : "Stored on"}</dt>
              <dd className="mono" style={{ margin: "4px 0 0", fontSize: 13 }}>
                {isReal ? real!.sales.toString() : MOCK_PRODUCT.storage}
              </dd>
            </div>
          </dl>
        </section>

        <aside aria-label="Choose a license" style={{ flex: "1 1 400px", minWidth: 0, maxWidth: 480 }}>
          <div style={{ border: "1px solid var(--ink)", background: "var(--paper-raised)", padding: 24, borderRadius: "var(--radius)" }}>
            <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Choose a license</h2>
            <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--ink-3)" }}>
              {isReal ? "Priced live by this shop's chip on X Layer, right now." : "Priced live by this shop's chip on X Layer."}
            </p>

            <Segmented
              legend="How will you use it?"
              options={USE_OPTIONS.map((o) => ({
                key: String(o.key),
                label: o.label,
                sub: o.sub,
                disabled: !allowedForUse(o.key, policy),
                disabledReason: !allowedForUse(o.key, policy) ? "Not offered by this shop" : undefined,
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

            <EvalReadout shopId={isReal ? real!.shopId.toString() : MOCK_PRODUCT.shop.shopId} inHex={hex2(inByte)} outHex={hex2(outByte)} pins={pins} />
            {quoteError ? (
              <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--amber-text, #8A6A12)" }}>
                Live quote failed ({quoteError}) -- showing the client-side preview instead.
              </p>
            ) : null}

            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", margin: "22px 0 6px" }}>
              <span style={{ fontSize: 15 }}>Price</span>
              <span className="mono" style={{ fontSize: 32, fontWeight: 600 }}>
                {allowed ? `${price} USD₮0` : "--"}
              </span>
            </div>
            <p className="mono" style={{ margin: "0 0 18px", fontSize: 13, color: "var(--ink-3)", textAlign: "right" }}>
              base {basePriceLabel}
            </p>

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!isReal || !allowed || !liveQuote || buying}
              onClick={handleBuy}
              title={!isReal ? "ChipShopMarket is not deployed yet -- buying is disabled in this preview." : undefined}
            >
              {!isReal
                ? "Not available"
                : !wallet.address
                  ? "Connect wallet to buy"
                  : buying
                    ? `${STEPPER_STAGES[Math.max(stepperIndex(buyState.phase), 0)]}…`
                    : buyState.phase === "done"
                      ? "Bought ✓ · buy again"
                      : allowed
                        ? "Buy with one signature"
                        : "Not available under this license"}
            </button>
            <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-3)", textAlign: "center" }}>
              no gas needed · refunded automatically if the key isn't delivered within 2 hours
            </p>

            {buyState.phase !== "idle" ? (
              <div style={{ marginTop: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
                  {STEPPER_STAGES.map((label, i) => {
                    const active = i <= stepperIndex(buyState.phase);
                    return (
                      <span
                        key={label}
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
                        {label}
                      </span>
                    );
                  })}
                </div>
                {buyState.phase === "error" ? (
                  <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--amber-text, #8A6A12)" }}>{buyState.error}</p>
                ) : null}
                {buyState.phase === "done" && buyState.result ? (
                  <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-2)" }}>
                    Receipt #{buyState.result.receiptId.toString()} ·{" "}
                    <a href={`#/verify/${buyState.result.receiptId}`}>share license proof</a> ·{" "}
                    <a href={`https://www.oklink.com/xlayer/tx/${buyState.result.txHash}`} target="_blank" rel="noreferrer">
                      view tx
                    </a>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div style={{ marginTop: 16, border: "1px solid var(--rule)", padding: 18, borderRadius: "var(--radius)" }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>This shop's terms, burned in at mint</h3>
            <ul style={{ fontSize: 15, lineHeight: 1.9 }}>
              <PolicyLine on={policy.pc} label="Commercial use allowed" />
              <PolicyLine on={policy.pa} label="AI training allowed" />
              <PolicyLine on={policy.pr} label="Redistribution allowed" negLabel="Redistribution not allowed" />
            </ul>
            <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-3)" }}>Template: ChipShop Standard License v1 (circuit #33)</p>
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
