import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { getRegistryRevision } from '../data/blocks';
import { CELL_SIZE_M, FIXED_DT } from '../sim/constants';
import type { ReadonlyDebrisView } from '../sim/debris';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView, ReadonlyWorldState } from '../sim/worldTypes';
import { getShipArsenalFaction, resolveFactionTheme } from './factionTheme';
import { buildHullContext } from './hullArt';
import { drawSalvageAndBeams } from './salvageRenderer';
import { drawShipDebugOverlay } from './shipDebugOverlay';
import { drawDynamicPorts, drawStaticTerrain } from './terrainRenderer';
import { drawBlockGeometry, drawTurretBarrel } from './vectorShapes';

interface ShipVisualEntry {
  readonly container: Container;
  readonly shadow: Graphics;
  readonly hull: Graphics;
  readonly hullCtx: GraphicsContext;
  readonly turrets: Graphics;
  readonly plumes: Graphics;
  renderedRevision: number;
  renderedDebug: boolean;
  renderedColorblind: boolean;
  renderedRegistryRev: number;
}

interface DebrisVisualEntry {
  readonly graphics: Graphics;
  renderedRevision: number;
}

const SHADOW_OFFSET_X_M = 0.5;
const SHADOW_OFFSET_Y_M = 0.8;

/**
 * Procedural PixiJS v8 vector renderer for continuous merged-hull ships (cached GraphicsContext +
 * drop-shadow layer + rotating turrets with recoil), debris, terrain, ports, and F1 debug vectors.
 */
export class ShipRenderer {
  private readonly rootLayer: Container;
  private readonly islandGraphics = new Graphics();
  private readonly portGraphics = new Graphics();
  private readonly salvageGraphics = new Graphics();
  private readonly debrisLayer = new Container();
  private readonly shadowLayer: Container;
  private readonly shipLayer = new Container();
  private readonly debugGraphics = new Graphics();

  private readonly shipVisuals = new Map<number, ShipVisualEntry>();
  private readonly debrisVisuals = new Map<number, DebrisVisualEntry>();
  private readonly activeDebrisIds = new Set<number>();
  private readonly activeShipIds = new Set<number>();
  private drawnTerrainRevision = -1;
  private drawnPortRevision = -1;
  private debugEnabled = false;
  private colorblindTeams = false;

