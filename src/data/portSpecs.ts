import type { PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';

export const PORT_UPGRADE_COSTS_C: Readonly<Record<1 | 2, number>> = {
  1: 320,
  2: 750,
};

export const PORT_CONVOY_BONUS_PER_STACK = 0.25;
export const PORT_CONVOY_MAX_STACKS = 3;
export const PORT_CONVOY_STACK_DURATION_S = 90;

export interface PortTypeSpec {
  readonly type: PortType;
  readonly label: string;
  readonly shortTag: string;
  readonly repairMultByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly localTradeBonusByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly harvesterCountByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly harvesterCargoCapByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly escortCostMult: number;
  readonly buildIntervalByTierS: Readonly<Record<1 | 2 | 3, number>>;
  readonly offscreenDefenseMult: number;
}

export const PORT_TYPE_SPECS: Readonly<Record<PortType, PortTypeSpec>> = {
  home: {
    type: 'home',
    label: 'Command HQ',
    shortTag: 'HQ',
    repairMultByTier: { 1: 2.0, 2: 2.5, 3: 3.0 },
    localTradeBonusByTier: { 1: 0, 2: 0.05, 3: 0.1 },
    harvesterCountByTier: { 1: 0, 2: 0, 3: 0 },
    harvesterCargoCapByTier: { 1: 0, 2: 0, 3: 0 },
    escortCostMult: 1.0,
    buildIntervalByTierS: { 1: 95, 2: 85, 3: 75 },
    offscreenDefenseMult: 1.35,
  },
  defense: {
    type: 'defense',
    label: 'Fortress Bastion',
    shortTag: 'DEF',
    repairMultByTier: { 1: 2.0, 2: 2.2, 3: 2.5 },
    localTradeBonusByTier: { 1: 0, 2: 0, 3: 0 },
    harvesterCountByTier: { 1: 0, 2: 0, 3: 0 },
    harvesterCargoCapByTier: { 1: 0, 2: 0, 3: 0 },
    escortCostMult: 1.0,
    buildIntervalByTierS: { 1: 0, 2: 0, 3: 0 },
    offscreenDefenseMult: 1.65,
  },
  trade: {
    type: 'trade',
    label: 'Trade Hub',
    shortTag: 'TRD',
    repairMultByTier: { 1: 2.0, 2: 2.2, 3: 2.5 },
    localTradeBonusByTier: { 1: 0.15, 2: 0.3, 3: 0.5 },
    harvesterCountByTier: { 1: 1, 2: 2, 3: 2 },
    harvesterCargoCapByTier: { 1: 60, 2: 95, 3: 140 },
    escortCostMult: 1.0,
    buildIntervalByTierS: { 1: 0, 2: 0, 3: 0 },
    offscreenDefenseMult: 1.0,
  },
  shipyard: {
    type: 'shipyard',
    label: 'Naval Shipyard',
    shortTag: 'YARD',
    repairMultByTier: { 1: 3.0, 2: 3.5, 3: 4.0 },
    localTradeBonusByTier: { 1: 0, 2: 0, 3: 0 },
    harvesterCountByTier: { 1: 0, 2: 0, 3: 0 },
    harvesterCargoCapByTier: { 1: 0, 2: 0, 3: 0 },
    escortCostMult: 0.8,
    buildIntervalByTierS: { 1: 45, 2: 55, 3: 70 },
    offscreenDefenseMult: 1.15,
  },
};

export type HomeCitadelStyle = 'nato_star' | 'soviet_bastion' | 'pacific_hex';

export interface HomeTurretMountSpec {
  readonly blockId: string;
  readonly ring: 'inner' | 'outer';
  readonly angleRad: number;
}

export interface HomePortLayoutSpec {
  readonly baseRadius_M: number;
  readonly citadelRadius_M: number;
  readonly innerTurretRing_M: number;
  readonly outerTurretRing_M: number;
  readonly citadelStyle: HomeCitadelStyle;
  readonly mountsByTier: Readonly<Record<1 | 2 | 3, readonly HomeTurretMountSpec[]>>;
}

export interface FactionPortDoctrine {
  readonly id: ArsenalFactionId;
  readonly homePort: HomePortLayoutSpec;
  readonly homeTurretBlockIds: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly defenseTurretBlockIds: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly turretHpByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly harvesterBlueprintId: string;
  readonly convoyEscortByTier: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly shipyardRosters: Readonly<Record<1 | 2 | 3, readonly (readonly string[])[]>>;
  readonly buildSpeedMult: number;
  readonly tradeIncomeMult: number;
  readonly turretHpMult: number;
}

const NATO_HOME_LAYOUT: HomePortLayoutSpec = {
  baseRadius_M: 86,
  citadelRadius_M: 15.5,
  innerTurretRing_M: 15.5,
  outerTurretRing_M: 34,
  citadelStyle: 'nato_star',
  mountsByTier: {
    1: [
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: 0 },
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: Math.PI },
      { blockId: 'core:turret_autocannon', ring: 'outer', angleRad: Math.PI * 0.5 },
      { blockId: 'nato:turret_57mm', ring: 'outer', angleRad: -Math.PI * 0.5 },
    ],
    2: [
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: 0 },
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: Math.PI },
      { blockId: 'nato:turret_57mm', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'nato:turret_57mm', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
    3: [
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: 0 },
      { blockId: 'nato:vls_harpoon', ring: 'inner', angleRad: Math.PI * 0.5 },
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: Math.PI },
      { blockId: 'nato:vls_harpoon', ring: 'inner', angleRad: -Math.PI * 0.5 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'nato:turret_railgun', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'nato:turret_railgun', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
  },
};

