interface ComingSoonProps {
  title: string;
  note?: string;
}

export default function ComingSoon({ title, note }: ComingSoonProps) {
  return (
    <main className="container" style={{ padding: "64px 0 96px", minHeight: "40vh" }}>
      <p className="mono" style={{ fontSize: 13, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--amber-text)" }}>
        Coming soon
      </p>
      <h1 style={{ margin: "12px 0 8px", fontSize: "var(--fs-section)", letterSpacing: "-0.02em" }}>{title}</h1>
      <p style={{ margin: 0, fontSize: 17, color: "var(--ink-2)", maxWidth: 560 }}>
        {note ?? "This screen is on the build list for a later phase. Navigation works -- the page itself doesn't exist yet."}
      </p>
      <a href="#/" className="btn" style={{ marginTop: 24 }}>
        ← Back to the landing page
      </a>
    </main>
  );
}
