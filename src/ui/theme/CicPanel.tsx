import type { ReactNode } from 'react';

export type CicPanelTone = 'default' | 'accent' | 'warn' | 'hostile' | 'ok';

const TONE_TOP_CLASSES: Readonly<Record<CicPanelTone, string>> = {
  default: 'cic-panel-top',
  accent: 'cic-panel-top border-sky-400/35',
  warn: 'cic-panel-top-warn border-amber-500/35',
  hostile: 'cic-panel-top-hostile border-red-500/35',
  ok: 'cic-panel-top-ok border-emerald-500/35',
};

interface CicPanelProps {
  readonly as?: 'div' | 'section' | 'aside' | 'header' | 'footer';
  readonly tone?: CicPanelTone;
  readonly topAccent?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Modern defense workstation glass/slate panel container with crisp 1px structural borders. */
export function CicPanel({
  as = 'div',
  tone = 'default',
  topAccent = true,
  className = '',
  children,
}: CicPanelProps) {
  const Component = as;
  const topCls = topAccent ? TONE_TOP_CLASSES[tone] : '';
  return (
    <Component className={`cic-panel cic-scroll rounded-md ${topCls} ${className}`}>
      {children}
    </Component>
  );
}
