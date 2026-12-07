export type CicMeterTone = 'accent' | 'ok' | 'warn' | 'hostile';

const FILL_CLASSES: Readonly<Record<CicMeterTone, string>> = {
  accent: 'bg-sky-400',
  ok: 'bg-emerald-400',
  warn: 'bg-amber-400',
  hostile: 'bg-red-400',
};

interface CicMeterProps {
  readonly ratio: number;
  readonly tone?: CicMeterTone;
  readonly colorHex?: string;
  readonly heightClass?: string;
  readonly className?: string;
}

/** Recessed Naval CIC telemetry/readiness bar meter. */
export function CicMeter({
  ratio,
  tone = 'accent',
  colorHex,
  heightClass = 'h-1.5',
  className = '',
}: CicMeterProps) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return (
    <div className={`w-full overflow-hidden rounded-xs border border-cic-line/70 bg-cic-bg/95 ${heightClass} ${className}`}>
      <div
        className={`h-full transition-all ${colorHex === undefined ? FILL_CLASSES[tone] : ''}`}
        style={{ width: `${pct}%`, backgroundColor: colorHex }}
      />
    </div>
  );
}
