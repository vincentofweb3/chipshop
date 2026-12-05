import { useState } from "react";

/** `#/verify` with no id yet -- paste a receipt id and jump to `#/verify/:id`. */
export default function VerifyLookup() {
  const [value, setValue] = useState("");

  function go(e: React.FormEvent) {
    e.preventDefault();
    const id = value.trim();
    if (id) window.location.hash = `#/verify/${id}`;
  }

  return (
    <main className="container" style={{ padding: "32px 0 64px", maxWidth: 560 }}>
      <h1 style={{ fontSize: "var(--fs-section)", marginBottom: 8 }}>Verify a license</h1>
      <p style={{ color: "var(--ink-2)", marginBottom: 20 }}>
        Paste a receipt id to re-check it live on X Layer -- no wallet needed.
      </p>
      <form onSubmit={go} style={{ display: "flex", gap: 10 }}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="Receipt id, e.g. 1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Receipt id"
          style={{
            flex: 1,
            padding: "10px 12px",
            border: "1px solid var(--ink)",
            borderRadius: "var(--radius)",
            fontSize: 15,
            background: "var(--paper-raised)",
          }}
        />
        <button type="submit" className="btn btn-primary">
          Verify
        </button>
      </form>
    </main>
  );
}
