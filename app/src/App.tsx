import Header from "./components/Header.js";
import Footer from "./components/Footer.js";
import Landing from "./pages/Landing.js";
import Product from "./pages/Product.js";
import Sell from "./pages/Sell.js";
import Storefront from "./pages/Storefront.js";
import Dashboard from "./pages/Dashboard.js";
import Explore from "./pages/Explore.js";
import Verify from "./pages/Verify.js";
import VerifyLookup from "./pages/VerifyLookup.js";
import Library from "./pages/Library.js";
import Agents from "./pages/Agents.js";
import Faq from "./pages/Faq.js";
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
  if (matchRoute("/explore", path)) return <Explore />;
  if (matchRoute("/s/:shopId", path)) {
    const params = matchRoute("/s/:shopId", path)!;
    return <Storefront shopId={params.shopId} />;
  }
  if (matchRoute("/p/:productId", path)) {
    const params = matchRoute("/p/:productId", path)!;
    return <Product productId={params.productId} />;
  }
  if (matchRoute("/library", path)) return <Library />;
  if (matchRoute("/verify/:receiptId", path)) {
    const params = matchRoute("/verify/:receiptId", path)!;
    return <Verify receiptId={params.receiptId} />;
  }
  if (matchRoute("/verify", path)) return <VerifyLookup />;
  if (matchRoute("/sell", path)) return <Sell />;
  if (matchRoute("/dashboard", path)) return <Dashboard />;
  if (matchRoute("/agents", path)) return <Agents />;
  if (matchRoute("/faq", path)) return <Faq />;
  if (matchRoute("/terms", path)) return <ComingSoon title="Terms" />;
  if (matchRoute("/privacy", path)) return <ComingSoon title="Privacy" />;
  if (matchRoute("/status", path)) return <ComingSoon title="Status" note="Delivery-service health is live at the server's own /api/health -- an in-app status page summarizing it is still on the build list." />;
  if (matchRoute("/security", path)) return <ComingSoon title="Security model" />;

  return <ComingSoon title="Page not found" note={`There's no route for "${path}".`} />;
}
