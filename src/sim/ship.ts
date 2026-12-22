import type RAPIER from '@dimforge/rapier2d-compat';
import { getBlockDef } from '../data/blocks';
import { ALL_MANUAL_GROUPS_MASK, resolveBlockWeaponGroup } from '../data/weaponGroups';
import type { BlueprintBlock, ShipBlueprint } from '../schemas/blueprint';
import { createBlockColliderDesc } from './blockCollider';
import { CELL_SIZE_M, REGROW_COOLDOWN_S } from './constants';
import { buildMultiCellAdjacency, forEachOccupiedCell, getSlotLocalGeometry } from './footprint';
import {
  isShipSlotClearForRegrowth, repairAllShipSlots, stepShipRegrowth, type RegrowthTimers,
} from './regrowth';
import { findAliveSlotAtWorldPoint as findSlotAtPoint } from './shipHitTest';
import {
  createShipAiMemory, type AiRole, type AiState, type ColliderRegistryCallbacks,
  type FactionId, type MutableShipView, packGridCoord, type ReadonlyShipView,
  type ShipAiMemory, type ShipSlot,
} from './shipTypes';

export type { AiRole, AiState, FactionId, ReadonlyShipSlotView, ReadonlyShipView, ShipSlot } from './shipTypes';

/**
 * Compound rigid-body ship anchored permanently at its (0, 0) Command Core.
 * Each live block owns one Rapier collider; Rapier recomputes mass, inertia, and localCom live.
 */
export class Ship {
  readonly id: number;
  readonly faction: FactionId;
  blueprint: ShipBlueprint;
  readonly body: RAPIER.RigidBody;
  readonly slots: ShipSlot[];
  readonly boundingRadius_M: number;

  private readonly rapier: typeof RAPIER;
  private readonly rapierWorld: RAPIER.World;
  private readonly registry: ColliderRegistryCallbacks;
  private readonly coordToSlot = new Map<number, number>();
  private readonly regrowth: RegrowthTimers = { cooldownS: 0, stepTimerS: 0 };
  private aliveCount = 0;
  private hullRevision = 1;
  private disposed = false;

  throttleInput = 0;
  turnInput = 0;
  aimWorldX_M = 100;
  aimWorldY_M = 0;
  fireGroupsMask = 0;
  aiControlled: boolean;
  isElite = false;
  patrolX_M: number | null = null;
  patrolY_M: number | null = null;
  aiState: AiState;
  aiTargetId: number | null = null;
  lockedTargetShipId: number | null = null;
  aiOrbitSign: 1 | -1;
  readonly aiMem: ShipAiMemory = createShipAiMemory();
  private readonly view: MutableShipView;

  get fireInput(): boolean { return this.fireGroupsMask !== 0; }
  set fireInput(firing: boolean) { this.fireGroupsMask = firing ? ALL_MANUAL_GROUPS_MASK : 0; }

