import Header from "./components/Header.js";
import Footer from "./components/Footer.js";
import Landing from "./pages/Landing.js";
import Product from "./pages/Product.js";
import Sell from "./pages/Sell.js";
import ComingSoon from "./pages/ComingSoon.js";
import { matchRoute, useHashPath } from "./lib/router.js";

export default function App() {
  const path = useHashPath();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <div id="main" style={{ flex: "1 1 auto" }}>
        {renderRoute(path)}
      </div>
      <Footer />
    </div>
  );
}

function renderRoute(path: string) {
  if (matchRoute("/", path)) return <Landing />;
  if (matchRoute("/explore", path)) return <ComingSoon title="Explore" note="The product grid is on the build list -- browse products from the Product page link for now." />;
  if (matchRoute("/s/:shopId", path)) {
    const params = matchRoute("/s/:shopId", path)!;
    return <ComingSoon title={`Storefront · shop ${params.shopId}`} note="The chip-datasheet storefront (part number, pinout, policy LEDs) is on the build list." />;
  }
  if (matchRoute("/p/:productId", path)) return <Product />;
  if (matchRoute("/library", path)) return <ComingSoon title="Library" note="Your receipts, rights and re-downloads will live here once purchases are possible." />;
  if (matchRoute("/verify/:receiptId", path)) {
    const params = matchRoute("/verify/:receiptId", path)!;
    return <ComingSoon title={`Verify receipt #${params.receiptId}`} note="The public verifier re-runs eval() live on X Layer once receipts exist." />;
  }
  if (matchRoute("/verify", path)) return <ComingSoon title="Verify a license" note="Paste a receipt ID once a purchase has happened -- the live re-check is on the build list." />;
  if (matchRoute("/sell", path)) return <Sell />;
  if (matchRoute("/dashboard", path)) return <ComingSoon title="Dashboard" note={'KPI tiles, sales, products and the "your chip" card are on the build list.'} />;
  if (matchRoute("/agents", path)) return <ComingSoon title="For AI agents" note="MCP config, an x402 curl example and the tapeapi.json link are on the build list." />;
  if (matchRoute("/terms", path)) return <ComingSoon title="Terms" />;
  if (matchRoute("/privacy", path)) return <ComingSoon title="Privacy" />;
  if (matchRoute("/status", path)) return <ComingSoon title="Status" note="Delivery-service health from /api/health will show here once the server exists." />;
  if (matchRoute("/security", path)) return <ComingSoon title="Security model" />;

  return <ComingSoon title="Page not found" note={`There's no route for "${path}".`} />;
}
