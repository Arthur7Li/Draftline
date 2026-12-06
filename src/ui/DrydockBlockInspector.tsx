import { FACTION_METAS, getBlockDef } from '../data/blocks';
import { getDefaultWeaponGroup, getWeaponGroupMeta } from '../data/weaponGroups';
import type { BlueprintEditor } from '../sim/blueprintEditor';
import type { ReadonlyCampaignProgressionView } from '../sim/worldTypes';

interface DrydockBlockInspectorProps {
  readonly editor: BlueprintEditor;
  readonly inspectedBlockId: string | null;
  readonly progression: ReadonlyCampaignProgressionView | null;
  readonly onUnlockBlock?: (blockId: string) => void;
}

export function DrydockBlockInspector({
  editor,
  inspectedBlockId,
  progression,
  onUnlockBlock,
}: DrydockBlockInspectorProps) {
  const inspectedId = inspectedBlockId ?? editor.hoveredPaletteBlockId ?? editor.activeBlockId;
  const def = getBlockDef(inspectedId);
  const isLocked = progression !== null && !progression.unlockedBlockIds.has(def.id);
  const intelPct = progression?.reverseEngProgress.get(def.id) ?? 0;
  const isRivalTech = progression !== null && def.faction !== progression.playerFaction;
  const intelGateBlocked = isRivalTech && intelPct < 25;
  const effectiveUnlockC = Math.max(0, Math.ceil(def.unlockCost * (1 - intelPct / 100)));
  const canAffordUnlock = progression !== null && !intelGateBlocked && progression.bankedC >= effectiveUnlockC;
  const activeMeta = FACTION_METAS.find((f) => f.id === editor.activeFaction) ?? FACTION_METAS[0];
  const w = def.weapon;

  const tags: string[] = [];
  if (def.shape === 'wedge') tags.push('AUTO-FAIR WEDGE');
  if (def.emblem === 'azimuth_pod') tags.push('LATERAL PIVOT');
  if (def.splashResist > 0) tags.push(`SPLASH -${Math.round(def.splashResist * 100)}%`);
  if (def.dragMult < 0.95) tags.push(`LOW DRAG ${Math.round((1 - def.dragMult) * 100)}%`);
  if (def.regrowBonus > 0) tags.push(`REGROW +${Math.round(def.regrowBonus * 100)}%`);
  if (w !== undefined) {
    if (w.pointDefense) tags.push(w.antiMissileOnly ? 'SAM ANTI-MSL PD' : 'PD INTERCEPT');
    if (w.omniFire) tags.push('360° VLS');
    if (w.fliesOverLand) tags.push('OVER-ISLAND');
    if (w.projectileStyle === 'torpedo') tags.push('SUBMERGED RUN');
    if (w.projectileStyle === 'hypersonic') tags.push('HYPERSONIC');
    if (w.homingTurnRateRadS > 0) tags.push('HOMING');
    if (w.pierceCount > 0) tags.push(`PIERCE x${w.pierceCount}`);
    if (w.burstCount > 1) tags.push(`BURST x${w.burstCount}`);
    if (w.sprintSpeedMult > 1) tags.push(`SPRINT x${w.sprintSpeedMult.toFixed(1)}`);
    if (w.salvoCount > 1) tags.push(`SALVO x${w.salvoCount}`);
  }

  return (
    <aside className="pointer-events-auto flex max-h-full w-72 flex-col gap-2 overflow-y-auto rounded-lg border border-slate-700/80 bg-slate-950/88 p-3 shadow-xl backdrop-blur-sm">
      <div className="border-b border-slate-800 pb-2">
        <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">
          CAMPAIGN ARSENAL DOCTRINES
        </div>
        <div className="grid grid-cols-3 gap-1">
          {FACTION_METAS.map((f) => {
            const active = editor.activeFaction === f.id;
            const hex = `#${f.accentColor.toString(16).padStart(6, '0')}`;
            return (
              <button
                key={f.id}
                type="button"
                disabled={!f.available}
                onClick={() => editor.setActiveFaction(f.id)}
                className={`cursor-pointer rounded border px-1.5 py-1 text-center text-[10px] font-semibold transition ${
                  active
                    ? 'border-sky-400 bg-slate-900 text-white shadow'
                    : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
                style={active ? { borderColor: hex } : undefined}
              >
                <div>{f.code}</div>
                <div className="text-[9px] font-normal text-slate-400">
                  {progression?.playerFaction === f.id ? 'YOURS' : f.available ? 'ARSENAL' : 'LOCKED'}
                </div>
              </button>
            );
          })}
        </div>
        {activeMeta !== undefined && (
          <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
            <span className="font-semibold text-slate-200">{activeMeta.name}:</span>{' '}
            {activeMeta.doctrineSummary}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-sky-300">{def.name}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
            {def.shape === 'wedge' ? '2m Wedge' : '2m Square'}
          </span>
        </div>
        {def.summary.length > 0 && (
          <p className="mt-1 text-[11px] leading-snug text-slate-400">{def.summary}</p>
        )}
        {tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {tags.map((t) => (
              <span
                key={t}
                className="rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        <dl className="mt-2 grid grid-cols-2 gap-y-0.5 text-[11px] text-slate-300">
          <dt className="text-slate-400">Mass / Cost</dt>
          <dd className="text-right tabular-nums text-slate-100">
            {def.massT.toFixed(1)} t • {def.maxHp} HP • <span className="text-amber-300">{def.pointCost} P</span>
          </dd>
          {def.thrustKN > 0 && (
            <>
              <dt className="text-slate-400">Thrust Output</dt>
              <dd className="text-right tabular-nums text-cyan-300">
                {def.thrustKN.toFixed(0)} kN ({(def.thrustKN / def.massT).toFixed(0)} kN/t)
              </dd>
            </>
          )}
          {w !== undefined && (() => {
            const shots = w.salvoCount * w.burstCount;
            const cycleS = Math.max(0.05, Math.max(w.cooldownS, (w.burstCount - 1) * w.burstIntervalS));
            return (
            <>
              <dt className="text-slate-400">Sustained DPS</dt>
              <dd className="text-right tabular-nums text-orange-300">
                {((w.damage * shots) / cycleS).toFixed(0)} DPS ({shots > 1 ? `${shots}×${w.damage}` : w.damage} dmg / {cycleS.toFixed(2)}s)
              </dd>
              <dt className="text-slate-400">Range / Muzzle</dt>
              <dd className="text-right tabular-nums text-slate-100">
                {(w.muzzleSpeed_MS * w.lifetimeS).toFixed(0)} m • {w.muzzleSpeed_MS} m/s
              </dd>
              {w.splashRadius_M > 0 && (
                <>
                  <dt className="text-slate-400">HE Blast / Shock</dt>
                  <dd className="text-right tabular-nums text-slate-100">
                    {w.splashRadius_M.toFixed(1)} m • {w.impulseKNS} kN·s
                  </dd>
                </>
              )}
              <dt className="text-slate-400">Default Binding</dt>
              <dd
                className="text-right font-semibold"
                style={{ color: getWeaponGroupMeta(getDefaultWeaponGroup(def)).hex }}
              >
                {getWeaponGroupMeta(getDefaultWeaponGroup(def)).label}
              </dd>
            </>
            );
          })()}
        </dl>
        {progression !== null && isLocked && (
          <div className="mt-2.5 rounded border border-amber-600/50 bg-amber-950/35 p-2 text-[10px]">
            <div className="flex items-center justify-between font-semibold text-amber-200">
              <span>TIER {def.techTier} LOCKED</span>
              <span>{intelPct}% Combat Intel</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
              <div className="h-full bg-emerald-400" style={{ width: `${intelPct}%` }} />
            </div>
            <button
              type="button"
              disabled={!canAffordUnlock}
              onClick={() => onUnlockBlock?.(def.id)}
              className="mt-2 w-full cursor-pointer rounded bg-amber-600 py-1 font-bold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {intelGateBlocked ? 'Need >= 25% Rival Combat Intel' : `Unlock via R&D (${effectiveUnlockC} C)`}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
