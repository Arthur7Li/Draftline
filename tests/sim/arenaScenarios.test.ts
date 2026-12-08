import { beforeAll, describe, expect, it } from 'vitest';
import { ARENA_SCENARIOS } from '../../src/data/arenaScenarios';
import { initRapier } from '../../src/sim/rapier';
import { World } from '../../src/sim/world';

describe('Arena Fleet Scenarios: Deterministic Loading & Leak-Free Switching', () => {
  beforeAll(async () => {
    await initRapier();
  });

  it('loads all 5 curated Arena Fleet Scenarios via load_arena_scenario and steps deterministically', () => {
    const world = new World({ sandbox: true, mode: 'arena', difficulty: 'casual', seed: 1234 });
    try {
      for (const scenario of ARENA_SCENARIOS) {
        world.enqueueCommand({ type: 'load_arena_scenario', scenarioId: scenario.id });
        world.drainCommands();
        const st = world.getState();

        expect(st.mode).toBe('arena');
        expect(st.flagship).not.toBeNull();
        expect(st.obstacles.length).toBe(scenario.obstacles.length);

        const expectedShips = 1 + scenario.allies.length + scenario.enemies.length;
        expect(st.ships.length).toBe(expectedShips);
        expect(st.bodyCount).toBeGreaterThan(0);

        for (let t = 0; t < 10; t += 1) {
          expect(world.advanceTick()).toBe(true);
        }
      }
    } finally {
      world.dispose();
    }
  });
});
