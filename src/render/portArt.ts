import type { Graphics } from 'pixi.js';
import { getFactionPack } from '../data/blocks';
import { getHomePortLayout } from '../data/portSpecs';
import type { ReadonlyPortView } from '../sim/worldTypes';
import { resolveFactionTheme } from './factionTheme';

const SHADOW_OX = 1.0;
const SHADOW_OY = 1.4;

export function getPortFactionColor(faction: ReadonlyPortView['faction'], colorblind: boolean): number {
  if (faction === 'player') return colorblind ? 0x3b82f6 : 0x38bdf8;
  if (faction === 'neutral') return colorblind ? 0x94a3b8 : 0xf59e0b;
  return colorblind ? 0xf59e0b : 0xef4444;
}

function drawPolygonPts(g: Graphics, cx: number, cy: number, radius: number, sides: number, rotOffset = 0): void {
  const pts: number[] = [];
  for (let k = 0; k < sides; k += 1) {
    const a = (k / sides) * Math.PI * 2 + rotOffset;
    pts.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
  }
  g.poly(pts);
}

function drawHomePort(g: Graphics, shadowG: Graphics, port: ReadonlyPortView, teamColor: number): void {
  const layout = getHomePortLayout(port.arsenalFaction);
  const style = layout.citadelStyle;
  const theme = resolveFactionTheme(port.arsenalFaction);
  const accent = getFactionPack(port.arsenalFaction).meta.accentColor;
  const sides = style === 'soviet_bastion' ? 8 : 6;
  const rot = style === 'soviet_bastion' ? Math.PI * 0.125 : 0;
  const rCore = layout.citadelRadius_M;
  const outerR = layout.outerTurretRing_M;

  // Segmented outer breakwater arcs around perimeter
  for (let s = 0; s < 4; s += 1) {
    const a0 = s * (Math.PI * 0.5) + 0.25;
    const a1 = a0 + Math.PI * 0.34;
    const rBrk = outerR + 7.5;
    g.beginPath();
    g.arc(port.x_M, port.y_M, rBrk, a0, a1);
    g.stroke({ width: 2.2, color: 0x334155, alpha: 0.9 });
    g.beginPath();
    g.arc(port.x_M, port.y_M, rBrk, a0, a1);
    g.stroke({ width: 0.45, color: teamColor, alpha: 0.55 });
  }

  // Citadel shadow & outer fortification ring
  drawPolygonPts(shadowG, port.x_M + SHADOW_OX, port.y_M + SHADOW_OY, rCore + 0.8, sides, rot);
  shadowG.fill({ color: 0x000000, alpha: 0.4 });
  drawPolygonPts(g, port.x_M, port.y_M, outerR, sides, rot);
  g.stroke({ width: 0.45, color: teamColor, alpha: 0.5 });

  // Radial concrete piers / causeways
  const spokeCount = style === 'pacific_hex' ? 3 : 6;
  for (let p = 0; p < spokeCount; p += 1) {
    const a = (p / spokeCount) * Math.PI * 2;
    const x0 = port.x_M + Math.cos(a) * (rCore + 0.8);
    const y0 = port.y_M + Math.sin(a) * (rCore + 0.8);
    const x1 = port.x_M + Math.cos(a) * (outerR + 2.0);
    const y1 = port.y_M + Math.sin(a) * (outerR + 2.0);
    shadowG.moveTo(x0 + SHADOW_OX, y0 + SHADOW_OY); shadowG.lineTo(x1 + SHADOW_OX, y1 + SHADOW_OY);
    shadowG.stroke({ width: 2.1, color: 0x000000, alpha: 0.32 });
    g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.stroke({ width: 2.0, color: 0x334155, alpha: 0.94 });
    g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.stroke({ width: 0.45, color: teamColor, alpha: 0.72 });
  }

  // Central citadel pad & inner deck
  drawPolygonPts(g, port.x_M, port.y_M, rCore, sides, rot);
  g.fill({ color: theme.deck, alpha: 0.96 });
  g.stroke({ width: 0.6, color: teamColor, alpha: 0.98 });
  drawPolygonPts(g, port.x_M, port.y_M, rCore * 0.62, sides, rot + Math.PI / sides);
  g.fill({ color: theme.hullBase, alpha: 0.9 });
  g.stroke({ width: 0.3, color: accent, alpha: 0.75 });

  // Helipad / command beacon ring at center
  g.circle(port.x_M, port.y_M, 5.2);
  g.stroke({ width: 0.25, color: 0xf8fafc, alpha: 0.55 });
  g.circle(port.x_M, port.y_M, 3.2);
  g.fill({ color: accent, alpha: 0.95 });
}

