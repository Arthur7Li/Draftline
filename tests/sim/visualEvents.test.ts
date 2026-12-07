import { beforeAll, describe, expect, it } from 'vitest';
import { CORVETTE_MK1_BLUEPRINT, TARGET_BARGE_BLUEPRINT } from '../../src/data/blueprints';
import { initRapier } from '../../src/sim/rapier';
import { VISUAL_EVENT_RING_CAPACITY, VisualEventRing, type VisualEvent } from '../../src/sim/visualEvents';
import { World } from '../../src/sim/world';

function drainRing(
  ring: { readonly latestSeq: number; readonly capacity: number; readonly entries: readonly VisualEvent[] },
  lastSeq: number,
  out: VisualEvent[],
): number {
  const minSeq = Math.max(lastSeq + 1, ring.latestSeq - ring.capacity + 1);
  for (let seq = minSeq; seq <= ring.latestSeq; seq += 1) {
    const ev = ring.entries[seq % ring.capacity];
    if (ev !== undefined && ev.seq === seq) {
      out.push({ ...ev });
    }
  }
  return ring.latestSeq;
}

describe('VisualEventRing: Ring Wraparound, Combat Emission & Sim Determinism', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('wraps around cleanly after exceeding 512 capacity and preserves newest seq numbers', () => {
    const ring = new VisualEventRing();
    expect(ring.capacity).toBe(VISUAL_EVENT_RING_CAPACITY);
    expect(ring.latestSeq).toBe(0);

    for (let i = 1; i <= 600; i += 1) {
      ring.push('muzzle', i, -i, 0.5, 1.0, 0x38bdf8, i, false);
    }

    expect(ring.latestSeq).toBe(600);
    expect(ring.entries[600 % ring.capacity]?.seq).toBe(600);
    expect(ring.entries[600 % ring.capacity]?.x_M).toBe(600);

    // Oldest surviving seq is 600 - 512 + 1 = 89
    expect(ring.entries[89 % ring.capacity]?.seq).toBe(89);
    // Slot 88%512 was overwritten by 600
    expect(ring.entries[88 % ring.capacity]?.seq).toBe(600);
  });

  it('emits muzzle, hull_hit, and water_splash events from live turret combat', () => {
    const world = new World(401);
    const seen: VisualEvent[] = [];
    let cursor = 0;
    try {
      world.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player');
      world.spawnShip(TARGET_BARGE_BLUEPRINT, 36, 0, Math.PI * 0.5, 'enemy');

      world.enqueueCommand({ type: 'set_aim', worldX_M: 36, worldY_M: 0 });
      world.enqueueCommand({ type: 'set_firing', firing: true });

      for (let t = 0; t < 90; t += 1) {
        world.advanceTick();
        cursor = drainRing(world.getState().visualEvents, cursor, seen);
      }

      // Also fire away from target into open water to verify water_splash on shell expiry
      world.enqueueCommand({ type: 'set_aim', worldX_M: -200, worldY_M: 200 });
      for (let t = 0; t < 180; t += 1) {
        world.advanceTick();
        cursor = drainRing(world.getState().visualEvents, cursor, seen);
      }

      expect(seen.some((e) => e.kind === 'muzzle')).toBe(true);
      expect(seen.some((e) => e.kind === 'hull_hit')).toBe(true);
      expect(seen.some((e) => e.kind === 'water_splash')).toBe(true);
    } finally {
      world.dispose();
    }
  });

  it('does not affect simulation determinism whether visualEvents is drained or ignored', () => {
    const worldA = new World({ seed: 777, mode: 'arena', sandbox: true });
    const worldB = new World({ seed: 777, mode: 'arena', sandbox: true });
    const sink: VisualEvent[] = [];
    let cursor = 0;
    try {
      for (let t = 0; t < 600; t += 1) {
        worldA.advanceTick();
        cursor = drainRing(worldA.getState().visualEvents, cursor, sink);
        worldB.advanceTick();
      }

      const stA = worldA.getState();
      const stB = worldB.getState();
      expect(stA.ships.length).toBe(stB.ships.length);
      for (let i = 0; i < stA.ships.length; i += 1) {
        const a = stA.ships[i]!;
        const b = stB.ships[i]!;
        expect(a.id).toBe(b.id);
        expect(a.x_M).toBe(b.x_M);
        expect(a.y_M).toBe(b.y_M);
        expect(a.rotationRad).toBe(b.rotationRad);
        expect(a.aliveCount).toBe(b.aliveCount);
        for (let s = 0; s < a.slots.length; s += 1) {
          expect(a.slots[s]?.hp).toBe(b.slots[s]?.hp);
        }
      }
      expect(sink.length).toBeGreaterThan(0);
    } finally {
      worldA.dispose();
      worldB.dispose();
    }
  });
});
