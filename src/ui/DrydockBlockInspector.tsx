import { useState } from 'react';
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
  const [previewFactionId, setPreviewFactionId] = useState(editor.activeFaction);
  const inspectedId = inspectedBlockId ?? editor.hoveredPaletteBlockId ?? editor.activeBlockId;
  const def = getBlockDef(inspectedId);
  const isLocked = progression !== null && !progression.unlockedBlockIds.has(def.id);
  const intelPct = progression?.reverseEngProgress.get(def.id) ?? 0;
  const effectiveUnlockC = Math.max(0, Math.ceil(def.unlockCost * (1 - intelPct / 100)));
  const canAffordUnlock = progression !== null && progression.bankedC >= effectiveUnlockC;
  const previewFaction = FACTION_METAS.find((f) => f.id === previewFactionId) ?? FACTION_METAS[0];
  const w = def.weapon;

  const tags: string[] = [];
  if (def.shape === 'wedge') tags.push('AUTO-FAIR WEDGE');
  if (def.emblem === 'azimuth_pod') tags.push('LATERAL PIVOT');
  if (w !== undefined) {
    if (w.pointDefense) tags.push('CIWS INTERCEPT');
    if (w.omniFire) tags.push('360° VLS');
    if (w.fliesOverLand) tags.push('OVER-ISLAND');
    if (w.projectileStyle === 'torpedo') tags.push('SUBMERGED RUN');
    if (w.homingTurnRateRadS > 0) tags.push('HOMING');
    if (w.projectileStyle === 'rail_slug') tags.push('RAILGUN');
    if (w.salvoCount > 1) tags.push(`SALVO x${w.salvoCount}`);
  }

  return (
    <aside className="pointer-events-auto flex w-72 flex-col gap-2 rounded-lg border border-slate-700/80 bg-slate-950/88 p-3 shadow-xl backdrop-blur-sm">
      <div className="border-b border-slate-800 pb-2">
        <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">
          CAMPAIGN ARSENAL DOCTRINES
        </div>
        <div className="grid grid-cols-3 gap-1">
          {FACTION_METAS.map((f) => {
            const active = previewFactionId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setPreviewFactionId(f.id)}
                className={`cursor-pointer rounded border px-1.5 py-1 text-center text-[10px] font-semibold transition ${
                  f.available
                    ? active
                      ? 'border-sky-400 bg-sky-900/50 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-sky-300'
                    : active
                      ? 'border-amber-500/70 bg-slate-900 text-amber-300'
                      : 'border-slate-800 bg-slate-900/60 text-slate-500 hover:text-slate-300'
                }`}
              >
                <div>{f.code}</div>
                <div className="text-[9px] font-normal">{f.available ? 'ACTIVE' : 'M4c+'}</div>
              </button>
            );
          })}
        </div>
        {previewFaction !== undefined && (
          <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
            <span className="font-semibold text-slate-200">{previewFaction.name}:</span>{' '}
            {previewFaction.doctrineSummary}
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
          {w !== undefined && (
            <>
              <dt className="text-slate-400">Sustained DPS</dt>
              <dd className="text-right tabular-nums text-orange-300">
                {((w.damage * w.salvoCount) / w.cooldownS).toFixed(0)} DPS ({w.salvoCount > 1 ? `${w.salvoCount}×${w.damage}` : w.damage} dmg / {w.cooldownS.toFixed(2)}s)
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
          )}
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
              Unlock via R&D ({effectiveUnlockC} C)
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
