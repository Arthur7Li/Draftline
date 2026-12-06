import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE_M } from '../sim/constants';
import type { ReadonlyDebrisView } from '../sim/debris';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView, ReadonlyWorldState } from '../sim/worldTypes';
import { drawSalvageAndBeams } from './salvageRenderer';
import { drawDynamicPorts, drawStaticTerrain } from './terrainRenderer';
import {
  drawArrow,
  drawBlockGeometry,
  drawGhostBlock,
  drawTurretBarrel,
} from './vectorShapes';

interface ShipVisualEntry {
  readonly container: Container;
  readonly hull: Graphics;
  readonly turrets: Graphics;
  readonly plumes: Graphics;
  renderedRevision: number;
  renderedDebug: boolean;
}

interface DebrisVisualEntry {
  readonly graphics: Graphics;
  renderedRevision: number;
}

/**
 * Procedural PixiJS v8 vector renderer for ships (cached hull Graphics + rotating turret layer),
 * debris, terrain obstacles, Arena perimeter walls, and F1 debug vectors.
 */
export class ShipRenderer {
  private readonly rootLayer: Container;
  private readonly islandGraphics = new Graphics();
  private readonly portGraphics = new Graphics();
  private readonly salvageGraphics = new Graphics();
  private readonly debrisLayer = new Container();
  private readonly shipLayer = new Container();
  private readonly debugGraphics = new Graphics();

  private readonly shipVisuals = new Map<number, ShipVisualEntry>();
  private readonly debrisVisuals = new Map<number, DebrisVisualEntry>();
  private readonly activeDebrisIds = new Set<number>();
  private readonly activeShipIds = new Set<number>();
  private drawnTerrainRevision = -1;
  private drawnPortRevision = -1;
  private debugEnabled = true;

  constructor(worldLayer: Container) {
    this.rootLayer = new Container();
    this.rootLayer.addChild(
      this.islandGraphics, this.portGraphics, this.salvageGraphics,
      this.debrisLayer, this.shipLayer, this.debugGraphics,
    );
    worldLayer.addChild(this.rootLayer);
  }

  isDebugEnabled(): boolean {
    return this.debugEnabled;
  }

  setDebugEnabled(enabled: boolean): void {
    this.debugEnabled = enabled;
    this.debugGraphics.visible = enabled;
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
  }

  toggleDebug(): boolean {
    this.setDebugEnabled(!this.debugEnabled);
    return this.debugEnabled;
  }

  resetCaches(): void {
    this.drawnTerrainRevision = -1;
    this.drawnPortRevision = -1;
    this.islandGraphics.clear();
    this.portGraphics.clear();
    this.salvageGraphics.clear();
    for (const entry of this.shipVisuals.values()) {
      this.shipLayer.removeChild(entry.container);
      entry.container.destroy({ children: true });
    }
    this.shipVisuals.clear();
    for (const entry of this.debrisVisuals.values()) {
      this.debrisLayer.removeChild(entry.graphics); entry.graphics.destroy();
    }
    this.debrisVisuals.clear(); this.debugGraphics.clear();
  }

  render(state: ReadonlyWorldState): void {
    this.syncTerrain(state.terrainRevision, state.obstacles, state.arenaBounds);
    this.syncPorts(state.portRevision, state.ports, state.simTimeS);
    drawSalvageAndBeams(this.salvageGraphics, state);
    this.syncDebris(state.debris);
    this.syncShips(state.ships);
    if (this.debugEnabled) this.drawDebugOverlay(state.ships);
    else this.debugGraphics.clear();
  }

  private syncTerrain(terrainRevision: number, obstacles: readonly ReadonlyObstacleView[], arenaBounds: ReadonlyArenaBounds | null): void {
    if (this.drawnTerrainRevision === terrainRevision) return;
    this.drawnTerrainRevision = terrainRevision;
    drawStaticTerrain(this.islandGraphics, obstacles, arenaBounds);
  }

