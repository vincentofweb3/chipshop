import { useEffect, useState } from "react";
import { buyerKeySignMessage, deriveBuyerKey } from "@chipshop/crypto";
import { useWallet, X_LAYER_CHAIN_ID } from "../lib/wallet.js";
import { decryptReceipt, fetchMyReceipts, formatUsd0, STATUS_LABEL, type LibraryReceipt } from "../lib/library.js";

type DownloadState = "idle" | "working" | "done" | "error";

export default function Library() {
  const wallet = useWallet();
  const [state, setState] = useState<{ loading: boolean; error: string | null; receipts: LibraryReceipt[] | null }>({
    loading: false,
    error: null,
    receipts: null,
  });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloads, setDownloads] = useState<Record<string, { state: DownloadState; error?: string }>>({});

  const wrongNetwork = wallet.address && wallet.chainId !== null && wallet.chainId !== X_LAYER_CHAIN_ID;

  useEffect(() => {
    if (!wallet.address || wrongNetwork) return;
    let cancelled = false;
    setState({ loading: true, error: null, receipts: null });
    setProgress(null);
    fetchMyReceipts(wallet.address as `0x${string}`, (done, total) => !cancelled && setProgress({ done, total }))
      .then((receipts) => !cancelled && setState({ loading: false, error: null, receipts }))
      .catch((err: unknown) => !cancelled && setState({ loading: false, error: err instanceof Error ? err.message : String(err), receipts: null }));
    return () => {
      cancelled = true;
    };
  }, [wallet.address, wrongNetwork]);

  async function handleDownload(r: LibraryReceipt) {
    const key = r.receiptId.toString();
    setDownloads((d) => ({ ...d, [key]: { state: "working" } }));
    try {
      const message = buyerKeySignMessage(wallet.address!, X_LAYER_CHAIN_ID);
      const signature = await wallet.signMessage(message);
      const { sk } = deriveBuyerKey(signature);
      const { plaintext, filename } = await decryptReceipt(r.receiptId, sk);
      const ext = filename.includes(".") ? filename.slice(filename.lastIndexOf(".")) : "";
      const niceName = `${r.title.replace(/[^a-z0-9 _-]+/gi, "").trim() || `product-${r.productId}`}${ext}`;

      const blob = new Blob([new Uint8Array(plaintext)]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = niceName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setDownloads((d) => ({ ...d, [key]: { state: "done" } }));
    } catch (err) {
      setDownloads((d) => ({ ...d, [key]: { state: "error", error: err instanceof Error ? err.message : String(err) } }));
    }
  }

  if (!wallet.address) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <h1 style={{ fontSize: "var(--fs-section)" }}>Your library</h1>
        <p style={{ color: "var(--ink-2)", margin: "8px 0 20px" }}>Connect your wallet to see what you've bought.</p>
        <button type="button" className="btn btn-primary" onClick={wallet.connect} disabled={wallet.connecting}>
          {wallet.connecting ? "Connecting…" : "Connect wallet"}
        </button>
      </main>
    );
  }

  if (wrongNetwork) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <p style={{ color: "var(--amber-text, #8A6A12)" }}>Wrong network -- switch to X Layer to see your library.</p>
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
            {progress ? `Looking for your purchases: ${progress.done}/${progress.total}` : "Reading X Layer directly"}
          </p>
        </div>
        {progress ? (
          <div style={{ maxWidth: 360, margin: "0 auto", height: 4, background: "var(--rule)", borderRadius: 2, overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: "var(--copper)", transition: "width 200ms ease" }} />
          </div>
        ) : null}
        <p style={{ marginTop: 16, fontSize: 14, color: "var(--ink-3)", maxWidth: 480, marginLeft: "auto", marginRight: "auto" }}>
          There's no central index of your purchases -- ChipShop reads straight from the chain, so this stays
          true even if ChipShop disappears. First visit can take a while on the public RPC; your browser
          remembers where it left off, so every visit after this one is instant.
        </p>
      </main>
    );
  }

  if (state.error) {
    return (
      <main className="container" style={{ padding: "32px 0 64px" }}>
        <div style={{ border: "1px solid var(--amber)", borderRadius: "var(--radius)", padding: 24, maxWidth: 560 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't load your library</h1>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>{state.error}</p>
        </div>
      </main>
    );
  }

  const receipts = state.receipts ?? [];

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <h1 style={{ fontSize: "var(--fs-section)", margin: "0 0 20px" }}>Your library</h1>

      {receipts.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>
          No purchases yet. <a href="#/explore">Explore products</a>.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {receipts.map((r) => {
            const dl = downloads[r.receiptId.toString()];
            const delivered = r.status === 2;
            return (
              <div
                key={r.receiptId.toString()}
                style={{ border: "1px solid var(--rule)", borderRadius: "var(--radius)", padding: 18, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}
              >
                <div style={{ flex: "1 1 240px" }}>
                  <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)" }}>
                    Receipt #{r.receiptId.toString()} · <a href={`#/p/${r.productId}`}>product #{r.productId.toString()}</a>
                  </div>
                  <div style={{ fontSize: 15, margin: "4px 0" }}>{r.title}</div>
                  <div className="mono" style={{ fontSize: 13, color: "var(--ink-3)" }}>
                    {formatUsd0(r.price)} USD₮0 · {STATUS_LABEL[r.status] ?? "unknown"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <a className="btn" href={`#/verify/${r.receiptId}`}>
                    Share license proof
                  </a>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!delivered || dl?.state === "working"}
                    onClick={() => handleDownload(r)}
                    title={!delivered ? "Not delivered yet" : undefined}
                  >
                    {dl?.state === "working" ? "Decrypting…" : dl?.state === "done" ? "Downloaded ✓" : "Download"}
                  </button>
                </div>
                {dl?.state === "error" ? (
                  <p style={{ width: "100%", margin: 0, fontSize: 13, color: "var(--amber-text, #8A6A12)" }}>{dl.error}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
