interface SegmentedOption {
  key: string;
  label: string;
  sub?: string;
  disabled?: boolean;
  disabledReason?: string;
}

interface SegmentedProps {
  legend: string;
  options: SegmentedOption[];
  value: string;
  onChange: (key: string) => void;
  columns?: number;
  center?: boolean;
}

/** Segmented control fieldset with aria-pressed buttons (DESIGN.md accessibility rules). */
export default function Segmented({ legend, options, value, onChange, columns = 2, center = false }: SegmentedProps) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: "0 0 20px" }}>
      <legend style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>{legend}</legend>
      <div className="segmented" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {options.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className={`segmented-btn ${center ? "segmented-btn-center" : ""}`}
            aria-pressed={value === opt.key}
            disabled={opt.disabled}
            title={opt.disabled ? opt.disabledReason : undefined}
            onClick={() => !opt.disabled && onChange(opt.key)}
          >
            {opt.label}
            {opt.sub ? <span className="sub">{opt.disabled && opt.disabledReason ? opt.disabledReason : opt.sub}</span> : null}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
