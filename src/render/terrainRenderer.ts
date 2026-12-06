import type { Graphics } from 'pixi.js';
import { getFactionPack } from '../data/blocks';
import { getHomePortLayout } from '../data/portSpecs';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView } from '../sim/worldTypes';
import { drawArenaPerimeter } from './vectorShapes';

const PORT_COLORS: Readonly<Record<ReadonlyPortView['faction'], number>> = {
  player: 0x38bdf8,
  neutral: 0xf59e0b,
  enemy: 0xef4444,
};

function drawPolygonPts(g: Graphics, cx: number, cy: number, radius: number, sides: number, rotOffset = 0): void {
  const pts: number[] = [];
  for (let k = 0; k < sides; k += 1) {
    const a = (k / sides) * Math.PI * 2 + rotOffset;
    pts.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
  }
  g.poly(pts);
}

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

/** Draws specialized Naval Port silhouettes, rotating bastion turrets, slipways, and capture arcs. */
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

    // Central port silhouette differentiated by PortType
    const rCore = port.portType === 'home' ? 15.5 : port.portType === 'defense' ? 7.0 : 6.0;
    if (port.portType === 'defense') {
      drawPolygonPts(g, port.x_M, port.y_M, rCore, 8, Math.PI * 0.125);
      g.fill({ color: 0x111827, alpha: 0.95 });
      g.stroke({ width: 0.45, color, alpha: 0.98 });
      drawPolygonPts(g, port.x_M, port.y_M, rCore * 0.52, 4, Math.PI * 0.25);
      g.stroke({ width: 0.3, color: 0x94a3b8, alpha: 0.7 });
    } else if (port.portType === 'trade') {
      drawPolygonPts(g, port.x_M, port.y_M, rCore, 4, 0);
      g.fill({ color: 0x0f172a, alpha: 0.92 });
      g.stroke({ width: 0.38, color: 0xfbbf24, alpha: 0.92 });
      for (let p = 0; p < 4; p += 1) {
        const a = p * (Math.PI * 0.5);
        g.moveTo(port.x_M + Math.cos(a) * (rCore + 1.2), port.y_M + Math.sin(a) * (rCore + 1.2));
        g.lineTo(port.x_M + Math.cos(a) * (rCore + 6.2), port.y_M + Math.sin(a) * (rCore + 6.2));
      }
      g.stroke({ width: 0.5, color: 0xfbbf24, alpha: 0.78 });
      if (port.convoyBonusStacks > 0) {
        g.circle(port.x_M, port.y_M, rCore + 8.5 + Math.sin(simTimeS * 3) * 0.7);
        g.stroke({ width: 0.4, color: 0xfacc15, alpha: 0.65 });
      }
    } else if (port.portType === 'shipyard') {
      g.rect(port.x_M - rCore, port.y_M - rCore * 0.85, rCore * 2, rCore * 1.7);
      g.fill({ color: 0x0f172a, alpha: 0.92 });
      g.stroke({ width: 0.38, color, alpha: 0.95 });
      g.moveTo(port.x_M - rCore * 1.4, port.y_M - 2.6); g.lineTo(port.x_M + rCore * 1.4, port.y_M - 2.6);
      g.moveTo(port.x_M - rCore * 1.4, port.y_M + 2.6); g.lineTo(port.x_M + rCore * 1.4, port.y_M + 2.6);
      g.stroke({ width: 0.55, color: 0x94a3b8, alpha: 0.85 });
      if (port.buildProgress > 0.02) {
        g.beginPath();
        g.arc(port.x_M, port.y_M, rCore + 4.8, -Math.PI * 0.5, -Math.PI * 0.5 + port.buildProgress * Math.PI * 2);
        g.stroke({ width: 0.7, color: port.faction === 'player' ? 0x67e8f9 : 0xf87171, alpha: 0.9 });
      }
    } else {
      const style = getHomePortLayout(port.arsenalFaction).citadelStyle;
      const sides = style === 'soviet_bastion' ? 8 : 6;
      const spokeCount = style === 'pacific_hex' ? 3 : 6;
      const outerR = style === 'soviet_bastion' ? 36 : style === 'pacific_hex' ? 33 : 34;
      const rot = style === 'soviet_bastion' ? Math.PI * 0.125 : 0;
      const hubAccent = getFactionPack(port.arsenalFaction).meta.accentColor;
      drawPolygonPts(g, port.x_M, port.y_M, outerR, sides, rot);
      g.stroke({ width: 0.45, color, alpha: 0.55 });
      drawPolygonPts(g, port.x_M, port.y_M, rCore, sides, rot);
      g.fill({ color: style === 'soviet_bastion' ? 0x1c1215 : 0x0f172a, alpha: 0.94 });
      g.stroke({ width: 0.5, color, alpha: 0.98 });
      drawPolygonPts(g, port.x_M, port.y_M, rCore * 0.55, sides, rot + Math.PI / sides);
      g.stroke({ width: 0.3, color: hubAccent, alpha: 0.72 });
      for (let p = 0; p < spokeCount; p += 1) {
        const a = (p / spokeCount) * Math.PI * 2;
        g.moveTo(port.x_M + Math.cos(a) * (rCore + 1.5), port.y_M + Math.sin(a) * (rCore + 1.5));
        g.lineTo(port.x_M + Math.cos(a) * (outerR + 1.5), port.y_M + Math.sin(a) * (outerR + 1.5));
      }
      g.stroke({ width: 0.65, color, alpha: 0.78 });
      g.circle(port.x_M, port.y_M, 3.6);
      g.fill({ color: hubAccent, alpha: 0.95 });
    }

    // Tier indicator pips (1-3 dots below port hub)
    for (let k = 0; k < port.tier; k += 1) {
      const px = port.x_M + (k - (port.tier - 1) * 0.5) * 2.4;
      g.circle(px, port.y_M + rCore + 3.2, 0.75);
      g.fill({ color: 0xf8fafc, alpha: 0.85 });
    }

    // Upgrade investment progress arc
    if (port.upgradeCostC !== null && port.upgradeInvestedC > 0) {
      const frac = Math.min(1, port.upgradeInvestedC / port.upgradeCostC);
      g.beginPath();
      g.arc(port.x_M, port.y_M, rCore + 2.4, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
      g.stroke({ width: 0.45, color: 0xfacc15, alpha: 0.8 });
    }

    // Bastion coastal turrets (Defense & HQ)
    for (let t = 0; t < port.turrets.length; t += 1) {
      const tur = port.turrets[t];
      if (tur === undefined) continue;
      const tx = port.x_M + tur.localX_M;
      const ty = port.y_M + tur.localY_M;
      g.circle(tx, ty, 1.85);
      g.fill({ color: tur.alive ? (tur.pointDefense ? 0xf8fafc : 0x1e293b) : 0x0f172a, alpha: tur.alive ? 0.95 : 0.5 });
      g.stroke({ width: 0.3, color: tur.alive ? color : 0x475569, alpha: 0.9 });
      if (tur.alive) {
        g.moveTo(tx, ty);
        g.lineTo(tx + Math.cos(tur.aimRad) * 3.1, ty + Math.sin(tur.aimRad) * 3.1);
        g.stroke({ width: 0.5, color: tur.pointDefense ? 0xfbbf24 : 0xe2e8f0, alpha: 0.95 });
        if (tur.hp < tur.maxHp) {
          g.beginPath();
          g.arc(tx, ty, 2.5, -Math.PI * 0.5, -Math.PI * 0.5 + (tur.hp / tur.maxHp) * Math.PI * 2);
          g.stroke({ width: 0.35, color: 0xf59e0b, alpha: 0.9 });
        }
      } else {
        g.moveTo(tx - 1.1, ty - 1.1); g.lineTo(tx + 1.1, ty + 1.1);
        g.moveTo(tx + 1.1, ty - 1.1); g.lineTo(tx - 1.1, ty + 1.1);
        g.stroke({ width: 0.35, color: 0xef4444, alpha: 0.85 });
      }
    }

    // Active radial capture progress or contested warning arc
    if (port.faction !== 'player' && port.captureProgress > 0.01) {
      const startA = -Math.PI * 0.5;
      const endA = startA + port.captureProgress * Math.PI * 2;
      g.beginPath();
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
