import type RAPIER from '@dimforge/rapier2d-compat';
import {
  DIR_DX,
  DIR_DY,
  getBlockDef,
  getWedgeVertices,
  pointInTriangle,
} from '../data/blocks';
import type { ShipBlueprint } from '../schemas/blueprint';
import { createBlockColliderDesc } from './blockCollider';
import { CELL_SIZE_M, REGROW_COOLDOWN_S, REGROW_STEP_S } from './constants';
import {
  areSlotsStructurallyConnected,
  type ColliderRegistryCallbacks,
  type MutableShipView,
  packGridCoord,
  type ReadonlyShipView,
  type ShipSlot,
} from './shipTypes';

export type { ReadonlyShipSlotView, ReadonlyShipView, ShipSlot } from './shipTypes';

/**
 * Compound rigid-body ship anchored permanently at its (0, 0) Command Core.
 * Each live block owns one Rapier collider; Rapier recomputes mass, inertia, and localCom live.
 */
export class Ship {
  readonly id: number;
  readonly blueprint: ShipBlueprint;
  readonly body: RAPIER.RigidBody;
  readonly slots: ShipSlot[];

  private readonly rapier: typeof RAPIER;
  private readonly rapierWorld: RAPIER.World;
  private readonly registry: ColliderRegistryCallbacks;
  private readonly coordToSlot = new Map<number, number>();

  private aliveCount = 0;
  private regrowCooldownS = 0;
  private regrowTimerS = 0;
  private disposed = false;

  throttleInput = 0;
  turnInput = 0;

  private readonly view: MutableShipView;

  constructor(
    id: number,
    blueprint: ShipBlueprint,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    registry: ColliderRegistryCallbacks,
    x_M = 0,
    y_M = 0,
    rotationRad = 0,
  ) {
    this.id = id;
    this.blueprint = blueprint;
    this.rapier = rapier;
    this.rapierWorld = rapierWorld;
    this.registry = registry;

    const sortedBlocks = [...blueprint.blocks].sort((a, b) => {
      if (a.gx === 0 && a.gy === 0) return -1;
      if (b.gx === 0 && b.gy === 0) return 1;
      const da = a.gx * a.gx + a.gy * a.gy;
      const db = b.gx * b.gx + b.gy * b.gy;
      return da - db || a.gx - b.gx || a.gy - b.gy;
    });

    this.slots = sortedBlocks.map((block, index) => {
      const def = getBlockDef(block.blockId);
      const slot: ShipSlot = {
        index,
        gx: block.gx,
        gy: block.gy,
        localX_M: block.gx * CELL_SIZE_M,
        localY_M: block.gy * CELL_SIZE_M,
        distFromCore: Math.hypot(block.gx, block.gy),
        wettedAreaFactor: def.shape === 'wedge' ? 0.5 : 1.0,
        def,
        rotation: block.rotation,
        neighbors: [-1, -1, -1, -1],
        alive: false,
        hp: def.maxHp,
        collider: null,
        thrustRatio: 0,
        gimbalRad: 0,
        justRegrewS: 0,
      };
      this.coordToSlot.set(packGridCoord(block.gx, block.gy), index);
      return slot;
    });

    this.buildAdjacency();

    const bodyDesc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(x_M, y_M)
      .setRotation(rotationRad)
      .setLinearDamping(0)
      .setAngularDamping(0);
    this.body = rapierWorld.createRigidBody(bodyDesc);

    for (let i = 0; i < this.slots.length; i += 1) {
      this.attachSlotCollider(i);
    }
    this.body.recomputeMassPropertiesFromColliders();

    this.view = {
      id: this.id,
      blueprintId: blueprint.id,
      name: blueprint.name,
      x_M,
      y_M,
      rotationRad,
      vx_MS: 0,
      vy_MS: 0,
      speed_MS: 0,
      angvelRadS: 0,
      massT: 0,
      inertiaTM2: 0,
      localComX_M: 0,
      localComY_M: 0,
      worldComX_M: x_M,
      worldComY_M: y_M,
      aliveCount: this.aliveCount,
      totalCount: this.slots.length,
      regrowCooldownS: 0,
      isReconstructing: false,
      slots: this.slots,
    };
  }

