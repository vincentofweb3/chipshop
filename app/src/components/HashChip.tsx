import { useState } from "react";

interface HashChipProps {
  value: string;
  lead?: number;
  tail?: number;
  label?: string;
}

/** Signature element: a monospace shortened hash with a copy button (DESIGN.md). */
export default function HashChip({ value, lead = 6, tail = 6, label }: HashChipProps) {
  const [copied, setCopied] = useState(false);
  const short = value.length > lead + tail + 1 ? `${value.slice(0, lead)}…${value.slice(-tail)}` : value;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be unavailable; fail silently, the value is still visible
    }
  }

  return (
    <span className="hash-chip">
      {label ? <span className="visually-hidden">{label}: </span> : null}
      <span title={value}>{short}</span>
      <button type="button" onClick={copy} aria-label={copied ? "Copied" : `Copy ${label ?? "hash"}`}>
        {copied ? "✓" : "⧉"}
      </button>
    </span>
  );
}
