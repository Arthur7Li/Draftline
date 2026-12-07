import type RAPIER from '@dimforge/rapier2d-compat';
import { DIR_DX, DIR_DY } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import { createBlockColliderDesc } from './blockCollider';
import { DEBRIS_LIFETIME_S } from './constants';
import { applyHydrodynamicDrag, type HydroSlot } from './hydrodynamics';
import { findAliveSlotAtWorldPoint } from './shipHitTest';
import { packGridCoord } from './shipTypes';

export interface DebrisBlockInput {
  readonly gx: number;
  readonly gy: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
  readonly wettedAreaFactor: number;
  readonly hp?: number;
}

export interface ReadonlyDebrisBlockView {
  readonly gx: number;
  readonly gy: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
  readonly alive: boolean;
  readonly hp: number;
}

export interface ReadonlyDebrisView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly rotationRad: number;
  readonly vx_MS: number;
  readonly vy_MS: number;
  readonly angvelRadS: number;
  readonly ageS: number;
  readonly fadeAlpha: number;
  readonly aliveCount: number;
  readonly revision: number;
  readonly blocks: readonly ReadonlyDebrisBlockView[];
}

export interface DebrisColliderCallbacks {
  readonly onAttach: (colliderHandle: number, debrisId: number, slotIndex: number) => void;
  readonly onDetach: (colliderHandle: number) => void;
}

export interface DebrisSlot extends DebrisBlockInput, HydroSlot {
  readonly index: number;
  readonly neighbors: [number, number, number, number];
  alive: boolean;
  hp: number;
  collider: RAPIER.Collider | null;
}

const SEPARATION_SPEED_MS = 1.5;

/**
 * Destructible, hydrodynamically damped hull wreckage spawned by BFS fracture.
 * Explicitly removes its Rapier RigidBody and colliders on destruction, expiry, or disposal.
 */
export class DebrisChunk {
  readonly id: number;
  readonly faction: 'player' | 'enemy' | undefined;
  readonly isElite: boolean;
  readonly boundingRadius_M: number;
  private readonly body: RAPIER.RigidBody;
  private readonly slots: DebrisSlot[];
  private readonly registry: DebrisColliderCallbacks | undefined;
  private readonly coordToSlot = new Map<number, number>();
  private ageS: number;
  private aliveCount: number;
  private revision = 1;
  private disposed = false;

  private readonly view: { -readonly [K in keyof ReadonlyDebrisView]: ReadonlyDebrisView[K] };

