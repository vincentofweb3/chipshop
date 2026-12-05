import { useState } from "react";
import { DEPLOYMENTS } from "../lib/deployments.js";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE ?? "http://localhost:8787";

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be unavailable; the code is still selectable
    }
  }
  return (
    <div style={{ position: "relative", background: "var(--dark)", borderRadius: "var(--radius)", padding: "16px 48px 16px 16px" }}>
      <pre className="mono" style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: "var(--silkscreen)", overflowX: "auto", whiteSpace: "pre" }}>
        {code}
      </pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy to clipboard"}
        style={{ position: "absolute", top: 12, right: 12, background: "none", border: "1px solid var(--silkscreen-muted)", color: "var(--silkscreen)", borderRadius: 4, padding: "2px 8px", cursor: "pointer", fontSize: 12 }}
      >
        {copied ? "✓ copied" : "⧉ copy"}
      </button>
    </div>
  );
}

export default function Agents() {
  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        chipshop: {
          command: "npx",
          args: ["tsx", "server/mcp/stdio.ts"],
          env: { AGENT_PK: "<your agent wallet private key>" },
        },
      },
    },
    null,
    2,
  );

  const mcpHttpUrl = `${API_BASE}/mcp`;
  const tapeApiUrl = `${API_BASE}/.well-known/tapeapi.json`;

  const x402Curl = `# 1. Ask for the price (no payment yet) -- returns 402 + payment requirements
curl -s "${API_BASE}/x402/products/1?use=2&seats=0&key=0x<your-buyerKey>"

# 2. Build + sign a USD₮0 EIP-3009 ReceiveWithAuthorization for the quoted
#    price (see docs/ADDRESSES.md for the exact domain), base64-encode
#    {payload:{signature, authorization:{from,to,value,validAfter,validBefore,nonce,salt}}},
#    then settle:
curl -s "${API_BASE}/x402/products/1?use=2&seats=0&key=0x<your-buyerKey>" \\
  -H "X-PAYMENT: <base64 payload from step 2>"
# -> {"receiptId", "txHash", "cipherUrl", "sealedKey"}`;

  return (
    <main className="container" style={{ padding: "32px 0 64px", maxWidth: 760 }}>
      <h1 style={{ fontSize: "var(--fs-section)", margin: "0 0 6px" }}>For AI agents</h1>
      <p style={{ color: "var(--ink-2)", margin: "0 0 32px", maxWidth: 600 }}>
        ChipShop is buyable by code, not just by people. Agents search, quote and buy licenses through MCP or raw
        x402 -- the license (including "AI training") is recorded on chain, the same way a human buyer's is.
      </p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, margin: "0 0 8px" }}>MCP server</h2>
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 14px" }}>
          4 tools: <code className="mono">search_products</code>, <code className="mono">get_product</code>,{" "}
          <code className="mono">quote</code>, <code className="mono">buy</code>. <code className="mono">buy</code>{" "}
          runs the real x402 flow with your own agent wallet and returns a decrypted local file path.
        </p>
        <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 0 8px" }}>Desktop client config (stdio):</p>
        <CodeBlock code={mcpConfig} />
        <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "14px 0 0" }}>
          Or streamable HTTP, no local process: <code className="mono">{mcpHttpUrl}</code>
        </p>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 20, margin: "0 0 8px" }}>x402, directly</h2>
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 14px" }}>
          Standard x402: a GET with no payment returns <code className="mono">402</code> and the payment
          requirements (USD₮0 on <code className="mono">eip155:196</code>); the same GET with an{" "}
          <code className="mono">X-PAYMENT</code> header settles it.
        </p>
        <CodeBlock code={x402Curl} />
      </section>

      <section>
        <h2 style={{ fontSize: 20, margin: "0 0 8px" }}>Service manifest</h2>
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 10px" }}>
          TAP-11 manifest -- endpoints, the delivery service's X25519 pubkey, the TAP-15 tool list and the TAP-17
          price table, all read live:
        </p>
        <a href={tapeApiUrl} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 14 }}>
          {tapeApiUrl}
        </a>
      </section>

      <div style={{ marginTop: 32, padding: 16, border: "1px solid var(--rule)", borderRadius: "var(--radius)", fontSize: 13, color: "var(--ink-3)" }}>
        Processor #{DEPLOYMENTS.chipshop.processor.number} · market{" "}
        <a href={`${DEPLOYMENTS.explorer}/address/${DEPLOYMENTS.chipshop.market.address}`} target="_blank" rel="noreferrer" className="mono">
          {DEPLOYMENTS.chipshop.market.address}
        </a>
      </div>
    </main>
  );
}
