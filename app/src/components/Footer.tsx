import { useEffect, useState, type ReactNode } from "react";
import Logo from "./Logo.js";
import { DEPLOYMENTS, isPending, oklinkAddressUrl, shortenAddress } from "../lib/deployments.js";
import { getLatestBlockNumber } from "../lib/chain.js";

type NetStatus = "ok" | "pending" | "error";

function useNetworkPill(intervalMs = 15_000) {
  const [status, setStatus] = useState<NetStatus>("pending");
  const [blockNumber, setBlockNumber] = useState<bigint | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const n = await getLatestBlockNumber();
        if (!cancelled) {
          setBlockNumber(n);
          setStatus("ok");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }
    poll();
    const id = setInterval(poll, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [intervalMs]);

  return { status, blockNumber };
}

function OnChainRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 0",
        borderBottom: "1px solid var(--dark-rule)",
      }}
    >
      <dt style={{ color: "var(--silkscreen-muted)" }}>{label}</dt>
      <dd style={{ margin: 0 }}>{children}</dd>
    </div>
  );
}

function PendingLink() {
  return <span style={{ color: "var(--silkscreen-muted)" }}>pending deploy</span>;
}

function OnChainLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" style={{ color: "var(--copper-on-dark)" }}>
      {children} ↗
    </a>
  );
}

export default function Footer() {
  const { status, blockNumber } = useNetworkPill();
  const d = DEPLOYMENTS.chipshop;

  const dotClass = status === "ok" ? "" : status === "error" ? "error" : "pending";

  return (
    <footer style={{ background: "var(--dark)", color: "var(--silkscreen)" }}>
      <div
        className="container"
        style={{ padding: "48px 0 32px", display: "flex", flexWrap: "wrap", gap: 40 }}
      >
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: 20 }}>
            <Logo dark /> ChipShop
          </div>
          <p style={{ margin: "14px 0 0", fontSize: 15, lineHeight: 1.55, color: "var(--silkscreen-2)", maxWidth: 300 }}>
            Sell files to people and AI agents. Paid in USD₮0, licensed by a TapeOut circuit.
          </p>
          <div className="network-pill" style={{ marginTop: 20 }}>
            <span className={`network-dot ${dotClass}`} aria-hidden="true" />
            <span>
              X Layer mainnet · chain 196 · block{" "}
              {status === "error" ? "unavailable" : blockNumber !== null ? blockNumber.toString() : "…"}
            </span>
          </div>
        </div>

        <nav aria-label="Product" style={{ flex: "0 1 160px", minWidth: 140 }}>
          <h2 className="mono" style={{ margin: "0 0 14px", fontSize: 12, letterSpacing: "0.08em", color: "var(--silkscreen-muted)", fontWeight: 600 }}>
            PRODUCT
          </h2>
          <ul style={{ fontSize: 15, lineHeight: 2.1 }}>
            <li><a href="#/explore" style={{ color: "var(--silkscreen)" }}>Explore</a></li>
            <li><a href="#/sell" style={{ color: "var(--silkscreen)" }}>Open a shop</a></li>
            <li><a href="#/library" style={{ color: "var(--silkscreen)" }}>Library</a></li>
            <li><a href="#/verify" style={{ color: "var(--silkscreen)" }}>Verify a license</a></li>
            <li><a href="#/faq" style={{ color: "var(--silkscreen)" }}>FAQ</a></li>
            <li><span style={{ color: "var(--silkscreen)" }}>Fees: 5%</span></li>
          </ul>
        </nav>

        <nav aria-label="Developers" style={{ flex: "0 1 180px", minWidth: 150 }}>
          <h2 className="mono" style={{ margin: "0 0 14px", fontSize: 12, letterSpacing: "0.08em", color: "var(--silkscreen-muted)", fontWeight: 600 }}>
            DEVELOPERS
          </h2>
          <ul style={{ fontSize: 15, lineHeight: 2.1 }}>
            <li><a href="#/agents" style={{ color: "var(--silkscreen)" }}>AI agents (x402)</a></li>
            <li><a href="#/agents" style={{ color: "var(--silkscreen)" }}>MCP server</a></li>
            <li><a href="./tapeapi.json" style={{ color: "var(--silkscreen)" }}>tapeapi.json</a></li>
            <li><a href="https://github.com" target="_blank" rel="noreferrer" style={{ color: "var(--silkscreen)" }}>GitHub</a></li>
            <li><a href="#/security" style={{ color: "var(--silkscreen)" }}>Security model</a></li>
          </ul>
        </nav>

        <section aria-label="On-chain" style={{ flex: "1 1 320px", minWidth: 0 }}>
          <h2 className="mono" style={{ margin: "0 0 14px", fontSize: 12, letterSpacing: "0.08em", color: "var(--silkscreen-muted)", fontWeight: 600 }}>
            ON-CHAIN · VERIFY EVERYTHING
          </h2>
          <dl className="mono" style={{ margin: 0, fontSize: 13, borderTop: "1px solid var(--dark-rule)" }}>
            <OnChainRow label="Market contract">
              {isPending(d.market.address) ? (
                <PendingLink />
              ) : (
                <OnChainLink href={oklinkAddressUrl(d.market.address as string)}>
                  {shortenAddress(d.market.address as string)}
                </OnChainLink>
              )}
            </OnChainRow>
            <OnChainRow label="Processor">
              <OnChainLink href={oklinkAddressUrl(d.processor.circuits)}>
                CHIP #{d.processor.number}
                {d.processor.provisional ? " (provisional)" : ""}
              </OnChainLink>
            </OnChainRow>
            <OnChainRow label="License template">
              {isPending(d.templateT1.id) ? (
                <PendingLink />
              ) : (
                <OnChainLink href={oklinkAddressUrl(d.processor.circuits)}>
                  circuit #{d.templateT1.id} · 256/256 proven
                </OnChainLink>
              )}
            </OnChainRow>
            <OnChainRow label="This site on DeWEB">
              {isPending(d.hq.dewebName) ? (
                <PendingLink />
              ) : (
                <OnChainLink href={d.hq.gatewayUrl as string}>{d.hq.dewebName}</OnChainLink>
              )}
            </OnChainRow>
            <OnChainRow label="USD₮0">
              <OnChainLink href={oklinkAddressUrl(DEPLOYMENTS.usdt0)}>{shortenAddress(DEPLOYMENTS.usdt0)}</OnChainLink>
            </OnChainRow>
          </dl>
        </section>
      </div>

      <div style={{ borderTop: "1px solid var(--dark-rule)" }}>
        <div
          className="container"
          style={{
            padding: "20px 0",
            display: "flex",
            flexWrap: "wrap",
            gap: "12px 24px",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 13,
            color: "var(--silkscreen-muted)",
          }}
        >
          <span>
            © 2026 ChipShop. An independent project built on TapeOut and X Layer, not affiliated with or
            endorsed by TapeOut, OKX or Tether.
          </span>
          <span style={{ display: "flex", gap: 20 }}>
            <a href="#/terms" style={{ color: "var(--silkscreen-2)" }}>Terms</a>
            <a href="#/privacy" style={{ color: "var(--silkscreen-2)" }}>Privacy</a>
            <a href="#/status" style={{ color: "var(--silkscreen-2)" }}>Status</a>
          </span>
        </div>
      </div>
    </footer>
  );
}
