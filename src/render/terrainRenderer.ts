import type { Graphics } from 'pixi.js';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView } from '../sim/worldTypes';
import { drawArenaPerimeter } from './vectorShapes';

const PORT_COLORS: Readonly<Record<ReadonlyPortView['faction'], number>> = {
  player: 0x38bdf8,
  neutral: 0xf59e0b,
  enemy: 0xef4444,
};

/** Draws static rock islands and theater perimeter walls (redrawn only on terrainRevision change). */
export function drawStaticTerrain(
  g: Graphics,
  obstacles: readonly ReadonlyObstacleView[],
  arenaBounds: ReadonlyArenaBounds | null,
): void {
  g.clear();
  if (arenaBounds !== null) {
    drawArenaPerimeter(g, arenaBounds);
  }
  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (obs === undefined) continue;
    const pts: number[] = [];
    const sides = 8;
    for (let s = 0; s < sides; s += 1) {
      const a = (s / sides) * Math.PI * 2;
      const wobble = s % 2 === 0 ? 1.0 : 0.88;
      pts.push(obs.x_M + Math.cos(a) * obs.radius_M * wobble, obs.y_M + Math.sin(a) * obs.radius_M * wobble);
    }
    g.poly(pts);
    g.fill({ color: 0x1e293b, alpha: 0.95 });
    g.stroke({ width: 0.25, color: 0x475569, alpha: 0.95 });
  }
}

/** Draws Naval Port harbor basins, piers, capture radial rings, and contested warning pulses. */
export function drawDynamicPorts(
  g: Graphics,
  ports: readonly ReadonlyPortView[],
  simTimeS: number,
): void {
  g.clear();
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined) continue;
    const color = PORT_COLORS[port.faction];
    g.circle(port.x_M, port.y_M, port.radius_M);
    g.fill({ color, alpha: port.faction === 'player' ? 0.08 : 0.05 });
    g.stroke({ width: 0.35, color, alpha: 0.45 });

    // Central hexagonal berth station + cardinal piers
    const rHex = port.isHomePort ? 7.5 : 5.5;
    const hexPts: number[] = [];
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2;
      hexPts.push(port.x_M + Math.cos(a) * rHex, port.y_M + Math.sin(a) * rHex);
    }
    g.poly(hexPts);
    g.fill({ color: 0x0f172a, alpha: 0.9 });
    g.stroke({ width: 0.3, color, alpha: 0.95 });

    for (let p = 0; p < 4; p += 1) {
      const a = p * (Math.PI * 0.5) + Math.PI * 0.25;
      g.moveTo(port.x_M + Math.cos(a) * (rHex + 1.5), port.y_M + Math.sin(a) * (rHex + 1.5));
      g.lineTo(port.x_M + Math.cos(a) * (rHex + 6.5), port.y_M + Math.sin(a) * (rHex + 6.5));
    }
    g.stroke({ width: 0.45, color, alpha: 0.8 });

    if (port.isHomePort) {
      g.circle(port.x_M, port.y_M, 2.4);
      g.fill({ color: 0x67e8f9, alpha: 0.95 });
    }

    // Active radial capture progress or contested warning arc
    if (port.faction !== 'player' && port.captureProgress > 0.01) {
      const startA = -Math.PI * 0.5;
      const endA = startA + port.captureProgress * Math.PI * 2;
      g.arc(port.x_M, port.y_M, port.radius_M + 2.8, startA, endA);
      g.stroke({ width: 1.4, color: port.captureState === 'contested' ? 0xf59e0b : 0x38bdf8, alpha: 0.92 });
    }
    if (port.captureState === 'contested') {
      const pulseAlpha = 0.45 + 0.45 * Math.sin(simTimeS * 8);
      g.circle(port.x_M, port.y_M, port.radius_M + 5);
      g.stroke({ width: 0.85, color: 0xf59e0b, alpha: pulseAlpha });
    }
  }
}
