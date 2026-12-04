import type { ReactNode } from "react";

interface PinoutProps {
  inputLabels: string[];
  outputLabels: { label: string; lit: boolean }[];
  dieLabel: ReactNode;
}

/** Signature element: inputs on the left, the chip in the middle, outputs on the right. */
export default function Pinout({ inputLabels, outputLabels, dieLabel }: PinoutProps) {
  return (
    <div className="pinout" role="img" aria-label="License pinout diagram">
      <div className="pins-in">
        {inputLabels.map((l) => (
          <span key={l}>{l} ━</span>
        ))}
      </div>
      <div className="die">
        <span className="mono">{dieLabel}</span>
      </div>
      <div className="pins-out">
        {outputLabels.map((p) => (
          <span key={p.label} className={p.lit ? "pin-lit" : "pin-unlit"}>
            ━ {p.label} {p.lit ? "●" : "○"}
          </span>
        ))}
      </div>
    </div>
  );
}
