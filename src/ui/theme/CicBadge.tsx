import type { ReactNode } from 'react';

export type CicBadgeTone = 'accent' | 'ok' | 'warn' | 'hostile' | 'muted';

const BADGE_CLASSES: Readonly<Record<CicBadgeTone, string>> = {
  accent: 'border-sky-500/45 bg-sky-950/70 text-sky-300',
  ok: 'border-emerald-500/50 bg-emerald-950/70 text-emerald-300',
  warn: 'border-amber-500/55 bg-amber-950/75 text-amber-300',
  hostile: 'border-red-500/60 bg-red-950/80 text-red-300',
  muted: 'border-cic-line bg-cic-bg/85 text-slate-300',
};

interface CicBadgeProps {
  readonly tone?: CicBadgeTone;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Crisp uppercase Naval CIC status or classification tag. */
export function CicBadge({ tone = 'accent', className = '', children }: CicBadgeProps) {
  return (
    <span className={`font-mono inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${BADGE_CLASSES[tone]} ${className}`}>
      {children}
    </span>
  );
}
