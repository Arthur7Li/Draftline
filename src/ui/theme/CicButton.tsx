import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type CicButtonVariant = 'primary' | 'secondary' | 'ok' | 'warn' | 'hostile' | 'ghost';
export type CicButtonSize = 'xs' | 'sm' | 'md';

const VARIANT_CLASSES: Readonly<Record<CicButtonVariant, string>> = {
  primary: 'border border-sky-400/70 bg-sky-600/90 text-white hover:bg-sky-500 shadow-sm',
  secondary: 'border border-cic-line bg-cic-elevated/90 text-slate-200 hover:border-sky-500/60 hover:bg-slate-800',
  ok: 'border border-emerald-500/70 bg-emerald-700/85 text-white hover:bg-emerald-600',
  warn: 'border border-amber-500/70 bg-amber-950/75 text-amber-200 hover:bg-amber-900/80',
  hostile: 'border border-red-500/75 bg-red-950/75 text-red-200 hover:bg-red-900/80',
  ghost: 'border border-cic-line/70 bg-cic-bg/80 text-slate-300 hover:border-sky-500/50 hover:text-slate-100',
};

const SIZE_CLASSES: Readonly<Record<CicButtonSize, string>> = {
  xs: 'px-2 py-1 text-[11px]',
  sm: 'px-2.5 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
};

interface CicButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: CicButtonVariant;
  readonly size?: CicButtonSize;
  readonly active?: boolean;
  readonly chamfer?: boolean;
  readonly children: ReactNode;
}

/** Naval CIC tactical push button with optional angled chamfered corners. */
export function CicButton({
  variant = 'secondary',
  size = 'sm',
  active = false,
  chamfer = false,
  className = '',
  children,
  ...rest
}: CicButtonProps) {
  const shapeCls = chamfer ? 'cic-chamfer rounded-none' : 'rounded-sm';
  const activeCls = active ? 'ring-1 ring-cic-accent-bright/80 brightness-110' : '';
  return (
    <button
      {...rest}
      className={`cursor-pointer font-medium transition focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-40 ${shapeCls} ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${activeCls} ${className}`}
    >
      {children}
    </button>
  );
}
