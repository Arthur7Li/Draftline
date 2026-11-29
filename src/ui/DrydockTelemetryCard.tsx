import type { BlueprintAnalysis } from '../sim/blueprintStats';

interface DrydockTelemetryCardProps {
  readonly analysis: BlueprintAnalysis;
  readonly spawnToast: string | null;
  readonly pCap: number | null;
  readonly onPruneDisconnected: () => void;
}

export function DrydockTelemetryCard({
  analysis,
  spawnToast,
  pCap,
  onPruneDisconnected,
}: DrydockTelemetryCardProps) {
  const absYaw = Math.abs(analysis.netYawTorqueKNM);
  const balanceText =
    analysis.thrusterCount === 0
      ? 'NO JETS'
      : absYaw <= 20
        ? 'BALANCED'
        : analysis.netYawTorqueKNM > 0
          ? 'STBD PULL'
          : 'PORT PULL';
  const balanceColor =
    analysis.thrusterCount === 0
      ? 'text-slate-400'
      : absYaw <= 20
        ? 'text-emerald-300'
        : 'text-amber-300';

  return (
    <aside className="pointer-events-auto w-72 rounded-lg border border-slate-700/80 bg-slate-950/88 p-3 shadow-xl backdrop-blur-sm">
      <div className="mb-2 border-b border-slate-800 pb-1.5 font-semibold tracking-wide text-sky-300">
        NAVAL ARCHITECTURE
      </div>
      <dl className="grid grid-cols-2 gap-y-1 text-slate-300">
        <dt className="text-slate-400">Blocks (Conn.)</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {analysis.connectedCount} / {analysis.totalCount}
        </dd>
        <dt className="text-slate-400">Hull Budget (P)</dt>
        <dd className={`text-right tabular-nums font-semibold ${pCap !== null && analysis.totalPoints > pCap ? 'text-red-400' : 'text-amber-300'}`}>
          {pCap !== null ? `${analysis.totalPoints} / ${pCap} P` : `${analysis.totalPoints} P`}
        </dd>
        <dt className="text-slate-400">Hull Size (L × B)</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {analysis.length_M.toFixed(0)} × {analysis.beam_M.toFixed(0)} m
        </dd>
        <dt className="text-slate-400">Displacement</dt>
        <dd className="text-right tabular-nums text-slate-100">{analysis.massT.toFixed(1)} t</dd>
        <dt className="text-slate-400">Est. Top Speed</dt>
        <dd className="text-right tabular-nums text-cyan-300">
          {analysis.maxSpeed_MS.toFixed(1)} m/s ({analysis.maxSpeedKnots.toFixed(0)} kn)
        </dd>
        <dt className="text-slate-400">Fwd Thrust</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {analysis.forwardThrustKN.toFixed(0)} kN ({analysis.thrusterCount})
        </dd>
        <dt className="text-slate-400">Turn Authority</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {analysis.turnAuthorityKNM.toFixed(0)} kN·m
        </dd>
        <dt className="text-slate-400">Keel Balance</dt>
        <dd className={`text-right font-semibold ${balanceColor}`}>{balanceText}</dd>
        <dt className="text-slate-400">CoM Offset</dt>
        <dd className="text-right tabular-nums text-yellow-300">
          ({analysis.comX_M.toFixed(2)}, {analysis.comY_M.toFixed(2)}) m
        </dd>
        <dt className="text-slate-400">Firepower / AI</dt>
        <dd className="text-right tabular-nums text-slate-100">
          {analysis.totalDps.toFixed(0)} DPS • ~{analysis.preferredRange_M.toFixed(0)} m
        </dd>
      </dl>

      {analysis.disconnectedCount > 0 && (
        <div className="mt-2.5 flex items-center justify-between rounded border border-amber-600/60 bg-amber-950/60 px-2 py-1.5 text-amber-200">
          <span>{analysis.disconnectedCount} disconnected</span>
          <button
            type="button"
            onClick={onPruneDisconnected}
            className="cursor-pointer rounded bg-amber-600/80 px-2 py-0.5 font-semibold text-white hover:bg-amber-500"
          >
            Prune
          </button>
        </div>
      )}
      {spawnToast !== null && (
        <div className="mt-2 rounded border border-emerald-600/60 bg-emerald-950/60 px-2 py-1 text-center text-emerald-200">
          {spawnToast}
        </div>
      )}
    </aside>
  );
}
