import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type CicButtonVariant = 'primary' | 'secondary' | 'ok' | 'warn' | 'hostile' | 'ghost';
export type CicButtonSize = 'xs' | 'sm' | 'md';

const VARIANT_CLASSES: Readonly<Record<CicButtonVariant, string>> = {
  primary: 'border border-sky-500/75 bg-sky-600/90 text-white hover:bg-sky-500 shadow-xs',
  secondary: 'border border-slate-700/80 bg-slate-800/75 text-slate-200 hover:border-sky-500/60 hover:bg-slate-800',
  ok: 'border border-emerald-500/75 bg-emerald-700/85 text-white hover:bg-emerald-600',
  warn: 'border border-amber-500/70 bg-amber-950/70 text-amber-200 hover:bg-amber-900/75',
  hostile: 'border border-red-500/70 bg-red-950/75 text-red-200 hover:bg-red-900/80',
  ghost: 'border border-slate-700/60 bg-slate-900/60 text-slate-300 hover:border-slate-500/80 hover:bg-slate-800/70 hover:text-slate-100',
};

const SIZE_CLASSES: Readonly<Record<CicButtonSize, string>> = {
  xs: 'h-7 px-2.5 text-[11px]',
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
};

interface CicButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: CicButtonVariant;
  readonly size?: CicButtonSize;
  readonly active?: boolean;
  readonly chamfer?: boolean;
  readonly children: ReactNode;
}

/** Formal workstation tactical action button with uniform heights and crisp borders. */
export function CicButton({
  variant = 'secondary',
  size = 'sm',
  active = false,
  chamfer = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: CicButtonProps) {
  void chamfer;
  const activeCls = active ? 'ring-1 ring-sky-400/80 brightness-110' : '';
  return (
    <button
      type={type}
      {...rest}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded font-medium transition focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-40 ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${activeCls} ${className}`}
    >
      {children}
    </button>
  );
}
