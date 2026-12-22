import { BlockDefSchema, type BlockDef } from '../../schemas/block';

const b = (def: Record<string, unknown>): BlockDef => BlockDefSchema.parse(def);

/**
 * Co-op Starter Faction — CF-0 COALITION (Joint Task Force) Block Catalog.
 * Compact, versatile starter kit designed to assimilate NATO, Northern, Pacific & Mod blocks.
 */
export const COALITION_BLOCKS: readonly BlockDef[] = [
  b({
    id: 'coalition:command', name: 'Joint Coalition CIC Core', category: 'core', shape: 'square',
    massT: 5.2, maxHp: 240, regrowBonus: 0.06, fillColor: 0x162b38, strokeColor: 0x2dd4bf,
    faction: 'coalition', emblem: 'aegis_core', pointCost: 0, unlockCost: 0, techTier: 1,
    summary: 'Modular Joint Task Force flagship CIC (+6% regrowth) compatible with all assimilated hulls.',
  }),
  // Structure (4 playable)
  b({
    id: 'coalition:hull_modular', name: 'Modular Alloy Hull', category: 'hull', shape: 'square',
    massT: 3.5, maxHp: 95, fillColor: 0x243444, strokeColor: 0x2dd4bf,
    faction: 'coalition', paletteGroup: 'structure', pointCost: 4, unlockCost: 0, techTier: 1,
    summary: 'Standardized welded composite hull cell bridging multi-faction refits.',
  }),
  b({
    id: 'coalition:wedge_modular', name: 'Modular Bow Wedge', category: 'hull', shape: 'wedge',
    massT: 1.8, maxHp: 70, fillColor: 0x243444, strokeColor: 0x2dd4bf,
    faction: 'coalition', paletteGroup: 'structure', pointCost: 3, unlockCost: 0, techTier: 1,
    summary: 'Chined modular hull wedge (2 solid sides; auto-fairs cleanly).',
  }),
  b({
    id: 'coalition:armor_bulkhead', name: 'Coalition Bulkhead Armor', category: 'armor', shape: 'square',
    massT: 7.0, maxHp: 225, splashResist: 0.15, fillColor: 0x334155, strokeColor: 0xfbbf24,
    faction: 'coalition', paletteGroup: 'structure', pointCost: 8, unlockCost: 0, techTier: 1,
    summary: 'Reinforced laminated steel bulkhead absorbing 15% HE blast spillover.',
  }),
  b({
    id: 'coalition:repair_bay', name: 'Fleet Repair Bay', category: 'hull', shape: 'square',
    massT: 4.4, maxHp: 130, regrowBonus: 0.22, fillColor: 0x13383c, strokeColor: 0x34d399,
    faction: 'coalition', paletteGroup: 'structure', emblem: 'repair_cross', pointCost: 14, unlockCost: 0, techTier: 1,
    summary: 'Damage-control bay boosting self regrowth (+22%) and projecting a 50 m Co-op Squad Repair Aura.',
  }),
  // Propulsion (2 playable)
  b({
    id: 'coalition:thruster_marine', name: 'Joint Waterjet Drive', category: 'thruster', shape: 'square',
    massT: 4.8, maxHp: 90, thrustKN: 295.0, fillColor: 0x132b3b, strokeColor: 0x2dd4bf,
    faction: 'coalition', paletteGroup: 'propulsion', pointCost: 10, unlockCost: 0, techTier: 1,
    summary: 'Reliable 295 kN steerable pumpjet with +/-30 deg gimbal vectoring.',
  }),
  b({
    id: 'coalition:thruster_azimuth', name: 'Coalition Azimuth Pod', category: 'thruster', shape: 'square',
    massT: 3.6, maxHp: 85, thrustKN: 210.0, fillColor: 0x102838, strokeColor: 0x5eead4,
    faction: 'coalition', paletteGroup: 'propulsion', emblem: 'azimuth_pod', pointCost: 12, unlockCost: 0, techTier: 1,
    summary: 'Mount sideways (Q/E) near bow or stern for crisp zero-speed maneuvering.',
  }),
  // Guns & CIWS (3 playable)
  b({
    id: 'coalition:turret_35mm', name: '35mm Dual-Purpose Gun', category: 'turret', shape: 'square',
    massT: 5.2, maxHp: 115, fillColor: 0x1c3140, strokeColor: 0x2dd4bf,
    faction: 'coalition', paletteGroup: 'guns', pointCost: 14, unlockCost: 0, techTier: 1,
    summary: 'Rapid stabilized 35mm autocannon effective against patrol raiders and light hulls.',
    weapon: {
      cooldownS: 0.22, turnRateRadS: 4.4, muzzleSpeed_MS: 96, lifetimeS: 1.05, damage: 24,
      splashRadius_M: 0, impulseKNS: 10, spreadRad: 0.026, barrelLength_M: 1.35, color: 0x2dd4bf,
      mountStyle: 'autocannon', projectileStyle: 'tracer',
    },
  }),
  b({
    id: 'coalition:turret_105mm', name: '105mm Naval Deck Gun', category: 'turret', shape: 'square',
    massT: 7.4, maxHp: 155, fillColor: 0x263544, strokeColor: 0xfbbf24,
    faction: 'coalition', paletteGroup: 'guns', pointCost: 22, unlockCost: 0, techTier: 1,
    summary: 'Balanced 105mm HE turret cracking armored gunboats and port coastal batteries.',
    weapon: {
      cooldownS: 1.05, turnRateRadS: 2.9, muzzleSpeed_MS: 90, lifetimeS: 1.75, damage: 64,
      splashRadius_M: 2.2, impulseKNS: 36, spreadRad: 0.016, barrelLength_M: 1.7, color: 0xfbbf24,
      mountStyle: 'deck_gun', projectileStyle: 'he_shell', preferredRange_M: 82,
    },
  }),
  b({
    id: 'coalition:ciws_guardian', name: 'Guardian 20mm CIWS', category: 'turret', shape: 'square',
    massT: 4.4, maxHp: 105, fillColor: 0x1e293b, strokeColor: 0xfacc15,
    faction: 'coalition', paletteGroup: 'guns', pointCost: 22, unlockCost: 0, techTier: 1,
    summary: 'Autonomous rotary point-defense dome intercepting incoming missiles & surfaced torpedoes.',
    weapon: {
      cooldownS: 0.065, turnRateRadS: 6.6, muzzleSpeed_MS: 116, lifetimeS: 0.52, damage: 8,
      splashRadius_M: 0, impulseKNS: 2, spreadRad: 0.026, barrelLength_M: 1.15, color: 0xfef08a,
      mountStyle: 'ciws_dome', projectileStyle: 'ciws_tracer', pointDefense: true, preferredRange_M: 38,
    },
  }),
  // Missiles & Torps (2 playable)
  b({
    id: 'coalition:vls_strike', name: 'Coalition Strike VLS', category: 'turret', shape: 'square',
    massT: 6.0, maxHp: 135, fillColor: 0x1f2d3d, strokeColor: 0x38bdf8,
    faction: 'coalition', paletteGroup: 'missiles', pointCost: 24, unlockCost: 0, techTier: 1,
    summary: '360-deg modular VLS firing 2-round over-island homing anti-ship missiles.',
    weapon: {
      cooldownS: 2.9, turnRateRadS: 8.0, muzzleSpeed_MS: 54, lifetimeS: 2.9, damage: 52,
      splashRadius_M: 2.5, impulseKNS: 24, spreadRad: 0.04, barrelLength_M: 0.65, color: 0x38bdf8,
      mountStyle: 'vls_hatch', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.3,
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 2.3, interceptable: true, projectileHp: 22,
      preferredRange_M: 105,
    },
  }),
  b({
    id: 'coalition:torpedo_tube', name: 'Twin 400mm Torpedo Tube', category: 'turret', shape: 'square',
    massT: 5.5, maxHp: 120, fillColor: 0x172b3a, strokeColor: 0x22d3ee,
    faction: 'coalition', paletteGroup: 'missiles', pointCost: 20, unlockCost: 0, techTier: 1,
    summary: 'Launches twin submerged homing torpedoes surfacing near hostile hulls.',
    weapon: {
      cooldownS: 3.4, turnRateRadS: 3.5, muzzleSpeed_MS: 36, lifetimeS: 4.0, damage: 72,
      splashRadius_M: 2.8, impulseKNS: 32, spreadRad: 0.05, barrelLength_M: 1.0, color: 0x22d3ee,
      mountStyle: 'torpedo_tubes', projectileStyle: 'torpedo', salvoCount: 2, salvoSpreadRad: 0.24,
      homingTurnRateRadS: 1.8, homingRange_M: 48, homingFovRad: 0.72,
      interceptable: true, projectileHp: 35, preferredRange_M: 90,
    },
  }),
  // Utility Countermeasures (1 starter)
  b({
    id: 'coalition:chaff_decoy', name: 'Joint Chaff/Acoustic Pod', category: 'utility', shape: 'square',
    massT: 3.8, maxHp: 105, fillColor: 0x162b38, strokeColor: 0xfde68a,
    faction: 'coalition', paletteGroup: 'utility', pointCost: 18, unlockCost: 0, techTier: 1,
    summary: 'Dual-purpose decoy launcher blooming chaff & acoustic clouds against missiles and torpedoes.',
    utility: {
      countermeasure: {
        cooldownS: 17.5, durationS: 3.4, decoyRadius_M: 26, spoofStrength: 0.52,
        affects: 'both', cloudCount: 2, triggerRange_M: 105,
      },
    },
  }),
];