function drawDefensePort(g: Graphics, shadowG: Graphics, port: ReadonlyPortView, teamColor: number): void {
  const rCore = 7.6;
  const theme = resolveFactionTheme(port.arsenalFaction);

  // Armored revetment walls & octagonal shadow
  drawPolygonPts(shadowG, port.x_M + SHADOW_OX, port.y_M + SHADOW_OY, rCore + 2.5, 8, Math.PI * 0.125);
  shadowG.fill({ color: 0x000000, alpha: 0.4 });
  drawPolygonPts(g, port.x_M, port.y_M, rCore + 2.4, 8, Math.PI * 0.125);
  g.fill({ color: 0x1e293b, alpha: 0.92 });
  g.stroke({ width: 0.35, color: 0x475569, alpha: 0.9 });

  // Inner fortress deck
  drawPolygonPts(g, port.x_M, port.y_M, rCore, 8, Math.PI * 0.125);
  g.fill({ color: theme.deck, alpha: 0.96 });
  g.stroke({ width: 0.5, color: teamColor, alpha: 0.96 });
  drawPolygonPts(g, port.x_M, port.y_M, rCore * 0.48, 4, Math.PI * 0.25);
  g.fill({ color: theme.hullBase, alpha: 0.9 });
  g.stroke({ width: 0.28, color: 0x94a3b8, alpha: 0.75 });

  // Reinforced concrete gun-pit aprons under bastion turret positions
  for (let t = 0; t < port.turrets.length; t += 1) {
    const tur = port.turrets[t];
    if (tur === undefined) continue;
    g.circle(port.x_M + tur.localX_M, port.y_M + tur.localY_M, 2.75);
    g.fill({ color: 0x334155, alpha: 0.92 });
    g.stroke({ width: 0.22, color: 0x64748b, alpha: 0.85 });
  }
}

function drawTradePort(g: Graphics, shadowG: Graphics, port: ReadonlyPortView, teamColor: number): void {
  const rCore = 6.2;
  const theme = resolveFactionTheme(port.arsenalFaction);

  // 4 concrete cargo piers + container stacks
  const containerColors = [0x0284c7, 0xd97706, 0x059669, 0x64748b] as const;
  for (let p = 0; p < 4; p += 1) {
    const a = p * (Math.PI * 0.5);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const px = -sin;
    const py = cos;
    const x0 = port.x_M + cos * (rCore - 0.5);
    const y0 = port.y_M + sin * (rCore - 0.5);
    const x1 = port.x_M + cos * (rCore + 7.2);
    const y1 = port.y_M + sin * (rCore + 7.2);

    shadowG.moveTo(x0 + SHADOW_OX, y0 + SHADOW_OY); shadowG.lineTo(x1 + SHADOW_OX, y1 + SHADOW_OY);
    shadowG.stroke({ width: 2.6, color: 0x000000, alpha: 0.35 });

    g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.stroke({ width: 2.4, color: 0x334155, alpha: 0.95 });
    g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.stroke({ width: 0.35, color: 0xfbbf24, alpha: 0.72 });

    // Container blocks alongside pier
    const cx = port.x_M + cos * (rCore + 3.6) + px * 0.65;
    const cy = port.y_M + sin * (rCore + 3.6) + py * 0.65;
    g.rect(cx - 0.75, cy - 0.75, 1.5, 1.5);
    g.fill({ color: containerColors[p] ?? 0x0284c7, alpha: 0.9 });
  }

  // Customs hub diamond
  drawPolygonPts(shadowG, port.x_M + SHADOW_OX, port.y_M + SHADOW_OY, rCore, 4, 0);
  shadowG.fill({ color: 0x000000, alpha: 0.38 });
  drawPolygonPts(g, port.x_M, port.y_M, rCore, 4, 0);
  g.fill({ color: theme.deck, alpha: 0.95 });
  g.stroke({ width: 0.42, color: 0xfbbf24, alpha: 0.94 });
  g.circle(port.x_M, port.y_M, 2.2);
  g.fill({ color: teamColor, alpha: 0.85 });
}

