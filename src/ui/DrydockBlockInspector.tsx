import { FACTION_METAS, getBlockDef, getCoopArsenalFactions } from '../data/blocks';
import { getDefaultWeaponGroup, getWeaponGroupMeta } from '../data/weaponGroups';
import type { BlueprintEditor } from '../sim/blueprintEditor';
import type { ReadonlyCampaignProgressionView } from '../sim/worldTypes';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicMeter } from './theme/CicMeter';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

interface DrydockBlockInspectorProps {
  readonly editor: BlueprintEditor;
  readonly inspectedBlockId: string | null;
  readonly progression: ReadonlyCampaignProgressionView | null;
  readonly isCoop?: boolean;
  readonly onUnlockBlock?: (blockId: string) => void;
}

export function DrydockBlockInspector({
  editor,
  inspectedBlockId,
  progression,
  isCoop = false,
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
  const availableMetas = isCoop ? getCoopArsenalFactions().map((p) => p.meta) : FACTION_METAS;
  const activeMeta = availableMetas.find((f) => f.id === editor.activeFaction) ?? availableMetas[0];
  const factionTabs: CicTabItem<(typeof availableMetas)[number]['id']>[] = availableMetas.map((f) => ({
    id: f.id,
    label: f.code.split(' ')[0] ?? f.code,
    disabled: isCoop ? false : !f.available,
  }));
  const w = def.weapon;
  const cm = def.utility?.countermeasure;

  const tags: string[] = [];
  if (def.shape === 'wedge') tags.push('AUTO-FAIR WEDGE');
  if (def.emblem === 'azimuth_pod') tags.push('LATERAL PIVOT');
  if (def.splashResist > 0) tags.push(`SPLASH -${Math.round(def.splashResist * 100)}%`);
  if (def.dragMult < 0.95) tags.push(`LOW DRAG ${Math.round((1 - def.dragMult) * 100)}%`);
  if (def.regrowBonus > 0) tags.push(`REGROW +${Math.round(def.regrowBonus * 100)}%`);
  if (cm !== undefined) {
    tags.push(cm.affects === 'torpedo' ? 'TORP DECOY' : cm.affects === 'both' ? 'DUAL CM' : 'CHAFF/FLARE');
    tags.push('AUTO-DEPLOY');
  }
  if (w !== undefined) {
    if (w.pointDefense) tags.push(w.antiMissileOnly ? 'SAM ANTI-MSL PD' : 'PD INTERCEPT');
    if (w.areaDefenseRange_M !== undefined) tags.push(`AREA PD ${w.areaDefenseRange_M}m`);
    if (w.rippleIntervalS > 0) tags.push('RIPPLE VLS');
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
    <CicPanel as="aside" className="pointer-events-auto flex max-h-full w-72 flex-col gap-2 overflow-y-auto p-3">
      <div className="border-b border-slate-800 pb-2">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Arsenal Doctrine
        </div>
        <CicTabs
          items={factionTabs}
          value={editor.activeFaction}
          onChange={(fid) => editor.setActiveFaction(fid, true, progression?.unlockedBlockIds)}
          variant="segmented"
          size="xs"
          fullWidth
        />
        {activeMeta !== undefined && (
          <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
            <span className="font-semibold text-slate-200">{activeMeta.name}:</span>{' '}
            {activeMeta.doctrineSummary}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="cic-title text-sm font-bold text-cic-accent-bright">{def.name}</span>
          <CicBadge tone="muted">
            {def.shape === 'wedge' ? '2m Wedge' : def.gridW > 1 || def.gridH > 1 ? `${def.gridW * 2}m×${def.gridH * 2}m (${def.gridW}×${def.gridH})` : '2m×2m'}
          </CicBadge>
        </div>
        {def.summary.length > 0 && (
          <p className="mt-1 text-[11px] leading-snug text-slate-400">{def.summary}</p>
        )}
        {tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {tags.map((t) => (
              <CicBadge key={t} tone="accent" className="text-[9px]">{t}</CicBadge>
            ))}
          </div>
        )}
        <dl className="mt-2 grid grid-cols-2 gap-y-0.5 text-[11px] text-slate-300">
          <dt className="text-slate-400">Mass / Cost</dt>
          <dd className="whitespace-nowrap text-right tabular-nums text-slate-100">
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
          {cm !== undefined && (
            <>
              <dt className="text-slate-400">Countermeasure</dt>
              <dd className="text-right tabular-nums text-amber-200">
                {cm.cloudCount} clouds • {cm.decoyRadius_M} m • {Math.round(cm.spoofStrength * 100)}% spoof
              </dd>
              <dt className="text-slate-400">Cycle / Trigger</dt>
              <dd className="text-right tabular-nums text-slate-100">
                {cm.cooldownS.toFixed(1)}s • {cm.triggerRange_M} m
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
          <div className="mt-2.5 rounded-sm border border-amber-600/50 bg-amber-950/35 p-2 text-[10px]">
            <div className="flex items-center justify-between font-semibold text-amber-200">
              <span>TIER {def.techTier} LOCKED</span>
              <span>{intelPct}% Combat Intel</span>
            </div>
            <CicMeter ratio={intelPct / 100} tone="ok" className="mt-1" />
            <CicButton variant="warn" size="xs" disabled={!canAffordUnlock} onClick={() => onUnlockBlock?.(def.id)} className="mt-2 w-full font-bold">
              {intelGateBlocked ? 'Need >= 25% Rival Combat Intel' : `Unlock via R&D (${effectiveUnlockC} C)`}
            </CicButton>
          </div>
        )}
      </div>
    </CicPanel>
  );
}
