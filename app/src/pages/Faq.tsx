import { useState } from "react";

const FAQS: { q: string; a: string }[] = [
  {
    q: "How do I actually buy something?",
    a: "Go to Explore, open a product, pick a license (personal / commercial / AI-training / redistribution), and hit Buy. You'll sign twice in your wallet -- once to derive your decryption key, once to authorize the USD₮0 payment -- and that's it. No gas, no second transaction. The key is delivered on chain within seconds and the file decrypts right there in your browser.",
  },
  {
    q: "How do I sell something?",
    a: "Go to Sell, set your policy (what buyers may do: commercial use, AI training, resale), and mint your shop chip -- that part is free, we pay the setup. Then go to your Dashboard and use \"+ Add product\" to drop a file and set a price. Listing a product isn't sponsored, so that one step needs a little OKB in your wallet for gas (everything else -- minting, buying -- needs none).",
  },
  {
    q: "What's the difference between Explore and my Dashboard?",
    a: "Explore shows every product anyone has listed on ChipShop -- that's where buyers browse. Dashboard shows only your own shop: the products you've listed and the sales you've made. If you haven't minted a shop or listed anything yet, Dashboard will say so once it finishes loading.",
  },
  {
    q: "Why does my Dashboard (or Library) take a minute or two to load?",
    a: "ChipShop reads straight from X Layer in your browser -- there's no central database indexing \"everything wallet X owns\" ahead of time, by design (CLAUDE.md's \"try without a wallet\" philosophy: anyone can verify everything independently, forever, even if ChipShop itself disappears). The first time your wallet is scanned, the browser has to walk the chain's history on the public RPC, which is slow. After that first scan, your browser caches where it left off (localStorage), so every visit after the first is fast. This is a real, known tradeoff of reading directly from chain instead of trusting a server's index -- and it's why the loading screen says so honestly instead of a generic spinner.",
  },
  {
    q: "What happens when I connect my wallet?",
    a: "Connecting lets you sign things -- buying, minting a shop, listing a product, seeing your own Dashboard and Library. Browsing, live quotes and the public verifier all work with no wallet connected at all.",
  },
  {
    q: "Why a circuit instead of a normal database record for the license?",
    a: "A database row only means something as long as our server is running and we chose to be honest. A circuit is different: all 256 possible license combinations are exhaustively proven in advance, the terms are burned in at mint and can never change afterward (not even by the seller), and anyone can re-run the exact same check on X Layer forever -- completely independent of ChipShop. The shop itself is a circuit NFT, so selling the business is just transferring the NFT: terms, revenue and identity all move together.",
  },
  {
    q: "Can an AI agent buy from ChipShop?",
    a: "Yes -- through MCP (search_products / get_product / quote / buy tools) or raw x402 (a standard \"402 Payment Required\" HTTP flow). An agent can hold an AI-training license the same way a human holds a commercial one, and it's recorded on chain identically. See the For AI agents page for the exact tool list and a live curl example.",
  },
  {
    q: "What if ChipShop (the website) goes offline?",
    a: "Every receipt can be independently re-verified forever at /verify/:receiptId -- it re-runs the shop's actual license circuit on X Layer live and compares the result to what was recorded at purchase time. That check doesn't depend on this website, this server, or us continuing to exist.",
  },
  {
    q: "What are the fees?",
    a: "5% to the ChipShop treasury, 1% royalty to the author of the license template your shop uses, and the rest -- 94% -- goes to whoever owns the shop's circuit NFT at the moment of delivery.",
  },
  {
    q: "Is ChipShop an official TapeOut product?",
    a: "No. ChipShop is an independent project built on TapeOut and X Layer -- not affiliated with or endorsed by TapeOut, OKX or Tether. The full trust model (what's verifiable on chain vs. what you're trusting us to run correctly, like the delivery service) is in the security model doc.",
  },
];

export default function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <main className="container" style={{ padding: "32px 0 64px", maxWidth: 760 }}>
      <h1 style={{ fontSize: "var(--fs-section)", margin: "0 0 8px" }}>FAQ</h1>
      <p style={{ color: "var(--ink-2)", margin: "0 0 32px", maxWidth: 600 }}>
        The questions people actually ask when they try ChipShop for the first time.
      </p>

      <div style={{ border: "1px solid var(--rule)", borderRadius: "var(--radius)", overflow: "hidden" }}>
        {FAQS.map((item, i) => {
          const open = openIndex === i;
          return (
            <div key={item.q} style={{ borderTop: i === 0 ? "none" : "1px solid var(--rule)" }}>
              <button
                type="button"
                onClick={() => setOpenIndex(open ? null : i)}
                aria-expanded={open}
                style={{
                  display: "flex",
                  width: "100%",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 16,
                  padding: "18px 20px",
                  background: open ? "var(--paper-sunk)" : "transparent",
                  border: 0,
                  textAlign: "left",
                  fontSize: 16,
                  fontWeight: 500,
                  cursor: "pointer",
                  transition: "background-color 160ms ease",
                }}
              >
                <span>{item.q}</span>
                <span className="mono" aria-hidden="true" style={{ color: "var(--copper)", flexShrink: 0, transform: open ? "rotate(45deg)" : "none", transition: "transform 200ms ease" }}>
                  +
                </span>
              </button>
              <div
                style={{
                  display: "grid",
                  gridTemplateRows: open ? "1fr" : "0fr",
                  transition: "grid-template-rows 240ms ease",
                }}
              >
                <div style={{ overflow: "hidden" }}>
                  <p style={{ margin: 0, padding: "0 20px 18px", fontSize: 15, lineHeight: 1.6, color: "var(--ink-2)" }}>{item.a}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p style={{ margin: "28px 0 0", fontSize: 14, color: "var(--ink-3)" }}>
        Deeper technical detail: <a href="#/security">security model</a>, or the full architecture and source on{" "}
        <a href="https://github.com/vincentofweb3/chipshop" target="_blank" rel="noreferrer">GitHub</a>.
      </p>
    </main>
  );
}
