import { BlockDefSchema, type BlockDef } from '../../schemas/block';

const b = (def: Record<string, unknown>): BlockDef => BlockDefSchema.parse(def);

/**
 * Faction 1 — Atlantic Task Force (Western / NATO) Block Catalog.
 * Keeps existing "core:*" IDs backward-compatible alongside specialized "nato:*" hardware.
 */
export const NATO_BLOCKS: readonly BlockDef[] = [
  b({
    id: 'core:command', name: 'Aegis CIC Core', category: 'core', shape: 'square',
    massT: 6.0, maxHp: 250, fillColor: 0x0f2942, strokeColor: 0x38bdf8,
    faction: 'nato', emblem: 'aegis_core', pointCost: 0, unlockCost: 0, techTier: 1,
    summary: 'Flagship Aegis combat information center anchoring hull mass and regrowth.',
  }),
  // Structure (7 playable)
  b({
    id: 'core:hull', name: 'Naval Steel Hull', category: 'hull', shape: 'square',
    massT: 4.0, maxHp: 100, fillColor: 0x1e3a5f, strokeColor: 0x64748b,
    faction: 'nato', paletteGroup: 'structure', pointCost: 4, unlockCost: 0, techTier: 1,
    summary: 'Standard welded marine steel deckhouse cell.',
  }),
  b({
    id: 'core:hull_wedge', name: 'Stealth Chine Wedge', category: 'hull', shape: 'wedge',
    massT: 2.0, maxHp: 75, fillColor: 0x1e3a5f, strokeColor: 0x64748b,
    faction: 'nato', paletteGroup: 'structure', pointCost: 3, unlockCost: 0, techTier: 1,
    summary: 'Tapered radar-faceted prow/stern wedge (2 solid sides; auto-fairs).',
  }),
  b({
    id: 'nato:hull_composite', name: 'Composite Fast Hull', category: 'hull', shape: 'square',
    massT: 2.2, maxHp: 65, fillColor: 0x1a3f5c, strokeColor: 0x38bdf8,
    faction: 'nato', paletteGroup: 'structure', emblem: 'composite_ribs', pointCost: 5, unlockCost: 100, techTier: 1,
    summary: 'Carbon-composite LCS hull (45% lighter) built for 50+ kn fast craft.',
  }),
  b({
    id: 'nato:hull_composite_wedge', name: 'Composite Fast Wedge', category: 'hull', shape: 'wedge',
    massT: 1.1, maxHp: 50, fillColor: 0x1a3f5c, strokeColor: 0x38bdf8,
    faction: 'nato', paletteGroup: 'structure', emblem: 'composite_ribs', pointCost: 3, unlockCost: 80, techTier: 1,
    summary: 'Ultralight composite fairing wedge for high-speed littoral vessels.',
  }),
  b({
    id: 'core:armor', name: 'Kevlar-Spall Armor', category: 'armor', shape: 'square',
    massT: 8.0, maxHp: 240, fillColor: 0x334155, strokeColor: 0x94a3b8,
    faction: 'nato', paletteGroup: 'structure', pointCost: 8, unlockCost: 0, techTier: 1,
    summary: 'Thick composite-lined steel bulkhead absorbing heavy cannon & missile hits.',
  }),
  b({
    id: 'nato:armor_wedge', name: 'Sloped Glacis Wedge', category: 'armor', shape: 'wedge',
    massT: 4.2, maxHp: 190, fillColor: 0x334155, strokeColor: 0xcbd5e1,
    faction: 'nato', paletteGroup: 'structure', pointCost: 6, unlockCost: 140, techTier: 2,
    summary: 'Heavy sloped armor prow wedge protecting cruiser bows & broadsides.',
  }),
  b({
    id: 'nato:citadel_bulkhead', name: 'Citadel Bulkhead', category: 'armor', shape: 'square',
    massT: 10.5, maxHp: 360, fillColor: 0x1f2937, strokeColor: 0xe2e8f0,
    faction: 'nato', paletteGroup: 'structure', emblem: 'citadel_hex', pointCost: 14, unlockCost: 480, techTier: 3,
    summary: 'Maximum-integrity hexagonal magazine belt shielding CIC and VLS bays.',
  }),
  // Propulsion (3 playable)
  b({
    id: 'core:thruster', name: 'KaMeWa Waterjet', category: 'thruster', shape: 'square',
    massT: 5.0, maxHp: 90, thrustKN: 280.0, fillColor: 0x172554, strokeColor: 0x22d3ee,
    faction: 'nato', paletteGroup: 'propulsion', pointCost: 10, unlockCost: 0, techTier: 1,
    summary: 'Agile steerable pump-jet with +/-30 deg gimbal vectoring.',
  }),
  b({
    id: 'nato:thruster_turbine', name: 'LM2500 Gas Turbine', category: 'thruster', shape: 'square',
    massT: 8.5, maxHp: 135, thrustKN: 520.0, fillColor: 0x14244b, strokeColor: 0x38bdf8,
    faction: 'nato', paletteGroup: 'propulsion', emblem: 'gas_turbine', pointCost: 22, unlockCost: 340, techTier: 2,
    summary: 'Twin-shaft destroyer marine turbine delivering 520 kN high-output drive.',
  }),
  b({
    id: 'nato:thruster_azimuth', name: 'Azimuth Bow Thruster', category: 'thruster', shape: 'square',
    massT: 4.0, maxHp: 85, thrustKN: 195.0, fillColor: 0x0f2942, strokeColor: 0x67e8f9,
    faction: 'nato', paletteGroup: 'propulsion', emblem: 'azimuth_pod', pointCost: 12, unlockCost: 160, techTier: 2,
    summary: 'Mount sideways (Q/E) near bow or stern for rapid zero-speed pivoting.',
  }),
  // Guns & CIWS (5 playable)
  b({
    id: 'nato:ciws_phalanx', name: 'Mk 15 Phalanx CIWS', category: 'turret', shape: 'square',
    massT: 4.5, maxHp: 100, fillColor: 0x1e293b, strokeColor: 0xfacc15,
    faction: 'nato', paletteGroup: 'guns', pointCost: 24, unlockCost: 240, techTier: 2,
    summary: 'Autonomous radar-guided 20mm rotary dome; intercepts incoming missiles & torpedoes.',
    weapon: {
      cooldownS: 0.06, turnRateRadS: 6.8, muzzleSpeed_MS: 118, lifetimeS: 0.52, damage: 8,
      splashRadius_M: 0, impulseKNS: 2, spreadRad: 0.025, barrelLength_M: 1.15, color: 0xfef08a,
      mountStyle: 'ciws_dome', projectileStyle: 'ciws_tracer', pointDefense: true, preferredRange_M: 38,
    },
  }),
  b({
    id: 'core:turret_autocannon', name: 'Mk 38 Bushmaster 25mm', category: 'turret', shape: 'square',
    massT: 5.5, maxHp: 120, fillColor: 0x16304d, strokeColor: 0x38bdf8,
    faction: 'nato', paletteGroup: 'guns', pointCost: 14, unlockCost: 0, techTier: 1,
    summary: 'Fast-tracking 25mm stabilized chain gun for stripping fast gunboats & CIWS mounts.',
    weapon: {
      cooldownS: 0.16, turnRateRadS: 4.2, muzzleSpeed_MS: 95, lifetimeS: 1.5, damage: 28,
      splashRadius_M: 0, impulseKNS: 12, spreadRad: 0.03, barrelLength_M: 1.35, color: 0x38bdf8,
      mountStyle: 'autocannon', projectileStyle: 'tracer',
    },
  }),
  b({
    id: 'nato:turret_57mm', name: 'Mk 110 Bofors 57mm', category: 'turret', shape: 'square',
    massT: 7.0, maxHp: 150, fillColor: 0x1a3454, strokeColor: 0x60a5fa,
    faction: 'nato', paletteGroup: 'guns', pointCost: 20, unlockCost: 0, techTier: 1,
    summary: 'Rapid dual-purpose stealth deck turret firing light proximity-HE shells.',
    weapon: {
      cooldownS: 0.42, turnRateRadS: 3.1, muzzleSpeed_MS: 86, lifetimeS: 1.75, damage: 48,
      splashRadius_M: 1.5, impulseKNS: 28, spreadRad: 0.018, barrelLength_M: 1.5, color: 0x60a5fa,
      mountStyle: 'deck_gun', projectileStyle: 'he_shell', preferredRange_M: 68,
    },
  }),
  b({
    id: 'core:turret_cannon', name: 'Mk 45 127mm Deck Gun', category: 'turret', shape: 'square',
    massT: 9.0, maxHp: 180, fillColor: 0x2c2438, strokeColor: 0xf97316,
    faction: 'nato', paletteGroup: 'guns', pointCost: 32, unlockCost: 300, techTier: 2,
    summary: 'Standard NATO 5-inch naval artillery firing heavy 3.2 m HE splash shells.',
    weapon: {
      cooldownS: 1.1, turnRateRadS: 1.8, muzzleSpeed_MS: 68, lifetimeS: 2.2, damage: 95,
      splashRadius_M: 3.2, impulseKNS: 85, spreadRad: 0.012, barrelLength_M: 1.75, color: 0xf97316,
      mountStyle: 'deck_gun', projectileStyle: 'he_shell',
    },
  }),
  b({
    id: 'nato:turret_railgun', name: 'BAE 32MJ Railgun', category: 'turret', shape: 'square',
    massT: 11.5, maxHp: 190, fillColor: 0x132c44, strokeColor: 0x22d3ee,
    faction: 'nato', paletteGroup: 'guns', pointCost: 56, unlockCost: 800, techTier: 3,
    summary: 'Hypervelocity 165 m/s kinetic sniper delivering massive armor-piercing impulse.',
    weapon: {
      cooldownS: 2.1, turnRateRadS: 1.35, muzzleSpeed_MS: 165, lifetimeS: 1.35, damage: 165,
      splashRadius_M: 1.2, impulseKNS: 130, spreadRad: 0.004, barrelLength_M: 1.95, color: 0x22d3ee,
      mountStyle: 'railgun', projectileStyle: 'rail_slug', preferredRange_M: 110,
    },
  }),
  // Missiles & Torpedoes (2 playable)
  b({
    id: 'nato:vls_harpoon', name: 'Mk 41 VLS (Harpoon)', category: 'turret', shape: 'square',
    massT: 8.0, maxHp: 150, fillColor: 0x24283b, strokeColor: 0xfb923c,
    faction: 'nato', paletteGroup: 'missiles', pointCost: 48, unlockCost: 620, techTier: 3,
    summary: 'Flush 2x2 vertical launch bay firing 360-deg salvos of 2 island-overflying homing anti-ship missiles.',
    weapon: {
      cooldownS: 2.6, turnRateRadS: 6.0, muzzleSpeed_MS: 56, lifetimeS: 3.3, damage: 80,
      splashRadius_M: 3.0, impulseKNS: 65, spreadRad: 0.04, barrelLength_M: 0.4, color: 0xf97316,
      mountStyle: 'vls_hatch', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.22,
      omniFire: true, fliesOverLand: true, homingTurnRateRadS: 1.85, interceptable: true, projectileHp: 16,
      preferredRange_M: 102,
    },
  }),
  b({
    id: 'nato:torpedo_mk32', name: 'Mk 32 Triple Torpedo', category: 'turret', shape: 'square',
    massT: 6.5, maxHp: 130, fillColor: 0x12323a, strokeColor: 0x2dd4bf,
    faction: 'nato', paletteGroup: 'missiles', pointCost: 36, unlockCost: 440, techTier: 3,
    summary: 'Submerged 3-torpedo spread; acoustic-homes within 48 m forward cone and surfaces inside 30 m.',
    weapon: {
      cooldownS: 3.4, turnRateRadS: 2.2, muzzleSpeed_MS: 38, lifetimeS: 4.2, damage: 72,
      splashRadius_M: 3.6, impulseKNS: 110, spreadRad: 0.02, barrelLength_M: 1.25, color: 0x2dd4bf,
      mountStyle: 'torpedo_tubes', projectileStyle: 'torpedo', salvoCount: 3, salvoSpreadRad: 0.2,
      homingTurnRateRadS: 1.15, homingRange_M: 48, homingFovRad: 0.72,
      interceptable: true, projectileHp: 24, preferredRange_M: 86,
    },
  }),
];
