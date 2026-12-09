import { FactionMetaSchema } from '../../schemas/faction';
import { COALITION_BLOCKS } from './coalition';
import {
  COALITION_FLEET_TENDER_BLUEPRINT,
  COALITION_PIONEER_CUTTER_BLUEPRINT,
  COALITION_SALVAGE_TENDER_BLUEPRINT,
} from './coalitionBlueprints';
import type { FactionPack, FactionPortDoctrine, HomePortLayoutSpec } from './types';

const COALITION_HOME_LAYOUT: HomePortLayoutSpec = {
  baseRadius_M: 92,
  citadelRadius_M: 15.5,
  innerTurretRing_M: 15.5,
  outerTurretRing_M: 34,
  citadelStyle: 'pacific_hex',
  mountsByTier: {
    1: [
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: 0 },
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: Math.PI },
      { blockId: 'coalition:turret_35mm', ring: 'outer', angleRad: Math.PI * 0.5 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: -Math.PI * 0.5 },
    ],
    2: [
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: 0 },
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: Math.PI },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'coalition:turret_35mm', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'coalition:turret_35mm', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
    3: [
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: 0 },
      { blockId: 'coalition:vls_strike', ring: 'inner', angleRad: Math.PI * 0.5 },
      { blockId: 'coalition:ciws_guardian', ring: 'inner', angleRad: Math.PI },
      { blockId: 'coalition:vls_strike', ring: 'inner', angleRad: -Math.PI * 0.5 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'coalition:turret_105mm', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
  },
};

const COALITION_DOCTRINE: FactionPortDoctrine = {
  id: 'coalition',
  homePort: COALITION_HOME_LAYOUT,
  homeTurretBlockIds: {
    1: ['coalition:ciws_guardian', 'coalition:turret_35mm', 'coalition:turret_105mm'],
    2: ['coalition:ciws_guardian', 'coalition:turret_105mm', 'coalition:turret_35mm'],
    3: ['coalition:ciws_guardian', 'coalition:vls_strike', 'coalition:turret_105mm'],
  },
  defenseTurretBlockIds: {
    1: ['coalition:turret_35mm', 'coalition:turret_105mm'],
    2: ['coalition:turret_105mm', 'coalition:ciws_guardian'],
    3: ['coalition:turret_105mm', 'coalition:vls_strike', 'coalition:ciws_guardian'],
  },
  turretHpByTier: { 1: 185, 2: 265, 3: 350 },
  harvesterBlueprintId: 'coalition:salvage_tender',
  alliedPatrolBlueprintId: 'coalition:pioneer_cutter',
  convoyEscortByTier: {
    1: ['coalition:salvage_tender'],
    2: ['coalition:salvage_tender', 'coalition:pioneer_cutter'],
    3: ['coalition:salvage_tender', 'coalition:pioneer_cutter', 'coalition:fleet_tender'],
  },
  shipyardRosters: {
    1: [['coalition:pioneer_cutter']],
    2: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
    3: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
  },
  garrisonRosters: {
    1: [['coalition:pioneer_cutter']],
    2: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
    3: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
  },
  eliteRosters: {
    1: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
    2: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
    3: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
  },
  counterAttackRosters: {
    1: [['coalition:pioneer_cutter']],
    2: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
    3: [['coalition:pioneer_cutter', 'coalition:fleet_tender']],
  },
  buildSpeedMult: 1.0,
  tradeIncomeMult: 1.0,
  turretHpMult: 1.0,
};

export const COALITION_PACK: FactionPack = {
  meta: FactionMetaSchema.parse({
    id: 'coalition',
    code: 'CF-0 COALITION',
    name: 'Joint Task Force',
    subtitle: 'Co-op Master Faction Core',
    doctrineSummary: 'Adaptable starter fleet engineered to assimilate NATO, Northern, Pacific & Mod technologies into hybrid warships.',
    available: false,
    coopOnly: true,
    accentColor: 0x2dd4bf,
    secondaryColor: 0xfbbf24,
    playstyleTags: ['Master Faction', '50m Repair Aura', 'Cross-Tech Refits'],
    homePortName: 'Alpha Coalition Citadel',
    portNamePool: ['Coalition Relay', 'Joint Anchorage', 'Meridian Depot', 'Horizon Berth'],
    eliteNamePool: ['Coalition Vanguard', 'Joint Task Group'],
    visual: {
      hullBase: 0x293949,
      deck: 0x1d2b38,
      trim: 0x0d1620,
      camo: 'splinter',
      camoAlt: 0x34495e,
      edgeStyle: 'chined',
      engineTint: 0x2dd4bf,
      wakeTint: 0xccfbf1,
    },
  }),
  coreBlockId: 'coalition:command',
  blocks: COALITION_BLOCKS,
  blueprints: [
    COALITION_PIONEER_CUTTER_BLUEPRINT,
    COALITION_FLEET_TENDER_BLUEPRINT,
    COALITION_SALVAGE_TENDER_BLUEPRINT,
  ],
  starterShipIds: ['coalition:pioneer_cutter', 'coalition:fleet_tender'],
  harvesterBlueprintId: 'coalition:salvage_tender',
  arenaWaveIds: ['coalition:pioneer_cutter', 'coalition:fleet_tender'],
  portDoctrine: COALITION_DOCTRINE,
};
