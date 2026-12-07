import { ModPackSchema, type ModPack } from '../schemas/mod';

const b = (def: Record<string, unknown>) => def;
const cell = (gx: number, gy: number, blockId: string, rotation: 0 | 1 | 2 | 3 = 0) => ({
  gx, gy, blockId, rotation,
});

/**
 * Built-in toggleable & exportable Example 4th Faction Mod Pack ("NL-4 NORDIC").
 * Demonstrates blockOverrides (buffing nato:turret_57mm), custom blocks, ships & a 4th faction.
 */
export const EXAMPLE_MOD_PACK: ModPack = ModPackSchema.parse({
  manifestVersion: 1,
  id: 'mod:nordic_corsairs',
  name: 'Nordic Littoral Directorate (Example 4th Faction)',
  version: '1.0.0',
  author: 'Draftline Core',
  description: 'Adds playable 4th faction NL-4 NORDIC (14 blocks, 4 coastal warships) and buffs NATO 57mm muzzle velocity.',
  blockOverrides: [
    {
      targetId: 'nato:turret_57mm',
      patch: {
        summary: 'Modded Bofors 57mm Mk3 with high-velocity 98 m/s 3P shells.',
        weapon: { muzzleSpeed_MS: 98 },
      },
    },
  ],
  blocks: [
    b({
      id: 'nordic:command', name: 'Fjord Stealth Core', category: 'core', shape: 'square',
      massT: 5.2, maxHp: 240, regrowBonus: 0.06, fillColor: 0x162f3b, strokeColor: 0xf59e0b,
      faction: 'nordic', emblem: 'pacific_core', pointCost: 0, unlockCost: 0, techTier: 1,
      summary: 'Compact stealth flagship bridge built for rocky archipelago ambushes.',
    }),
    b({
      id: 'nordic:hull_stealth', name: 'Visby Carbon Hull', category: 'hull', shape: 'square',
      massT: 3.2, maxHp: 95, dragMult: 0.86, fillColor: 0x1c3745, strokeColor: 0xfbbf24,
      faction: 'nordic', paletteGroup: 'structure', pointCost: 4, unlockCost: 0, techTier: 1,
      summary: 'Carbon-reinforced coastal hull slicing cleanly through fjord waters (-14% drag).',
    }),
    b({
      id: 'nordic:hull_wedge', name: 'Skjold Wave Wedge', category: 'hull', shape: 'wedge',
      massT: 1.6, maxHp: 72, dragMult: 0.82, fillColor: 0x1c3745, strokeColor: 0xfbbf24,
      faction: 'nordic', paletteGroup: 'structure', pointCost: 3, unlockCost: 0, techTier: 1,
      summary: 'High-speed radar-angled prow wedge (auto-fairs).',
    }),
    b({
      id: 'nordic:armor_ice', name: 'Baltic Icebelt Armor', category: 'armor', shape: 'square',
      massT: 7.4, maxHp: 245, splashResist: 0.30, fillColor: 0x2a3b47, strokeColor: 0xfde68a,
      faction: 'nordic', paletteGroup: 'structure', emblem: 'citadel_hex', pointCost: 9, unlockCost: 0, techTier: 1,
      summary: 'Ice-strengthened composite belt reducing incoming HE splash by 30%.',
    }),
    b({
      id: 'nordic:armor_wedge', name: 'Baltic Glacis Wedge', category: 'armor', shape: 'wedge',
      massT: 3.8, maxHp: 185, splashResist: 0.25, fillColor: 0x2a3b47, strokeColor: 0xfde68a,
      faction: 'nordic', paletteGroup: 'structure', pointCost: 6, unlockCost: 130, techTier: 2,
      summary: 'Sloped ice-class armor wedge shielding heavy missile frigates.',
    }),
    b({
      id: 'nordic:thruster_jet', name: 'SES Surface Waterjet', category: 'thruster', shape: 'square',
      massT: 4.5, maxHp: 95, thrustKN: 310, fillColor: 0x102836, strokeColor: 0xf59e0b,
      faction: 'nordic', paletteGroup: 'propulsion', pointCost: 11, unlockCost: 0, techTier: 1,
      summary: 'High-output surface-effect jet tuned for agile archipelago sprints.',
    }),
    b({
      id: 'nordic:thruster_heavy', name: 'Kongsberg Twin Turbine', category: 'thruster', shape: 'square',
      massT: 8.2, maxHp: 145, thrustKN: 560, fillColor: 0x102836, strokeColor: 0xfde68a,
      faction: 'nordic', paletteGroup: 'propulsion', emblem: 'gas_turbine', pointCost: 23, unlockCost: 260, techTier: 2,
      summary: 'Sustained 560 kN heavy frigate propulsion unit.',
    }),
    b({
      id: 'nordic:turret_40mm', name: 'Bofors 40mm Mk4 Burst', category: 'turret', shape: 'square',
      massT: 5.5, maxHp: 125, fillColor: 0x1b3442, strokeColor: 0xfbbf24,
      faction: 'nordic', paletteGroup: 'guns', pointCost: 16, unlockCost: 0, techTier: 1,
      summary: 'Iconic Nordic 40mm autocannon firing sharp 3-round bursts.',
      weapon: {
        cooldownS: 0.65, turnRateRadS: 4.2, muzzleSpeed_MS: 96, lifetimeS: 1.55, damage: 24,
        burstCount: 3, burstIntervalS: 0.09, splashRadius_M: 1.1, impulseKNS: 18, spreadRad: 0.018,
        barrelLength_M: 1.45, color: 0xfbbf24, mountStyle: 'deck_gun', projectileStyle: 'he_shell', preferredRange_M: 64,
      },
    }),
    b({
      id: 'nordic:turret_120mm', name: 'Kongsberg 120mm AP', category: 'turret', shape: 'square',
      massT: 8.8, maxHp: 180, fillColor: 0x223340, strokeColor: 0xf97316,
      faction: 'nordic', paletteGroup: 'guns', pointCost: 34, unlockCost: 240, techTier: 2,
      summary: 'High-velocity 120mm gun punching through 1 outer armor block.',
      weapon: {
        cooldownS: 1.2, turnRateRadS: 2.2, muzzleSpeed_MS: 92, lifetimeS: 2.0, damage: 96,
        pierceCount: 1, splashRadius_M: 2.4, impulseKNS: 75, spreadRad: 0.01,
        barrelLength_M: 1.75, color: 0xf97316, mountStyle: 'deck_gun', projectileStyle: 'he_shell',
        preferredRange_M: 92,
      },
    }),
    b({
      id: 'nordic:turret_rail_155', name: 'Bofors 155mm Long Strike', category: 'turret', shape: 'square',
      massT: 11.2, maxHp: 230, fillColor: 0x283542, strokeColor: 0xfb923c,
      faction: 'nordic', paletteGroup: 'guns', pointCost: 48, unlockCost: 620, techTier: 3,
      summary: 'Tier 3 long-range AP naval cannon punching through 2 armor blocks with 3.4 m craters.',
      weapon: {
        cooldownS: 1.65, turnRateRadS: 1.8, muzzleSpeed_MS: 118, lifetimeS: 2.1, damage: 145,
        pierceCount: 2, splashRadius_M: 3.4, impulseKNS: 110, spreadRad: 0.008,
        barrelLength_M: 1.95, color: 0xfb923c, mountStyle: 'railgun', projectileStyle: 'rail_slug',
        preferredRange_M: 112,
      },
    }),
    b({
      id: 'nordic:ciws_millennium', name: 'Millennium 35mm PD', category: 'turret', shape: 'square',
      massT: 4.8, maxHp: 115, fillColor: 0x192a38, strokeColor: 0xfacc15,
      faction: 'nordic', paletteGroup: 'guns', pointCost: 26, unlockCost: 220, techTier: 2,
      summary: '35mm AHEAD point-defense dome intercepting incoming missiles & torpedoes.',
      weapon: {
        cooldownS: 0.08, turnRateRadS: 7.2, muzzleSpeed_MS: 122, lifetimeS: 0.52, damage: 11,
        splashRadius_M: 0, impulseKNS: 2, spreadRad: 0.02, barrelLength_M: 1.2, color: 0xfef08a,
        mountStyle: 'ciws_dome', projectileStyle: 'ciws_tracer', pointDefense: true, preferredRange_M: 42,
      },
    }),
    b({
      id: 'nordic:msl_nsm', name: 'NSM Stealth Strike Bay', category: 'turret', shape: 'square',
      massT: 7.6, maxHp: 145, fillColor: 0x232d3d, strokeColor: 0xf59e0b,
      faction: 'nordic', paletteGroup: 'missiles', pointCost: 42, unlockCost: 360, techTier: 2,
      summary: '360-deg stealth Naval Strike Missile twin launcher flying over island chains.',
      weapon: {
        cooldownS: 2.8, turnRateRadS: 6.0, muzzleSpeed_MS: 60, lifetimeS: 3.2, damage: 78,
        splashRadius_M: 2.8, impulseKNS: 60, spreadRad: 0.03, barrelLength_M: 0.5, color: 0xf59e0b,
        mountStyle: 'vls_hatch', projectileStyle: 'missile', salvoCount: 2, salvoSpreadRad: 0.2,
        omniFire: true, fliesOverLand: true, homingTurnRateRadS: 2.1, interceptable: true, projectileHp: 18,
        preferredRange_M: 102,
      },
    }),
    b({
      id: 'nordic:vls_rbs15', name: 'RBS-15 Mk4 Heavy Salvo', category: 'turret', shape: 'square',
      massT: 9.2, maxHp: 175, fillColor: 0x292d3b, strokeColor: 0xfbbf24,
      faction: 'nordic', paletteGroup: 'missiles', pointCost: 54, unlockCost: 700, techTier: 3,
      summary: 'Tier 3 twin terminal-sprint heavy anti-ship missiles accelerating to 2x speed near impact.',
      weapon: {
        cooldownS: 3.6, turnRateRadS: 6.0, muzzleSpeed_MS: 54, lifetimeS: 3.5, damage: 118,
        sprintRange_M: 58, sprintSpeedMult: 2.0, splashRadius_M: 3.6, impulseKNS: 90, spreadRad: 0.03,
        barrelLength_M: 0.5, color: 0xfbbf24, mountStyle: 'vls_hatch', projectileStyle: 'missile', salvoCount: 2,
        salvoSpreadRad: 0.24, omniFire: true, fliesOverLand: true, homingTurnRateRadS: 1.9,
        interceptable: true, projectileHp: 28, preferredRange_M: 116,
      },
    }),
    b({
      id: 'nordic:torp_tp47', name: 'Torped 47 Light Dual', category: 'turret', shape: 'square',
      massT: 6.0, maxHp: 125, fillColor: 0x13303a, strokeColor: 0x2dd4bf,
      faction: 'nordic', paletteGroup: 'missiles', pointCost: 34, unlockCost: 300, techTier: 2,
      summary: 'Agile twin shallow-water acoustic torpedoes with wide 56 m seeker lock.',
      weapon: {
        cooldownS: 3.1, turnRateRadS: 2.4, muzzleSpeed_MS: 44, lifetimeS: 3.8, damage: 74,
        splashRadius_M: 3.4, impulseKNS: 95, spreadRad: 0.02, barrelLength_M: 1.2, color: 0x2dd4bf,
        mountStyle: 'torpedo_tubes', projectileStyle: 'torpedo', salvoCount: 2, salvoSpreadRad: 0.18,
        homingTurnRateRadS: 1.35, homingRange_M: 56, homingFovRad: 0.8,
        interceptable: true, projectileHp: 22, preferredRange_M: 86,
      },
    }),
  ],
  blueprints: [
    {
      id: 'nordic:skjold_starter', name: 'Skjold Fast Patrol',
      blocks: [
        cell(0, 0, 'nordic:command'),
        cell(3, -1, 'nordic:hull_wedge', 0), cell(3, 0, 'nordic:armor_ice'), cell(3, 1, 'nordic:hull_wedge', 1),
        cell(2, -1, 'nordic:hull_stealth'), cell(2, 0, 'nordic:turret_40mm'), cell(2, 1, 'nordic:hull_stealth'),
        cell(1, -1, 'nordic:hull_stealth'), cell(1, 0, 'nordic:armor_ice'), cell(1, 1, 'nordic:hull_stealth'),
        cell(0, -1, 'nordic:hull_stealth'), cell(0, 1, 'nordic:hull_stealth'),
        cell(-1, -1, 'nordic:hull_stealth'), cell(-1, 0, 'nordic:turret_40mm'), cell(-1, 1, 'nordic:hull_stealth'),
        cell(-2, -1, 'nordic:thruster_jet', 0), cell(-2, 0, 'nordic:armor_ice'), cell(-2, 1, 'nordic:thruster_jet', 0),
      ],
    },
    {
      id: 'nordic:fjord_tender', name: 'Fjord Salvage Barge',
      blocks: [
        cell(0, 0, 'nordic:command'),
        cell(2, -1, 'nordic:hull_wedge', 0), cell(2, 0, 'nordic:hull_stealth'), cell(2, 1, 'nordic:hull_wedge', 1),
        cell(1, -2, 'nordic:hull_stealth'), cell(1, -1, 'nordic:hull_stealth'), cell(1, 0, 'nordic:turret_40mm'), cell(1, 1, 'nordic:hull_stealth'), cell(1, 2, 'nordic:hull_stealth'),
        cell(0, -2, 'nordic:hull_stealth'), cell(0, -1, 'nordic:hull_stealth'), cell(0, 1, 'nordic:hull_stealth'), cell(0, 2, 'nordic:hull_stealth'),
        cell(-1, -1, 'nordic:hull_stealth'), cell(-1, 0, 'nordic:hull_stealth'), cell(-1, 1, 'nordic:hull_stealth'),
        cell(-2, -1, 'nordic:thruster_jet', 0), cell(-2, 0, 'nordic:hull_stealth'), cell(-2, 1, 'nordic:thruster_jet', 0),
      ],
    },
    {
      id: 'nordic:valkyrie_frigate', name: 'Nansen Strike Frigate',
      blocks: [
        cell(0, 0, 'nordic:command'),
        cell(4, -1, 'nordic:armor_wedge', 0), cell(4, 0, 'nordic:armor_ice'), cell(4, 1, 'nordic:armor_wedge', 1),
        cell(3, -1, 'nordic:hull_stealth'), cell(3, 0, 'nordic:turret_120mm'), cell(3, 1, 'nordic:hull_stealth'),
        cell(2, -2, 'nordic:hull_wedge', 0), cell(2, -1, 'nordic:msl_nsm'), cell(2, 0, 'nordic:armor_ice'), cell(2, 1, 'nordic:msl_nsm'), cell(2, 2, 'nordic:hull_wedge', 1),
        cell(1, -2, 'nordic:armor_ice'), cell(1, -1, 'nordic:ciws_millennium'), cell(1, 0, 'nordic:hull_stealth'), cell(1, 1, 'nordic:ciws_millennium'), cell(1, 2, 'nordic:armor_ice'),
        cell(0, -2, 'nordic:hull_stealth'), cell(0, -1, 'nordic:torp_tp47'), cell(0, 1, 'nordic:torp_tp47'), cell(0, 2, 'nordic:hull_stealth'),
        cell(-1, -2, 'nordic:hull_wedge', 3), cell(-1, -1, 'nordic:hull_stealth'), cell(-1, 0, 'nordic:turret_40mm'), cell(-1, 1, 'nordic:hull_stealth'), cell(-1, 2, 'nordic:hull_wedge', 2),
        cell(-2, -1, 'nordic:thruster_heavy', 0), cell(-2, 0, 'nordic:armor_ice'), cell(-2, 1, 'nordic:thruster_heavy', 0),
      ],
    },
    {
      id: 'nordic:odin_flagship', name: 'Odin Citadel Cruiser',
      blocks: [
        cell(0, 0, 'nordic:command'),
        cell(6, -1, 'nordic:armor_wedge', 0), cell(6, 0, 'nordic:armor_ice'), cell(6, 1, 'nordic:armor_wedge', 1),
        cell(5, -2, 'nordic:armor_wedge', 0), cell(5, -1, 'nordic:armor_ice'), cell(5, 0, 'nordic:turret_rail_155'), cell(5, 1, 'nordic:armor_ice'), cell(5, 2, 'nordic:armor_wedge', 1),
        cell(4, -2, 'nordic:armor_ice'), cell(4, -1, 'nordic:vls_rbs15'), cell(4, 0, 'nordic:armor_ice'), cell(4, 1, 'nordic:vls_rbs15'), cell(4, 2, 'nordic:armor_ice'),
        cell(3, -2, 'nordic:hull_stealth'), cell(3, -1, 'nordic:turret_120mm'), cell(3, 0, 'nordic:armor_ice'), cell(3, 1, 'nordic:turret_120mm'), cell(3, 2, 'nordic:hull_stealth'),
        cell(2, -2, 'nordic:hull_stealth'), cell(2, -1, 'nordic:ciws_millennium'), cell(2, 0, 'nordic:turret_120mm'), cell(2, 1, 'nordic:ciws_millennium'), cell(2, 2, 'nordic:hull_stealth'),
        cell(1, -2, 'nordic:armor_ice'), cell(1, -1, 'nordic:msl_nsm'), cell(1, 0, 'nordic:armor_ice'), cell(1, 1, 'nordic:msl_nsm'), cell(1, 2, 'nordic:armor_ice'),
        cell(0, -2, 'nordic:hull_stealth'), cell(0, -1, 'nordic:torp_tp47'), cell(0, 1, 'nordic:torp_tp47'), cell(0, 2, 'nordic:hull_stealth'),
        cell(-1, -2, 'nordic:hull_wedge', 3), cell(-1, -1, 'nordic:hull_stealth'), cell(-1, 0, 'nordic:turret_rail_155'), cell(-1, 1, 'nordic:hull_stealth'), cell(-1, 2, 'nordic:hull_wedge', 2),
        cell(-2, -1, 'nordic:thruster_heavy', 0), cell(-2, 0, 'nordic:thruster_heavy', 0), cell(-2, 1, 'nordic:thruster_heavy', 0),
      ],
    },
  ],
  factions: [
    {
      meta: {
        id: 'nordic', code: 'NL-4 NORDIC', name: 'Nordic Directorate',
        subtitle: 'Modded Faction Pack (SES & Stealth Missiles)',
        doctrineSummary: 'Surface-effect stealth hulls, Bofors 40/155mm AP guns, RBS-15 sprint missiles & 35mm AHEAD CIWS.',
        available: true, accentColor: 0xf59e0b, secondaryColor: 0xfbbf24,
        playstyleTags: ['SES Speed', 'NSM Stealth', 'Icebelt Armor'],
        homePortName: 'Bergen Fjord Bastion',
        portNamePool: ['Trondheim Quay', 'Gothenburg Sound', 'Narvik Anchorage', 'Aland Cay', 'Tromso Pier', 'Stavanger Dock'],
        eliteNamePool: ['Valkyrie Strike Grp', 'Fjord Corsair', 'Odin Vanguard', 'Skagerrak Raider'],
        visual: {
          hullBase: 0x2a4452,
          deck: 0x1d313c,
          trim: 0x132028,
          camo: 'none',
          edgeStyle: 'chined',
          engineTint: 0xfbbf24,
          wakeTint: 0xfef3c7,
        },
      },
      coreBlockId: 'nordic:command', starterShipIds: ['nordic:skjold_starter'],
      harvesterBlueprintId: 'nordic:fjord_tender', arenaWaveIds: ['nordic:skjold_starter', 'nordic:valkyrie_frigate', 'nordic:odin_flagship'],
      portDoctrine: {
        citadelStyle: 'pacific_hex', homeRadius_M: 86,
        homeTurretBlockIds: {
          1: ['nordic:turret_40mm', 'nordic:ciws_millennium'],
          2: ['nordic:turret_120mm', 'nordic:ciws_millennium', 'nordic:msl_nsm'],
          3: ['nordic:turret_rail_155', 'nordic:turret_120mm', 'nordic:vls_rbs15', 'nordic:ciws_millennium'],
        },
        defenseTurretBlockIds: {
          1: ['nordic:turret_40mm', 'nordic:ciws_millennium'],
          2: ['nordic:turret_120mm', 'nordic:msl_nsm', 'nordic:ciws_millennium'],
          3: ['nordic:turret_rail_155', 'nordic:vls_rbs15', 'nordic:ciws_millennium', 'nordic:turret_120mm'],
        },
        alliedPatrolBlueprintId: 'nordic:skjold_starter',
        shipyardRosters: { 1: [['nordic:skjold_starter']], 2: [['nordic:valkyrie_frigate', 'nordic:skjold_starter']], 3: [['nordic:odin_flagship', 'nordic:valkyrie_frigate']] },
        garrisonRosters: { 1: [['nordic:skjold_starter', 'nordic:skjold_starter']], 2: [['nordic:valkyrie_frigate', 'nordic:skjold_starter']], 3: [['nordic:odin_flagship', 'nordic:valkyrie_frigate']] },
        eliteRosters: { 1: [['nordic:skjold_starter', 'nordic:skjold_starter']], 2: [['nordic:valkyrie_frigate', 'nordic:skjold_starter']], 3: [['nordic:odin_flagship', 'nordic:odin_flagship', 'nordic:valkyrie_frigate']] },
        buildSpeedMult: 1.08, tradeIncomeMult: 1.05, turretHpMult: 1.05,
      },
    },
  ],
});
