import type { ReadonlyWorldState } from '../sim/worldTypes';
import { isPointVisible, type CameraBounds } from './cameraBounds';
import type { CameraTrauma } from './cameraTrauma';
import type { DamageEmitter } from './fx/damageEmitter';
import type { FxSystem } from './fx/fxSystem';
import type { OilSlickRenderer } from './fx/oilSlickRenderer';
import type { TrailRenderer } from './fx/trailRenderer';
import type { ShipRenderer } from './shipRenderer';
import type { Viewport } from './viewport';

export interface SceneEventConsumerDeps {
  readonly fxSystem: FxSystem;
  readonly trailRenderer: TrailRenderer;
  readonly oilSlickRenderer: OilSlickRenderer;
  readonly damageEmitter: DamageEmitter;
  readonly shipRenderer: ShipRenderer;
  readonly cameraTrauma: CameraTrauma;
  readonly viewport: Viewport;
}

function triggerShipRecoil(
  shipRenderer: ShipRenderer,
  state: ReadonlyWorldState,
  shipId: number,
  x_M: number,
  y_M: number,
): void {
  if (shipId < 0) return;
  for (let s = 0; s < state.ships.length; s += 1) {
    const ship = state.ships[s];
    if (ship !== undefined && ship.id === shipId) {
      shipRenderer.triggerMuzzleRecoil(ship, x_M, y_M, state.simTimeS);
      return;
    }
  }
}

/**
 * Drains VisualEventRing into particle FX, turret recoil, hit flashes, oil slicks, and camera trauma
 * using its own cursor without touching simulation state.
 */
export class SceneEventDrainer {
  private lastVisualSeq = 0;
  private lastFlagshipId = -1;

  reset(): void {
    this.lastVisualSeq = 0;
    this.lastFlagshipId = -1;
  }

  syncCursorToLatest(latestSeq: number): void {
    this.lastVisualSeq = latestSeq;
  }

  drain(state: ReadonlyWorldState, deps: SceneEventConsumerDeps, camBounds?: CameraBounds): void {
    if (state.flagship !== null) this.lastFlagshipId = state.flagship.id;
    const ring = state.visualEvents;
    if (ring.latestSeq < this.lastVisualSeq) {
      this.lastVisualSeq = 0;
      deps.fxSystem.resetCaches();
      deps.trailRenderer.resetCaches();
      deps.oilSlickRenderer.resetCaches();
      deps.damageEmitter.resetCaches();
      deps.cameraTrauma.reset();
    }
    if (ring.latestSeq === this.lastVisualSeq) return;

    const ownShipId = state.flagship?.id ?? this.lastFlagshipId;
    const cam = deps.viewport.getCameraView();
    const startSeq = Math.max(this.lastVisualSeq + 1, ring.latestSeq - ring.capacity + 1);

    for (let seq = startSeq; seq <= ring.latestSeq; seq += 1) {
      const ev = ring.entries[seq % ring.capacity];
      if (ev === undefined || ev.seq !== seq) continue;
      if (camBounds === undefined || isPointVisible(camBounds, ev.x_M, ev.y_M)) deps.fxSystem.emitEvent(ev);
      if (ev.kind === 'muzzle') {
        triggerShipRecoil(deps.shipRenderer, state, ev.shipId, ev.x_M, ev.y_M);
        if (ev.shipId === ownShipId && ev.scale >= 1.35) {
          deps.cameraTrauma.addTrauma(Math.min(0.18, ev.scale * 0.07));
          deps.cameraTrauma.addZoomPunch(0.012);
        }
      } else if (ev.kind === 'launch') {
        triggerShipRecoil(deps.shipRenderer, state, ev.shipId, ev.x_M, ev.y_M);
        if (ev.shipId === ownShipId && ev.scale >= 1.35) {
          deps.cameraTrauma.addTrauma(0.08);
          deps.cameraTrauma.addZoomPunch(0.008);
        }
      } else if (ev.kind === 'hull_hit') {
        if (ev.shipId >= 0) deps.shipRenderer.triggerHitFlash(ev.shipId, state.simTimeS);
        if (ev.shipId === ownShipId) deps.cameraTrauma.addTrauma(Math.min(0.32, 0.12 + ev.scale * 0.08));
      } else if (ev.kind === 'explosion') {
        const dist = Math.hypot(ev.x_M - cam.centerX_M, ev.y_M - cam.centerY_M);
        if (dist < 140) {
          const att = 1 - dist / 140;
          deps.cameraTrauma.addTrauma(Math.min(0.38, (0.1 + ev.scale * 0.04) * att * att));
        }
      } else if (ev.kind === 'ship_sunk') {
        deps.oilSlickRenderer.spawnSlick(ev.x_M, ev.y_M, Math.max(4.5, Math.min(18, ev.scale * 3.4)), ev.angleRad, state.simTimeS);
        const dist = Math.hypot(ev.x_M - cam.centerX_M, ev.y_M - cam.centerY_M);
        if (dist < 200) {
          const att = 1 - dist / 200;
          deps.cameraTrauma.addTrauma(Math.min(0.65, (0.28 + ev.scale * 0.05) * att));
        }
        if (ev.shipId === ownShipId) deps.cameraTrauma.addZoomPunch(0.02);
        if (state.flagship === null && ev.shipId === this.lastFlagshipId) this.lastFlagshipId = -1;
      }
    }
    this.lastVisualSeq = ring.latestSeq;
  }
}
