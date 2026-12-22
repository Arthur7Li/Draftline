import { FactionMetaSchema } from '../../schemas/faction';
import { SOVIET_BLOCKS } from './soviet';
import { SOVIET_HEAVY_BLOCKS } from './sovietHeavy';
import {
  GRISHA_PATROL_BLUEPRINT,
  KIROV_BATTLECRUISER_BLUEPRINT,
  OSA_GUNBOAT_BLUEPRINT,
  SLAVA_CRUISER_BLUEPRINT,
  SOVIET_BARGE_TENDER_BLUEPRINT,
  SOVREMENNY_DD_BLUEPRINT,
  TARANTUL_CORVETTE_BLUEPRINT,
} from './sovietBlueprints';
import type { FactionPack, FactionPortDoctrine, HomePortLayoutSpec } from './types';

const SOVIET_HOME_LAYOUT: HomePortLayoutSpec = {
  baseRadius_M: 90,
  citadelRadius_M: 16.5,
  innerTurretRing_M: 16.5,
  outerTurretRing_M: 36,
  citadelStyle: 'soviet_bastion',
  mountsByTier: {
    1: [
      { blockId: 'soviet:ciws_ak630', ring: 'inner', angleRad: 0 },
      { blockId: 'soviet:ciws_ak630', ring: 'inner', angleRad: Math.PI },
      { blockId: 'soviet:turret_ak230', ring: 'outer', angleRad: Math.PI * 0.5 },
      { blockId: 'soviet:turret_ak725', ring: 'outer', angleRad: -Math.PI * 0.5 },
    ],
    2: [
      { blockId: 'soviet:ciws_ak630', ring: 'inner', angleRad: 0 },
      { blockId: 'soviet:sam_kinzhal', ring: 'inner', angleRad: Math.PI },
      { blockId: 'soviet:turret_ak100', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'soviet:turret_ak130', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'soviet:turret_ak100', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'soviet:turret_ak130', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
    3: [
      { blockId: 'soviet:ciws_ak630', ring: 'inner', angleRad: 0 },
      { blockId: 'soviet:msl_granit', ring: 'inner', angleRad: Math.PI * 0.5 },
      { blockId: 'soviet:sam_kinzhal', ring: 'inner', angleRad: Math.PI },
      { blockId: 'soviet:msl_granit', ring: 'inner', angleRad: -Math.PI * 0.5 },
      { blockId: 'soviet:turret_ak130', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'soviet:turret_b38_180', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'soviet:turret_ak130', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'soviet:turret_b38_180', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
  },
};

const SOVIET_DOCTRINE: FactionPortDoctrine = {
  id: 'soviet',
  homePort: SOVIET_HOME_LAYOUT,
  homeTurretBlockIds: {
    1: ['soviet:ciws_ak630', 'soviet:turret_ak230', 'soviet:turret_ak725'],
    2: ['soviet:ciws_ak630', 'soviet:sam_kinzhal', 'soviet:turret_ak100', 'soviet:turret_ak130'],
    3: ['soviet:ciws_ak630', 'soviet:msl_granit', 'soviet:sam_kinzhal', 'soviet:turret_ak130', 'soviet:turret_b38_180'],
  },
  defenseTurretBlockIds: {
    1: ['soviet:turret_ak230', 'soviet:turret_ak725'],
    2: ['soviet:turret_ak130', 'soviet:ciws_ak630', 'soviet:sam_kinzhal'],
    3: ['soviet:turret_b38_180', 'soviet:msl_granit', 'soviet:ciws_ak630', 'soviet:sam_kinzhal'],
  },
  turretHpByTier: { 1: 180, 2: 260, 3: 340 },
  harvesterBlueprintId: 'soviet:barge_tender',
  alliedPatrolBlueprintId: 'soviet:osa_gunboat',
  convoyEscortByTier: {
    1: ['soviet:barge_tender'],
    2: ['soviet:barge_tender', 'soviet:osa_gunboat'],
    3: ['soviet:barge_tender', 'soviet:grisha_patrol'],
  },
  shipyardRosters: {
    1: [['soviet:osa_gunboat'], ['soviet:tarantul_corvette']],
    2: [['soviet:grisha_patrol', 'soviet:osa_gunboat'], ['soviet:sovremenny_dd']],
    3: [['soviet:slava_cruiser', 'soviet:grisha_patrol'], ['soviet:kirov_battlecruiser', 'soviet:tarantul_corvette']],
  },
  garrisonRosters: {
    1: [['soviet:osa_gunboat', 'soviet:osa_gunboat']],
    2: [['soviet:grisha_patrol', 'soviet:tarantul_corvette'], ['soviet:sovremenny_dd', 'soviet:osa_gunboat']],
    3: [['soviet:slava_cruiser', 'soviet:tarantul_corvette'], ['soviet:kirov_battlecruiser', 'soviet:grisha_patrol']],
  },
  eliteRosters: {
    1: [['soviet:grisha_patrol', 'soviet:osa_gunboat']],
    2: [['soviet:sovremenny_dd', 'soviet:grisha_patrol']],
    3: [['soviet:kirov_battlecruiser', 'soviet:grisha_patrol', 'soviet:tarantul_corvette'], ['soviet:kirov_battlecruiser', 'soviet:sovremenny_dd']],
  },
  counterAttackRosters: {
    1: [['soviet:tarantul_corvette', 'soviet:osa_gunboat']],
    2: [['soviet:sovremenny_dd', 'soviet:grisha_patrol']],
    3: [['soviet:kirov_battlecruiser', 'soviet:slava_cruiser'], ['soviet:slava_cruiser', 'soviet:sovremenny_dd']],
  },
  buildSpeedMult: 0.92,
  tradeIncomeMult: 0.95,
  turretHpMult: 1.25,
};

export const SOVIET_PACK: FactionPack = {
  meta: FactionMetaSchema.parse({
    id: 'soviet',
    code: 'RF-2 NORTHERN',
    name: 'Northern Red Fleet',
    subtitle: 'Soviet / Russian Naval Systems',
    doctrineSummary: 'Kontakt-5 ERA armor belts, twin 130/180mm artillery, RBU-6000 ripple mortars, 533mm torpedoes & supersonic Granit/Oniks salvos.',
    available: true,
    accentColor: 0xef4444,
    secondaryColor: 0xf97316,
    playstyleTags: ['Kontakt-5 ERA', 'Twin 180mm Siege', 'Supersonic Salvos'],
    homePortName: 'Severomorsk Bastion',
    portNamePool: [
      'Murmansk Dock', 'Kronstadt Redoubt', 'Arkhangelsk Quay', 'Kaliningrad Berth',
      'Kola Anchorage', 'Volga Outpost', 'Barents Watch', 'Petropavlovsk Pier',
      'Sevastopol Cove', 'Novorossiysk Yard', 'White Sea Point', 'Kamchatka Atoll',
    ],
    eliteNamePool: [
      'Red Banner Strike', 'Severny Heavy Grp', 'Kirov Hunter-Killer',
      'Arctic Bear Squadron', 'Granit Vanguard', 'Typhoon Enforcer',
    ],
    visual: {
      hullBase: 0x4b4240,
      deck: 0x5c342f,
      trim: 0x231918,
      camo: 'dazzle',
      camoAlt: 0x6b3a33,
      edgeStyle: 'slab',
      engineTint: 0xf97316,
      wakeTint: 0xfef2f2,
    },
  }),
  coreBlockId: 'soviet:command',
  blocks: [...SOVIET_BLOCKS, ...SOVIET_HEAVY_BLOCKS],
  blueprints: [
    OSA_GUNBOAT_BLUEPRINT,
    TARANTUL_CORVETTE_BLUEPRINT,
    SOVIET_BARGE_TENDER_BLUEPRINT,
    GRISHA_PATROL_BLUEPRINT,
    SOVREMENNY_DD_BLUEPRINT,
    SLAVA_CRUISER_BLUEPRINT,
    KIROV_BATTLECRUISER_BLUEPRINT,
  ],
  starterShipIds: ['soviet:tarantul_corvette', 'soviet:osa_gunboat'],
  harvesterBlueprintId: 'soviet:barge_tender',
  arenaWaveIds: ['soviet:osa_gunboat', 'soviet:tarantul_corvette', 'soviet:grisha_patrol', 'soviet:sovremenny_dd', 'soviet:slava_cruiser', 'soviet:kirov_battlecruiser'],
  portDoctrine: SOVIET_DOCTRINE,
};
