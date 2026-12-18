import { Container, Graphics } from 'pixi.js';
import { getRegistryRevision } from '../data/blocks';
import type { ReadonlyPortView, ReadonlyWorldState } from '../sim/worldTypes';
import { isCircleVisible, type CameraBounds } from './cameraBounds';
import { drawIslandsAndSeawalls } from './islandArt';
import { drawStaticPorts, getPortFactionColor } from './portArt';

function drawDynamicPortOverlays(
  g: Graphics,
  ports: readonly ReadonlyPortView[],
  simTimeS: number,
  colorblind: boolean,
  camBounds?: CameraBounds,
): void {
  g.clear();
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined) continue;
    if (camBounds !== undefined && !isCircleVisible(camBounds, port.x_M, port.y_M, port.radius_M + 24)) continue;
    const color = getPortFactionColor(port.faction, colorblind);
    const rCore = port.portType === 'home' ? 15.5 : port.portType === 'defense' ? 7.6 : 6.2;

    if (port.portType === 'trade' && port.convoyBonusStacks > 0) {
      g.circle(port.x_M, port.y_M, rCore + 8.5 + Math.sin(simTimeS * 3) * 0.7);
      g.stroke({ width: 0.4, color: 0xfacc15, alpha: 0.65 });
    }
    if (port.portType === 'shipyard' && port.buildProgress > 0.02) {
      g.beginPath();
      g.arc(port.x_M, port.y_M, rCore + 4.8, -Math.PI * 0.5, -Math.PI * 0.5 + port.buildProgress * Math.PI * 2);
      g.stroke({ width: 0.7, color, alpha: 0.9 });
    }
    if (port.upgradeCostC !== null && port.upgradeInvestedC > 0) {
      const frac = Math.min(1, port.upgradeInvestedC / port.upgradeCostC);
      g.beginPath();
      g.arc(port.x_M, port.y_M, rCore + 2.4, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
      g.stroke({ width: 0.45, color: 0xfacc15, alpha: 0.8 });
    }

    for (let t = 0; t < port.turrets.length; t += 1) {
      const tur = port.turrets[t];
      if (tur === undefined) continue;
      const tx = port.x_M + tur.localX_M;
      const ty = port.y_M + tur.localY_M;
      g.circle(tx, ty, 1.85);
      g.fill({ color: tur.alive ? (tur.pointDefense ? 0xf8fafc : 0x1e293b) : 0x0f172a, alpha: tur.alive ? 0.95 : 0.55 });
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

    if (port.faction !== 'player' && port.captureProgress > 0.01) {
      g.beginPath();
      g.arc(port.x_M, port.y_M, port.radius_M + 2.8, -Math.PI * 0.5, -Math.PI * 0.5 + port.captureProgress * Math.PI * 2);
      g.stroke({ width: 1.4, color: port.captureState === 'contested' ? 0xf59e0b : getPortFactionColor('player', colorblind), alpha: 0.92 });
    }
    if (port.captureState === 'contested') {
      const pulseAlpha = 0.45 + 0.45 * Math.sin(simTimeS * 8);
      g.circle(port.x_M, port.y_M, port.radius_M + 5);
      g.stroke({ width: 0.85, color: 0xf59e0b, alpha: pulseAlpha });
    }
  }
}

/**
 * Renders cached organic islands, Arena seawalls, static role-specific port layouts,
 * terrain drop shadows, and dynamic port combat/capture overlays.
 */
export class TerrainRenderer {
  private readonly rootLayer = new Container();
  private readonly islandGraphics = new Graphics();
  private readonly portStaticGraphics = new Graphics();
  private readonly portDynamicGraphics = new Graphics();
  private readonly islandShadowGraphics = new Graphics();
  private readonly portShadowGraphics = new Graphics();
  private readonly terrainShadowLayer: Container;

  private drawnTerrainRevision = -1;
  private drawnPortRevision = -1;
  private drawnPortRegistryRev = -1;
  private drawnPortColorblind = false;
  private drawnDynamicRevision = -1;
  private drawnDynamicTimeS = -1;
  private dynamicHadAnim = false;
  private colorblindTeams = false;

  constructor(worldLayer: Container, terrainShadowLayer: Container) {
    this.terrainShadowLayer = terrainShadowLayer;
    this.terrainShadowLayer.addChild(this.islandShadowGraphics, this.portShadowGraphics);
    this.rootLayer.addChild(this.islandGraphics, this.portStaticGraphics, this.portDynamicGraphics);
    worldLayer.addChild(this.rootLayer);
  }

  setColorblindTeams(enabled: boolean): void {
    this.colorblindTeams = enabled;
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
    this.terrainShadowLayer.visible = visible;
  }

  resetCaches(): void {
    this.drawnTerrainRevision = -1;
    this.drawnPortRevision = -1;
    this.drawnPortRegistryRev = -1;
    this.drawnDynamicRevision = -1;
    this.drawnDynamicTimeS = -1;
    this.dynamicHadAnim = false;
    this.islandGraphics.clear();
    this.portStaticGraphics.clear();
    this.portDynamicGraphics.clear();
    this.islandShadowGraphics.clear();
    this.portShadowGraphics.clear();
  }

  render(state: ReadonlyWorldState, camBounds?: CameraBounds): void {
    if (this.drawnTerrainRevision !== state.terrainRevision) {
      this.drawnTerrainRevision = state.terrainRevision;
      drawIslandsAndSeawalls(this.islandGraphics, this.islandShadowGraphics, state.obstacles, state.arenaBounds);
    }

    const regRev = getRegistryRevision();
    if (
      this.drawnPortRevision !== state.portRevision ||
      this.drawnPortRegistryRev !== regRev ||
      this.drawnPortColorblind !== this.colorblindTeams
    ) {
      this.drawnPortRevision = state.portRevision;
      this.drawnPortRegistryRev = regRev;
      this.drawnPortColorblind = this.colorblindTeams;
      this.drawnDynamicRevision = -1;
      drawStaticPorts(this.portStaticGraphics, this.portShadowGraphics, state.ports, this.colorblindTeams);
    }

    let needsAnim = false;
    for (let i = 0; i < state.ports.length; i += 1) {
      const p = state.ports[i];
      if (
        p !== undefined &&
        (p.captureState !== 'secure' ||
          p.captureProgress > 0.01 ||
          p.turrets.length > 0 ||
          p.buildProgress > 0 ||
          p.convoyBonusStacks > 0 ||
          p.upgradeInvestedC > 0)
      ) {
        needsAnim = true;
        break;
      }
    }
    const needsFrameRedraw = (needsAnim && (!state.paused || this.drawnDynamicTimeS !== state.simTimeS)) || this.dynamicHadAnim;
    if (this.drawnDynamicRevision !== state.portRevision || needsFrameRedraw) {
      this.drawnDynamicRevision = state.portRevision;
      this.drawnDynamicTimeS = state.simTimeS;
      this.dynamicHadAnim = needsAnim;
      drawDynamicPortOverlays(this.portDynamicGraphics, state.ports, state.simTimeS, this.colorblindTeams, camBounds);
    }
  }

  destroy(): void {
    this.resetCaches();
    this.terrainShadowLayer.removeChild(this.islandShadowGraphics, this.portShadowGraphics);
    this.islandShadowGraphics.destroy();
    this.portShadowGraphics.destroy();
    this.rootLayer.destroy({ children: true, context: true });
  }
}
