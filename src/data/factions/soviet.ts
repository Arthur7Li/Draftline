import { BlockDefSchema, type BlockDef } from '../../schemas/block';

const b = (def: Record<string, unknown>): BlockDef => BlockDefSchema.parse(def);

/**
 * Faction 2 — RF-2 NORTHERN (Soviet / Russian Red Fleet) Block Catalog.
 * Doctrine: Heavy ERA armor belts, twin-barrel artillery, RBU rocket mortars, nuclear drives,
 * 533mm torpedoes, and supersonic/two-stage saturation missiles.
 */
export const SOVIET_BLOCKS: readonly BlockDef[] = [
  b({
    id: 'soviet:command', name: 'Red Banner Citadel Core', category: 'core', shape: 'square',
    massT: 7.5, maxHp: 300, splashResist: 0.20, fillColor: 0x451519, strokeColor: 0xef4444,
    faction: 'soviet', emblem: 'soviet_core', pointCost: 0, unlockCost: 0, techTier: 1,
    summary: 'Heavy armored Red Fleet flagship citadel; anchors mass and high-durability regrowth.',
  }),
  // Structure (8 playable)
  b({
    id: 'soviet:hull_steel', name: 'Red-Deck Steel Hull', category: 'hull', shape: 'square',
    massT: 4.5, maxHp: 118, fillColor: 0x4a2321, strokeColor: 0x9ca3af,
    faction: 'soviet', paletteGroup: 'structure', pointCost: 4, unlockCost: 0, techTier: 1,
    summary: 'Thick welded Baltic-steel deckhouse with trademark red-ochre superstructure.',
  }),
  b({
    id: 'soviet:hull_wedge', name: 'Icebreaker Prow Wedge', category: 'hull', shape: 'wedge',
    massT: 2.3, maxHp: 90, fillColor: 0x4a2321, strokeColor: 0x9ca3af,
    faction: 'soviet', paletteGroup: 'structure', pointCost: 3, unlockCost: 0, techTier: 1,
    summary: 'Reinforced flared Arctic prow wedge (auto-fairs along bow and stern).',
  }),
  b({
    id: 'soviet:hull_casemate', name: 'Reinforced Casemate', category: 'hull', shape: 'square',
    massT: 5.5, maxHp: 165, splashResist: 0.15, fillColor: 0x3b1e20, strokeColor: 0xd97706,
    faction: 'soviet', paletteGroup: 'structure', pointCost: 7, unlockCost: 90, techTier: 1,
    summary: 'Ribbed internal bulkhead reducing HE blast spillover by 15%.',
  }),
  b({
    id: 'soviet:armor_belt', name: 'Kirov Belt Armor', category: 'armor', shape: 'square',
    massT: 9.0, maxHp: 280, splashResist: 0.25, fillColor: 0x374151, strokeColor: 0xf87171,
    faction: 'soviet', paletteGroup: 'structure', pointCost: 9, unlockCost: 0, techTier: 1,
    summary: 'Heavy Krupp-grade side belt absorbing punishing close-range broadsides.',
  }),
  b({
    id: 'soviet:armor_wedge', name: 'Sloped Ironclad Wedge', category: 'armor', shape: 'wedge',
    massT: 4.8, maxHp: 215, splashResist: 0.25, fillColor: 0x374151, strokeColor: 0xfca5a5,
    faction: 'soviet', paletteGroup: 'structure', pointCost: 7, unlockCost: 140, techTier: 2,
    summary: 'Heavy sloped steel glacis wedge deflecting frontal salvoes.',
  }),
  b({
    id: 'soviet:armor_era', name: 'Kontakt-5 ERA Belt', category: 'armor', shape: 'square',
    massT: 9.5, maxHp: 265, splashResist: 0.55, fillColor: 0x2c2927, strokeColor: 0xfb923c,
    faction: 'soviet', paletteGroup: 'structure', emblem: 'era_bricks', pointCost: 13, unlockCost: 260, techTier: 2,
    summary: 'Explosive Reactive Armor bricks blunting 55% of incoming HE & missile blast damage.',
  }),
  b({
    id: 'soviet:citadel_bunker', name: 'Bunker Citadel Block', category: 'armor', shape: 'square',
    massT: 12.0, maxHp: 440, splashResist: 0.40, fillColor: 0x241d1d, strokeColor: 0xe5e7eb,
    faction: 'soviet', paletteGroup: 'structure', emblem: 'citadel_hex', pointCost: 17, unlockCost: 500, techTier: 3,
    summary: 'Massive 440 HP battlecruiser citadel plating with 40% blast resistance.',
  }),
  b({
    id: 'soviet:repair_bulkhead', name: 'Bilge Damage Control', category: 'hull', shape: 'square',
    massT: 5.5, maxHp: 170, regrowBonus: 0.16, fillColor: 0x3f2321, strokeColor: 0x34d399,
    faction: 'soviet', paletteGroup: 'structure', emblem: 'repair_cross', pointCost: 13, unlockCost: 240, techTier: 2,
    summary: 'Flooding-control pumping station (+16% ship regrowth rate per compartment).',
  }),
  // Propulsion (4 playable)
  b({
    id: 'soviet:thruster_diesel', name: 'Zvezda M504 Diesel', category: 'thruster', shape: 'square',
    massT: 5.5, maxHp: 115, thrustKN: 295.0, fillColor: 0x2a181b, strokeColor: 0xfb923c,
    faction: 'soviet', paletteGroup: 'propulsion', pointCost: 11, unlockCost: 0, techTier: 1,
    summary: 'Rugged armored marine diesel pod with sturdy 115 HP casing.',
  }),
  b({
    id: 'soviet:thruster_cogag', name: 'COGAG Heavy Turbine', category: 'thruster', shape: 'square',
    massT: 9.5, maxHp: 165, thrustKN: 560.0, fillColor: 0x2d171c, strokeColor: 0xef4444,
    faction: 'soviet', paletteGroup: 'propulsion', emblem: 'gas_turbine', pointCost: 24, unlockCost: 340, techTier: 2,
    summary: 'High-torque cruiser gas turbine pushing heavy ironclad hulls.',
  }),
  b({
    id: 'soviet:thruster_maneuver', name: 'Shrouded Rudder Pod', category: 'thruster', shape: 'square',
    massT: 4.5, maxHp: 105, thrustKN: 210.0, fillColor: 0x2a181b, strokeColor: 0xfca5a5,
    faction: 'soviet', paletteGroup: 'propulsion', emblem: 'azimuth_pod', pointCost: 13, unlockCost: 150, techTier: 2,
    summary: 'Mount laterally (Q/E) to swing heavy broadsides onto target rapidly.',
  }),
  b({
    id: 'soviet:thruster_nuclear', name: 'KN-3 Nuclear Plant', category: 'thruster', shape: 'square',
    massT: 14.0, maxHp: 260, thrustKN: 860.0, fillColor: 0x2b1218, strokeColor: 0xfacc15,
    faction: 'soviet', paletteGroup: 'propulsion', emblem: 'nuclear_core', pointCost: 40, unlockCost: 680, techTier: 3,
    summary: 'Heavily shielded battlecruiser nuclear-steam propulsion generating 860 kN.',
  }),
  // Guns & CIWS (7 playable)
  b({
    id: 'soviet:turret_ak230', name: 'AK-230 Twin 30mm', category: 'turret', shape: 'square',
    massT: 5.8, maxHp: 135, fillColor: 0x3b1f1e, strokeColor: 0xf87171,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 16, unlockCost: 0, techTier: 1,
    summary: 'Classic twin-barrel 30mm rotary gun turret delivering twin high-ROF streams.',
    weapon: {
      cooldownS: 0.36, turnRateRadS: 4.4, muzzleSpeed_MS: 92, lifetimeS: 1.08, damage: 19,
      salvoCount: 2, salvoSpreadRad: 0.04, splashRadius_M: 0, impulseKNS: 9, spreadRad: 0.03,
      barrelLength_M: 1.35, color: 0xf87171, mountStyle: 'twin_gun', projectileStyle: 'tracer',
    },
  }),
  b({
    id: 'soviet:turret_ak725', name: 'AK-725 Twin 57mm', category: 'turret', shape: 'square',
    massT: 7.5, maxHp: 170, fillColor: 0x432020, strokeColor: 0xfb923c,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 22, unlockCost: 0, techTier: 1,
    summary: 'Twin water-cooled 57mm naval turret unleashing rhythmic paired HE salvos.',
    weapon: {
      cooldownS: 0.62, turnRateRadS: 2.9, muzzleSpeed_MS: 82, lifetimeS: 1.7, damage: 34,
      salvoCount: 2, salvoSpreadRad: 0.04, splashRadius_M: 1.4, impulseKNS: 24, spreadRad: 0.02,
      barrelLength_M: 1.55, color: 0xfb923c, mountStyle: 'twin_gun', projectileStyle: 'he_shell', preferredRange_M: 66,
    },
  }),
  b({
    id: 'soviet:rocket_rbu6000', name: 'RBU-6000 Rocket Mortar', category: 'turret', shape: 'square',
    massT: 7.0, maxHp: 155, fillColor: 0x451f19, strokeColor: 0xf59e0b,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 26, unlockCost: 140, techTier: 1,
    summary: 'Close-range 6-rocket ripple salvo saturating brawlers and blasting surfaced torpedoes.',
    weapon: {
      cooldownS: 2.8, turnRateRadS: 2.8, muzzleSpeed_MS: 58, lifetimeS: 1.15, damage: 32,
      burstCount: 6, burstIntervalS: 0.1, splashRadius_M: 2.8, impulseKNS: 28, spreadRad: 0.07,
      barrelLength_M: 1.15, color: 0xf59e0b, mountStyle: 'rocket_pod', projectileStyle: 'rocket',
      preferredRange_M: 52,
    },
  }),
  b({
    id: 'soviet:ciws_ak630', name: 'AK-630M2 Duet CIWS', category: 'turret', shape: 'square',
    massT: 5.2, maxHp: 130, fillColor: 0x2b1d20, strokeColor: 0xfacc15,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 28, unlockCost: 230, techTier: 2,
    summary: 'Twin 30mm Gatling dome throwing dense dual-tracer point-defense walls.',
    weapon: {
      cooldownS: 0.095, turnRateRadS: 6.4, muzzleSpeed_MS: 112, lifetimeS: 0.52, damage: 7,
      salvoCount: 2, salvoSpreadRad: 0.04, splashRadius_M: 0, impulseKNS: 2, spreadRad: 0.032,
      barrelLength_M: 1.2, color: 0xfef08a, mountStyle: 'ciws_dome', projectileStyle: 'ciws_tracer',
      pointDefense: true, preferredRange_M: 38,
    },
  }),
  b({
    id: 'soviet:turret_ak100', name: 'AK-100 100mm Rapid', category: 'turret', shape: 'square',
    massT: 8.8, maxHp: 195, fillColor: 0x3b2222, strokeColor: 0xfb7185,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 30, unlockCost: 270, techTier: 2,
    summary: 'High-rate 100mm automated turret delivering steady mid-range HE pounding.',
    weapon: {
      cooldownS: 0.68, turnRateRadS: 2.4, muzzleSpeed_MS: 76, lifetimeS: 1.95, damage: 64,
      splashRadius_M: 2.3, impulseKNS: 50, spreadRad: 0.015, barrelLength_M: 1.7, color: 0xfb7185,
      mountStyle: 'deck_gun', projectileStyle: 'he_shell', preferredRange_M: 86,
    },
  }),
  b({
    id: 'soviet:turret_ak130', name: 'AK-130 Twin 130mm', category: 'turret', shape: 'square',
    massT: 11.5, maxHp: 220, fillColor: 0x451a1c, strokeColor: 0xef4444,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 42, unlockCost: 350, techTier: 2,
    summary: 'Iconic double-barrel heavy destroyer battery unleashing twin 130mm HE shells.',
    weapon: {
      cooldownS: 1.45, turnRateRadS: 1.7, muzzleSpeed_MS: 68, lifetimeS: 2.2, damage: 78,
      salvoCount: 2, salvoSpreadRad: 0.03, splashRadius_M: 3.1, impulseKNS: 110, spreadRad: 0.015,
      barrelLength_M: 1.85, color: 0xef4444, mountStyle: 'twin_gun', projectileStyle: 'he_shell',
      preferredRange_M: 94,
    },
  }),
  b({
    id: 'soviet:turret_b38_180', name: 'SM-48 Twin 180mm Siege', category: 'turret', shape: 'square',
    massT: 14.5, maxHp: 255, fillColor: 0x3b1216, strokeColor: 0xf97316,
    faction: 'soviet', paletteGroup: 'guns', pointCost: 58, unlockCost: 740, techTier: 3,
    summary: 'Colossal cruiser twin 180mm siege cannon shattering blocks with 4.6 m HE shockwaves.',
    weapon: {
      cooldownS: 2.35, turnRateRadS: 1.2, muzzleSpeed_MS: 66, lifetimeS: 2.5, damage: 115,
      salvoCount: 2, salvoSpreadRad: 0.035, splashRadius_M: 4.6, impulseKNS: 145, spreadRad: 0.012,
      barrelLength_M: 2.0, color: 0xf97316, mountStyle: 'twin_gun', projectileStyle: 'he_shell',
      preferredRange_M: 105,
    },
  }),
  // Missiles, SAM & Torpedoes (5 playable)
  b({
    id: 'soviet:sam_kinzhal', name: '3K95 Kinzhal VLS SAM', category: 'turret', shape: 'square',
    massT: 6.2, maxHp: 145, fillColor: 0x261f29, strokeColor: 0x34d399,
    faction: 'soviet', paletteGroup: 'missiles', pointCost: 34, unlockCost: 310, techTier: 2,
    summary: 'Rotary drum AUTO anti-missile SAM; fires 2-burst flak interceptors against sea-skimmers.',
    weapon: {
      cooldownS: 2.0, turnRateRadS: 7.5, muzzleSpeed_MS: 88, lifetimeS: 1.2, damage: 30,
      burstCount: 2, burstIntervalS: 0.18, splashRadius_M: 3.1, impulseKNS: 4, spreadRad: 0.03,
      barrelLength_M: 0.5, color: 0x34d399, mountStyle: 'vls_hatch', projectileStyle: 'sam_interceptor',
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 5.2, homingRange_M: 115, pointDefense: true, antiMissileOnly: true,
      preferredRange_M: 60,
    },
  }),
  b({
    id: 'soviet:torp_533', name: 'Type-53 Heavy Torpedo', category: 'turret', shape: 'square',
    massT: 7.5, maxHp: 155, fillColor: 0x1a2c30, strokeColor: 0x2dd4bf,
    faction: 'soviet', paletteGroup: 'missiles', pointCost: 38, unlockCost: 360, techTier: 2,
    summary: 'Massive twin 533mm submarine-killer torpedoes (34 HP armored warheads, 4.5 m blast).',
    weapon: {
      cooldownS: 3.8, turnRateRadS: 1.8, muzzleSpeed_MS: 42, lifetimeS: 5.0, damage: 135,
      splashRadius_M: 4.5, impulseKNS: 145, spreadRad: 0.02, barrelLength_M: 1.35, color: 0x2dd4bf,
      mountStyle: 'torpedo_tubes', projectileStyle: 'torpedo', salvoCount: 2, salvoSpreadRad: 0.16,
      homingTurnRateRadS: 0.95, homingRange_M: 46, homingFovRad: 0.65,
      interceptable: true, projectileHp: 38, preferredRange_M: 115,
    },
  }),
  b({
    id: 'soviet:msl_moskit', name: 'P-270 Moskit Rack', category: 'turret', shape: 'square',
    massT: 8.5, maxHp: 165, fillColor: 0x3b1f24, strokeColor: 0xfb923c,
    faction: 'soviet', paletteGroup: 'missiles', pointCost: 42, unlockCost: 400, techTier: 2,
    summary: 'Inclined twin launcher firing 82 m/s supersonic sea-skimmers over islands.',
    weapon: {
      cooldownS: 3.1, turnRateRadS: 2.2, muzzleSpeed_MS: 92, lifetimeS: 3.5, damage: 108,
      splashRadius_M: 3.4, impulseKNS: 85, spreadRad: 0.03, barrelLength_M: 1.4, color: 0xfb923c,
      mountStyle: 'missile_rack', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.14, rippleIntervalS: 0.1,
      fliesOverLand: true, homingTurnRateRadS: 1.15, interceptable: true, projectileHp: 26,
      preferredRange_M: 165,
    },
  }),
  b({
    id: 'soviet:msl_oniks', name: 'P-800 Oniks (2-Stage)', category: 'turret', shape: 'square',
    massT: 9.0, maxHp: 175, fillColor: 0x361b22, strokeColor: 0xf43f5e,
    faction: 'soviet', paletteGroup: 'missiles', pointCost: 52, unlockCost: 660, techTier: 3,
    summary: '360-deg ramjet VLS cruising at 52 m/s then igniting 2x supersonic sprint inside 60 m.',
    weapon: {
      cooldownS: 3.2, turnRateRadS: 6.0, muzzleSpeed_MS: 60, lifetimeS: 5.8, damage: 120,
      splashRadius_M: 3.8, impulseKNS: 90, spreadRad: 0.03, barrelLength_M: 0.5, color: 0xf43f5e,
      mountStyle: 'vls_hatch', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.2, rippleIntervalS: 0.1,
      sprintRange_M: 65, sprintSpeedMult: 2.0, omniFire: true, fliesOverLand: true,
      homingTurnRateRadS: 1.75, interceptable: true, projectileHp: 26, preferredRange_M: 185,
    },
  }),
  b({
    id: 'soviet:msl_granit', name: 'P-700 Granit Battery', category: 'turret', shape: 'square',
    massT: 11.5, maxHp: 205, fillColor: 0x45151a, strokeColor: 0xef4444,
    faction: 'soviet', paletteGroup: 'missiles', pointCost: 68, unlockCost: 880, techTier: 3,
    summary: 'Heavy battlecruiser saturation rack firing 3 armored 36-HP supersonic shipwreckers.',
    weapon: {
      cooldownS: 4.0, turnRateRadS: 5.5, muzzleSpeed_MS: 74, lifetimeS: 5.4, damage: 140,
      splashRadius_M: 4.6, impulseKNS: 120, spreadRad: 0.04, barrelLength_M: 0.8, color: 0xef4444,
      mountStyle: 'missile_rack', projectileStyle: 'missile', salvoCount: 3, salvoSpreadRad: 0.24, rippleIntervalS: 0.11,
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 1.55, interceptable: true, projectileHp: 42,
      preferredRange_M: 210,
    },
  }),
];
