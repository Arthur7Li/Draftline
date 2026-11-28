import { describe, expect, it } from 'vitest';
import {
  DIR_EAST,
  DIR_NORTH,
  DIR_SOUTH,
  DIR_WEST,
  getSolidFaces,
} from '../../src/data/blocks';
import { CORVETTE_MK1_BLUEPRINT } from '../../src/data/blueprints';
import { ShipBlueprintSchema } from '../../src/schemas/blueprint';

describe('ShipBlueprintSchema & Wedge Symmetry', () => {
  it('validates CORVETTE_MK1_BLUEPRINT with Core at (0,0)', () => {
    expect(CORVETTE_MK1_BLUEPRINT.id).toBe('core:corvette_mk1');
    expect(CORVETTE_MK1_BLUEPRINT.blocks.length).toBe(61);
    const core = CORVETTE_MK1_BLUEPRINT.blocks.find((b) => b.blockId === 'core:command');
    expect(core).toEqual({ gx: 0, gy: 0, blockId: 'core:command', rotation: 0 });
  });

  it('rejects blueprints missing core:command, off-origin core, duplicate cores, or duplicate coords', () => {
    const missingCore = ShipBlueprintSchema.safeParse({
      id: 'core:bad_1',
      name: 'Missing Core',
      blocks: [{ gx: 0, gy: 0, blockId: 'core:hull', rotation: 0 }],
    });
    expect(missingCore.success).toBe(false);

    const offOriginCore = ShipBlueprintSchema.safeParse({
      id: 'core:bad_2',
      name: 'Off-Origin Core',
      blocks: [{ gx: 1, gy: 0, blockId: 'core:command', rotation: 0 }],
    });
    expect(offOriginCore.success).toBe(false);

    const duplicateCoords = ShipBlueprintSchema.safeParse({
      id: 'core:bad_3',
      name: 'Duplicate Coords',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 0, gy: 0, blockId: 'core:hull', rotation: 0 },
      ],
    });
    expect(duplicateCoords.success).toBe(false);

    const twoCores = ShipBlueprintSchema.safeParse({
      id: 'core:bad_4',
      name: 'Two Cores',
      blocks: [
        { gx: 0, gy: 0, blockId: 'core:command', rotation: 0 },
        { gx: 1, gy: 0, blockId: 'core:command', rotation: 0 },
      ],
    });
    expect(twoCores.success).toBe(false);
  });

  it('mirrors wedge solid faces symmetrically across the centerline', () => {
    const portBow = getSolidFaces('wedge', 0);
    const stbdBow = getSolidFaces('wedge', 1);

    // Both share solid West (-X) face and mirror South (+Y) <-> North (-Y)
    expect(portBow[DIR_WEST]).toBe(true);
    expect(stbdBow[DIR_WEST]).toBe(true);
    expect(portBow[DIR_EAST]).toBe(false);
    expect(stbdBow[DIR_EAST]).toBe(false);
    expect(portBow[DIR_SOUTH]).toBe(true);
    expect(portBow[DIR_NORTH]).toBe(false);
    expect(stbdBow[DIR_NORTH]).toBe(true);
    expect(stbdBow[DIR_SOUTH]).toBe(false);
  });
});
