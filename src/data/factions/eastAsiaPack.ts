import { FactionMetaSchema } from '../../schemas/faction';
import { EAST_ASIA_BLOCKS } from './eastAsia';
import { EAST_ASIA_HEAVY_BLOCKS } from './eastAsiaHeavy';
import {
  HAYABUSA_SKIFF_BLUEPRINT,
  MOGAMI_FRIGATE_BLUEPRINT,
  PACIFIC_DRONE_TENDER_BLUEPRINT,
  SEJONG_AEGIS_BLUEPRINT,
  TYPE022_CATAMARAN_BLUEPRINT,
  TYPE055_CRUISER_BLUEPRINT,
  TYPE056_CORVETTE_BLUEPRINT,
} from './eastAsiaBlueprints';
import type { FactionPack, FactionPortDoctrine, HomePortLayoutSpec } from './types';

const PACIFIC_HOME_LAYOUT: HomePortLayoutSpec = {
  baseRadius_M: 84,
  citadelRadius_M: 15.0,
  innerTurretRing_M: 15.0,
  outerTurretRing_M: 33,
  citadelStyle: 'pacific_hex',
  mountsByTier: {
    1: [
      { blockId: 'pacific:ciws_type1130', ring: 'inner', angleRad: 0 },
      { blockId: 'pacific:ciws_type1130', ring: 'inner', angleRad: Math.PI },
      { blockId: 'pacific:turret_30mm_hjp', ring: 'outer', angleRad: Math.PI * 0.5 },
      { blockId: 'pacific:turret_76mm_burst', ring: 'outer', angleRad: -Math.PI * 0.5 },
    ],
    2: [
      { blockId: 'pacific:ciws_type1130', ring: 'inner', angleRad: 0 },
      { blockId: 'pacific:sam_hq10', ring: 'inner', angleRad: Math.PI },
      { blockId: 'pacific:turret_100mm', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'pacific:turret_130mm', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'pacific:turret_100mm', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'pacific:turret_130mm', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
    3: [
      { blockId: 'pacific:ciws_type1130', ring: 'inner', angleRad: 0 },
      { blockId: 'pacific:uvls_yj18', ring: 'inner', angleRad: Math.PI * 0.5 },
      { blockId: 'pacific:sam_hq10', ring: 'inner', angleRad: Math.PI },
      { blockId: 'pacific:ciws_laser', ring: 'inner', angleRad: -Math.PI * 0.5 },
      { blockId: 'pacific:turret_130mm', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'pacific:turret_em_coil', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'pacific:turret_130mm', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'pacific:turret_em_coil', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
  },
};

const PACIFIC_DOCTRINE: FactionPortDoctrine = {
  id: 'east_asia',
  homePort: PACIFIC_HOME_LAYOUT,
  homeTurretBlockIds: {
    1: ['pacific:ciws_type1130', 'pacific:turret_30mm_hjp', 'pacific:turret_76mm_burst'],
    2: ['pacific:ciws_type1130', 'pacific:sam_hq10', 'pacific:turret_100mm', 'pacific:turret_130mm'],
    3: ['pacific:ciws_type1130', 'pacific:uvls_yj18', 'pacific:sam_hq10', 'pacific:ciws_laser', 'pacific:turret_130mm', 'pacific:turret_em_coil'],
  },
  defenseTurretBlockIds: {
    1: ['pacific:turret_76mm_burst', 'pacific:msl_yj83'],
    2: ['pacific:turret_130mm', 'pacific:ciws_type1130', 'pacific:sam_hq10'],
    3: ['pacific:turret_em_coil', 'pacific:uvls_yj18', 'pacific:ciws_laser', 'pacific:sam_hq10'],
  },
  turretHpByTier: { 1: 180, 2: 260, 3: 340 },
  harvesterBlueprintId: 'pacific:drone_tender',
  alliedPatrolBlueprintId: 'pacific:hayabusa_skiff',
  convoyEscortByTier: {
    1: ['pacific:drone_tender'],
    2: ['pacific:drone_tender', 'pacific:hayabusa_skiff'],
    3: ['pacific:drone_tender', 'pacific:type056_corvette'],
  },
  shipyardRosters: {
    1: [['pacific:hayabusa_skiff'], ['pacific:type022_catamaran']],
    2: [['pacific:type056_corvette', 'pacific:hayabusa_skiff'], ['pacific:mogami_frigate']],
    3: [['pacific:sejong_aegis', 'pacific:type056_corvette'], ['pacific:type055_cruiser', 'pacific:type022_catamaran']],
  },
  garrisonRosters: {
    1: [['pacific:hayabusa_skiff', 'pacific:hayabusa_skiff']],
    2: [['pacific:type056_corvette', 'pacific:type022_catamaran'], ['pacific:mogami_frigate', 'pacific:hayabusa_skiff']],
    3: [['pacific:sejong_aegis', 'pacific:type022_catamaran'], ['pacific:type055_cruiser', 'pacific:type056_corvette']],
  },
  eliteRosters: {
    1: [['pacific:type056_corvette', 'pacific:hayabusa_skiff']],
    2: [['pacific:mogami_frigate', 'pacific:type056_corvette']],
    3: [['pacific:type055_cruiser', 'pacific:sejong_aegis'], ['pacific:type055_cruiser', 'pacific:mogami_frigate']],
  },
  counterAttackRosters: {
    1: [['pacific:type022_catamaran', 'pacific:hayabusa_skiff']],
    2: [['pacific:mogami_frigate', 'pacific:type056_corvette']],
    3: [['pacific:type055_cruiser', 'pacific:type056_corvette', 'pacific:type022_catamaran'], ['pacific:sejong_aegis', 'pacific:mogami_frigate']],
  },
  buildSpeedMult: 1.12,
  tradeIncomeMult: 1.05,
  turretHpMult: 0.95,
};

export const EAST_ASIA_PACK: FactionPack = {
  meta: FactionMetaSchema.parse({
    id: 'east_asia',
    code: 'PF-3 PACIFIC',
    name: 'Pacific Combine',
    subtitle: 'East Asian Naval Systems (CN / JP / KR)',
    doctrineSummary: 'Low-drag trimaran hulls, 3-round burst stealth guns, Type 1130 + HQ-10 + LW-30 PD wall & YJ-21 hypersonic UVLS.',
    available: true,
    accentColor: 0x10b981,
    secondaryColor: 0x2dd4bf,
    playstyleTags: ['Trimaran Speed', 'Type 1130 + Laser PD', 'Hypersonic UVLS'],
    homePortName: 'Yokosuka-Zhoushan Hub',
    portNamePool: [
      'Busan Anchorage', 'Sasebo Berth', 'Ningbo Basin', 'Jeju Outpost',
      'Yokosuka Quay', 'Qingdao Pier', 'Maizuru Sound', 'Xiamen Cay',
      'Jinhae Reach', 'Dalian Dock', 'Ominato Haven', 'Yulin Atoll',
    ],
    eliteNamePool: [
      'Renhai Spearhead', 'Kongo Interceptor', 'East Sea Phantom',
      'Kuroshio Strike Grp', 'Sejong Vanguard', 'Dragon Hypersonic Grp',
    ],
    visual: {
      hullBase: 0x64748b,
      deck: 0x475569,
      trim: 0x1b2634,
      camo: 'digital',
      camoAlt: 0x8093a8,
      edgeStyle: 'rounded',
      engineTint: 0x2dd4bf,
      wakeTint: 0xd1fae5,
    },
  }),
  coreBlockId: 'pacific:command',
  blocks: [...EAST_ASIA_BLOCKS, ...EAST_ASIA_HEAVY_BLOCKS],
  blueprints: [
    HAYABUSA_SKIFF_BLUEPRINT,
    TYPE022_CATAMARAN_BLUEPRINT,
    PACIFIC_DRONE_TENDER_BLUEPRINT,
    TYPE056_CORVETTE_BLUEPRINT,
    MOGAMI_FRIGATE_BLUEPRINT,
    SEJONG_AEGIS_BLUEPRINT,
    TYPE055_CRUISER_BLUEPRINT,
  ],
  starterShipIds: ['pacific:type022_catamaran', 'pacific:hayabusa_skiff'],
  harvesterBlueprintId: 'pacific:drone_tender',
  arenaWaveIds: ['pacific:hayabusa_skiff', 'pacific:type022_catamaran', 'pacific:type056_corvette', 'pacific:mogami_frigate', 'pacific:sejong_aegis', 'pacific:type055_cruiser'],
  portDoctrine: PACIFIC_DOCTRINE,
};