  private buildAdjacency(): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined) {
        continue;
      }
      for (let dir = 0; dir < 4; dir += 1) {
        const dx = DIR_DX[dir];
        const dy = DIR_DY[dir];
        if (dx === undefined || dy === undefined) {
          continue;
        }
        const nIdx = this.coordToSlot.get(packGridCoord(slot.gx + dx, slot.gy + dy));
        if (nIdx !== undefined) {
          slot.neighbors[dir] = nIdx;
        }
      }
    }
  }

  attachSlotCollider(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (slot === undefined || slot.alive) {
      return;
    }
    const colDesc = createBlockColliderDesc(
      this.rapier,
      slot.def,
      slot.rotation,
      slot.localX_M,
      slot.localY_M,
    );
    const collider = this.rapierWorld.createCollider(colDesc, this.body);
    slot.collider = collider;
    slot.alive = true;
    slot.hp = slot.def.maxHp;
    this.aliveCount += 1;
    this.registry.onAttach(collider.handle, this.id, slotIndex);
  }

  detachSlotCollider(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (slot === undefined || !slot.alive) {
      return;
    }
    if (slot.collider !== null) {
      const handle = slot.collider.handle;
      this.registry.onDetach(handle);
      this.rapierWorld.removeCollider(slot.collider, false);
      slot.collider = null;
    }
    slot.alive = false;
    slot.hp = 0;
    slot.thrustRatio = 0;
    slot.gimbalRad = 0;
    slot.justRegrewS = 0;
    this.aliveCount -= 1;
  }

  recomputeMassProperties(): void {
    if (!this.disposed) {
      this.body.recomputeMassPropertiesFromColliders();
    }
  }

  triggerDamageCooldown(): void {
    this.regrowCooldownS = REGROW_COOLDOWN_S;
    this.regrowTimerS = 0;
  }

  /** Analytical hit-test in O(1); works cleanly at Tick 0 and while paused. */
  findAliveSlotAtWorldPoint(worldX_M: number, worldY_M: number): number {
    if (this.disposed) {
      return -1;
    }
    const pos = this.body.translation();
    const angle = this.body.rotation();
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const dx = worldX_M - pos.x;
    const dy = worldY_M - pos.y;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;

    const gx = Math.round(lx / CELL_SIZE_M);
    const gy = Math.round(ly / CELL_SIZE_M);
    const slotIndex = this.coordToSlot.get(packGridCoord(gx, gy));
    if (slotIndex === undefined) {
      return -1;
    }

    const slot = this.slots[slotIndex];
    if (slot === undefined || !slot.alive) {
      return -1;
    }

    const halfM = CELL_SIZE_M * 0.5;
    const cx = lx - slot.localX_M;
    const cy = ly - slot.localY_M;
    if (Math.abs(cx) > halfM || Math.abs(cy) > halfM) {
      return -1;
    }

    if (slot.def.shape === 'wedge') {
      const [v0, v1, v2] = getWedgeVertices(halfM, slot.rotation);
      if (!pointInTriangle(cx, cy, v0, v1, v2)) {
        return -1;
      }
    }

    return slotIndex;
  }

  stepRegrowth(dt: number): boolean {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.justRegrewS > 0) {
        slot.justRegrewS = Math.max(0, slot.justRegrewS - dt);
      }
    }

    if (this.aliveCount >= this.slots.length) {
      this.regrowCooldownS = 0;
      this.regrowTimerS = 0;
      return false;
    }

    if (this.regrowCooldownS > 0) {
      this.regrowCooldownS = Math.max(0, this.regrowCooldownS - dt);
      if (this.regrowCooldownS > 0) {
        return false;
      }
    }

    let regrewAny = false;
    this.regrowTimerS += dt;
    while (this.regrowTimerS >= REGROW_STEP_S && this.aliveCount < this.slots.length) {
      this.regrowTimerS -= REGROW_STEP_S;
      const nextIndex = this.findNextRegrowSlot();
      if (nextIndex < 0) {
        break;
      }
      this.attachSlotCollider(nextIndex);
      const regrown = this.slots[nextIndex];
      if (regrown !== undefined) {
        regrown.justRegrewS = 0.35;
      }
      regrewAny = true;
    }

    if (regrewAny) {
      this.recomputeMassProperties();
    }
    return regrewAny;
  }

  private findNextRegrowSlot(): number {
    let bestIndex = -1;
    let bestDist = Infinity;

    for (let i = 0; i < this.slots.length; i += 1) {
      const candidate = this.slots[i];
      if (candidate === undefined || candidate.alive || candidate.distFromCore >= bestDist) {
        continue;
      }
      for (let dir = 0; dir < 4; dir += 1) {
        const nIdx = candidate.neighbors[dir];
        if (nIdx === undefined || nIdx < 0) {
          continue;
        }
        const neighbor = this.slots[nIdx];
        if (
          neighbor !== undefined &&
          neighbor.alive &&
          areSlotsStructurallyConnected(candidate, dir, neighbor)
        ) {
          bestIndex = i;
          bestDist = candidate.distFromCore;
          break;
        }
      }
    }

    return bestIndex;
  }

  repairAll(): void {
    if (this.disposed) {
      return;
    }
    let changed = false;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && !slot.alive) {
        this.attachSlotCollider(i);
        slot.justRegrewS = 0.35;
        changed = true;
      }
    }
    this.regrowCooldownS = 0;
    this.regrowTimerS = 0;
    if (changed) {
      this.recomputeMassProperties();
    }
  }

  getView(): ReadonlyShipView {
    const pos = this.body.translation();
    const vel = this.body.linvel();
    const localCom = this.body.localCom();
    const worldCom = this.body.worldCom();

    this.view.x_M = pos.x;
    this.view.y_M = pos.y;
    this.view.rotationRad = this.body.rotation();
    this.view.vx_MS = vel.x;
    this.view.vy_MS = vel.y;
    this.view.speed_MS = Math.hypot(vel.x, vel.y);
    this.view.angvelRadS = this.body.angvel();
    this.view.massT = this.body.mass();
    this.view.inertiaTM2 = this.body.principalInertia();
    this.view.localComX_M = localCom.x;
    this.view.localComY_M = localCom.y;
    this.view.worldComX_M = worldCom.x;
    this.view.worldComY_M = worldCom.y;
    this.view.aliveCount = this.aliveCount;
    this.view.regrowCooldownS = this.regrowCooldownS;
    this.view.isReconstructing =
      this.aliveCount < this.slots.length && this.regrowCooldownS <= 0;

    return this.view;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.collider !== null) {
        this.registry.onDetach(slot.collider.handle);
        slot.collider = null;
      }
    }
    this.rapierWorld.removeRigidBody(this.body);
  }
}
