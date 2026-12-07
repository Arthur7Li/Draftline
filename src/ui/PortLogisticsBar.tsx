import { getPortTypeSpec } from '../data/portSpecs';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { ReadonlyPortNetworkView } from '../sim/worldTypes';

interface PortLogisticsBarProps {
  readonly network: ReadonlyPortNetworkView;
  readonly onSetTradeTaxShare: (share: number) => void;
  readonly onSetPortUpgradePolicy: (mode: PortDistributionMode, priorityOrder?: readonly PortType[]) => void;
}

export function PortLogisticsBar({ network, onSetTradeTaxShare, onSetPortUpgradePolicy }: PortLogisticsBarProps) {
  const playerPct = Math.round(network.playerTaxShare * 100);
  const homePct = 100 - playerPct;

  const swapPriority = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= network.priorityOrder.length) return;
    const copy = [...network.priorityOrder];
    const a = copy[index];
    const b = copy[nextIdx];
    if (a === undefined || b === undefined) return;
    copy[index] = b;
    copy[nextIdx] = a;
    onSetPortUpgradePolicy(network.distributionMode, copy);
  };

  return (
    <div className="mt-2 rounded-sm border border-cic-line/80 bg-cic-bg/85 px-3 py-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="cic-title font-semibold text-amber-300">Trade Revenue Split:</span>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={playerPct}
            aria-label="Player Trade Revenue Split"
            onChange={(e) => onSetTradeTaxShare(Number(e.target.value) / 100)}
            className="w-24 accent-sky-400 cursor-pointer"
          />
          <span className="text-sky-300">You {playerPct}%</span>
          <span className="text-slate-500">|</span>
          <span className="text-emerald-300">Home Upgrades {homePct}%</span>
        </div>
        <div className="flex items-center gap-2 text-slate-300">
          <span>Treasury: <strong className="text-emerald-300">{network.alliedTreasuryC} C</strong></span>
          <span className="text-slate-500">•</span>
          <span>Flow: <strong className="text-sky-300">+{network.playerTradeRateCPerMin}/m</strong> / <strong className="text-emerald-300">+{network.treasuryRateCPerMin}/m</strong></span>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-cic-line/60 pt-1.5">
        <div className="flex items-center gap-1">
          <span className="text-slate-400 mr-1">Port Leveling:</span>
          <button
            type="button"
            onClick={() => onSetPortUpgradePolicy('equal')}
            className={`cursor-pointer rounded-sm border px-2 py-0.5 text-[10px] font-semibold ${
              network.distributionMode === 'equal'
                ? 'border-sky-400 bg-sky-900/60 text-sky-200'
                : 'border-cic-line bg-cic-bg text-slate-400 hover:bg-cic-elevated'
            }`}
          >
            Equal All
          </button>
          <button
            type="button"
            onClick={() => onSetPortUpgradePolicy('priority')}
            className={`cursor-pointer rounded-sm border px-2 py-0.5 text-[10px] font-semibold ${
              network.distributionMode === 'priority'
                ? 'border-emerald-400 bg-emerald-900/60 text-emerald-200'
                : 'border-cic-line bg-cic-bg text-slate-400 hover:bg-cic-elevated'
            }`}
          >
            Priority Rank
          </button>
        </div>

        {network.distributionMode === 'priority' && (
          <div className="flex flex-wrap items-center gap-1">
            {network.priorityOrder.map((pType, idx) => (
              <div key={pType} className="flex items-center gap-0.5 rounded-sm border border-cic-line bg-cic-bg px-1.5 py-0.5 text-[10px]">
                <span className="text-slate-400">{idx + 1}.</span>
                <span className="font-semibold text-slate-200">{getPortTypeSpec(pType).shortTag}</span>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => swapPriority(idx, -1)}
                  className="ml-0.5 cursor-pointer text-sky-400 disabled:opacity-25"
                >
                  ◀
                </button>
                <button
                  type="button"
                  disabled={idx === network.priorityOrder.length - 1}
                  onClick={() => swapPriority(idx, 1)}
                  className="cursor-pointer text-sky-400 disabled:opacity-25"
                >
                  ▶
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