  constructor(
    id: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    parentBody: RAPIER.RigidBody,
    blocks: readonly DebrisBlockInput[],
    registry?: DebrisColliderCallbacks,
    initialAgeS = 0,
    faction?: 'player' | 'enemy',
    isElite = false,
  ) {
    this.id = id;
    this.faction = faction;
    this.isElite = isElite;
    this.registry = registry;
    this.ageS = initialAgeS;
    this.slots = blocks.map((b, index) => {
      const initHp = b.hp !== undefined ? Math.max(1, Math.min(b.def.maxHp, b.hp)) : b.def.maxHp;
      this.coordToSlot.set(packGridCoord(b.gx, b.gy), index);
      return {
        ...b,
        index,
        neighbors: [-1, -1, -1, -1],
        alive: true,
        hp: initHp,
        collider: null,
      };
    });
    this.aliveCount = this.slots.length;
    let maxR = 2;
    for (let i = 0; i < this.slots.length; i += 1) {
      const sl = this.slots[i];
      if (sl !== undefined) maxR = Math.max(maxR, Math.hypot(sl.localX_M, sl.localY_M) + 2);
    }
    this.boundingRadius_M = maxR;
    this.buildAdjacency();

    const parentPos = parentBody.translation();
    const parentRot = parentBody.rotation();
    const parentCom = parentBody.worldCom();
    const cos = Math.cos(parentRot);
    const sin = Math.sin(parentRot);

    let sumX = 0;
    let sumY = 0;
    let sumMass = 0;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined) continue;
      sumX += slot.localX_M * slot.def.massT;
      sumY += slot.localY_M * slot.def.massT;
      sumMass += slot.def.massT;
    }

    const avgLocalX = sumMass > 0 ? sumX / sumMass : 0;
    const avgLocalY = sumMass > 0 ? sumY / sumMass : 0;
    const chunkWorldX = parentPos.x + avgLocalX * cos - avgLocalY * sin;
    const chunkWorldY = parentPos.y + avgLocalX * sin + avgLocalY * cos;

    const inheritedVel = parentBody.velocityAtPoint({ x: chunkWorldX, y: chunkWorldY });
    let sepVx = 0;
    let sepVy = 0;
    const outDx = chunkWorldX - parentCom.x;
    const outDy = chunkWorldY - parentCom.y;
    const outLen = Math.hypot(outDx, outDy);
    if (outLen > 1e-4) {
      sepVx = (outDx / outLen) * SEPARATION_SPEED_MS;
      sepVy = (outDy / outLen) * SEPARATION_SPEED_MS;
    }

    const bodyDesc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(parentPos.x, parentPos.y)
      .setRotation(parentRot)
      .setLinvel(inheritedVel.x + sepVx, inheritedVel.y + sepVy)
      .setAngvel(parentBody.angvel())
      .setLinearDamping(0)
      .setAngularDamping(0);

    this.body = rapierWorld.createRigidBody(bodyDesc);

    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined) continue;
      const colDesc = createBlockColliderDesc(
        rapier, slot.def, slot.rotation, slot.localX_M, slot.localY_M,
      );
      const collider = rapierWorld.createCollider(colDesc, this.body);
      slot.collider = collider;
      this.registry?.onAttach(collider.handle, this.id, i);
    }

    this.body.recomputeMassPropertiesFromColliders();

    this.view = {
      id: this.id,
      x_M: parentPos.x,
      y_M: parentPos.y,
      rotationRad: parentRot,
      vx_MS: inheritedVel.x + sepVx,
      vy_MS: inheritedVel.y + sepVy,
      angvelRadS: parentBody.angvel(),
      ageS: this.ageS,
      fadeAlpha: 1,
      aliveCount: this.aliveCount,
      revision: this.revision,
      blocks: this.slots,
    };
  }

  private buildAdjacency(): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined) continue;
      for (let dir = 0; dir < 4; dir += 1) {
        const dx = DIR_DX[dir];
        const dy = DIR_DY[dir];
        if (dx === undefined || dy === undefined) continue;
        const nIdx = this.coordToSlot.get(packGridCoord(slot.gx + dx, slot.gy + dy));
        if (nIdx !== undefined) slot.neighbors[dir] = nIdx;
      }
    }
  }

  getBody(): RAPIER.RigidBody { return this.body; }
  getSlots(): readonly DebrisSlot[] { return this.slots; }
  getAliveCount(): number { return this.aliveCount; }
  getAgeS(): number { return this.ageS; }
  isDisposed(): boolean { return this.disposed; }

  findAliveSlotAtWorldPoint(worldX_M: number, worldY_M: number): number {
    return this.disposed
      ? -1
      : findAliveSlotAtWorldPoint(this.body, this.slots, this.coordToSlot, worldX_M, worldY_M);
  }

  applySlotDamage(slotIndex: number, damage: number): boolean {
    if (this.disposed || damage <= 0) return false;
    const slot = this.slots[slotIndex];
    if (slot === undefined || !slot.alive) return false;
    slot.hp = Math.max(0, slot.hp - damage);
    this.revision += 1;
    return slot.hp <= 0;
  }

  detachSlotCollider(slotIndex: number, rapierWorld: RAPIER.World): void {
    if (this.disposed) return;
    const slot = this.slots[slotIndex];
    if (slot === undefined || !slot.alive) return;
    if (slot.collider !== null) {
      this.registry?.onDetach(slot.collider.handle);
      rapierWorld.removeCollider(slot.collider, false);
      slot.collider = null;
    }
    slot.alive = false;
    slot.hp = 0;
    this.aliveCount -= 1;
    this.revision += 1;
  }

  recomputeMassProperties(): void {
    if (!this.disposed && this.aliveCount > 0) {
      this.body.recomputeMassPropertiesFromColliders();
    }
  }

  applyDrag(): void {
    if (this.disposed) return;
    this.body.resetForces(true);
    this.body.resetTorques(true);
    applyHydrodynamicDrag(this.body, this.slots);
  }

  /** Advances debris sink timer; returns true once lifetime expires. */
  stepAge(dt: number): boolean {
    this.ageS += dt;
    return this.ageS >= DEBRIS_LIFETIME_S;
  }

  getView(): ReadonlyDebrisView {
    const pos = this.body.translation();
    const vel = this.body.linvel();
    this.view.x_M = pos.x;
    this.view.y_M = pos.y;
    this.view.rotationRad = this.body.rotation();
    this.view.vx_MS = vel.x;
    this.view.vy_MS = vel.y;
    this.view.angvelRadS = this.body.angvel();
    this.view.ageS = this.ageS;
    const remainingRatio = Math.max(0, 1 - this.ageS / DEBRIS_LIFETIME_S);
    this.view.fadeAlpha = Math.min(1, remainingRatio * 1.4);
    this.view.aliveCount = this.aliveCount;
    this.view.revision = this.revision;
    return this.view;
  }

  dispose(rapierWorld: RAPIER.World): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.collider !== null) {
        this.registry?.onDetach(slot.collider.handle);
        slot.collider = null;
      }
    }
    rapierWorld.removeRigidBody(this.body);
  }
}
