import type { BlockRotation } from '../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../schemas/blueprint';
import { COOP_FACTION_PACKS, FACTION_PACKS } from './factions/index';
import type { FactionPack } from './factions/types';
import { AEGIS_DESTROYER_BLUEPRINT, SALVAGE_TENDER_BLUEPRINT, VISBY_STEALTH_BLUEPRINT, ZUMWALT_RAIL_BLUEPRINT } from './factions/natoBlueprints';

export { AEGIS_DESTROYER_BLUEPRINT, SALVAGE_TENDER_BLUEPRINT, VISBY_STEALTH_BLUEPRINT, ZUMWALT_RAIL_BLUEPRINT };

function b(
  gx: number,
  gy: number,
  blockId: string,
  rotation: BlockRotation = 0,
): BlueprintBlock {
  return { gx, gy, blockId, rotation };
}

export const CORVETTE_MK1_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:corvette_mk1',
  name: 'Corvette Mk I',
  blocks: [
    b(0, 0, 'core:command'),

    b(5, -1, 'core:hull_wedge', 0),
    b(5, 0, 'core:armor'),
    b(5, 1, 'core:hull_wedge', 1),

    b(4, -2, 'core:hull_wedge', 0),
    b(4, -1, 'core:armor'),
    b(4, 0, 'core:hull'),
    b(4, 1, 'core:armor'),
    b(4, 2, 'core:hull_wedge', 1),

    b(3, -2, 'core:hull'),
    b(3, -1, 'core:armor'),
    b(3, 0, 'core:turret_cannon'),
    b(3, 1, 'core:armor'),
    b(3, 2, 'core:hull'),

    b(2, -2, 'core:armor'),
    b(2, -1, 'core:hull'),
    b(2, 0, 'core:hull'),
    b(2, 1, 'core:hull'),
    b(2, 2, 'core:armor'),

    b(1, -2, 'core:hull'),
    b(1, -1, 'core:hull'),
    b(1, 0, 'core:hull'),
    b(1, 1, 'core:hull'),
    b(1, 2, 'core:hull'),

    b(0, -3, 'core:hull_wedge', 0),
    b(0, -2, 'core:turret_autocannon'),
    b(0, -1, 'core:hull'),
    b(0, 1, 'core:hull'),
    b(0, 2, 'core:turret_autocannon'),
    b(0, 3, 'core:hull_wedge', 1),

    b(-1, -3, 'core:hull'),
    b(-1, -2, 'core:hull'),
    b(-1, -1, 'core:hull'),
    b(-1, 0, 'core:hull'),
    b(-1, 1, 'core:hull'),
    b(-1, 2, 'core:hull'),
    b(-1, 3, 'core:hull'),

    b(-2, -3, 'core:hull_wedge', 3),
    b(-2, -2, 'core:armor'),
    b(-2, -1, 'core:hull'),
    b(-2, 0, 'core:hull'),
    b(-2, 1, 'core:hull'),
    b(-2, 2, 'core:armor'),
    b(-2, 3, 'core:hull_wedge', 2),

    b(-3, -2, 'core:hull'),
    b(-3, -1, 'core:hull'),
    b(-3, 0, 'core:hull'),
    b(-3, 1, 'core:hull'),
    b(-3, 2, 'core:hull'),

    b(-4, -2, 'core:hull'),
    b(-4, -1, 'core:hull'),
    b(-4, 1, 'core:hull'),
    b(-4, 2, 'core:hull'),

    b(-5, -2, 'core:hull'),
    b(-5, -1, 'core:hull'),
    b(-5, 1, 'core:hull'),
    b(-5, 2, 'core:hull'),

    b(-6, -2, 'core:thruster', 0),
    b(-6, -1, 'core:thruster', 0),
    b(-6, 1, 'core:thruster', 0),
    b(-6, 2, 'core:thruster', 0),
  ],
});

