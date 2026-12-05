import { useEffect, useState } from "react";
import { fetchAllProducts, fetchMetaFor, formatUsd0, type ExploreProduct } from "../lib/explore.js";

export default function Explore() {
  const [state, setState] = useState<{ loading: boolean; error: string | null; products: ExploreProduct[] | null }>({
    loading: true,
    error: null,
    products: null,
  });
  const [titles, setTitles] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    let cancelled = false;
    fetchAllProducts()
      .then((products) => {
        if (cancelled) return;
        setState({ loading: false, error: null, products });
        fetchMetaFor(products).then((m) => !cancelled && setTitles(m));
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ loading: false, error: err instanceof Error ? err.message : String(err), products: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.loading) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <p className="mono" style={{ color: "var(--ink-3)" }}>Loading products from X Layer…</p>
      </main>
    );
  }

  if (state.error) {
    return (
      <main className="container" style={{ padding: "32px 0 64px" }}>
        <div style={{ border: "1px solid var(--amber)", borderRadius: "var(--radius)", padding: 24, maxWidth: 560 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't load the product list</h1>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>{state.error}</p>
        </div>
      </main>
    );
  }

  const products = state.products ?? [];

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <h1 style={{ fontSize: "var(--fs-section)", margin: "0 0 6px" }}>Explore</h1>
      <p style={{ color: "var(--ink-2)", margin: "0 0 24px" }}>
        {products.length} active product{products.length === 1 ? "" : "s"}, read live from ChipShopMarket on X Layer.
      </p>

      {products.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>
          No products listed yet. <a href="#/sell">Open a shop</a> and be the first.
        </p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16 }}>
          {products.map((p) => (
            <a
              key={p.productId.toString()}
              href={`#/p/${p.productId}`}
              className="chip-frame"
              style={{ display: "block", padding: 16, textDecoration: "none", color: "inherit", background: "var(--paper-raised)" }}
            >
              <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)", marginBottom: 8 }}>
                PRODUCT #{p.productId.toString()} · <a href={`#/s/${p.shopId}`} onClick={(e) => e.stopPropagation()}>shop #{p.shopId.toString()}</a>
              </div>
              <div style={{ fontSize: 15, marginBottom: 10, minHeight: 20 }}>
                {titles.get(p.productId.toString()) || "…"}
              </div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{formatUsd0(p.basePrice)} USD₮0</div>
              {p.sales > 0 ? (
                <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>{p.sales} sold</div>
              ) : null}
            </a>
          ))}
        </div>
      )}
    </main>
  );
}