const NATO_DOCTRINE: FactionPortDoctrine = {
  id: 'nato',
  homePort: NATO_HOME_LAYOUT,
  homeTurretBlockIds: {
    1: ['core:turret_autocannon', 'nato:ciws_phalanx'],
    2: ['nato:turret_57mm', 'nato:ciws_phalanx'],
    3: ['core:turret_cannon', 'nato:turret_57mm', 'nato:ciws_phalanx'],
  },
  defenseTurretBlockIds: {
    1: ['core:turret_autocannon', 'nato:turret_57mm'],
    2: ['nato:turret_57mm', 'core:turret_cannon', 'nato:ciws_phalanx'],
    3: ['core:turret_cannon', 'nato:turret_railgun', 'nato:ciws_phalanx', 'nato:vls_harpoon'],
  },
  turretHpByTier: { 1: 180, 2: 260, 3: 340 },
  harvesterBlueprintId: 'nato:salvage_tender',
  convoyEscortByTier: {
    1: ['nato:salvage_tender'],
    2: ['nato:salvage_tender', 'core:gunboat_striker'],
    3: ['nato:salvage_tender', 'nato:visby_stealth'],
  },
  shipyardRosters: {
    1: [['core:gunboat_striker'], ['core:corvette_mk1']],
    2: [['nato:visby_stealth', 'core:gunboat_striker'], ['core:frigate_artillery']],
    3: [['nato:zumwalt_rail', 'nato:visby_stealth'], ['nato:aegis_destroyer', 'core:corvette_mk1']],
  },
  buildSpeedMult: 1.0,
  tradeIncomeMult: 1.0,
  turretHpMult: 1.0,
};

export const FACTION_PORT_DOCTRINES: Readonly<Record<ArsenalFactionId, FactionPortDoctrine>> = {
  nato: NATO_DOCTRINE,
  soviet: {
    ...NATO_DOCTRINE,
    id: 'soviet',
    homePort: { ...NATO_HOME_LAYOUT, baseRadius_M: 90, citadelStyle: 'soviet_bastion' },
    buildSpeedMult: 0.92,
    tradeIncomeMult: 0.95,
    turretHpMult: 1.25,
  },
  east_asia: {
    ...NATO_DOCTRINE,
    id: 'east_asia',
    homePort: { ...NATO_HOME_LAYOUT, baseRadius_M: 84, citadelStyle: 'pacific_hex' },
    buildSpeedMult: 1.12,
    tradeIncomeMult: 1.05,
    turretHpMult: 0.95,
  },
};

export function getPortTypeSpec(type: PortType): PortTypeSpec {
  return PORT_TYPE_SPECS[type];
}

export function getFactionPortDoctrine(faction: ArsenalFactionId): FactionPortDoctrine {
  return FACTION_PORT_DOCTRINES[faction];
}

export function getHomePortLayout(faction: ArsenalFactionId): HomePortLayoutSpec {
  return FACTION_PORT_DOCTRINES[faction].homePort;
}

export function getPortUpgradeCostC(tier: 1 | 2 | 3): number | null {
  if (tier === 1) return PORT_UPGRADE_COSTS_C[1];
  if (tier === 2) return PORT_UPGRADE_COSTS_C[2];
  return null;
}

export function getPortTurretBlockIds(
  portType: PortType,
  tier: 1 | 2 | 3,
  faction: ArsenalFactionId,
): readonly string[] {
  const doctrine = getFactionPortDoctrine(faction);
  if (portType === 'defense') return doctrine.defenseTurretBlockIds[tier];
  if (portType === 'home') return doctrine.homeTurretBlockIds[tier];
  return [];
}
