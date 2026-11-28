import type { BlockRotation } from '../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../schemas/blueprint';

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
    // Anchor Command Core at (0, 0)
    b(0, 0, 'core:command'),

    // Bow Prow (gx = 5)
    b(5, -1, 'core:hull_wedge', 0),
    b(5, 0, 'core:armor'),
    b(5, 1, 'core:hull_wedge', 1),

    // Forward Bow (gx = 4)
    b(4, -2, 'core:hull_wedge', 0),
    b(4, -1, 'core:armor'),
    b(4, 0, 'core:hull'),
    b(4, 1, 'core:armor'),
    b(4, 2, 'core:hull_wedge', 1),

    // Forward Armor Shoulders & 127mm Deck Cannon (gx = 3)
    b(3, -2, 'core:hull'),
    b(3, -1, 'core:armor'),
    b(3, 0, 'core:turret_cannon'),
    b(3, 1, 'core:armor'),
    b(3, 2, 'core:hull'),

    // Fore Midships (gx = 2)
    b(2, -2, 'core:armor'),
    b(2, -1, 'core:hull'),
    b(2, 0, 'core:hull'),
    b(2, 1, 'core:hull'),
    b(2, 2, 'core:armor'),

    // Midships (gx = 1)
    b(1, -2, 'core:hull'),
    b(1, -1, 'core:hull'),
    b(1, 0, 'core:hull'),
    b(1, 1, 'core:hull'),
    b(1, 2, 'core:hull'),

    // Citadel Ring, Twin Autocannons & Sponsons (gx = 0)
    b(0, -3, 'core:hull_wedge', 0),
    b(0, -2, 'core:turret_autocannon'),
    b(0, -1, 'core:hull'),
    b(0, 1, 'core:hull'),
    b(0, 2, 'core:turret_autocannon'),
    b(0, 3, 'core:hull_wedge', 1),

    // Aft Midships (gx = -1)
    b(-1, -3, 'core:hull'),
    b(-1, -2, 'core:hull'),
    b(-1, -1, 'core:hull'),
    b(-1, 0, 'core:hull'),
    b(-1, 1, 'core:hull'),
    b(-1, 2, 'core:hull'),
    b(-1, 3, 'core:hull'),

    // Stern Taper (gx = -2)
    b(-2, -3, 'core:hull_wedge', 3),
    b(-2, -2, 'core:armor'),
    b(-2, -1, 'core:hull'),
    b(-2, 0, 'core:hull'),
    b(-2, 1, 'core:hull'),
    b(-2, 2, 'core:armor'),
    b(-2, 3, 'core:hull_wedge', 2),

    // Quarterdeck (gx = -3)
    b(-3, -2, 'core:hull'),
    b(-3, -1, 'core:hull'),
    b(-3, 0, 'core:hull'),
    b(-3, 1, 'core:hull'),
    b(-3, 2, 'core:hull'),

    // Nacelle Pylons (gx = -4, stern notch at gy = 0)
    b(-4, -2, 'core:hull'),
    b(-4, -1, 'core:hull'),
    b(-4, 1, 'core:hull'),
    b(-4, 2, 'core:hull'),

    // Propulsion Nacelle Casings (gx = -5)
    b(-5, -2, 'core:hull'),
    b(-5, -1, 'core:hull'),
    b(-5, 1, 'core:hull'),
    b(-5, 2, 'core:hull'),

    // Twin Waterjet Pods (gx = -6, pushing +X)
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
    // Central 5x3 Citadel
    b(0, 0, 'core:command'),
    b(-2, -1, 'core:hull'),
    b(-1, -1, 'core:hull'),
    b(0, -1, 'core:hull'),
    b(1, -1, 'core:hull'),
    b(2, -1, 'core:hull'),
    b(-2, 0, 'core:armor'),
    b(-1, 0, 'core:hull'),
    b(1, 0, 'core:hull'),
    b(2, 0, 'core:armor'),
    b(-2, 1, 'core:hull'),
    b(-1, 1, 'core:hull'),
    b(0, 1, 'core:hull'),
    b(1, 1, 'core:hull'),
    b(2, 1, 'core:hull'),

    // Single-block Port Strut + 6-block Port Pontoon
    b(0, -2, 'core:hull'),
    b(-2, -3, 'core:hull'),
    b(-1, -3, 'core:hull'),
    b(0, -3, 'core:hull'),
    b(1, -3, 'core:hull'),
    b(2, -3, 'core:hull'),
    b(0, -4, 'core:armor'),

    // Single-block Starboard Strut + 6-block Starboard Pontoon
    b(0, 2, 'core:hull'),
    b(-2, 3, 'core:hull'),
    b(-1, 3, 'core:hull'),
    b(0, 3, 'core:hull'),
    b(1, 3, 'core:hull'),
    b(2, 3, 'core:hull'),
    b(0, 4, 'core:armor'),
  ],
});
