import type { BlockDef } from '../schemas/block';
import type { WeaponGroup } from '../schemas/blueprint';

export const ALL_MANUAL_GROUPS_MASK = 0b111;

export const WEAPON_GROUP_LIST: readonly WeaponGroup[] = [1, 2, 3, 'auto'];

export interface WeaponGroupMeta {
  readonly group: WeaponGroup;
  readonly badge: string;
  readonly keyHint: string;
  readonly shortLabel: string;
  readonly label: string;
  readonly color: number;
  readonly hex: string;
  readonly bit: number;
}

const GROUP_META_MAP: Record<string, WeaponGroupMeta> = {
  '1': {
    group: 1,
    badge: '1',
    keyHint: 'LMB',
    shortLabel: 'Primary',
    label: 'Grp 1 • Primary (LMB)',
    color: 0x38bdf8,
    hex: '#38bdf8',
    bit: 1,
  },
  '2': {
    group: 2,
    badge: '2',
    keyHint: 'RMB',
    shortLabel: 'Missiles',
    label: 'Grp 2 • Missiles (RMB)',
    color: 0xf59e0b,
    hex: '#f59e0b',
    bit: 2,
  },
  '3': {
    group: 3,
    badge: '3',
    keyHint: 'SPC',
    shortLabel: 'Torpedoes',
    label: 'Grp 3 • Tertiary (Space)',
    color: 0xa855f7,
    hex: '#a855f7',
    bit: 4,
  },
  auto: {
    group: 'auto',
    badge: 'A',
    keyHint: 'AUTO',
    shortLabel: 'Auto/PD',
    label: 'AUTO • Point-Defense',
    color: 0x10b981,
    hex: '#10b981',
    bit: 0,
  },
};

export function getWeaponGroupMeta(group: WeaponGroup): WeaponGroupMeta {
  const key = String(group);
  const found = GROUP_META_MAP[key];
  if (found !== undefined) return found;
  const fallback = GROUP_META_MAP['1'];
  if (fallback === undefined) throw new Error('Missing Group 1 metadata.');
  return fallback;
}

export function getDefaultWeaponGroup(def: BlockDef): WeaponGroup {
  const w = def.weapon;
  if (w === undefined) return 1;
  if (w.pointDefense || w.projectileStyle === 'sam_interceptor') return 'auto';
  if (w.projectileStyle === 'missile' || w.projectileStyle === 'hypersonic') return 2;
  if (w.projectileStyle === 'torpedo' || w.projectileStyle === 'rocket') return 3;
  return 1;
}

export function resolveBlockWeaponGroup(def: BlockDef, explicit?: WeaponGroup): WeaponGroup {
  if (def.weapon === undefined) return 1;
  return explicit ?? getDefaultWeaponGroup(def);
}

export function cycleWeaponGroup(group: WeaponGroup): WeaponGroup {
  if (group === 1) return 2;
  if (group === 2) return 3;
  if (group === 3) return 'auto';
  return 1;
}

export function weaponGroupToBit(group: WeaponGroup): number {
  if (group === 1) return 1;
  if (group === 2) return 2;
  if (group === 3) return 4;
  return 0;
}

export function formatDrydockBlockTag(def: BlockDef, locked: boolean, effectiveC: number, intelPct: number): string {
  if (locked) {
    return intelPct > 0 ? `Locked • ${effectiveC} C (${intelPct}%)` : `Locked • ${effectiveC} C`;
  }
  const sizePrefix = def.gridW > 1 || def.gridH > 1 ? `[${def.gridW}×${def.gridH}] ` : '';
  const cm = def.utility?.countermeasure;
  if (cm !== undefined) {
    const label = cm.affects === 'torpedo' ? 'Torp Decoy' : cm.affects === 'both' ? 'Chaff/Decoy' : 'Chaff Pod';
    return `${sizePrefix}${label} • ${def.pointCost} P`;
  }
  if (def.thrustKN > 0) return `${sizePrefix}${def.thrustKN} kN • ${def.pointCost} P`;
  const w = def.weapon;
  if (w !== undefined) {
    if (w.projectileStyle === 'sam_interceptor') return `${sizePrefix}SAM PD ×${w.burstCount} • ${def.pointCost} P`;
    if (w.pointDefense) return `${sizePrefix}${w.projectileStyle === 'laser_bolt' ? 'Laser PD' : 'CIWS Auto'} • ${def.pointCost} P`;
    if (w.projectileStyle === 'hypersonic') return `${sizePrefix}Hypersonic • ${def.pointCost} P`;
    if (w.projectileStyle === 'missile') return `${sizePrefix}Msl ×${w.salvoCount} • ${def.pointCost} P`;
    if (w.projectileStyle === 'rocket') return `${sizePrefix}Rkt ×${w.burstCount} • ${def.pointCost} P`;
    if (w.projectileStyle === 'torpedo') return `${sizePrefix}Torp ×${w.salvoCount} • ${def.pointCost} P`;
    const mult = w.burstCount > 1 && w.salvoCount > 1
      ? `×${w.salvoCount * w.burstCount}`
      : w.burstCount > 1 ? `×${w.burstCount}` : w.salvoCount > 1 ? `×${w.salvoCount}` : '';
    return `${sizePrefix}${w.damage}${mult} dmg • ${def.pointCost} P`;
  }
  return `${sizePrefix}${def.massT}t • ${def.maxHp} HP • ${def.pointCost} P`;
}