  constructor(
    id: number,
    blueprint: ShipBlueprint,
    rapier: typeof RAPIER,
    rapierWorld: RAPIER.World,
    registry: ColliderRegistryCallbacks,
    x_M = 0,
    y_M = 0,
    rotationRad = 0,
    faction: FactionId = 'player',
    aiControlled = false,
    orbitSign: 1 | -1 = 1,
  ) {
    this.id = id;
    this.faction = faction;
    this.blueprint = blueprint;
    this.rapier = rapier;
    this.rapierWorld = rapierWorld;
    this.registry = registry;
    this.aiControlled = aiControlled;
    this.aiState = aiControlled ? 'approach' : 'manual';
    this.aiOrbitSign = orbitSign;

    const sortedBlocks = [...blueprint.blocks].sort((a, b) => {
      if (a.gx === 0 && a.gy === 0) return -1;
      if (b.gx === 0 && b.gy === 0) return 1;
      const da = a.gx * a.gx + a.gy * a.gy;
      const db = b.gx * b.gx + b.gy * b.gy;
      return da - db || a.gx - b.gx || a.gy - b.gy;
    });

    this.slots = sortedBlocks.map((block, index) => {
      const def = getBlockDef(block.blockId);
      const geom = getSlotLocalGeometry(block.gx, block.gy, def, block.rotation);
      const slot: ShipSlot = {
        index, gx: block.gx, gy: block.gy, effW: geom.effW, effH: geom.effH,
        localX_M: geom.localX_M, localY_M: geom.localY_M,
        distFromCore: Math.hypot(geom.localX_M / CELL_SIZE_M, geom.localY_M / CELL_SIZE_M),
        wettedAreaFactor: (def.shape === 'wedge' ? 0.5 : geom.effW * geom.effH) * def.dragMult,
        def, rotation: block.rotation, fireGroup: resolveBlockWeaponGroup(def, block.fireGroup),
        neighbors: [], alive: false, hp: def.maxHp, collider: null,
        thrustRatio: 0, gimbalRad: 0, turretAngleRad: block.rotation * (Math.PI * 0.5),
        weaponCooldownS: 0, burstRemaining: 0, burstTimerS: 0, rippleRemaining: 0, rippleTimerS: 0, rippleIndex: 0, justRegrewS: 0,
      };
      forEachOccupiedCell(block.gx, block.gy, geom.effW, geom.effH, (cx, cy) => {
        this.coordToSlot.set(packGridCoord(cx, cy), index);
      });
      return slot;
    });
    let maxR = 2;
    for (let i = 0; i < this.slots.length; i += 1) {
      const sl = this.slots[i];
      if (sl !== undefined) maxR = Math.max(maxR, Math.hypot(sl.localX_M, sl.localY_M) + Math.hypot(sl.effW, sl.effH) * CELL_SIZE_M * 0.5);
    }
    this.boundingRadius_M = maxR;
    buildMultiCellAdjacency(this.slots, this.coordToSlot);

    this.body = rapierWorld.createRigidBody(
      rapier.RigidBodyDesc.dynamic().setTranslation(x_M, y_M).setRotation(rotationRad).setLinearDamping(0).setAngularDamping(0),
    );
    for (let i = 0; i < this.slots.length; i += 1) this.attachSlotCollider(i);
    this.body.recomputeMassPropertiesFromColliders();

    this.aimWorldX_M = x_M + Math.cos(rotationRad) * 100;
    this.aimWorldY_M = y_M + Math.sin(rotationRad) * 100;
    this.view = {
      id: this.id, faction: this.faction, blueprintId: blueprint.id, name: blueprint.name,
      x_M, y_M, rotationRad, vx_MS: 0, vy_MS: 0, speed_MS: 0, angvelRadS: 0,
      massT: 0, inertiaTM2: 0, localComX_M: 0, localComY_M: 0, worldComX_M: x_M, worldComY_M: y_M,
      aimWorldX_M: this.aimWorldX_M, aimWorldY_M: this.aimWorldY_M, fireGroupsMask: this.fireGroupsMask,
      aiControlled: this.aiControlled, isElite: this.isElite, aiState: this.aiState,
      aiRole: this.aiMem.role, aiEvading: this.aiMem.evading,
      isTaskForceFlagship: this.aiMem.isTaskForceFlagship, isGrandArmada: this.aiMem.isGrandArmada,
      aiTargetId: this.aiTargetId, lockedTargetShipId: this.lockedTargetShipId, aliveCount: this.aliveCount, totalCount: this.slots.length,
      regrowCooldownS: 0, isReconstructing: false, hullRevision: this.hullRevision, slots: this.slots,
    };
  }

  getAliveCount(): number { return this.aliveCount; }
  bumpHullRevision(): void { this.hullRevision += 1; }
  canRegrowSlot(slotIndex: number): boolean {
    if (this.disposed) return false;
    const slot = this.slots[slotIndex];
    return slot !== undefined && !slot.alive && isShipSlotClearForRegrowth(this.rapier, this.rapierWorld, this.body, slot);
  }
  setAiControlled(enabled: boolean): void {
    this.aiControlled = enabled;
    if (enabled) {
      this.lockedTargetShipId = null;
      if (this.aiState === 'manual') this.aiState = 'approach';
    } else {
      this.aiState = 'manual'; this.aiTargetId = null; this.aiMem.evading = false;
      this.aiMem.ffHoldFire = false; this.aiMem.wasFiringManual = false;
      this.throttleInput = 0; this.turnInput = 0; this.fireGroupsMask = 0;
    }
  }

