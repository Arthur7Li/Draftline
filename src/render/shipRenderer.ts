import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { getRegistryRevision } from '../data/blocks';
import { CELL_SIZE_M, FIXED_DT } from '../sim/constants';
import type { ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import { isCircleVisible, type CameraBounds } from './cameraBounds';
import { DebrisRenderer } from './debrisRenderer';
import { getShipArsenalFaction, resolveFactionTheme } from './factionTheme';
import { buildHullContext, buildHullShadowContext } from './hullArt';
import { drawSalvageAndBeams } from './salvageRenderer';
import { drawShipDebugOverlay } from './shipDebugOverlay';
import { drawTurretBarrel } from './vectorShapes';

interface ShipVisualEntry {
  readonly container: Container;
  readonly shadow: Graphics;
  readonly shadowCtx: GraphicsContext;
  readonly hull: Graphics;
  readonly hullCtx: GraphicsContext;
  readonly hitFlash: Graphics;
  readonly turrets: Graphics;
  readonly plumes: Graphics;
  renderedRevision: number;
  renderedShadowHash: number;
  renderedAliveCount: number;
  lastHullRebuildSimTimeS: number;
  renderedDebug: boolean;
  renderedColorblind: boolean;
  renderedRegistryRev: number;
}

const SHADOW_OFFSET_X_M = 0.5;
const SHADOW_OFFSET_Y_M = 0.8;
const HIT_FLASH_DURATION_S = 0.11;

function computeAliveTopologyHash(slots: ReadonlyShipView['slots']): number {
  let h = 2166136261;
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i];
    if (s === undefined || !s.alive) continue;
    h = Math.imul(h ^ (i + 1), 16777619); h = Math.imul(h ^ (s.gx + 64), 16777619);
    h = Math.imul(h ^ (s.gy + 64), 16777619); h = Math.imul(h ^ s.rotation, 16777619);
  }
  return h >>> 0;
}

/**
 * Procedural PixiJS v8 vector renderer for continuous merged-hull ships (cached hull &
 * silhouette shadow/flash GraphicsContexts + rotating turrets with burst recoil), salvage,
 * interpolated sinking debris, and F1 debug vectors.
 */
export class ShipRenderer {
  private readonly rootLayer: Container;
  private readonly salvageGraphics = new Graphics();
  private readonly debrisRenderer = new DebrisRenderer();
  private readonly shadowLayer: Container;
  private readonly shipLayer = new Container();
  private readonly debugGraphics = new Graphics();

  private readonly shipVisuals = new Map<number, ShipVisualEntry>();
  private readonly activeShipIds = new Set<number>();
  private readonly recoilTimesByShip = new Map<number, Float64Array>();
  private readonly hitFlashTimesByShip = new Map<number, number>();
  private debugEnabled = false;
  private colorblindTeams = false;

  constructor(worldLayer: Container, shadowLayer?: Container) {
    this.rootLayer = new Container();
    this.shadowLayer = shadowLayer ?? new Container();
    this.debugGraphics.visible = false;
    this.rootLayer.addChild(this.salvageGraphics, this.debrisRenderer.layer, this.shadowLayer, this.shipLayer, this.debugGraphics);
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
    entry.hitFlash.destroy({ context: false });
    entry.turrets.destroy();
    entry.plumes.destroy();
    entry.container.destroy({ children: false });
    entry.shadowCtx.destroy();
    entry.hullCtx.destroy();
  }

  resetCaches(): void {
    this.salvageGraphics.clear();
    for (const entry of this.shipVisuals.values()) this.destroyShipEntry(entry);
    this.shipVisuals.clear();
    this.debrisRenderer.resetCaches();
    this.recoilTimesByShip.clear();
    this.hitFlashTimesByShip.clear();
    this.debugGraphics.clear();
  }

  /** Records a brief silhouette hit-flash timestamp on `shipId` (zero hullCtx rebuilds). */
  triggerHitFlash(shipId: number, simTimeS: number): void {
    this.hitFlashTimesByShip.set(shipId, simTimeS);
  }

