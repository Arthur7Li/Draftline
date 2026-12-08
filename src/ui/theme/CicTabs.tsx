export interface CicTabItem<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly badge?: string | number;
  readonly disabled?: boolean;
}

interface CicTabsProps<T extends string> {
  readonly items: readonly CicTabItem<T>[];
  readonly value: T;
  readonly onChange: (id: T) => void;
  readonly variant?: 'underline' | 'segmented';
  readonly size?: 'xs' | 'sm';
  readonly fullWidth?: boolean;
  readonly className?: string;
}

/** Formal workstation tab bar supporting underline section tabs and recessed segmented controls. */
export function CicTabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'segmented',
  size = 'sm',
  fullWidth = false,
  className = '',
}: CicTabsProps<T>) {
  if (variant === 'underline') {
    const padCls = size === 'xs' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';
    return (
      <div
        role="tablist"
        className={`flex items-center gap-1 border-b border-slate-800 ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              data-ui-sound="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={`-mb-px inline-flex cursor-pointer items-center justify-center gap-1.5 border-b-2 font-medium transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${padCls} ${
                fullWidth ? 'flex-1' : ''
              } ${
                active
                  ? 'border-sky-400 text-sky-200'
                  : 'border-transparent text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="font-mono rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const segPadCls = size === 'xs' ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-0.5 rounded border border-slate-800 bg-slate-950/85 p-0.5 ${
        fullWidth ? 'flex w-full' : ''
      } ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            data-ui-sound="tab"
            aria-selected={active}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xs font-medium transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${segPadCls} ${
              fullWidth ? 'flex-1' : ''
            } ${
              active
                ? 'bg-sky-600/85 text-white shadow-xs'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="font-mono text-[10px] opacity-80">({item.badge})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
