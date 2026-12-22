import { BlockDefSchema, type BlockDef } from '../../schemas/block';

const b = (def: Record<string, unknown>): BlockDef => BlockDefSchema.parse(def);

/**
 * Faction 3 — PF-3 PACIFIC (Pacific Combine: CN / JP / KR) Block Catalog.
 * Doctrine: Low-drag trimaran hulls, 3-round burst stealth turrets, Type 1130 + HQ-10 + LW-30
 * impenetrable PD, early YJ-83 missile craft, concentric UVLS (YJ-18), and YJ-21 hypersonics.
 */
export const EAST_ASIA_BLOCKS: readonly BlockDef[] = [
  b({
    id: 'pacific:command', name: 'Stealth AESA Mast Core', category: 'core', shape: 'square',
    massT: 5.0, maxHp: 230, regrowBonus: 0.08, fillColor: 0x103335, strokeColor: 0x10b981,
    faction: 'east_asia', emblem: 'pacific_core', pointCost: 0, unlockCost: 0, techTier: 1,
    summary: 'Lightweight integrated-mast flagship core aiding +8% modular damage control.',
  }),
  // Structure (8 playable)
  b({
    id: 'pacific:hull_stealth', name: 'Stealth Facet Hull', category: 'hull', shape: 'square',
    massT: 3.4, maxHp: 90, dragMult: 0.90, fillColor: 0x1c313b, strokeColor: 0x6ee7b7,
    faction: 'east_asia', paletteGroup: 'structure', pointCost: 4, unlockCost: 0, techTier: 1,
    summary: 'Clean faceted superstructure cell tuned for 10% lower hydrodynamic drag.',
  }),
  b({
    id: 'pacific:hull_wedge', name: 'Wave-Piercer Wedge', category: 'hull', shape: 'wedge',
    massT: 1.7, maxHp: 68, dragMult: 0.85, fillColor: 0x1c313b, strokeColor: 0x6ee7b7,
    faction: 'east_asia', paletteGroup: 'structure', pointCost: 3, unlockCost: 0, techTier: 1,
    summary: 'Sharp tumblehome bow/stern wedge slicing cleanly through chop (auto-fairs).',
  }),
  b({
    id: 'pacific:hull_trimaran', name: 'Trimaran Outrigger Hull', category: 'hull', shape: 'square',
    massT: 2.5, maxHp: 78, dragMult: 0.72, fillColor: 0x133b3d, strokeColor: 0x2dd4bf,
    faction: 'east_asia', paletteGroup: 'structure', emblem: 'trimaran_vane', pointCost: 6, unlockCost: 90, techTier: 1,
    summary: 'Slender outrigger hull cutting 28% water drag for unmatched flanking speed.',
  }),
  b({
    id: 'pacific:hull_trimaran_wedge', name: 'Trimaran Knife Wedge', category: 'hull', shape: 'wedge',
    massT: 1.3, maxHp: 58, dragMult: 0.70, fillColor: 0x133b3d, strokeColor: 0x2dd4bf,
    faction: 'east_asia', paletteGroup: 'structure', emblem: 'trimaran_vane', pointCost: 4, unlockCost: 70, techTier: 1,
    summary: 'Knife-edge outrigger wedge reducing hull drag by 30%.',
  }),
  b({
    id: 'pacific:armor_ceramic', name: 'Ceramic-Ti Armor', category: 'armor', shape: 'square',
    massT: 6.8, maxHp: 215, splashResist: 0.20, fillColor: 0x283845, strokeColor: 0xa7f3d0,
    faction: 'east_asia', paletteGroup: 'structure', pointCost: 8, unlockCost: 0, techTier: 1,
    summary: 'Lightweight titanium-ceramic composite bulkhead absorbing 20% splash spillover.',
  }),
  b({
    id: 'pacific:armor_wedge', name: 'Chined Ceramic Wedge', category: 'armor', shape: 'wedge',
    massT: 3.6, maxHp: 170, splashResist: 0.20, fillColor: 0x283845, strokeColor: 0x34d399,
    faction: 'east_asia', paletteGroup: 'structure', pointCost: 6, unlockCost: 135, techTier: 2,
    summary: 'Angled ceramic glacis wedge shielding nimble destroyer bows.',
  }),
  b({
    id: 'pacific:citadel_composite', name: 'AESA Citadel Bulkhead', category: 'armor', shape: 'square',
    massT: 9.2, maxHp: 320, splashResist: 0.30, fillColor: 0x172b34, strokeColor: 0xd1fae5,
    faction: 'east_asia', paletteGroup: 'structure', emblem: 'citadel_hex', pointCost: 14, unlockCost: 470, techTier: 3,
    summary: 'Reinforced dual-layer UVLS & CIC citadel frame with 30% blast damping.',
  }),
  b({
    id: 'pacific:nanofab_bay', name: 'Modular Repair Bay', category: 'hull', shape: 'square',
    massT: 4.2, maxHp: 125, regrowBonus: 0.24, fillColor: 0x113638, strokeColor: 0x10b981,
    faction: 'east_asia', paletteGroup: 'structure', emblem: 'repair_cross', pointCost: 15, unlockCost: 250, techTier: 2,
    summary: 'Modular hull-printer & damage-control bay accelerating regrowth by +24%.',
  }),
  // Propulsion (4 playable)
  b({
    id: 'pacific:thruster_pumpjet', name: 'Stealth Pumpjet', category: 'thruster', shape: 'square',
    massT: 4.5, maxHp: 85, thrustKN: 285.0, fillColor: 0x0f2d32, strokeColor: 0x10b981,
    faction: 'east_asia', paletteGroup: 'propulsion', pointCost: 10, unlockCost: 0, techTier: 1,
    summary: 'Low-cavitation shrouded pumpjet offering agile gimbal thrust.',
  }),
  b({
    id: 'pacific:thruster_hybrid', name: 'CODLAG Hybrid Turbine', category: 'thruster', shape: 'square',
    massT: 7.8, maxHp: 130, thrustKN: 515.0, fillColor: 0x0d2b31, strokeColor: 0x2dd4bf,
    faction: 'east_asia', paletteGroup: 'propulsion', emblem: 'gas_turbine', pointCost: 22, unlockCost: 330, techTier: 2,
    summary: 'Combined diesel-electric-gas propulsion unit balancing mass and crisp acceleration.',
  }),
  b({
    id: 'pacific:thruster_vector', name: '360 Vector Rim-Pod', category: 'thruster', shape: 'square',
    massT: 3.5, maxHp: 80, thrustKN: 215.0, fillColor: 0x103335, strokeColor: 0x5eead4,
    faction: 'east_asia', paletteGroup: 'propulsion', emblem: 'azimuth_pod', pointCost: 12, unlockCost: 155, techTier: 2,
    summary: 'Ultralight hubless bow/stern rim-thruster (Q/E) for razor-sharp evasion.',
  }),
  b({
    id: 'pacific:thruster_ieps', name: 'QC280 Dual-Shaft IEPS', category: 'thruster', shape: 'square',
    massT: 10.5, maxHp: 165, thrustKN: 780.0, fillColor: 0x0b262d, strokeColor: 0x34d399,
    faction: 'east_asia', paletteGroup: 'propulsion', emblem: 'gas_turbine', pointCost: 35, unlockCost: 630, techTier: 3,
    summary: 'High-efficiency cruiser integrated electric drive pushing 780 kN.',
  }),
  // Guns & CIWS (7 playable)
  b({
    id: 'pacific:turret_30mm_hjp', name: 'H/PJ-17 30mm Burst', category: 'turret', shape: 'square',
    massT: 5.0, maxHp: 110, fillColor: 0x14323b, strokeColor: 0x34d399,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 15, unlockCost: 0, techTier: 1,
    summary: 'Stabilized 30mm stealth turret firing sharp 2-round bursts.',
    weapon: {
      cooldownS: 0.42, turnRateRadS: 4.8, muzzleSpeed_MS: 98, lifetimeS: 1.04, damage: 21,
      burstCount: 2, burstIntervalS: 0.08, splashRadius_M: 0, impulseKNS: 9, spreadRad: 0.022,
      barrelLength_M: 1.35, color: 0x34d399, mountStyle: 'autocannon', projectileStyle: 'tracer',
    },
  }),
  b({
    id: 'pacific:turret_76mm_burst', name: 'H/PJ-26 76mm Rapid', category: 'turret', shape: 'square',
    massT: 6.8, maxHp: 145, fillColor: 0x173840, strokeColor: 0x2dd4bf,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 21, unlockCost: 0, techTier: 1,
    summary: 'Faceted 76mm DP gun spitting 3-round high-velocity bursts against agile raiders.',
    weapon: {
      cooldownS: 0.92, turnRateRadS: 3.6, muzzleSpeed_MS: 94, lifetimeS: 1.75, damage: 34,
      burstCount: 3, burstIntervalS: 0.11, splashRadius_M: 1.4, impulseKNS: 24, spreadRad: 0.015,
      barrelLength_M: 1.55, color: 0x2dd4bf, mountStyle: 'deck_gun', projectileStyle: 'he_shell',
      preferredRange_M: 74,
    },
  }),
  b({
    id: 'pacific:ciws_type1130', name: 'Type 1130 11-Barrel CIWS', category: 'turret', shape: 'square',
    massT: 5.0, maxHp: 115, fillColor: 0x162933, strokeColor: 0xfacc15,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 27, unlockCost: 260, techTier: 2,
    summary: '11,000-RPM 11-barrel rotary dome throwing an unmatched bullet wall against missiles.',
    weapon: {
      cooldownS: 0.045, turnRateRadS: 7.4, muzzleSpeed_MS: 128, lifetimeS: 0.52, damage: 7,
      splashRadius_M: 0, impulseKNS: 2, spreadRad: 0.02, barrelLength_M: 1.25, color: 0xfef08a,
      mountStyle: 'ciws_dome', projectileStyle: 'ciws_tracer', pointDefense: true, preferredRange_M: 42,
    },
  }),
  b({
    id: 'pacific:turret_100mm', name: 'Type 100 Stealth 100mm', category: 'turret', shape: 'square',
    massT: 7.8, maxHp: 165, fillColor: 0x193842, strokeColor: 0x5eead4,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 29, unlockCost: 280, techTier: 2,
    summary: 'Stealth-cupola 100mm gun firing crisp 2-round medium-caliber HE salvos.',
    weapon: {
      cooldownS: 1.15, turnRateRadS: 2.8, muzzleSpeed_MS: 88, lifetimeS: 1.9, damage: 52,
      burstCount: 2, burstIntervalS: 0.14, splashRadius_M: 2.1, impulseKNS: 42, spreadRad: 0.012,
      barrelLength_M: 1.7, color: 0x5eead4, mountStyle: 'deck_gun', projectileStyle: 'he_shell',
      preferredRange_M: 88,
    },
  }),
  b({
    id: 'pacific:turret_130mm', name: 'H/PJ-45 130mm Turret', category: 'turret', shape: 'square',
    massT: 9.2, maxHp: 185, fillColor: 0x1e303c, strokeColor: 0xf59e0b,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 34, unlockCost: 340, techTier: 2,
    summary: 'Modern destroyer main gun combining fast traverse with 3.2 m HE craters.',
    weapon: {
      cooldownS: 1.05, turnRateRadS: 2.1, muzzleSpeed_MS: 74, lifetimeS: 2.2, damage: 92,
      splashRadius_M: 3.2, impulseKNS: 82, spreadRad: 0.012, barrelLength_M: 1.8, color: 0xf59e0b,
      mountStyle: 'deck_gun', projectileStyle: 'he_shell', preferredRange_M: 94,
    },
  }),
  b({
    id: 'pacific:turret_em_coil', name: 'Type-X Rapid Coilgun', category: 'turret', shape: 'square',
    massT: 10.5, maxHp: 185, fillColor: 0x0f2f3b, strokeColor: 0x10b981,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 50, unlockCost: 660, techTier: 3,
    summary: 'Fast-cycling electromagnetic coilgun piercing 1 armor block every 1.35 s.',
    weapon: {
      cooldownS: 1.35, turnRateRadS: 1.9, muzzleSpeed_MS: 155, lifetimeS: 1.35, damage: 118,
      pierceCount: 1, splashRadius_M: 1.0, impulseKNS: 95, spreadRad: 0.005, barrelLength_M: 1.9,
      color: 0x10b981, mountStyle: 'railgun', projectileStyle: 'rail_slug', preferredRange_M: 108,
    },
  }),
  b({
    id: 'pacific:ciws_laser', name: 'LW-30 Optical PD Turret', category: 'turret', shape: 'square',
    massT: 6.0, maxHp: 120, fillColor: 0x0f2b2e, strokeColor: 0x67e8f9,
    faction: 'east_asia', paletteGroup: 'guns', pointCost: 42, unlockCost: 640, techTier: 3,
    summary: 'Instantaneous 240 m/s optical PD beam vaporizing incoming missiles & close targets.',
    weapon: {
      cooldownS: 0.14, turnRateRadS: 10.0, muzzleSpeed_MS: 240, lifetimeS: 0.34, damage: 18,
      splashRadius_M: 0, impulseKNS: 1, spreadRad: 0.004, barrelLength_M: 0.9, color: 0x67e8f9,
      mountStyle: 'laser_lens', projectileStyle: 'laser_bolt', pointDefense: true, preferredRange_M: 46,
    },
  }),
  // Missiles & Torpedoes (5 playable)
  b({
    id: 'pacific:msl_yj83', name: 'YJ-83 Stealth Rack', category: 'turret', shape: 'square',
    massT: 6.5, maxHp: 130, fillColor: 0x18303b, strokeColor: 0xfb923c,
    faction: 'east_asia', paletteGroup: 'missiles', pointCost: 30, unlockCost: 180, techTier: 1,
    summary: 'Early Tier-1 missile-catamaran box launcher firing 2 island-overflying sea-skimmers.',
    weapon: {
      cooldownS: 2.9, turnRateRadS: 2.8, muzzleSpeed_MS: 70, lifetimeS: 3.8, damage: 74,
      splashRadius_M: 2.8, impulseKNS: 45, spreadRad: 0.04, barrelLength_M: 1.0, color: 0xfb923c,
      mountStyle: 'missile_rack', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.2, rippleIntervalS: 0.09,
      fliesOverLand: true, homingTurnRateRadS: 1.55, interceptable: true, projectileHp: 18,
      preferredRange_M: 140,
    },
  }),
  b({
    id: 'pacific:sam_hq10', name: 'HQ-10 Flaming Arrow SAM', category: 'turret', shape: 'square',
    massT: 5.5, maxHp: 125, fillColor: 0x132b34, strokeColor: 0x34d399,
    faction: 'east_asia', paletteGroup: 'missiles', pointCost: 34, unlockCost: 300, techTier: 2,
    summary: '3-burst AUTO anti-missile SAM pod swatting dense incoming missile & torpedo salvos.',
    weapon: {
      cooldownS: 2.1, turnRateRadS: 8.5, muzzleSpeed_MS: 96, lifetimeS: 1.1, damage: 26,
      burstCount: 3, burstIntervalS: 0.13, splashRadius_M: 2.6, impulseKNS: 3, spreadRad: 0.03,
      barrelLength_M: 0.85, color: 0x6ee7b7, mountStyle: 'rocket_pod', projectileStyle: 'sam_interceptor',
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 6.0, homingRange_M: 115, pointDefense: true, antiMissileOnly: true,
      preferredRange_M: 64,
    },
  }),
  b({
    id: 'pacific:torp_yu8', name: 'Yu-8 Fast Acoustic Torp', category: 'turret', shape: 'square',
    massT: 6.2, maxHp: 125, fillColor: 0x103036, strokeColor: 0x2dd4bf,
    faction: 'east_asia', paletteGroup: 'missiles', pointCost: 36, unlockCost: 380, techTier: 2,
    summary: 'High-speed 50 m/s twin acoustic torpedoes with widened 58 m seeker cone.',
    weapon: {
      cooldownS: 3.0, turnRateRadS: 2.6, muzzleSpeed_MS: 58, lifetimeS: 3.8, damage: 82,
      splashRadius_M: 3.3, impulseKNS: 95, spreadRad: 0.02, barrelLength_M: 1.25, color: 0x2dd4bf,
      mountStyle: 'torpedo_tubes', projectileStyle: 'torpedo', salvoCount: 2, salvoSpreadRad: 0.18,
      homingTurnRateRadS: 1.35, homingRange_M: 58, homingFovRad: 0.82,
      interceptable: true, projectileHp: 26, preferredRange_M: 115,
    },
  }),
  b({
    id: 'pacific:uvls_yj18', name: 'UVLS YJ-18 Dual-Stage', category: 'turret', shape: 'square',
    massT: 8.2, maxHp: 155, fillColor: 0x15283a, strokeColor: 0xf472b6,
    faction: 'east_asia', paletteGroup: 'missiles', pointCost: 52, unlockCost: 640, techTier: 3,
    summary: 'Concentric 360-deg UVLS cruising stealthily at 50 m/s then bursting 2.1x supersonic inside 55 m.',
    weapon: {
      cooldownS: 3.0, turnRateRadS: 6.5, muzzleSpeed_MS: 58, lifetimeS: 6.2, damage: 114,
      splashRadius_M: 3.4, impulseKNS: 75, spreadRad: 0.03, barrelLength_M: 0.45, color: 0xf472b6,
      mountStyle: 'uvls_cell', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.2, rippleIntervalS: 0.09,
      sprintRange_M: 62, sprintSpeedMult: 2.1, omniFire: true, fliesOverLand: true,
      homingTurnRateRadS: 1.85, interceptable: true, projectileHp: 24, preferredRange_M: 190,
    },
  }),
  b({
    id: 'pacific:uvls_yj21', name: 'UVLS YJ-21 Hypersonic', category: 'turret', shape: 'square',
    massT: 9.8, maxHp: 170, fillColor: 0x1d1e38, strokeColor: 0xe879f9,
    faction: 'east_asia', paletteGroup: 'missiles', pointCost: 66, unlockCost: 900, techTier: 3,
    summary: 'Over-island 135 m/s maneuvering hypersonic anti-ship dart piercing outer armor.',
    weapon: {
      cooldownS: 3.6, turnRateRadS: 6.5, muzzleSpeed_MS: 145, lifetimeS: 2.85, damage: 195,
      pierceCount: 1, splashRadius_M: 3.6, impulseKNS: 115, spreadRad: 0.015, barrelLength_M: 0.45,
      color: 0xe879f9, mountStyle: 'uvls_cell', projectileStyle: 'hypersonic', salvoCount: 1,
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 1.5, interceptable: true, projectileHp: 30,
      preferredRange_M: 225,
    },
  }),
];
