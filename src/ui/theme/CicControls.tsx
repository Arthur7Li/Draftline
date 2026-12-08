interface CicSwitchProps {
  readonly label: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
}

/** Accessible defense-workstation toggle switch with optional helper description. */
export function CicSwitch({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: CicSwitchProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded border border-slate-800/90 bg-slate-950/60 px-3 py-2">
      <div>
        <div className="text-xs font-medium text-slate-200">{label}</div>
        {description !== undefined && (
          <div className="mt-0.5 text-[11px] text-slate-400">{description}</div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        data-ui-sound="toggle"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-40 ${
          checked
            ? 'border-sky-400/80 bg-sky-500/85'
            : 'border-slate-700 bg-slate-800'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

interface CicSliderProps {
  readonly label: string;
  readonly displayValue: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly disabled?: boolean;
  readonly onChange: (next: number) => void;
}

/** Labeled workstation range control with monospace telemetry readout. */
export function CicSlider({
  label,
  displayValue,
  value,
  min,
  max,
  step,
  disabled = false,
  onChange,
}: CicSliderProps) {
  return (
    <div className={disabled ? 'opacity-45' : ''}>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-300">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-sky-300">{displayValue}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-sky-400 disabled:cursor-not-allowed"
      />
    </div>
  );
}
