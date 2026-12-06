import type { ReadonlyCampaignVictoryView } from '../sim/worldTypes';

interface CampaignObjectiveBarProps {
  readonly victory: ReadonlyCampaignVictoryView;
  readonly portsControlled: number;
  readonly totalPorts: number;
}

export function CampaignObjectiveBar({ victory, portsControlled, totalPorts }: CampaignObjectiveBarProps) {
  const pct = Math.round(victory.portControlRatio * 100);
  const aliveArmadas = victory.armadas.filter((a) => a.alive);

  return (
    <div className="mb-2 rounded border border-amber-500/40 bg-amber-950/25 px-2 py-1.5 text-[11px]">
      {victory.phase === 'expanding' && (
        <>
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-300">THEATER OBJECTIVE</span>
            <span className="tabular-nums text-amber-200">
              {pct}% / {Math.round(victory.triggerThreshold * 100)}% Control
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300">
            Capture {victory.portsNeededForFinale} more port{victory.portsNeededForFinale === 1 ? '' : 's'} ({portsControlled}/{totalPorts}) to trigger Rival Grand Armadas.
          </div>
        </>
      )}

      {victory.phase === 'grand_armada' && (
        <>
          <div className="flex items-center justify-between">
            <span className="font-bold text-red-300">GRAND ARMADA FINALE</span>
            <span className="tabular-nums font-semibold text-amber-300">
              {aliveArmadas.length} / {victory.armadas.length} Active
            </span>
          </div>
          <div className="mt-1 space-y-0.5 text-[10px]">
            {victory.armadas.map((a) => (
              <div key={a.fleetId} className={`flex items-center justify-between ${a.alive ? 'text-amber-200' : 'text-slate-500 line-through'}`}>
                <span>{a.name}</span>
                <span>{a.alive ? `${Math.round(a.x_M)}, ${Math.round(a.y_M)}` : 'SUNK'}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {victory.phase === 'victory' && (
        <div className="flex items-center justify-between text-emerald-300">
          <span className="font-bold">THEATER VICTORY SECURED</span>
          <span className="text-[10px]">Sandbox Active</span>
        </div>
      )}
    </div>
  );
}

interface CampaignVictoryModalProps {
  readonly victory: ReadonlyCampaignVictoryView;
  readonly factionName: string;
  readonly portsControlled: number;
  readonly totalPorts: number;
  readonly bankedC: number;
  readonly simTimeS: number;
  readonly onContinueSandbox: () => void;
  readonly onOpenSaves: () => void;
  readonly onExitToMenu: () => void;
}

export function CampaignVictoryModal({
  victory, factionName, portsControlled, totalPorts, bankedC, simTimeS,
  onContinueSandbox, onOpenSaves, onExitToMenu,
}: CampaignVictoryModalProps) {
  const mins = Math.floor(simTimeS / 60);
  const secs = Math.floor(simTimeS % 60);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 font-mono text-slate-100 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-amber-400/70 bg-slate-900 p-6 shadow-2xl">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-widest text-amber-300">All Rival Grand Armadas Defeated</div>
          <h2 className="mt-1 text-2xl font-bold text-emerald-300">THEATER VICTORY</h2>
          <p className="mt-2 text-xs text-slate-300">
            Naval supremacy established for <span className="font-semibold text-sky-300">{factionName}</span>.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs">
          <div><span className="text-slate-400">Ports Held:</span> <span className="font-bold text-emerald-300">{portsControlled}/{totalPorts}</span></div>
          <div><span className="text-slate-400">Banked Treasury:</span> <span className="font-bold text-amber-300">{bankedC} C</span></div>
          <div><span className="text-slate-400">Enemy Ships Sunk:</span> <span className="font-bold text-slate-100">{victory.enemyShipsSunk}</span></div>
          <div><span className="text-slate-400">Elites Sunk:</span> <span className="font-bold text-purple-300">{victory.elitesSunk}</span></div>
          <div className="col-span-2"><span className="text-slate-400">Campaign Duration:</span> <span className="font-bold text-sky-200">{mins}m {secs}s</span></div>
        </div>

        <div className="mt-5 flex flex-col gap-2 text-xs">
          <button
            type="button"
            onClick={onContinueSandbox}
            className="w-full cursor-pointer rounded bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500"
          >
            Continue Sandbox
          </button>
          <button
            type="button"
            onClick={onOpenSaves}
            className="w-full cursor-pointer rounded border border-sky-600/80 bg-sky-950/70 px-4 py-2 font-semibold text-sky-200 hover:bg-sky-900/80"
          >
            Save Campaign
          </button>
          <button
            type="button"
            onClick={onExitToMenu}
            className="w-full cursor-pointer rounded border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-slate-200 hover:bg-slate-700"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