  private syncPorts(portRevision: number, ports: readonly ReadonlyPortView[], simTimeS: number): void {
    const needsAnim = ports.some((p) => p.captureState !== 'secure' || p.turrets.length > 0 || p.buildProgress > 0 || p.convoyBonusStacks > 0);
    if (this.drawnPortRevision === portRevision && !needsAnim) return;
    this.drawnPortRevision = portRevision;
    drawDynamicPorts(this.portGraphics, ports, simTimeS);
  }

  private syncDebris(debris: readonly ReadonlyDebrisView[]): void {
    const activeIds = this.activeDebrisIds;
    activeIds.clear();
    const halfM = CELL_SIZE_M * 0.5;

    for (let i = 0; i < debris.length; i += 1) {
      const chunk = debris[i];
      if (chunk === undefined) continue;
      activeIds.add(chunk.id);
      let entry = this.debrisVisuals.get(chunk.id);
      if (entry === undefined) {
        const graphics = new Graphics();
        entry = { graphics, renderedRevision: -1 };
        this.debrisVisuals.set(chunk.id, entry);
        this.debrisLayer.addChild(graphics);
      }
      if (entry.renderedRevision !== chunk.revision) {
        const g = entry.graphics;
        g.clear();
        for (let b = 0; b < chunk.blocks.length; b += 1) {
          const blk = chunk.blocks[b];
          if (blk === undefined || !blk.alive) continue;
          drawBlockGeometry(
            g, blk.def, blk.rotation, blk.localX_M, blk.localY_M, halfM,
            0.78, 0x94a3b8, 0.1, { hpRatio: blk.hp / blk.def.maxHp },
          );
          if (blk.def.category === 'turret') {
            drawTurretBarrel(g, blk.def, blk.localX_M, blk.localY_M, blk.rotation * (Math.PI * 0.5), 0.78);
          }
        }
        entry.renderedRevision = chunk.revision;
      }
      entry.graphics.position.set(chunk.x_M, chunk.y_M);
      entry.graphics.rotation = chunk.rotationRad;
      entry.graphics.alpha = chunk.fadeAlpha;
    }

    for (const [id, entry] of this.debrisVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.debrisLayer.removeChild(entry.graphics);
        entry.graphics.destroy();
        this.debrisVisuals.delete(id);
      }
    }
  }

  private syncShips(ships: readonly ReadonlyShipView[]): void {
    const activeIds = this.activeShipIds;
    activeIds.clear();
    const halfM = CELL_SIZE_M * 0.5;

    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (ship === undefined) continue;
      activeIds.add(ship.id);
      let entry = this.shipVisuals.get(ship.id);
      if (entry === undefined) {
        const container = new Container();
        const plumes = new Graphics();
        const hull = new Graphics();
        const turrets = new Graphics();
        container.addChild(plumes, hull, turrets);
        entry = { container, hull, turrets, plumes, renderedRevision: -1, renderedDebug: !this.debugEnabled };
        this.shipVisuals.set(ship.id, entry);
        this.shipLayer.addChild(container);
      }

      entry.container.position.set(ship.x_M, ship.y_M);
      entry.container.rotation = ship.rotationRad;

      if (entry.renderedRevision !== ship.hullRevision || entry.renderedDebug !== this.debugEnabled) {
        this.drawShipHull(entry.hull, ship, halfM);
        entry.renderedRevision = ship.hullRevision;
        entry.renderedDebug = this.debugEnabled;
      }
      this.drawShipTurrets(entry.turrets, ship);
      this.drawShipPlumes(entry.plumes, ship, halfM);
    }

    for (const [id, entry] of this.shipVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.shipLayer.removeChild(entry.container);
        entry.container.destroy({ children: true });
        this.shipVisuals.delete(id);
      }
    }
  }

  private drawShipHull(g: Graphics, ship: ReadonlyShipView, halfM: number): void {
    g.clear();
    const enemyBorderTint = ship.faction === 'enemy';
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined) continue;
      if (slot.alive) {
        const baseStroke = enemyBorderTint && slot.def.category === 'core' ? 0xf87171 : slot.def.strokeColor;
        const strokeColor = slot.justRegrewS > 0 ? 0x67e8f9 : baseStroke;
        const strokeWidth = slot.justRegrewS > 0 ? 0.16 : 0.1;
        drawBlockGeometry(
          g, slot.def, slot.rotation, slot.localX_M, slot.localY_M, halfM,
          0.95, strokeColor, strokeWidth, { hpRatio: slot.hp / slot.def.maxHp, faction: ship.faction },
        );
      } else if (this.debugEnabled) {
        drawGhostBlock(g, slot.def, slot.rotation, slot.localX_M, slot.localY_M, halfM);
      }
    }
  }

  private drawShipTurrets(g: Graphics, ship: ReadonlyShipView): void {
    g.clear();
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot !== undefined && slot.alive && slot.def.category === 'turret') {
        drawTurretBarrel(g, slot.def, slot.localX_M, slot.localY_M, slot.turretAngleRad);
      }
    }
  }

  private drawShipPlumes(g: Graphics, ship: ReadonlyShipView, halfM: number): void {
    g.clear();
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive || Math.abs(slot.thrustRatio) <= 0.02) continue;
      const dirAngle = slot.rotation * (Math.PI * 0.5) + slot.gimbalRad;
      const exhaustAngle = slot.thrustRatio >= 0 ? dirAngle + Math.PI : dirAngle;
      const ex = Math.cos(exhaustAngle);
      const ey = Math.sin(exhaustAngle);
      const px = -ey;
      const py = ex;
      const baseX = slot.localX_M + ex * halfM;
      const baseY = slot.localY_M + ey * halfM;
      const plumeLen = (0.7 + Math.abs(slot.thrustRatio) * 1.9) * CELL_SIZE_M * 0.5;
      const halfWidth = 0.45;
      g.poly([
        baseX + px * halfWidth, baseY + py * halfWidth,
        baseX + ex * plumeLen, baseY + ey * plumeLen,
        baseX - px * halfWidth, baseY - py * halfWidth,
      ]);
      g.fill({ color: slot.thrustRatio >= 0 ? 0x38bdf8 : 0xfbbf24, alpha: 0.78 });
    }
  }

  private drawDebugOverlay(ships: readonly ReadonlyShipView[]): void {
    const g = this.debugGraphics;
    g.clear();
    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (ship === undefined) continue;
      g.moveTo(ship.x_M, ship.y_M);
      g.lineTo(ship.worldComX_M, ship.worldComY_M);
      g.stroke({ width: 0.08, color: 0xfacc15, alpha: 0.75 });
      drawArrow(g, ship.worldComX_M, ship.worldComY_M, ship.worldComX_M + ship.vx_MS * 0.45, ship.worldComY_M + ship.vy_MS * 0.45, 0x10b981, 0.12);
      const cos = Math.cos(ship.rotationRad);
      const sin = Math.sin(ship.rotationRad);
      for (let s = 0; s < ship.slots.length; s += 1) {
        const slot = ship.slots[s];
        if (slot === undefined || !slot.alive || Math.abs(slot.thrustRatio) <= 0.02) continue;
        const wx = ship.x_M + slot.localX_M * cos - slot.localY_M * sin;
        const wy = ship.y_M + slot.localX_M * sin + slot.localY_M * cos;
        const forceAngle = ship.rotationRad + slot.rotation * (Math.PI * 0.5) + slot.gimbalRad;
        drawArrow(g, wx, wy, wx + Math.cos(forceAngle) * (slot.thrustRatio * 4.5), wy + Math.sin(forceAngle) * (slot.thrustRatio * 4.5), 0xf97316, 0.11);
      }
      const r = 0.55;
      g.circle(ship.worldComX_M, ship.worldComY_M, r);
      g.moveTo(ship.worldComX_M - r * 1.6, ship.worldComY_M);
      g.lineTo(ship.worldComX_M + r * 1.6, ship.worldComY_M);
      g.moveTo(ship.worldComX_M, ship.worldComY_M - r * 1.6);
      g.lineTo(ship.worldComX_M, ship.worldComY_M + r * 1.6);
      g.stroke({ width: 0.12, color: 0xfacc15, alpha: 0.95 });
    }
  }

  destroy(): void {
    this.rootLayer.destroy({ children: true });
    this.shipVisuals.clear();
    this.debrisVisuals.clear();
  }
}
