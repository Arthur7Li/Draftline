import { getWeaponGroupMeta, WEAPON_GROUP_LIST } from '../data/weaponGroups';
import type { WeaponGroup } from '../schemas/blueprint';
import type { ReadonlyShipView } from '../sim/shipTypes';
import { CicMeter } from './theme/CicMeter';

export interface HudWeaponGroupSummary {
  readonly group: WeaponGroup;
  readonly count: number;
  readonly readyCount: number;
  readonly readinessRatio: number;
}

export interface HudCountermeasureSummary {
  readonly count: number;
  readonly readyCount: number;
  readonly readinessRatio: number;
  readonly nextCooldownS: number;
}

export function summarizeShipWeaponGroups(ship: ReadonlyShipView): HudWeaponGroupSummary[] {
  return WEAPON_GROUP_LIST.map((group) => {
    let count = 0;
    let readyCount = 0;
    let ratioSum = 0;
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive || slot.def.weapon === undefined || slot.fireGroup !== group) continue;
      count += 1;
      const cd = slot.def.weapon.cooldownS;
      ratioSum += cd > 0 ? Math.max(0, 1 - slot.weaponCooldownS / cd) : 1;
      if (slot.weaponCooldownS <= 0.01) readyCount += 1;
    }
    return { group, count, readyCount, readinessRatio: count > 0 ? ratioSum / count : 0 };
  });
}

export function summarizeShipCountermeasures(ship: ReadonlyShipView): HudCountermeasureSummary {
  let count = 0;
  let readyCount = 0;
  let ratioSum = 0;
  let nextCooldownS = Infinity;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const slot = ship.slots[i];
    const cm = slot?.def.utility?.countermeasure;
    if (slot === undefined || !slot.alive || cm === undefined) continue;
    count += 1;
    ratioSum += cm.cooldownS > 0 ? Math.max(0, 1 - slot.weaponCooldownS / cm.cooldownS) : 1;
    if (slot.weaponCooldownS <= 0.01) {
      readyCount += 1;
      nextCooldownS = 0;
    } else if (slot.weaponCooldownS < nextCooldownS) {
      nextCooldownS = slot.weaponCooldownS;
    }
  }
  return {
    count,
    readyCount,
    readinessRatio: count > 0 ? ratioSum / count : 0,
    nextCooldownS: Number.isFinite(nextCooldownS) ? nextCooldownS : 0,
  };
}

interface HudWeaponGroupsProps {
  readonly groups: readonly HudWeaponGroupSummary[];
  readonly fireGroupsMask: number;
  readonly countermeasures: HudCountermeasureSummary;
  readonly lockedTargetName: string | null;
  readonly rangeRingsEnabled: boolean;
  readonly onDeployCountermeasures: () => void;
  readonly onClearTargetLock: () => void;
  readonly onToggleRangeRings: () => void;
}

export function HudWeaponGroups({
  groups,
  fireGroupsMask,
  countermeasures,
  lockedTargetName,
  rangeRingsEnabled,
  onDeployCountermeasures,
  onClearTargetLock,
  onToggleRangeRings,
}: HudWeaponGroupsProps) {
  const cmReady = countermeasures.readyCount > 0;
  return (
    <>
      <div className="mt-2 grid grid-cols-4 gap-1 border-t border-cic-line/70 pt-2">
        {WEAPON_GROUP_LIST.map((grp) => {
          const meta = getWeaponGroupMeta(grp);
          const summary = groups.find((s) => s.group === grp);
          const count = summary?.count ?? 0;
          const ready = summary?.readyCount ?? 0;
          const active =
            grp === 'auto' ? count > 0 : count > 0 && (fireGroupsMask & meta.bit) !== 0;

          return (
            <div
              key={String(grp)}
              style={{ borderColor: active ? meta.hex : undefined }}
              className={`rounded-sm border px-1.5 py-1 transition ${
                count === 0
                  ? 'border-cic-line/40 bg-cic-bg/45 opacity-45'
                  : active
                    ? 'bg-cic-elevated/90 shadow-inner'
                    : 'border-cic-line/80 bg-cic-bg/85'
              }`}
            >
              <div className="flex items-center justify-between text-[9px] font-semibold">
                <span className="cic-title" style={{ color: meta.hex }}>[{meta.badge}]</span>
                <span className="text-slate-300">{meta.keyHint}</span>
              </div>
              <div className="mt-0.5 text-[9px] tabular-nums text-slate-400">
                {ready}/{count} rdy
              </div>
              <CicMeter ratio={summary?.readinessRatio ?? 0} colorHex={meta.hex} heightClass="h-1" className="mt-0.5" />
            </div>
          );
        })}
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={onDeployCountermeasures}
          disabled={!cmReady}
          className={`cursor-pointer rounded-sm border px-1.5 py-1 text-left transition ${
            countermeasures.count === 0
              ? 'border-cic-line/40 bg-cic-bg/45 opacity-45'
              : cmReady
                ? 'border-amber-400/70 bg-amber-950/35 hover:bg-amber-900/45'
                : 'border-cic-line/80 bg-cic-bg/80'
          }`}
        >
          <div className="flex items-center justify-between text-[9px] font-semibold">
            <span className="cic-title text-amber-300">CM</span>
            <span className="text-slate-300">[F]</span>
          </div>
          <div className="truncate text-[9px] tabular-nums text-slate-300">
            {countermeasures.count === 0 ? 'NONE' : cmReady ? `${countermeasures.readyCount}/${countermeasures.count} rdy` : `${countermeasures.nextCooldownS.toFixed(0)}s`}
          </div>
          <CicMeter ratio={countermeasures.readinessRatio} colorHex="#fde68a" heightClass="h-1" className="mt-0.5" />
        </button>

        <button
          type="button"
          disabled={lockedTargetName === null}
          title={lockedTargetName !== null ? 'Click or press Shift+T to clear lock' : 'Hover enemy & press T to lock'}
          onClick={onClearTargetLock}
          className={`rounded-sm border px-1.5 py-1 text-left transition ${
            lockedTargetName !== null
              ? 'cursor-pointer border-red-400/70 bg-red-950/40 hover:bg-red-900/45'
              : 'cursor-default border-cic-line/80 bg-cic-bg/60 opacity-75'
          }`}
        >
          <div className="flex items-center justify-between text-[9px] font-semibold">
            <span className={lockedTargetName !== null ? 'cic-title text-red-300' : 'cic-title text-slate-400'}>LOCK</span>
            <span className="text-slate-300">[T]</span>
          </div>
          <div className="truncate text-[9px] text-slate-200">{lockedTargetName ?? 'CURSOR'}</div>
        </button>

        <button
          type="button"
          onClick={onToggleRangeRings}
          className={`cursor-pointer rounded-sm border px-1.5 py-1 text-left transition ${
            rangeRingsEnabled
              ? 'border-cyan-400/70 bg-cyan-950/45 hover:bg-cyan-900/50'
              : 'border-cic-line/80 bg-cic-bg/80 hover:bg-cic-elevated/80'
          }`}
        >
          <div className="flex items-center justify-between text-[9px] font-semibold">
            <span className={rangeRingsEnabled ? 'cic-title text-cyan-300' : 'cic-title text-slate-400'}>RINGS</span>
            <span className="text-slate-300">[X]</span>
          </div>
          <div className="text-[9px] text-slate-200">{rangeRingsEnabled ? 'ON' : 'OFF'}</div>
        </button>
      </div>
    </>
  );
}
