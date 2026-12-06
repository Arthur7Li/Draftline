import { useEffect } from 'react';
import { getPortTypeSpec } from '../data/portSpecs';
import type { AdmiraltyUpgradeId, PortType } from '../schemas/campaign';
import type { ReadonlyCampaignProgressionView } from '../sim/worldTypes';

interface DrydockAdmiraltyDrawerProps {
  readonly progression: ReadonlyCampaignProgressionView;
  readonly dockedPortName: string | null;
  readonly dockedPortType: PortType | null;
  readonly shipName: string;
  readonly shipPoints: number;
  readonly refitOk: boolean;
  readonly refitReason?: string | null;
  readonly onBuyUpgrade: (upgradeId: AdmiraltyUpgradeId) => void;
  readonly onCommissionEscort: () => void;
  readonly onClose: () => void;
}

export function DrydockAdmiraltyDrawer({
  progression,
  dockedPortName,
  dockedPortType,
  shipName,
  shipPoints,
  refitOk,
  refitReason,
  onBuyUpgrade,
  onCommissionEscort,
  onClose,
}: DrydockAdmiraltyDrawerProps) {
  const escortMult = dockedPortType !== null ? getPortTypeSpec(dockedPortType).escortCostMult : 1;
  const escortCostC = Math.max(40, Math.round(shipPoints * 0.65 * escortMult));
  const escortFull = progression.activeEscorts >= progression.maxEscorts;
  const canCommission =
    dockedPortName !== null &&
    refitOk &&
    !escortFull &&
    progression.bankedC >= escortCostC;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sky-500/45 bg-slate-950/95 p-4 font-mono text-xs text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
          <div>
            <h2 className="text-sm font-bold text-sky-300">ADMIRALTY UPGRADES & ESCORT FLEET</h2>
            <p className="text-[10px] text-slate-400">
              Banked Requisition: <span className="font-bold text-amber-300">{progression.bankedC} C</span> •{' '}
              Ports Controlled: <span className="text-sky-300">{progression.portsControlled}/{progression.totalPorts}</span>{' '}
              (+{Math.round(progression.portLogisticsBonus * 100)}% Bank Bonus)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
          >
            Close
          </button>
        </div>

        <div className="space-y-2">
          {progression.upgrades.map((u) => {
            const canBuy = u.nextCostC !== null && progression.bankedC >= u.nextCostC;
            return (
              <div key={u.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/75 px-3 py-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sky-200">{u.label}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
                      Lv {u.level}/{u.maxLevel}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{u.summary}</div>
                </div>
                {u.nextCostC !== null ? (
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuyUpgrade(u.id)}
                    className="cursor-pointer rounded bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Upgrade ({u.nextCostC} C)
                  </button>
                ) : (
                  <span className="rounded border border-emerald-600/50 bg-emerald-950/60 px-2 py-1 text-[10px] font-bold text-emerald-300">
                    MAXED
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 rounded-lg border border-cyan-700/50 bg-cyan-950/35 p-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-cyan-200">Commission Custom Allied Escort</div>
              <div className="text-[10px] text-slate-400">
                Launch <span className="text-slate-200">{shipName}</span> ({shipPoints} P) as an AI wingman following your flagship.
              </div>
            </div>
            <button
              type="button"
              disabled={!canCommission}
              onClick={onCommissionEscort}
              className="cursor-pointer rounded bg-cyan-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Commission ({escortCostC} C{escortMult < 1 ? ' -20%' : ''})
            </button>
          </div>
          {dockedPortName === null && (
            <div className="mt-1 text-[10px] text-amber-300">Dock inside any Allied Naval Port to commission escorts.</div>
          )}
          {dockedPortName !== null && escortFull && (
            <div className="mt-1 text-[10px] text-amber-300">Escort Fleet full ({progression.activeEscorts}/{progression.maxEscorts}) — upgrade Escort Fleet cap.</div>
          )}
          {dockedPortName !== null && !escortFull && !refitOk && (
            <div className="mt-1 text-[10px] text-red-300">{refitReason ?? 'Blueprint fails deployment validation (connectivity / budget / unlocks).'}</div>
          )}
          {dockedPortName !== null && !escortFull && refitOk && progression.bankedC < escortCostC && (
            <div className="mt-1 text-[10px] text-amber-300">Need {escortCostC} C requisition to commission (have {progression.bankedC} C).</div>
          )}
        </div>
      </div>
    </div>
  );
}