  attachSlotCollider(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (slot === undefined || slot.alive) return;
    const colDesc = createBlockColliderDesc(this.rapier, slot.def, slot.rotation, slot.localX_M, slot.localY_M);
    const collider = this.rapierWorld.createCollider(colDesc, this.body);
    slot.collider = collider; slot.alive = true; slot.hp = slot.def.maxHp;
    slot.weaponCooldownS = 0; slot.burstRemaining = 0; slot.burstTimerS = 0;
    slot.rippleRemaining = 0; slot.rippleTimerS = 0; slot.rippleIndex = 0;
    slot.turretAngleRad = slot.rotation * (Math.PI * 0.5);
    this.aliveCount += 1; this.hullRevision += 1;
    this.registry.onAttach(collider.handle, this.id, slotIndex);
  }

  detachSlotCollider(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (slot === undefined || !slot.alive) return;
    if (slot.collider !== null) {
      this.registry.onDetach(slot.collider.handle); this.rapierWorld.removeCollider(slot.collider, false); slot.collider = null;
    }
    slot.alive = false; slot.hp = 0; slot.thrustRatio = 0; slot.gimbalRad = 0;
    slot.weaponCooldownS = 0; slot.burstRemaining = 0; slot.burstTimerS = 0; slot.rippleRemaining = 0; slot.rippleTimerS = 0; slot.rippleIndex = 0; slot.justRegrewS = 0;
    this.aliveCount -= 1; this.hullRevision += 1;
  }
  recomputeMassProperties(): void { if (!this.disposed) this.body.recomputeMassPropertiesFromColliders(); }
  triggerDamageCooldown(): void { this.regrowth.cooldownS = REGROW_COOLDOWN_S; this.regrowth.stepTimerS = 0; }
  applySlotDamage(slotIndex: number, damage: number): boolean {
    if (this.disposed || damage <= 0) return false;
    const slot = this.slots[slotIndex]; if (slot === undefined || !slot.alive) return false;
    slot.hp = Math.max(0, slot.hp - damage); this.hullRevision += 1; this.triggerDamageCooldown();
    return slot.hp <= 0;
  }

  findAliveSlotAtWorldPoint(worldX_M: number, worldY_M: number): number {
    return this.disposed ? -1 : findSlotAtPoint(this.body, this.slots, this.coordToSlot, worldX_M, worldY_M);
  }

  stepRegrowth(dt: number): boolean {
    return stepShipRegrowth(this, this.regrowth, dt);
  }

  repairAll(): void { if (!this.disposed) repairAllShipSlots(this, this.regrowth); }