  constructor(worldLayer: Container, shadowLayer?: Container) {
    this.rootLayer = new Container();
    this.shadowLayer = shadowLayer ?? new Container();
    this.debugGraphics.visible = false;
    this.rootLayer.addChild(
      this.islandGraphics, this.portGraphics, this.salvageGraphics,
      this.debrisLayer, this.shadowLayer, this.shipLayer, this.debugGraphics,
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

  setColorblindTeams(enabled: boolean): void {
    this.colorblindTeams = enabled;
  }

  setVisible(visible: boolean): void {
    this.rootLayer.visible = visible;
  }

  toggleDebug(): boolean {
    this.setDebugEnabled(!this.debugEnabled);
    return this.debugEnabled;
  }

  private destroyShipEntry(entry: ShipVisualEntry): void {
    this.shadowLayer.removeChild(entry.shadow);
    entry.shadow.destroy({ context: false });
    this.shipLayer.removeChild(entry.container);
    entry.hull.destroy({ context: false });
    entry.turrets.destroy();
    entry.plumes.destroy();
    entry.container.destroy({ children: false });
    entry.hullCtx.destroy();
  }

  resetCaches(): void {
    this.drawnTerrainRevision = -1;
    this.drawnPortRevision = -1;
    this.islandGraphics.clear();
    this.portGraphics.clear();
    this.salvageGraphics.clear();
    for (const entry of this.shipVisuals.values()) this.destroyShipEntry(entry);
    this.shipVisuals.clear();
    for (const entry of this.debrisVisuals.values()) {
      this.debrisLayer.removeChild(entry.graphics);
      entry.graphics.destroy();
    }
    this.debrisVisuals.clear();
    this.debugGraphics.clear();
  }

  render(state: ReadonlyWorldState, alpha = 1): void {
    this.syncTerrain(state.terrainRevision, state.obstacles, state.arenaBounds);
    this.syncPorts(state.portRevision, state.ports, state.simTimeS);
    drawSalvageAndBeams(this.salvageGraphics, state);
    this.syncDebris(state.debris);
    this.syncShips(state.ships, alpha);
    if (this.debugEnabled) drawShipDebugOverlay(this.debugGraphics, state.ships, alpha);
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

  private syncShips(ships: readonly ReadonlyShipView[], alpha: number): void {
    const activeIds = this.activeShipIds;
    activeIds.clear();
    const halfM = CELL_SIZE_M * 0.5;
    const lagS = (1 - alpha) * FIXED_DT;
    const registryRev = getRegistryRevision();

    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (ship === undefined) continue;
      activeIds.add(ship.id);
      let entry = this.shipVisuals.get(ship.id);
      if (entry === undefined) {
        const container = new Container();
        const plumes = new Graphics();
        const hullCtx = new GraphicsContext();
        const hull = new Graphics(hullCtx);
        const shadow = new Graphics(hullCtx);
        shadow.tint = 0x000000;
        shadow.alpha = 0.35;
        const turrets = new Graphics();
        container.addChild(plumes, hull, turrets);
        entry = {
          container, shadow, hull, hullCtx, turrets, plumes,
          renderedRevision: -1, renderedDebug: !this.debugEnabled,
          renderedColorblind: !this.colorblindTeams, renderedRegistryRev: -1,
        };
        this.shipVisuals.set(ship.id, entry);
        this.shadowLayer.addChild(shadow);
        this.shipLayer.addChild(container);
      }

      const drawX = ship.x_M - ship.vx_MS * lagS;
      const drawY = ship.y_M - ship.vy_MS * lagS;
      const drawRot = ship.rotationRad - ship.angvelRadS * lagS;
      entry.container.position.set(drawX, drawY);
      entry.container.rotation = drawRot;
      entry.shadow.position.set(drawX + SHADOW_OFFSET_X_M, drawY + SHADOW_OFFSET_Y_M);
      entry.shadow.rotation = drawRot;

      const theme = resolveFactionTheme(getShipArsenalFaction(ship));
      if (
        entry.renderedRevision !== ship.hullRevision ||
        entry.renderedDebug !== this.debugEnabled ||
        entry.renderedColorblind !== this.colorblindTeams ||
        entry.renderedRegistryRev !== registryRev
      ) {
        buildHullContext(entry.hullCtx, ship.slots, theme, ship.faction, {
          colorblind: this.colorblindTeams,
          debug: this.debugEnabled,
        });
        entry.renderedRevision = ship.hullRevision;
        entry.renderedDebug = this.debugEnabled;
        entry.renderedColorblind = this.colorblindTeams;
        entry.renderedRegistryRev = registryRev;
      }
      this.drawShipTurrets(entry.turrets, ship);
      this.drawShipPlumes(entry.plumes, ship, halfM, theme.engineTint ?? 0x38bdf8);
    }

    for (const [id, entry] of this.shipVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.destroyShipEntry(entry);
        this.shipVisuals.delete(id);
      }
    }
  }

  private drawShipTurrets(g: Graphics, ship: ReadonlyShipView): void {
    g.clear();
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive || slot.def.category !== 'turret') continue;
      const w = slot.def.weapon;
      let recoilM = 0;
      if (w !== undefined && slot.weaponCooldownS > 0 && w.cooldownS > 0) {
        const elapsed = w.cooldownS - slot.weaponCooldownS;
        if (elapsed >= 0 && elapsed < 0.12) {
          recoilM = Math.min(0.32, w.barrelLength_M * 0.24) * (1 - elapsed / 0.12);
        }
      }
      drawTurretBarrel(g, slot.def, slot.localX_M, slot.localY_M, slot.turretAngleRad, 0.98, recoilM);
    }
  }

  private drawShipPlumes(g: Graphics, ship: ReadonlyShipView, halfM: number, engineTint: number): void {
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
      g.fill({ color: slot.thrustRatio >= 0 ? engineTint : 0xfbbf24, alpha: 0.78 });
    }
  }

  destroy(): void {
    this.resetCaches();
    this.rootLayer.destroy({ children: true });
  }
}