  /** Records muzzle fire timestamp on the closest turret barrel of `ship` for burst-accurate recoil. */
  triggerMuzzleRecoil(ship: ReadonlyShipView, wx: number, wy: number, simTimeS: number): void {
    const cos = Math.cos(-ship.rotationRad);
    const sin = Math.sin(-ship.rotationRad);
    const lx = (wx - ship.x_M) * cos - (wy - ship.y_M) * sin;
    const ly = (wx - ship.x_M) * sin + (wy - ship.y_M) * cos;
    let bestIdx = -1;
    let bestDistSq = 36;
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive || slot.def.category !== 'turret') continue;
      const tipDist = slot.def.weapon?.barrelLength_M ?? 0;
      const dx = lx - (slot.localX_M + Math.cos(slot.turretAngleRad) * tipDist);
      const dy = ly - (slot.localY_M + Math.sin(slot.turretAngleRad) * tipDist);
      if (dx * dx + dy * dy < bestDistSq) { bestDistSq = dx * dx + dy * dy; bestIdx = i; }
    }
    if (bestIdx < 0) return;
    let times = this.recoilTimesByShip.get(ship.id);
    if (times === undefined || times.length < ship.slots.length) {
      times = new Float64Array(ship.slots.length).fill(-1);
      this.recoilTimesByShip.set(ship.id, times);
    }
    times[bestIdx] = simTimeS;
  }

  render(state: ReadonlyWorldState, alpha = 1, camBounds?: CameraBounds): void {
    drawSalvageAndBeams(this.salvageGraphics, state);
    this.debrisRenderer.render(state.debris, alpha);
    this.syncShips(state.ships, alpha, state.simTimeS, state.paused, camBounds);
    if (this.debugEnabled) drawShipDebugOverlay(this.debugGraphics, state.ships, alpha);
    else this.debugGraphics.clear();
  }

  private syncShips(ships: readonly ReadonlyShipView[], alpha: number, simTimeS: number, paused: boolean, camBounds?: CameraBounds): void {
    const activeIds = this.activeShipIds;
    activeIds.clear();
    const halfM = CELL_SIZE_M * 0.5;
    const lagS = (1 - alpha) * FIXED_DT;
    const registryRev = getRegistryRevision();
    let throttledRebuilds = 0;

    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (ship === undefined) continue;
      activeIds.add(ship.id);
      let entry = this.shipVisuals.get(ship.id);
      if (entry === undefined) {
        const container = new Container();
        const plumes = new Graphics();
        const hullCtx = new GraphicsContext();
        const shadowCtx = new GraphicsContext();
        const hull = new Graphics(hullCtx);
        const shadow = new Graphics(shadowCtx);
        shadow.tint = 0x000000;
        shadow.alpha = 0.34;
        const hitFlash = new Graphics(shadowCtx);
        hitFlash.tint = 0xfff7ed;
        hitFlash.alpha = 0;
        hitFlash.visible = false;
        const turrets = new Graphics();
        container.addChild(plumes, hull, hitFlash, turrets);
        entry = { container, shadow, shadowCtx, hull, hullCtx, hitFlash, turrets, plumes,
          renderedRevision: -1, renderedShadowHash: -1, renderedAliveCount: -1, lastHullRebuildSimTimeS: -1,
          renderedDebug: !this.debugEnabled, renderedColorblind: !this.colorblindTeams, renderedRegistryRev: -1 };
        this.shipVisuals.set(ship.id, entry);
        this.shadowLayer.addChild(shadow);
        this.shipLayer.addChild(container);
      }

      const drawX = ship.x_M - ship.vx_MS * lagS;
      const drawY = ship.y_M - ship.vy_MS * lagS;
      const onScreen = camBounds === undefined || isCircleVisible(camBounds, drawX, drawY, Math.max(24, ship.totalCount * 0.45 + 14));
      entry.container.visible = onScreen;
      entry.shadow.visible = onScreen;
      if (!onScreen) continue;

      const drawRot = ship.rotationRad - ship.angvelRadS * lagS;
      entry.container.position.set(drawX, drawY);
      entry.container.rotation = drawRot;
      entry.shadow.position.set(drawX + SHADOW_OFFSET_X_M, drawY + SHADOW_OFFSET_Y_M);
      entry.shadow.rotation = drawRot;

      const revChanged = entry.renderedRevision !== ship.hullRevision;
      const structuralChanged = entry.renderedRevision < 0 || entry.renderedAliveCount !== ship.aliveCount
        || entry.renderedDebug !== this.debugEnabled || entry.renderedColorblind !== this.colorblindTeams
        || entry.renderedRegistryRev !== registryRev;
      const shadowHash = (structuralChanged || revChanged || entry.renderedShadowHash < 0)
        ? computeAliveTopologyHash(ship.slots) : entry.renderedShadowHash;
      if (entry.renderedShadowHash < 0 || shadowHash !== entry.renderedShadowHash || entry.renderedRegistryRev !== registryRev) {
        buildHullShadowContext(entry.shadowCtx, ship.slots);
        entry.renderedShadowHash = shadowHash;
      }

      const theme = resolveFactionTheme(getShipArsenalFaction(ship));
      if (structuralChanged) {
        buildHullContext(entry.hullCtx, ship.slots, theme, ship.faction, { colorblind: this.colorblindTeams, debug: this.debugEnabled });
        entry.renderedRevision = ship.hullRevision;
        entry.renderedAliveCount = ship.aliveCount;
        entry.lastHullRebuildSimTimeS = simTimeS;
        entry.renderedDebug = this.debugEnabled;
        entry.renderedColorblind = this.colorblindTeams;
        entry.renderedRegistryRev = registryRev;
      } else if (revChanged && (paused || (throttledRebuilds < 3 && (simTimeS - entry.lastHullRebuildSimTimeS >= 0.18 || simTimeS < entry.lastHullRebuildSimTimeS)))) {
        buildHullContext(entry.hullCtx, ship.slots, theme, ship.faction, { colorblind: this.colorblindTeams, debug: this.debugEnabled });
        entry.renderedRevision = ship.hullRevision;
        entry.lastHullRebuildSimTimeS = simTimeS;
        if (!paused) throttledRebuilds += 1;
      }
      const flashTime = this.hitFlashTimesByShip.get(ship.id);
      if (flashTime !== undefined && simTimeS >= flashTime && simTimeS - flashTime < HIT_FLASH_DURATION_S) {
        entry.hitFlash.visible = true;
        entry.hitFlash.alpha = 0.42 * (1 - (simTimeS - flashTime) / HIT_FLASH_DURATION_S);
      } else {
        entry.hitFlash.visible = false;
      }
      this.drawShipTurrets(entry.turrets, ship, simTimeS);
      this.drawShipPlumes(entry.plumes, ship, halfM, theme.engineTint ?? 0x38bdf8);
    }

    for (const [id, entry] of this.shipVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.destroyShipEntry(entry);
        this.shipVisuals.delete(id);
        this.recoilTimesByShip.delete(id);
        this.hitFlashTimesByShip.delete(id);
      }
    }
  }

  private drawShipTurrets(g: Graphics, ship: ReadonlyShipView, simTimeS: number): void {
    g.clear();
    const recoilTimes = this.recoilTimesByShip.get(ship.id);
    for (let i = 0; i < ship.slots.length; i += 1) {
      const slot = ship.slots[i];
      if (slot === undefined || !slot.alive || slot.def.category !== 'turret') continue;
      const w = slot.def.weapon;
      const lastShotS = recoilTimes !== undefined && i < recoilTimes.length ? (recoilTimes[i] ?? -1) : -1;
      let elapsed = lastShotS >= 0 && simTimeS >= lastShotS ? simTimeS - lastShotS : -1;
      if (elapsed < 0 && w !== undefined && slot.weaponCooldownS > 0 && w.cooldownS > 0) {
        elapsed = w.cooldownS - slot.weaponCooldownS;
      }
      const recoilM = elapsed >= 0 && elapsed < 0.12 && w !== undefined
        ? Math.min(0.32, w.barrelLength_M * 0.24) * (1 - elapsed / 0.12)
        : 0;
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
      const halfExt = (slot.rotation === 1 || slot.rotation === 3 ? slot.effH : slot.effW) * halfM;
      const baseX = slot.localX_M + ex * halfExt;
      const baseY = slot.localY_M + ey * halfExt;
      const areaScale = Math.min(1.6, Math.max(1, (slot.effW * slot.effH) * 0.42));
      const plumeLen = (0.7 + Math.abs(slot.thrustRatio) * 1.9) * CELL_SIZE_M * 0.5 * areaScale;
      const hw = 0.45 * Math.min(2.1, Math.max(1, (slot.effW * slot.effH) * 0.55));
      g.poly([baseX + px * hw, baseY + py * hw, baseX + ex * plumeLen, baseY + ey * plumeLen, baseX - px * hw, baseY - py * hw]);
      g.fill({ color: slot.thrustRatio >= 0 ? engineTint : 0xfbbf24, alpha: 0.78 });
    }
  }

  destroy(): void {
    this.resetCaches();
    this.rootLayer.destroy({ children: true, context: true });
  }
}
