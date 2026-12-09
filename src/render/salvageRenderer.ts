import type { Graphics } from 'pixi.js';
import type { SalvageOrbKind } from '../schemas/campaign';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';

const ORB_COLORS: Readonly<Record<SalvageOrbKind, number>> = {
  scrap: 0x38bdf8,
  shoal: 0x34d399,
  elite: 0xfacc15,
  wreck: 0xfb923c,
};

function findShipPos(ships: readonly ReadonlyShipView[], id: number): ReadonlyShipView | undefined {
  for (let i = 0; i < ships.length; i += 1) {
    if (ships[i]?.id === id) return ships[i];
  }
  return undefined;
}

/** Renders Campaign Resource Shoals, floating magnetic Salvage Orbs, Wreck Buoys, and Port Banking Beams. */
export function drawSalvageAndBeams(g: Graphics, state: ReadonlyWorldState): void {
  g.clear();
  if (state.mode !== 'campaign' && state.mode !== 'coop') return;
  const t = state.simTimeS;

  // 1. Resource Shoals (emerald hexagonal shimmer rings)
  for (let i = 0; i < state.shoals.length; i += 1) {
    const sh = state.shoals[i];
    if (sh === undefined) continue;
    const pulse = 0.25 + 0.12 * Math.sin(t * 2.2 + i);
    const r = 13 + Math.sin(t * 1.8 + i) * 1.2;
    g.circle(sh.x_M, sh.y_M, r);
    g.fill({ color: 0x10b981, alpha: 0.05 });
    g.stroke({ width: 0.22, color: 0x34d399, alpha: pulse });
    if (sh.activeOrbs > 0) {
      g.circle(sh.x_M, sh.y_M, 2.2);
      g.fill({ color: 0x34d399, alpha: 0.65 });
    }
  }

  // 2. Salvage Orbs + magnetic recovery tractor streaks
  for (let i = 0; i < state.salvageOrbs.length; i += 1) {
    const orb = state.salvageOrbs[i];
    if (orb === undefined) continue;
    const col = ORB_COLORS[orb.kind];
    if (orb.attractedToShipId !== null) {
      const target = findShipPos(state.ships, orb.attractedToShipId);
      if (target !== undefined) {
        g.moveTo(orb.x_M, orb.y_M);
        g.lineTo(target.x_M, target.y_M);
        g.stroke({ width: 0.22, color: col, alpha: 0.52 });
      }
    }

    if (orb.kind === 'wreck') {
      const wr = 5.5 + Math.sin(t * 5) * 1.1;
      g.circle(orb.x_M, orb.y_M, wr);
      g.stroke({ width: 0.35, color: 0xfb923c, alpha: 0.9 });
      g.moveTo(orb.x_M - 3.2, orb.y_M);
      g.lineTo(orb.x_M + 3.2, orb.y_M);
      g.moveTo(orb.x_M, orb.y_M - 3.2);
      g.lineTo(orb.x_M, orb.y_M + 3.2);
      g.stroke({ width: 0.4, color: 0xfacc15, alpha: 0.95 });
      continue;
    }

    const r = orb.kind === 'elite' ? 2.1 : 1.5;
    g.poly([orb.x_M, orb.y_M - r, orb.x_M + r, orb.y_M, orb.x_M, orb.y_M + r, orb.x_M - r, orb.y_M]);
    g.fill({ color: col, alpha: 0.92 });
    g.stroke({ width: 0.18, color: 0xf8fafc, alpha: 0.7 });
  }

  // 3. Active Port Salvage Banking Beam
  const beam = state.progression?.bankingBeam;
  if (beam !== null && beam !== undefined) {
    g.moveTo(beam.fromX_M, beam.fromY_M);
    g.lineTo(beam.toX_M, beam.toY_M);
    g.stroke({ width: 0.65, color: 0x38bdf8, alpha: 0.55 });
    const phase = (t * 2.5) % 1;
    for (let k = 0; k < 3; k += 1) {
      const f = (phase + k / 3) % 1;
      const bx = beam.fromX_M + (beam.toX_M - beam.fromX_M) * f;
      const by = beam.fromY_M + (beam.toY_M - beam.fromY_M) * f;
      g.circle(bx, by, 1.3);
      g.fill({ color: 0x67e8f9, alpha: 0.9 });
    }
  }
}
