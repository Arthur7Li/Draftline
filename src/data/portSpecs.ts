import type { PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import { getFactionPack } from './factions/index';
import type {
  FactionPortDoctrine,
  HomeCitadelStyle,
  HomePortLayoutSpec,
  HomeTurretMountSpec,
} from './factions/types';

export type { FactionPortDoctrine, HomeCitadelStyle, HomePortLayoutSpec, HomeTurretMountSpec };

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

export function getPortTypeSpec(type: PortType): PortTypeSpec {
  return PORT_TYPE_SPECS[type];
}

export function getFactionPortDoctrine(faction: ArsenalFactionId): FactionPortDoctrine {
  return getFactionPack(faction).portDoctrine;
}

export function getHomePortLayout(faction: ArsenalFactionId): HomePortLayoutSpec {
  return getFactionPack(faction).portDoctrine.homePort;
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
