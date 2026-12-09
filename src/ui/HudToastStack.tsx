import type { ReadonlyCampaignToast } from '../sim/worldTypes';

export function HudToastStack({ toasts }: { readonly toasts: readonly ReadonlyCampaignToast[] }) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed top-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 font-mono text-xs">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded border px-3 py-1 font-semibold shadow-lg backdrop-blur-sm ${
            t.tone === 'gold' ? 'border-amber-400/70 bg-amber-950/85 text-amber-200'
              : t.tone === 'good' ? 'border-emerald-400/70 bg-emerald-950/85 text-emerald-200'
                : t.tone === 'warn' ? 'border-red-400/70 bg-red-950/85 text-red-200'
                  : 'border-sky-400/70 bg-slate-950/85 text-sky-200'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
