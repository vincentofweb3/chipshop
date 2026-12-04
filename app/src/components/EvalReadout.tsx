interface Pin {
  label: string;
  lit: boolean;
}

interface EvalReadoutProps {
  shopId: number | string;
  inHex: string;
  outHex: string;
  pins: Pin[];
}

/** Signature element: a dark strip showing eval(<shopId>, 0x<in>) -> 0x<out> and pin chips. */
export default function EvalReadout({ shopId, inHex, outHex, pins }: EvalReadoutProps) {
  return (
    <div className="eval-readout">
      <div className="eval-line">
        <span>
          eval({shopId}, 0x{inHex})
        </span>
        <span>→ 0x{outHex}</span>
      </div>
      <div className="eval-pins">
        {pins.map((p) => (
          <span key={p.label} className={`eval-pin ${p.lit ? "lit" : ""}`}>
            {p.lit ? "● " : "○ "}
            {p.label}
          </span>
        ))}
      </div>
    </div>
  );
}
