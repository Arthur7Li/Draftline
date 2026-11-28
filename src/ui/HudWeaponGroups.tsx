import { getWeaponGroupMeta, WEAPON_GROUP_LIST } from '../data/weaponGroups';
import type { WeaponGroup } from '../schemas/blueprint';
import type { ReadonlyShipView } from '../sim/shipTypes';

export interface HudWeaponGroupSummary {
  readonly group: WeaponGroup;
  readonly count: number;
  readonly readyCount: number;
  readonly readinessRatio: number;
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

interface HudWeaponGroupsProps {
  readonly groups: readonly HudWeaponGroupSummary[];
  readonly fireGroupsMask: number;
}

export function HudWeaponGroups({ groups, fireGroupsMask }: HudWeaponGroupsProps) {
  return (
    <div className="mt-2 grid grid-cols-4 gap-1 border-t border-slate-800 pt-2 font-mono">
      {WEAPON_GROUP_LIST.map((grp) => {
        const meta = getWeaponGroupMeta(grp);
        const summary = groups.find((s) => s.group === grp);
        const count = summary?.count ?? 0;
        const ready = summary?.readyCount ?? 0;
        const pct = Math.round((summary?.readinessRatio ?? 0) * 100);
        const active =
          grp === 'auto' ? count > 0 : count > 0 && (fireGroupsMask & meta.bit) !== 0;

        return (
          <div
            key={String(grp)}
            style={{ borderColor: active ? meta.hex : undefined }}
            className={`rounded border px-1.5 py-1 transition ${
              count === 0
                ? 'border-slate-800/80 bg-slate-900/40 opacity-45'
                : active
                  ? 'bg-slate-900 shadow-inner'
                  : 'border-slate-700/80 bg-slate-900/85'
            }`}
          >
            <div className="flex items-center justify-between text-[9px] font-semibold">
              <span style={{ color: meta.hex }}>[{meta.badge}]</span>
              <span className="text-slate-300">{meta.keyHint}</span>
            </div>
            <div className="mt-0.5 text-[9px] tabular-nums text-slate-400">
              {ready}/{count} rdy
            </div>
            <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: meta.hex }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
