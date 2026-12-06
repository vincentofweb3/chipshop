import Logo from "./Logo.js";
import { shortenAddress } from "../lib/deployments.js";
import { useWallet, X_LAYER_CHAIN_ID } from "../lib/wallet.js";

export default function Header() {
  const wallet = useWallet();
  const wrongNetwork = wallet.address && wallet.chainId !== null && wallet.chainId !== X_LAYER_CHAIN_ID;

  return (
    <header style={{ borderBottom: "1px solid var(--rule)" }}>
      <nav
        aria-label="Main"
        className="container"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 24,
          padding: "16px 0",
        }}
      >
        <a href="#/" style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: 20 }}>
          <Logo /> ChipShop
        </a>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 20, flex: "1 1 auto", fontSize: 15 }}>
          <a href="#/explore">Explore</a>
          <a href="#/sell">Sell</a>
          <a href="#/agents">For AI agents</a>
          <a href="#/verify">Verify a license</a>
          {wallet.address ? <a href="#/dashboard">Dashboard</a> : null}
        </div>
        {wallet.address ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={wrongNetwork ? wallet.switchToXLayer : undefined}
              title={wrongNetwork ? "Wrong network -- click to switch to X Layer" : wallet.address}
            >
              {wrongNetwork ? (
                <span style={{ color: "var(--amber-text)" }}>⚠ switch to X Layer</span>
              ) : (
                <span className="mono">{shortenAddress(wallet.address)}</span>
              )}
            </button>
            <button
              type="button"
              className="btn"
              onClick={wallet.disconnect}
              title="Disconnect this wallet from ChipShop"
              style={{ padding: "13px 14px" }}
            >
              Disconnect
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-dark" onClick={wallet.connect} disabled={wallet.connecting}>
            {wallet.connecting ? "Connecting…" : "Connect wallet"}
          </button>
        )}
      </nav>
      {wallet.error ? (
        <div className="container" style={{ paddingBottom: 8, fontSize: 13, color: "var(--amber-text)" }}>
          {wallet.error}
        </div>
      ) : null}
    </header>
  );
}