export const TARGET_BARGE_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:target_barge',
  name: 'Target Barge',
  blocks: [
    b(0, 0, 'core:command'),
    b(-2, -1, 'core:hull'), b(-1, -1, 'core:hull'), b(0, -1, 'core:hull'), b(1, -1, 'core:hull'), b(2, -1, 'core:hull'),
    b(-2, 0, 'core:armor'), b(-1, 0, 'core:hull'), b(1, 0, 'core:hull'), b(2, 0, 'core:armor'),
    b(-2, 1, 'core:hull'), b(-1, 1, 'core:hull'), b(0, 1, 'core:hull'), b(1, 1, 'core:hull'), b(2, 1, 'core:hull'),
    b(0, -2, 'core:hull'),
    b(-2, -3, 'core:hull'), b(-1, -3, 'core:hull'), b(0, -3, 'core:hull'), b(1, -3, 'core:hull'), b(2, -3, 'core:hull'),
    b(0, -4, 'core:armor'),
    b(0, 2, 'core:hull'),
    b(-2, 3, 'core:hull'), b(-1, 3, 'core:hull'), b(0, 3, 'core:hull'), b(1, 3, 'core:hull'), b(2, 3, 'core:hull'),
    b(0, 4, 'core:armor'),
  ],
});

export const GUNBOAT_STRIKER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:gunboat_striker',
  name: 'Gunboat Striker',
  blocks: [
    b(0, 0, 'core:command'),

    b(3, -1, 'core:hull_wedge', 0),
    b(3, 0, 'core:armor'),
    b(3, 1, 'core:hull_wedge', 1),

    b(2, -1, 'core:hull'),
    b(2, 0, 'core:hull'),
    b(2, 1, 'core:hull'),

    b(1, -2, 'core:hull_wedge', 0),
    b(1, -1, 'core:turret_autocannon'),
    b(1, 0, 'core:hull'),
    b(1, 1, 'core:turret_autocannon'),
    b(1, 2, 'core:hull_wedge', 1),

    b(0, -2, 'core:armor'),
    b(0, -1, 'core:hull'),
    b(0, 1, 'core:hull'),
    b(0, 2, 'core:armor'),

    b(-1, -2, 'core:hull_wedge', 3),
    b(-1, -1, 'core:hull'),
    b(-1, 0, 'core:hull'),
    b(-1, 1, 'core:hull'),
    b(-1, 2, 'core:hull_wedge', 2),

    b(-2, -1, 'core:hull'),
    b(-2, 1, 'core:hull'),

    b(-3, -1, 'core:thruster', 0),
    b(-3, 1, 'core:thruster', 0),
  ],
});

export const FRIGATE_ARTILLERY_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:frigate_artillery',
  name: 'Artillery Frigate',
  blocks: [
    b(0, 0, 'core:command'),

    b(7, -1, 'core:hull_wedge', 0),
    b(7, 0, 'core:armor'),
    b(7, 1, 'core:hull_wedge', 1),

    b(6, -2, 'core:hull_wedge', 0),
    b(6, -1, 'core:armor'),
    b(6, 0, 'core:armor'),
    b(6, 1, 'core:armor'),
    b(6, 2, 'core:hull_wedge', 1),

    b(5, -2, 'core:armor'),
    b(5, -1, 'core:hull'),
    b(5, 0, 'core:turret_cannon'),
    b(5, 1, 'core:hull'),
    b(5, 2, 'core:armor'),

    b(4, -2, 'core:armor'),
    b(4, -1, 'core:hull'),
    b(4, 0, 'core:hull'),
    b(4, 1, 'core:hull'),
    b(4, 2, 'core:armor'),

    b(3, -2, 'core:hull'),
    b(3, -1, 'core:armor'),
    b(3, 0, 'core:hull'),
    b(3, 1, 'core:armor'),
    b(3, 2, 'core:hull'),

    b(2, -3, 'core:hull_wedge', 0),
    b(2, -2, 'core:hull'),
    b(2, -1, 'core:hull'),
    b(2, 0, 'core:turret_cannon'),
    b(2, 1, 'core:hull'),
    b(2, 2, 'core:hull'),
    b(2, 3, 'core:hull_wedge', 1),

    b(1, -3, 'core:armor'),
    b(1, -2, 'core:hull'),
    b(1, -1, 'core:hull'),
    b(1, 0, 'core:armor'),
    b(1, 1, 'core:hull'),
    b(1, 2, 'core:hull'),
    b(1, 3, 'core:armor'),

    b(0, -3, 'core:armor'),
    b(0, -2, 'core:hull'),
    b(0, -1, 'core:hull'),
    b(0, 1, 'core:hull'),
    b(0, 2, 'core:hull'),
    b(0, 3, 'core:armor'),

    b(-1, -3, 'core:hull'),
    b(-1, -2, 'core:hull'),
    b(-1, -1, 'core:hull'),
    b(-1, 0, 'core:turret_autocannon'),
    b(-1, 1, 'core:hull'),
    b(-1, 2, 'core:hull'),
    b(-1, 3, 'core:hull'),

    b(-2, -3, 'core:hull_wedge', 3),
    b(-2, -2, 'core:armor'),
    b(-2, -1, 'core:hull'),
    b(-2, 0, 'core:hull'),
    b(-2, 1, 'core:hull'),
    b(-2, 2, 'core:armor'),
    b(-2, 3, 'core:hull_wedge', 2),

    b(-3, -2, 'core:hull'),
    b(-3, -1, 'core:hull'),
    b(-3, 0, 'core:hull'),
    b(-3, 1, 'core:hull'),
    b(-3, 2, 'core:hull'),

    b(-4, -2, 'core:hull'),
    b(-4, -1, 'core:hull'),
    b(-4, 1, 'core:hull'),
    b(-4, 2, 'core:hull'),

    b(-5, -2, 'core:hull'),
    b(-5, -1, 'core:hull'),
    b(-5, 1, 'core:hull'),
    b(-5, 2, 'core:hull'),

    b(-6, -2, 'core:thruster', 0),
    b(-6, -1, 'core:thruster', 0),
    b(-6, 1, 'core:thruster', 0),
    b(-6, 2, 'core:thruster', 0),
  ],
});

