import type RAPIER from '@dimforge/rapier2d-compat';
import type { BlockDef, BlockRotation } from '../schemas/block';
import { createBlockColliderDesc } from './blockCollider';
import { DEBRIS_LIFETIME_S } from './constants';
import { applyHydrodynamicDrag, type HydroSlot } from './hydrodynamics';

export interface DebrisBlockInput {
  readonly gx: number;
  readonly gy: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
  readonly wettedAreaFactor: number;
}

export interface ReadonlyDebrisBlockView {
  readonly gx: number;
  readonly gy: number;
  readonly localX_M: number;
  readonly localY_M: number;
  readonly def: BlockDef;
  readonly rotation: BlockRotation;
}

export interface ReadonlyDebrisView {
  readonly id: number;
  readonly x_M: number;
  readonly y_M: number;
  readonly rotationRad: number;
  readonly ageS: number;
  readonly fadeAlpha: number;
  readonly blocks: readonly ReadonlyDebrisBlockView[];
}

interface DebrisSlot extends DebrisBlockInput, HydroSlot {
  readonly alive: boolean;
}

const SEPARATION_SPEED_MS = 1.5;

/**
 * Drifting, hydrodynamically damped hull wreckage spawned by BFS fracture.
 * Explicitly removes its Rapier RigidBody and colliders on expiry or disposal.
 */
export class DebrisChunk {
  readonly id: number;
  private readonly body: RAPIER.RigidBody;
  private readonly slots: DebrisSlot[];
  private ageS = 0;
  private disposed = false;

  private readonly view: {
    id: number;
    x_M: number;
    y_M: number;
    rotationRad: number;
    ageS: number;
    fadeAlpha: number;
    blocks: readonly ReadonlyDebrisBlockView[];
  };

  constructor(
    id: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    parentBody: RAPIER.RigidBody,
    blocks: readonly DebrisBlockInput[],
  ) {
    this.id = id;
    this.slots = blocks.map((b) => ({ ...b, alive: true }));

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
      if (slot === undefined) {
        continue;
      }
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
      if (slot === undefined) {
        continue;
      }
      const colDesc = createBlockColliderDesc(
        rapier,
        slot.def,
        slot.rotation,
        slot.localX_M,
        slot.localY_M,
      );
      rapierWorld.createCollider(colDesc, this.body);
    }

    this.body.recomputeMassPropertiesFromColliders();

    this.view = {
      id: this.id,
      x_M: parentPos.x,
      y_M: parentPos.y,
      rotationRad: parentRot,
      ageS: 0,
      fadeAlpha: 1,
      blocks: this.slots,
    };
  }

  applyDrag(): void {
    if (this.disposed) {
      return;
    }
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
    this.view.x_M = pos.x;
    this.view.y_M = pos.y;
    this.view.rotationRad = this.body.rotation();
    this.view.ageS = this.ageS;
    const remainingRatio = Math.max(0, 1 - this.ageS / DEBRIS_LIFETIME_S);
    this.view.fadeAlpha = Math.min(1, remainingRatio * 1.4);
    return this.view;
  }

  dispose(rapierWorld: RAPIER.World): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    rapierWorld.removeRigidBody(this.body);
  }
}
