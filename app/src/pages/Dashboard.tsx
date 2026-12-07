import { useRef, useEffect, useState } from "react";
import { useWallet, X_LAYER_CHAIN_ID } from "../lib/wallet.js";
import { DEPLOYMENTS, oklinkAddressUrl, shortenAddress } from "../lib/deployments.js";
import { fetchDashboard, formatUsd0, type DashboardData, type DashboardProgress } from "../lib/dashboard.js";

const PHASE_LABEL: Record<Parameters<DashboardProgress>[0], string> = {
  shops: "Looking for your shops",
  products: "Looking for your products",
  sales: "Looking for your sales",
};
import { addProduct, type AddProductResult, type AddProductStep } from "../lib/addProduct.js";

const ADD_STAGES: { step: AddProductStep; label: string }[] = [
  { step: "encrypting", label: "Encrypting" },
  { step: "uploading", label: "Uploading" },
  { step: "sealing", label: "Sealing key" },
  { step: "listing", label: "Listing" },
  { step: "done", label: "Done ✓" },
];

function addStageIndex(step: AddProductStep | "idle" | "error"): number {
  return ADD_STAGES.findIndex((s) => s.step === step);
}

export default function Dashboard() {
  const wallet = useWallet();
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: DashboardData | null }>({
    loading: false,
    error: null,
    data: null,
  });
  const [progress, setProgress] = useState<{ phase: Parameters<DashboardProgress>[0]; done: number; total: number } | null>(null);

  const wrongNetwork = wallet.address && wallet.chainId !== null && wallet.chainId !== X_LAYER_CHAIN_ID;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("1.00");
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [addState, setAddState] = useState<{ phase: AddProductStep | "idle" | "error"; error?: string; result?: AddProductResult }>({
    phase: "idle",
  });
  const adding = addState.phase !== "idle" && addState.phase !== "error" && addState.phase !== "done";

  function resetDrawer() {
    setDrawerOpen(false);
    setTitle("");
    setPrice("1.00");
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setAddState({ phase: "idle" });
  }

  async function handleAddProduct(shopId: bigint) {
    if (!file || !title.trim()) return;
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setAddState({ phase: "error", error: "Price must be a positive number." });
      return;
    }
    setAddState({ phase: "encrypting" });
    try {
      const result = await addProduct(wallet, shopId, file, priceNum, title.trim(), (step) => setAddState({ phase: step }));
      setAddState({ phase: "done", result });
      if (wallet.address) {
        fetchDashboard(wallet.address as `0x${string}`).then((data) => setState({ loading: false, error: null, data }));
      }
    } catch (err) {
      setAddState({ phase: "error", error: err instanceof Error ? err.message : String(err) });
    }
  }

  useEffect(() => {
    if (!wallet.address || wrongNetwork) return;
    let cancelled = false;
    setState({ loading: true, error: null, data: null });
    setProgress(null);
    fetchDashboard(wallet.address as `0x${string}`, (phase, done, total) => !cancelled && setProgress({ phase, done, total }))
      .then((data) => !cancelled && setState({ loading: false, error: null, data }))
      .catch((err: unknown) => !cancelled && setState({ loading: false, error: err instanceof Error ? err.message : String(err), data: null }));
    return () => {
      cancelled = true;
    };
  }, [wallet.address, wrongNetwork]);

  if (!wallet.address) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <h1 style={{ fontSize: "var(--fs-section)" }}>Your dashboard</h1>
        <p style={{ color: "var(--ink-2)", margin: "8px 0 20px" }}>Connect your wallet to see the shops you own.</p>
        <button type="button" className="btn btn-primary" onClick={wallet.connect} disabled={wallet.connecting}>
          {wallet.connecting ? "Connecting…" : "Connect wallet"}
        </button>
      </main>
    );
  }

  if (wrongNetwork) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <p style={{ color: "var(--amber-text, #8A6A12)" }}>Wrong network -- switch to X Layer to see your dashboard.</p>
        <button type="button" className="btn" onClick={wallet.switchToXLayer} style={{ marginTop: 12 }}>
          Switch to X Layer
        </button>
      </main>
    );
  }

  if (state.loading) {
    const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <span className="network-dot pending" aria-hidden="true" />
          <p className="mono" style={{ color: "var(--ink-3)", margin: 0 }}>
            {progress ? `${PHASE_LABEL[progress.phase]}: ${progress.done}/${progress.total}` : "Reading X Layer directly"}
          </p>
        </div>
        {progress ? (
          <div style={{ maxWidth: 360, margin: "0 auto", height: 4, background: "var(--rule)", borderRadius: 2, overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: "var(--copper)", transition: "width 200ms ease" }} />
          </div>
        ) : null}
        <p style={{ marginTop: 16, fontSize: 14, color: "var(--ink-3)", maxWidth: 480, marginLeft: "auto", marginRight: "auto" }}>
          There's no central index of "everything this wallet owns" -- ChipShop reads straight from the chain so
          this stays true even if ChipShop disappears. First visit can take several minutes on the public RPC;
          your browser remembers where it left off, so every visit after this one is instant.
        </p>
      </main>
    );
  }

  if (state.error) {
    return (
      <main className="container" style={{ padding: "32px 0 64px" }}>
        <div style={{ border: "1px solid var(--amber)", borderRadius: "var(--radius)", padding: 24, maxWidth: 560 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't load your dashboard</h1>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>{state.error}</p>
        </div>
      </main>
    );
  }

  const data = state.data;
  if (!data || data.shops.length === 0) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <h1 style={{ fontSize: "var(--fs-section)" }}>No shops yet</h1>
        <p style={{ color: "var(--ink-2)", margin: "8px 0 20px" }}>
          {shortenAddress(wallet.address)} doesn't own a registered shop on this market yet.
        </p>
        <a className="btn btn-primary" href="#/sell">
          Mint a shop chip
        </a>
      </main>
    );
  }

  const primaryShop = data.shops[0]!;
  const partNumber = `CHIP-${DEPLOYMENTS.chipshop.processor.number}-${primaryShop.shopId}`;

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <p className="mono" style={{ fontSize: 13, color: "var(--solder)", marginBottom: 20 }}>
        ✓ live on X Layer -- {shortenAddress(wallet.address)}
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16, marginBottom: 32 }}>
        <Kpi label="Shops owned" value={data.shops.length.toString()} />
        <Kpi label="Products listed" value={data.products.length.toString()} />
        <Kpi label="Sales" value={data.sales.length.toString()} />
        <Kpi label="Volume" value={`${formatUsd0(data.volume)} USD₮0`} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
        <section style={{ flex: "2 1 420px", minWidth: 0 }}>
          <h2 style={{ fontSize: 20, margin: "0 0 14px" }}>Recent sales</h2>
          {data.sales.length === 0 ? (
            <p style={{ color: "var(--ink-2)" }}>No sales yet.</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--rule)", textAlign: "left" }}>
                  <th style={{ padding: "8px 6px" }}>Receipt</th>
                  <th style={{ padding: "8px 6px" }}>Product</th>
                  <th style={{ padding: "8px 6px" }}>Buyer</th>
                  <th style={{ padding: "8px 6px", textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.sales.map((s) => (
                  <tr key={s.receiptId.toString()} style={{ borderBottom: "1px solid var(--rule)" }}>
                    <td className="mono" style={{ padding: "8px 6px" }}>
                      <a href={`#/verify/${s.receiptId}`}>#{s.receiptId.toString()}</a>
                    </td>
                    <td className="mono" style={{ padding: "8px 6px" }}>
                      <a href={`#/p/${s.productId}`}>#{s.productId.toString()}</a>
                    </td>
                    <td className="mono" style={{ padding: "8px 6px" }}>
                      <a href={oklinkAddressUrl(s.buyer)} target="_blank" rel="noreferrer">
                        {shortenAddress(s.buyer)}
                      </a>
                    </td>
                    <td className="mono" style={{ padding: "8px 6px", textAlign: "right" }}>
                      {formatUsd0(s.price)} USD₮0
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "28px 0 14px" }}>
            <h2 style={{ fontSize: 20, margin: 0 }}>Products</h2>
            <button type="button" className="btn btn-primary" onClick={() => setDrawerOpen(true)}>
              + Add product
            </button>
          </div>
          {data.products.length === 0 ? (
            <p style={{ color: "var(--ink-2)" }}>No products listed yet.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 14 }}>
              {data.products.map((p) => (
                <a
                  key={p.productId.toString()}
                  href={`#/p/${p.productId}`}
                  className="chip-frame"
                  style={{ display: "block", padding: 14, textDecoration: "none", color: "inherit", background: "var(--paper-raised)" }}
                >
                  <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>#{p.productId.toString()}</div>
                  <div style={{ fontSize: 14, margin: "6px 0" }}>{p.meta || "(no title)"}</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 600 }}>{formatUsd0(p.basePrice)} USD₮0</div>
                </a>
              ))}
            </div>
          )}
        </section>

        <aside style={{ flex: "1 1 280px", minWidth: 0, maxWidth: 340 }}>
          <div style={{ border: "1px solid var(--ink)", background: "var(--paper-raised)", padding: 20, borderRadius: "var(--radius)" }}>
            <h3 className="mono" style={{ margin: "0 0 4px", fontSize: 18 }}>{partNumber}</h3>
            <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 0 14px" }}>Your chip. Ownership is the business.</p>
            <p style={{ fontSize: 14, margin: 0 }}>
              Transferring this circuit NFT transfers everything it earns -- payouts follow whoever holds it at delivery
              time.
            </p>
            <a href={`#/s/${primaryShop.shopId}`} className="btn btn-block" style={{ marginTop: 16 }}>
              View storefront
            </a>
          </div>

          {DEPLOYMENTS.chipshop.hq.gatewayUrl ? (
            <div style={{ marginTop: 16, border: "1px solid var(--rule)", padding: 16, borderRadius: "var(--radius)" }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>DeWEB storefront</h3>
              <a href={DEPLOYMENTS.chipshop.hq.gatewayUrl} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 13 }}>
                {DEPLOYMENTS.chipshop.hq.gatewayUrl}
              </a>
            </div>
          ) : null}
        </aside>
      </div>

      {drawerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add product"
          style={{ position: "fixed", inset: 0, background: "rgba(20,20,20,0.5)", display: "flex", justifyContent: "flex-end", zIndex: 50 }}
          onClick={(e) => e.target === e.currentTarget && !adding && resetDrawer()}
        >
          <div style={{ width: "min(420px, 100%)", height: "100%", background: "var(--paper, #fff)", padding: 24, overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>Add product</h2>
              <button type="button" className="btn" onClick={resetDrawer} disabled={adding} aria-label="Close">
                ✕
              </button>
            </div>

            <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 0 18px" }}>
              Listed to shop #{primaryShop.shopId.toString()}. This step isn't sponsored -- it's a normal transaction from
              your wallet, so it needs a little OKB for gas.
            </p>

            <label style={{ display: "block", marginBottom: 14 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 500, marginBottom: 6 }}>File</span>
              <input
                ref={fileInputRef}
                type="file"
                disabled={adding}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                style={{ width: "100%" }}
              />
              {file ? (
                <span className="mono" style={{ display: "block", fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
                  {file.name} · {(file.size / 1024).toFixed(1)} KB
                </span>
              ) : null}
            </label>

            <label style={{ display: "block", marginBottom: 14 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 500, marginBottom: 6 }}>Title</span>
              <input
                type="text"
                value={title}
                disabled={adding}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--rule)", borderRadius: "var(--radius)", fontSize: 15 }}
              />
            </label>

            <label style={{ display: "block", marginBottom: 20 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 500, marginBottom: 6 }}>Base price (USD₮0)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={price}
                disabled={adding}
                onChange={(e) => setPrice(e.target.value)}
                style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--rule)", borderRadius: "var(--radius)", fontSize: 15 }}
              />
            </label>

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!file || !title.trim() || adding || addState.phase === "done"}
              onClick={() => handleAddProduct(primaryShop.shopId)}
            >
              {adding
                ? `${ADD_STAGES[Math.max(addStageIndex(addState.phase), 0)].label}…`
                : addState.phase === "done"
                  ? "Listed ✓"
                  : "List this product"}
            </button>

            {addState.phase === "error" ? (
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--amber-text, #8A6A12)" }}>{addState.error}</p>
            ) : null}
            {addState.phase === "done" && addState.result ? (
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ink-2)" }}>
                Product #{addState.result.productId.toString()} is live.{" "}
                <a href={`#/p/${addState.result.productId}`}>View it</a>.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </main>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ border: "1px solid var(--rule)", padding: "14px 16px", borderRadius: "var(--radius)" }}>
      <div style={{ fontSize: 13, color: "var(--ink-3)" }}>{label}</div>
      <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{value}</div>
    </div>
  );
}