export const STARTER_KEEL_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:starter_keel',
  name: 'Starter Keel',
  blocks: [
    b(0, 0, 'core:command'),
    b(2, -1, 'core:hull_wedge', 0), b(2, 0, 'core:armor'), b(2, 1, 'core:hull_wedge', 1),
    b(1, -1, 'core:hull'), b(1, 0, 'core:turret_autocannon'), b(1, 1, 'core:hull'),
    b(0, -1, 'core:hull'), b(0, 1, 'core:hull'),
    b(-1, -1, 'core:hull'), b(-1, 0, 'core:hull'), b(-1, 1, 'core:hull'),
    b(-2, -1, 'core:thruster', 0), b(-2, 0, 'core:armor'), b(-2, 1, 'core:thruster', 0),
  ],
});

export const BARE_CORE_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'core:bare_core',
  name: 'Bare Core',
  blocks: [b(0, 0, 'core:command')],
});

export const BASE_CORE_BLUEPRINTS: readonly ShipBlueprint[] = [
  STARTER_KEEL_BLUEPRINT,
  GUNBOAT_STRIKER_BLUEPRINT,
  CORVETTE_MK1_BLUEPRINT,
  FRIGATE_ARTILLERY_BLUEPRINT,
];

function buildBlueprintCatalog(
  packs: readonly FactionPack[],
  extraBlueprints: readonly ShipBlueprint[] = [],
): ShipBlueprint[] {
  const map = new Map<string, ShipBlueprint>();
  for (const bp of BASE_CORE_BLUEPRINTS) map.set(bp.id, bp);
  map.set(TARGET_BARGE_BLUEPRINT.id, TARGET_BARGE_BLUEPRINT);
  map.set(BARE_CORE_BLUEPRINT.id, BARE_CORE_BLUEPRINT);
  for (const pack of COOP_FACTION_PACKS) for (const bp of pack.blueprints) map.set(bp.id, bp);
  for (const pack of packs) for (const bp of pack.blueprints) map.set(bp.id, bp);
  for (const bp of extraBlueprints) map.set(bp.id, bp);
  return Array.from(map.values());
}

const mutableBuiltinBlueprints: ShipBlueprint[] = buildBlueprintCatalog(FACTION_PACKS);

export const BUILTIN_BLUEPRINTS: readonly ShipBlueprint[] = mutableBuiltinBlueprints;

export function applyRuntimeBlueprints(
  packs: readonly FactionPack[],
  extraBlueprints: readonly ShipBlueprint[] = [],
): void {
  const next = buildBlueprintCatalog(packs, extraBlueprints);
  mutableBuiltinBlueprints.splice(0, mutableBuiltinBlueprints.length, ...next);
}
