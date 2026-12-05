import { useEffect, useState } from "react";
import Pinout from "../components/Pinout.js";
import HashChip from "../components/HashChip.js";
import { DEPLOYMENTS, oklinkAddressUrl, shortenAddress } from "../lib/deployments.js";
import { fetchShop, fetchShopProducts, formatUsd0, type RealShop, type ShopProductSummary } from "../lib/storefront.js";

export default function Storefront({ shopId }: { shopId: string }) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; shop: RealShop | null }>({
    loading: true,
    error: null,
    shop: null,
  });
  const [products, setProducts] = useState<ShopProductSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, error: null, shop: null });
    setProducts(null);
    let id: bigint;
    try {
      id = BigInt(shopId);
    } catch {
      setState({ loading: false, error: `"${shopId}" isn't a valid shop id`, shop: null });
      return;
    }
    fetchShop(id)
      .then((shop) => {
        if (cancelled) return;
        setState({ loading: false, error: null, shop });
        fetchShopProducts(id)
          .then((p) => !cancelled && setProducts(p))
          .catch(() => !cancelled && setProducts([]));
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ loading: false, error: err instanceof Error ? err.message : String(err), shop: null });
      });
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  if (state.loading) {
    return (
      <main className="container" style={{ padding: "32px 0 64px", textAlign: "center" }}>
        <p className="mono" style={{ color: "var(--ink-3)" }}>Loading shop #{shopId} from X Layer…</p>
      </main>
    );
  }

  if (state.error || !state.shop) {
    return (
      <main className="container" style={{ padding: "32px 0 64px" }}>
        <div style={{ border: "1px solid var(--amber)", borderRadius: "var(--radius)", padding: 24, maxWidth: 560 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: 22 }}>Couldn't load shop #{shopId}</h1>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>{state.error}</p>
        </div>
      </main>
    );
  }

  const { shop } = state;
  const partNumber = `CHIP-${DEPLOYMENTS.chipshop.processor.number}-${shop.shopId}`;

  return (
    <main className="container" style={{ padding: "32px 0 64px" }}>
      <p className="mono" style={{ fontSize: 13, color: "var(--solder)", marginBottom: 20 }}>
        ✓ live on X Layer -- shop #{shop.shopId.toString()}
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 32, marginBottom: 40 }}>
        <div style={{ flex: "0 0 auto" }}>
          <Pinout
            inputLabels={["PC", "PA", "PR"]}
            outputLabels={[
              { label: "COMMERCIAL", lit: shop.policy.pc },
              { label: "AI-TRAIN", lit: shop.policy.pa },
              { label: "RESALE", lit: shop.policy.pr },
            ]}
            dieLabel={partNumber}
          />
        </div>
        <div style={{ flex: "1 1 320px" }}>
          <h1 className="mono" style={{ fontSize: 28, margin: "0 0 4px" }}>{partNumber}</h1>
          <p style={{ color: "var(--ink-2)", margin: "0 0 16px" }}>
            Licenses computed live by this shop's own TapeOut circuit on X Layer.
          </p>
          <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", rowGap: 8, columnGap: 16, fontSize: 14 }}>
            <dt style={{ color: "var(--ink-3)" }}>Owner</dt>
            <dd className="mono">
              {shop.owner ? (
                <a href={oklinkAddressUrl(shop.owner)} target="_blank" rel="noreferrer">
                  {shortenAddress(shop.owner)}
                </a>
              ) : (
                "unknown"
              )}
            </dd>
            <dt style={{ color: "var(--ink-3)" }}>Processor</dt>
            <dd className="mono">
              {DEPLOYMENTS.chipshop.processor.name} (#{DEPLOYMENTS.chipshop.processor.number})
            </dd>
            <dt style={{ color: "var(--ink-3)" }}>License template</dt>
            <dd className="mono">circuit #{DEPLOYMENTS.chipshop.templateT1.id ?? "pending"}</dd>
          </dl>
        </div>
      </div>

      <h2 style={{ fontSize: 20, margin: "0 0 14px" }}>Products</h2>
      {products === null ? (
        <p className="mono" style={{ color: "var(--ink-3)" }}>Loading product list (this can take a little while)…</p>
      ) : products.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>This shop has no products listed yet.</p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16 }}>
          {products.map((p) => (
            <a
              key={p.productId.toString()}
              href={`#/p/${p.productId}`}
              className="chip-frame"
              style={{
                display: "block",
                padding: 16,
                textDecoration: "none",
                color: "inherit",
                background: "var(--paper-raised)",
              }}
            >
              <div className="mono" style={{ fontSize: 12, color: "var(--ink-3)", marginBottom: 8 }}>
                PRODUCT #{p.productId.toString()}
              </div>
              <div style={{ fontSize: 15, marginBottom: 10, minHeight: 20 }}>{p.meta || "(no title set)"}</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{formatUsd0(p.basePrice)} USD₮0</div>
            </a>
          ))}
        </div>
      )}

      <p style={{ marginTop: 28, fontSize: 13 }}>
        <HashChip value={DEPLOYMENTS.chipshop.processor.circuits} label="processor address" /> on OKLink
      </p>
    </main>
  );
}
