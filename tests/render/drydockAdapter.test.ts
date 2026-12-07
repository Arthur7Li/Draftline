import { describe, expect, it } from 'vitest';
import { getFactionPack } from '../../src/data/blocks';
import { BARE_CORE_BLUEPRINT, STARTER_KEEL_BLUEPRINT } from '../../src/data/blueprints';
import { buildBlueprintHullSlots } from '../../src/render/drydockBackdrop';
import type { HullSlotInput } from '../../src/render/hullArt';
import type { BlueprintBlock } from '../../src/schemas/blueprint';
import { BlueprintEditor } from '../../src/sim/blueprintEditor';
import { CELL_SIZE_M } from '../../src/sim/constants';
import { packGridCoord } from '../../src/sim/shipTypes';

describe('buildBlueprintHullSlots & Drydock showBlocksGrid toggle', () => {
  it('adapts blueprint cells to meter HullSlotInput entries and clears scratch array cleanly', () => {
    const out: HullSlotInput[] = [];
    const cells = new Map<number, BlueprintBlock>([
      [packGridCoord(0, 0), { gx: 0, gy: 0, blockId: getFactionPack('soviet').coreBlockId, rotation: 0 }],
      [packGridCoord(2, -1), { gx: 2, gy: -1, blockId: 'core:hull_wedge', rotation: 3 }],
    ]);

    const faction = buildBlueprintHullSlots(cells, out);
    expect(faction).toBe('soviet');
    expect(out).toHaveLength(2);
    expect(out[1]?.localX_M).toBe(2 * CELL_SIZE_M);
    expect(out[1]?.localY_M).toBe(-1 * CELL_SIZE_M);
    expect(out[1]?.rotation).toBe(3);
    expect(out[1]?.alive).toBe(true);
    expect(out[1]?.hp).toBeGreaterThan(0);

    // Second call with East Asia core must overwrite without leaking previous slots
    const eastCells = new Map<number, BlueprintBlock>([
      [packGridCoord(0, 0), { gx: 0, gy: 0, blockId: getFactionPack('east_asia').coreBlockId, rotation: 0 }],
    ]);
    expect(buildBlueprintHullSlots(eastCells, out)).toBe('east_asia');
    expect(out).toHaveLength(1);
    expect(buildBlueprintHullSlots(new Map(), out)).toBe('nato');
    expect(out).toHaveLength(0);
  });

  it('toggles showBlocksGrid cleanly, bumps revision, and avoids dirtying draftRevision', () => {
    const ed = new BlueprintEditor(STARTER_KEEL_BLUEPRINT);
    expect(ed.showBlocksGrid).toBe(false);
    const rev0 = ed.revision;
    const draftRev0 = ed.draftRevision;
    let notified = 0;
    const unsub = ed.subscribe(() => { notified += 1; });

    ed.toggleBlocksGrid();
    expect(ed.showBlocksGrid).toBe(true);
    expect(ed.revision).toBe(rev0 + 1);
    expect(ed.draftRevision).toBe(draftRev0);
    expect(notified).toBe(1);

    ed.toggleBlocksGrid();
    expect(ed.showBlocksGrid).toBe(false);
    expect(ed.revision).toBe(rev0 + 2);
    expect(ed.draftRevision).toBe(draftRev0);
    unsub();

    // Bare core defaults cleanly to false as well
    const bare = new BlueprintEditor(BARE_CORE_BLUEPRINT);
    expect(bare.showBlocksGrid).toBe(false);
  });
});