function drawShipyardPort(g: Graphics, shadowG: Graphics, port: ReadonlyPortView, teamColor: number): void {
  const hw = 7.4;
  const hh = 5.8;
  const theme = resolveFactionTheme(port.arsenalFaction);

  shadowG.rect(port.x_M - hw + SHADOW_OX, port.y_M - hh + SHADOW_OY, hw * 2, hh * 2);
  shadowG.fill({ color: 0x000000, alpha: 0.4 });

  // Concrete shipyard apron & recessed graving dock water channel
  g.rect(port.x_M - hw, port.y_M - hh, hw * 2, hh * 2);
  g.fill({ color: theme.deck, alpha: 0.94 });
  g.stroke({ width: 0.42, color: teamColor, alpha: 0.95 });

  g.rect(port.x_M - hw * 1.15, port.y_M - 2.3, hw * 2.3, 4.6);
  g.fill({ color: 0x071522, alpha: 0.96 });
  g.stroke({ width: 0.25, color: 0x64748b, alpha: 0.85 });

  // Twin slipway rails
  g.moveTo(port.x_M - hw * 1.35, port.y_M - 2.9); g.lineTo(port.x_M + hw * 1.35, port.y_M - 2.9);
  g.moveTo(port.x_M - hw * 1.35, port.y_M + 2.9); g.lineTo(port.x_M + hw * 1.35, port.y_M + 2.9);
  g.stroke({ width: 0.65, color: 0x94a3b8, alpha: 0.88 });

  // Overhead yellow/amber gantry crane bridges spanning the drydock
  for (const gx of [-3.2, 2.6] as const) {
    g.rect(port.x_M + gx - 0.55, port.y_M - hh - 0.8, 1.1, hh * 2 + 1.6);
    g.fill({ color: 0xf59e0b, alpha: 0.85 });
    g.stroke({ width: 0.16, color: 0x0f172a, alpha: 0.9 });
  }
}

/**
 * Draws static Naval Port structures & terrain shadows (rebuilt only on portRevision/theme/colorblind change).
 */
export function drawStaticPorts(
  staticG: Graphics,
  shadowG: Graphics,
  ports: readonly ReadonlyPortView[],
  colorblind: boolean,
): void {
  staticG.clear();
  shadowG.clear();

  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined) continue;
    const teamColor = getPortFactionColor(port.faction, colorblind);

    // Harbor basin tint + segmented perimeter ring
    staticG.circle(port.x_M, port.y_M, port.radius_M);
    staticG.fill({ color: teamColor, alpha: port.faction === 'player' ? 0.07 : 0.045 });
    staticG.stroke({ width: 0.35, color: teamColor, alpha: 0.42 });

    if (port.portType === 'defense') drawDefensePort(staticG, shadowG, port, teamColor);
    else if (port.portType === 'trade') drawTradePort(staticG, shadowG, port, teamColor);
    else if (port.portType === 'shipyard') drawShipyardPort(staticG, shadowG, port, teamColor);
    else drawHomePort(staticG, shadowG, port, teamColor);

    const rCore = port.portType === 'home' ? 15.5 : port.portType === 'defense' ? 7.6 : 6.2;
    for (let k = 0; k < port.tier; k += 1) {
      const px = port.x_M + (k - (port.tier - 1) * 0.5) * 2.4;
      staticG.circle(px, port.y_M + rCore + 3.4, 0.72);
      staticG.fill({ color: 0xf8fafc, alpha: 0.86 });
    }
  }
}