  /** Updates live weapon fire-group bindings and ship name without replacing hull/block structure. */
  applyBlueprintWeaponBindings(blueprint: ShipBlueprint): void {
    if (this.disposed) return;
    const byCoord = new Map<number, BlueprintBlock>();
    for (let i = 0; i < blueprint.blocks.length; i += 1) { const b = blueprint.blocks[i]; if (b !== undefined) byCoord.set(packGridCoord(b.gx, b.gy), b); }
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined) continue;
      const match = byCoord.get(packGridCoord(slot.gx, slot.gy));
      if (match !== undefined && match.blockId === slot.def.id) slot.fireGroup = resolveBlockWeaponGroup(slot.def, match.fireGroup);
    }
    const nextBlocks = this.blueprint.blocks.map((orig) => {
      const match = byCoord.get(packGridCoord(orig.gx, orig.gy));
      if (match === undefined || match.blockId !== orig.blockId) return orig;
      return { ...orig, ...(match.fireGroup !== undefined ? { fireGroup: match.fireGroup } : {}) };
    });
    const cleanName = blueprint.name.trim().slice(0, 64) || this.blueprint.name;
    this.blueprint = { ...this.blueprint, name: cleanName, blocks: nextBlocks };
    this.view.name = cleanName;
    this.bumpHullRevision();
  }

  /** Preserves per-block integrity, cooldowns, and motion onto matching blocks after an undocked refit. */
  copyDamageStateFrom(prev: Ship): void {
    if (this.disposed) return;
    this.body.setLinvel(prev.body.linvel(), true); this.body.setAngvel(prev.body.angvel(), true);
    this.regrowth.cooldownS = prev.regrowth.cooldownS; this.regrowth.stepTimerS = prev.regrowth.stepTimerS;
    const prevByCoord = new Map<number, ShipSlot>();
    for (const ps of prev.slots) forEachOccupiedCell(ps.gx, ps.gy, ps.effW, ps.effH, (cx, cy) => prevByCoord.set(packGridCoord(cx, cy), ps));
    for (let i = this.slots.length - 1; i >= 0; i -= 1) {
      const slot = this.slots[i]; if (slot === undefined) continue;
      let anyDead = false; let minRatio = 1;
      forEachOccupiedCell(slot.gx, slot.gy, slot.effW, slot.effH, (cx, cy) => {
        const m = prevByCoord.get(packGridCoord(cx, cy));
        if (m !== undefined) { if (!m.alive) anyDead = true; else if (m.hp < m.def.maxHp) minRatio = Math.min(minRatio, m.hp / m.def.maxHp); }
      });
      if (anyDead && i !== 0) this.detachSlotCollider(i);
      else if (minRatio < 1) slot.hp = Math.max(1, Math.min(slot.def.maxHp, minRatio * slot.def.maxHp));
    }
    this.pruneUnreachableSlots(); this.recomputeMassProperties(); this.bumpHullRevision();
  }

  private pruneUnreachableSlots(): void {
    const visited = new Set<number>([0]);
    const queue = [0];
    for (let head = 0; head < queue.length; head += 1) {
      const idx = queue[head];
      if (idx === undefined) continue;
      const sl = this.slots[idx];
      if (sl === undefined || !sl.alive) continue;
      for (let k = 0; k < sl.neighbors.length; k += 1) {
        const nIdx = sl.neighbors[k];
        if (nIdx === undefined || visited.has(nIdx)) continue;
        if (this.slots[nIdx]?.alive) { visited.add(nIdx); queue.push(nIdx); }
      }
    }
    for (let i = this.slots.length - 1; i >= 1; i -= 1) if (this.slots[i]?.alive && !visited.has(i)) this.detachSlotCollider(i);
  }

  exportSlotDamage(): number[] { return this.slots.map((s) => (s.alive ? s.hp : 0)); }
  importSlotDamage(hps: readonly number[]): void {
    for (let i = this.slots.length - 1; i >= 1; i -= 1) {
      const hp = hps[i];
      const slot = this.slots[i];
      if (hp === undefined || slot === undefined) continue;
      if (hp <= 0) this.detachSlotCollider(i);
      else slot.hp = Math.min(slot.def.maxHp, hp);
    }
    if ((hps[0] ?? 1) > 0 && this.slots[0] !== undefined) this.slots[0].hp = Math.min(this.slots[0].def.maxHp, hps[0] ?? this.slots[0].def.maxHp);
    this.pruneUnreachableSlots(); this.recomputeMassProperties(); this.bumpHullRevision();
  }

  getView(): ReadonlyShipView {
    const pos = this.body.translation(); const vel = this.body.linvel();
    const localCom = this.body.localCom(); const worldCom = this.body.worldCom();
    this.view.x_M = pos.x; this.view.y_M = pos.y; this.view.rotationRad = this.body.rotation();
    this.view.vx_MS = vel.x; this.view.vy_MS = vel.y; this.view.speed_MS = Math.hypot(vel.x, vel.y);
    this.view.angvelRadS = this.body.angvel(); this.view.massT = this.body.mass(); this.view.inertiaTM2 = this.body.principalInertia();
    this.view.localComX_M = localCom.x; this.view.localComY_M = localCom.y;
    this.view.worldComX_M = worldCom.x; this.view.worldComY_M = worldCom.y;
    this.view.aimWorldX_M = this.aimWorldX_M; this.view.aimWorldY_M = this.aimWorldY_M;
    this.view.fireGroupsMask = this.fireGroupsMask; this.view.aiControlled = this.aiControlled; this.view.isElite = this.isElite;
    this.view.aiState = this.aiState; this.view.aiRole = this.aiMem.role; this.view.aiEvading = this.aiMem.evading;
    this.view.isTaskForceFlagship = this.aiMem.isTaskForceFlagship; this.view.isGrandArmada = this.aiMem.isGrandArmada;
    this.view.aiTargetId = this.aiTargetId; this.view.lockedTargetShipId = this.lockedTargetShipId; this.view.aliveCount = this.aliveCount; this.view.regrowCooldownS = this.regrowth.cooldownS;
    this.view.isReconstructing = this.aliveCount < this.slots.length && this.regrowth.cooldownS <= 0;
    this.view.hullRevision = this.hullRevision;
    return this.view;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.collider !== null) { this.registry.onDetach(slot.collider.handle); slot.collider = null; }
    }
    this.rapierWorld.removeRigidBody(this.body);
  }
}
