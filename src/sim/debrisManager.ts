import type RAPIER from '@dimforge/rapier2d-compat';
import {
  DebrisChunk,
  type DebrisBlockInput,
  type DebrisColliderCallbacks,
} from './debris';
import type { BlockDef } from '../schemas/block';
import type { FactionId } from './shipTypes';
import { areSlotsStructurallyConnected } from './shipTypes';

export interface DebrisSlotRef {
  readonly debrisId: number;
  readonly slotIndex: number;
}

function swapPop<T>(arr: T[], index: number): void {
  const last = arr.pop();
  if (last !== undefined && index < arr.length) arr[index] = last;
}

/**
 * Manages sinking DebrisChunk instances: collider handle indexing, direct & splash
 * block destruction, connected-component sub-fracturing, and expiry cleanup.
 */
export class DebrisManager {
  private readonly chunks: DebrisChunk[] = [];
  private readonly colliderToDebris = new Map<number, DebrisSlotRef>();

  readonly registry: DebrisColliderCallbacks = {
    onAttach: (handle, debrisId, slotIndex) => {
      this.colliderToDebris.set(handle, { debrisId, slotIndex });
    },
    onDetach: (handle) => {
      this.colliderToDebris.delete(handle);
    },
  };

  getChunks(): readonly DebrisChunk[] {
    return this.chunks;
  }

  addChunks(spawned: readonly DebrisChunk[]): void {
    for (let i = 0; i < spawned.length; i += 1) {
      const c = spawned[i];
      if (c !== undefined) this.chunks.push(c);
    }
  }

  readonly lookupByCollider = (colliderHandle: number): DebrisSlotRef | undefined =>
    this.colliderToDebris.get(colliderHandle);

  private findChunkIndex(debrisId: number): number {
    for (let i = 0; i < this.chunks.length; i += 1) {
      if (this.chunks[i]?.id === debrisId) return i;
    }
    return -1;
  }

  damageSlot(
    debrisId: number,
    slotIndex: number,
    damage: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    allocId: () => number,
    onDestroyed?: (def: BlockDef, wx_M: number, wy_M: number, faction: FactionId | undefined, isElite: boolean) => void,
  ): boolean {
    const chunkIdx = this.findChunkIndex(debrisId);
    if (chunkIdx < 0) return false;
    const chunk = this.chunks[chunkIdx];
    if (chunk === undefined || chunk.isDisposed()) return false;
    if (!chunk.applySlotDamage(slotIndex, damage)) return false;
    const slot = chunk.getSlots()[slotIndex];
    if (slot !== undefined && onDestroyed !== undefined) {
      const body = chunk.getBody();
      const pos = body.translation();
      const rot = body.rotation();
      const wx = pos.x + slot.localX_M * Math.cos(rot) - slot.localY_M * Math.sin(rot);
      const wy = pos.y + slot.localX_M * Math.sin(rot) + slot.localY_M * Math.cos(rot);
      onDestroyed(slot.def, wx, wy, chunk.faction, chunk.isElite);
    }
    return this.destroySlotAndFracture(chunkIdx, slotIndex, rapier, rapierWorld, allocId);
  }

  destroyBlockAtPoint(
    worldX_M: number,
    worldY_M: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    allocId: () => number,
  ): boolean {
    for (let i = 0; i < this.chunks.length; i += 1) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk.isDisposed()) continue;
      const slotIdx = chunk.findAliveSlotAtWorldPoint(worldX_M, worldY_M);
      if (slotIdx >= 0) {
        return this.destroySlotAndFracture(i, slotIdx, rapier, rapierWorld, allocId);
      }
    }
    return false;
  }

  private destroySlotAndFracture(
    chunkIdx: number,
    slotIndex: number,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    allocId: () => number,
  ): boolean {
    const chunk = this.chunks[chunkIdx];
    if (chunk === undefined || chunk.isDisposed()) return false;

    chunk.detachSlotCollider(slotIndex, rapierWorld);
    if (chunk.getAliveCount() <= 0) {
      chunk.dispose(rapierWorld);
      swapPop(this.chunks, chunkIdx);
      return true;
    }

    const slots = chunk.getSlots();
    const visited = new Uint8Array(slots.length);
    const components: number[][] = [];
    const queue: number[] = [];

    for (let i = 0; i < slots.length; i += 1) {
      const start = slots[i];
      if (start === undefined || !start.alive || visited[i] !== 0) continue;

      const comp: number[] = [];
      queue.length = 0;
      visited[i] = 1;
      queue.push(i);

      for (let head = 0; head < queue.length; head += 1) {
        const idx = queue[head];
        const cur = idx === undefined ? undefined : slots[idx];
        if (idx === undefined || cur === undefined || !cur.alive) continue;
        comp.push(idx);

        for (let dir = 0; dir < 4; dir += 1) {
          const nIdx = cur.neighbors[dir];
          if (nIdx === undefined || nIdx < 0 || visited[nIdx] !== 0) continue;
          const neighbor = slots[nIdx];
          if (
            neighbor !== undefined &&
            neighbor.alive &&
            areSlotsStructurallyConnected(cur, dir, neighbor)
          ) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
      if (comp.length > 0) components.push(comp);
    }

    if (components.length >= 2) {
      components.sort((a, b) => b.length - a.length);
      const inheritedAgeS = chunk.getAgeS();
      const parentBody = chunk.getBody();

      for (let c = 1; c < components.length; c += 1) {
        const comp = components[c];
        if (comp === undefined || comp.length === 0) continue;
        const inputs: DebrisBlockInput[] = [];
        for (let k = 0; k < comp.length; k += 1) {
          const sIdx = comp[k];
          const slot = sIdx === undefined ? undefined : slots[sIdx];
          if (slot === undefined || !slot.alive) continue;
          inputs.push({
            gx: slot.gx,
            gy: slot.gy,
            localX_M: slot.localX_M,
            localY_M: slot.localY_M,
            def: slot.def,
            rotation: slot.rotation,
            wettedAreaFactor: slot.wettedAreaFactor,
            hp: Math.max(1, slot.hp),
          });
        }
        for (let k = 0; k < comp.length; k += 1) {
          const sIdx = comp[k];
          if (sIdx !== undefined) chunk.detachSlotCollider(sIdx, rapierWorld);
        }
        if (inputs.length > 0) {
          this.chunks.push(
            new DebrisChunk(
              allocId(),
              rapier,
              rapierWorld,
              parentBody,
              inputs,
              this.registry,
              inheritedAgeS,
              chunk.faction,
              chunk.isElite,
            ),
          );
        }
      }
    }

    chunk.recomputeMassProperties();
    return true;
  }

  applyDragAll(): void {
    for (let i = 0; i < this.chunks.length; i += 1) {
      this.chunks[i]?.applyDrag();
    }
  }

  stepExpiry(rapierWorld: RAPIER.World, dt: number): void {
    for (let i = this.chunks.length - 1; i >= 0; i -= 1) {
      const chunk = this.chunks[i];
      if (chunk !== undefined && chunk.stepAge(dt)) {
        chunk.dispose(rapierWorld);
        swapPop(this.chunks, i);
      }
    }
  }

  clear(): void {
    this.chunks.length = 0;
    this.colliderToDebris.clear();
  }
}
