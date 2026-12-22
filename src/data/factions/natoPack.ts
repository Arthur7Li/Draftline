import { FactionMetaSchema } from '../../schemas/faction';
import { NATO_BLOCKS } from './nato';
import { NATO_HEAVY_BLOCKS } from './natoHeavy';
import {
  AEGIS_DESTROYER_BLUEPRINT,
  SALVAGE_TENDER_BLUEPRINT,
  TICONDEROGA_CRUISER_BLUEPRINT,
  VISBY_STEALTH_BLUEPRINT,
  ZUMWALT_RAIL_BLUEPRINT,
} from './natoBlueprints';
import type { FactionPack, FactionPortDoctrine, HomePortLayoutSpec } from './types';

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
      { blockId: 'nato:searam_pd', ring: 'inner', angleRad: Math.PI },
      { blockId: 'nato:turret_76mm_otomat', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'nato:turret_76mm_otomat', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'core:turret_cannon', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
    3: [
      { blockId: 'nato:ciws_phalanx', ring: 'inner', angleRad: 0 },
      { blockId: 'nato:vls_essm', ring: 'inner', angleRad: Math.PI * 0.5 },
      { blockId: 'nato:searam_pd', ring: 'inner', angleRad: Math.PI },
      { blockId: 'nato:vls_tomahawk', ring: 'inner', angleRad: -Math.PI * 0.5 },
      { blockId: 'nato:turret_ags_155', ring: 'outer', angleRad: Math.PI * 0.25 },
      { blockId: 'nato:turret_railgun', ring: 'outer', angleRad: Math.PI * 0.75 },
      { blockId: 'nato:turret_ags_155', ring: 'outer', angleRad: Math.PI * 1.25 },
      { blockId: 'nato:turret_railgun', ring: 'outer', angleRad: Math.PI * 1.75 },
    ],
  },
};

const NATO_DOCTRINE: FactionPortDoctrine = {
  id: 'nato',
  homePort: NATO_HOME_LAYOUT,
  homeTurretBlockIds: {
    1: ['nato:ciws_phalanx', 'core:turret_autocannon', 'nato:turret_57mm'],
    2: ['nato:ciws_phalanx', 'nato:searam_pd', 'nato:turret_76mm_otomat', 'core:turret_cannon'],
    3: ['nato:ciws_phalanx', 'nato:vls_essm', 'nato:searam_pd', 'nato:vls_tomahawk', 'nato:turret_ags_155', 'nato:turret_railgun'],
  },
  defenseTurretBlockIds: {
    1: ['core:turret_autocannon', 'nato:turret_57mm'],
    2: ['nato:turret_76mm_otomat', 'core:turret_cannon', 'nato:searam_pd'],
    3: ['nato:turret_ags_155', 'nato:turret_railgun', 'nato:ciws_phalanx', 'nato:searam_pd', 'nato:vls_tomahawk'],
  },
  turretHpByTier: { 1: 180, 2: 260, 3: 340 },
  harvesterBlueprintId: 'nato:salvage_tender',
  alliedPatrolBlueprintId: 'core:gunboat_striker',
  convoyEscortByTier: {
    1: ['nato:salvage_tender'],
    2: ['nato:salvage_tender', 'core:gunboat_striker'],
    3: ['nato:salvage_tender', 'nato:visby_stealth'],
  },
  shipyardRosters: {
    1: [['core:gunboat_striker'], ['nato:visby_stealth']],
    2: [['nato:visby_stealth', 'core:gunboat_striker'], ['core:frigate_artillery']],
    3: [['nato:zumwalt_rail', 'nato:visby_stealth'], ['nato:ticonderoga_cruiser', 'core:corvette_mk1']],
  },
  garrisonRosters: {
    1: [['core:gunboat_striker', 'core:gunboat_striker']],
    2: [['core:corvette_mk1', 'nato:visby_stealth'], ['core:frigate_artillery', 'core:gunboat_striker']],
    3: [['nato:zumwalt_rail', 'core:corvette_mk1'], ['nato:aegis_destroyer', 'nato:visby_stealth']],
  },
  eliteRosters: {
    1: [['nato:visby_stealth', 'core:gunboat_striker']],
    2: [['nato:zumwalt_rail', 'nato:visby_stealth']],
    3: [['nato:ticonderoga_cruiser', 'nato:aegis_destroyer'], ['nato:ticonderoga_cruiser', 'nato:zumwalt_rail', 'nato:visby_stealth']],
  },
  counterAttackRosters: {
    1: [['nato:visby_stealth', 'core:gunboat_striker']],
    2: [['core:frigate_artillery', 'nato:visby_stealth']],
    3: [['nato:ticonderoga_cruiser', 'nato:aegis_destroyer'], ['nato:zumwalt_rail', 'nato:aegis_destroyer', 'nato:visby_stealth']],
  },
  buildSpeedMult: 1.0,
  tradeIncomeMult: 1.0,
  turretHpMult: 1.0,
};

export const NATO_PACK: FactionPack = {
  meta: FactionMetaSchema.parse({
    id: 'nato',
    code: 'TF-1 NATO',
    name: 'Atlantic Alliance',
    subtitle: 'Western / NATO Naval Systems',
    doctrineSummary: 'Precision 155mm/32MJ piercing railguns, layered Phalanx+SeaRAM PD, Mk 41 Harpoon/Tomahawk VLS & repair bays.',
    available: true,
    accentColor: 0x38bdf8,
    secondaryColor: 0x60a5fa,
    playstyleTags: ['Piercing Railguns', 'Layered SeaRAM PD', 'Tomahawk VLS'],
    homePortName: 'Alpha Home Harbor',
    portNamePool: [
      'Bravo Outpost', 'Kestrel Anchorage', 'Trident Cay', 'Ironclad Cove',
      'Vanguard Reef', 'Corsair Sound', 'Sentinel Haven', 'Meridian Point',
      'Aegis Berth', 'Sovereign Shoal', 'Osprey Strait', 'Halcyon Basin',
    ],
    eliteNamePool: [
      'TF Vanguard Agent', 'Apex Rail Hunter', 'Aegis Hunter-Killer',
      'Task Force Nemesis', 'Trident Enforcer', 'Phantom Strike Grp',
    ],
    visual: {
      hullBase: 0x334b63,
      deck: 0x26384a,
      trim: 0x0f1b29,
      camo: 'splinter',
      camoAlt: 0x43607c,
      edgeStyle: 'chined',
      engineTint: 0x38bdf8,
      wakeTint: 0xe0f2fe,
    },
  }),
  coreBlockId: 'core:command',
  blocks: [...NATO_BLOCKS, ...NATO_HEAVY_BLOCKS],
  blueprints: [
    VISBY_STEALTH_BLUEPRINT,
    ZUMWALT_RAIL_BLUEPRINT,
    AEGIS_DESTROYER_BLUEPRINT,
    TICONDEROGA_CRUISER_BLUEPRINT,
    SALVAGE_TENDER_BLUEPRINT,
  ],
  starterShipIds: ['core:gunboat_striker', 'core:starter_keel'],
  harvesterBlueprintId: 'nato:salvage_tender',
  arenaWaveIds: ['core:gunboat_striker', 'core:corvette_mk1', 'nato:visby_stealth', 'core:frigate_artillery', 'nato:zumwalt_rail', 'nato:ticonderoga_cruiser'],
  portDoctrine: NATO_DOCTRINE,
};
