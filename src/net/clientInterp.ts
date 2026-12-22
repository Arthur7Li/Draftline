import { getBlockDef, hasBlockDef } from '../data/blocks';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CoopPlayerPublicView } from '../schemas/coop';
import type { CoopServerMsg, NetShipSlotStatic, NetShipSnapshot } from '../schemas/coopNet';
import type { ReadonlyDecoyCloudView } from '../sim/countermeasures';
import type { ReadonlyDebrisBlockView, ReadonlyDebrisView } from '../sim/debris';
import { getSlotLocalGeometry } from '../sim/footprint';
import type { ReadonlyImpactBurstView, ReadonlyProjectileView } from '../sim/projectiles';
import type { ReadonlyShipSlotView, ReadonlyShipView } from '../sim/shipTypes';
import type { ReadonlyCampaignProgressionView, ReadonlyPortView, ReadonlySalvageOrbView } from '../sim/worldTypes';

export interface MutableSyntheticBurst {
  id: number; x_M: number; y_M: number; radius_M: number; ageS: number; durationS: number; color: number;
}

export type SnapshotMsg = Extract<CoopServerMsg, { type: 'snapshot' }>;
export type NetDebrisSnap = SnapshotMsg['debris'][number];
export type NetDebrisBlock = NonNullable<NetDebrisSnap['blocks']>[number];

export const TELEPORT_SNAP_M = 120;
const prevProjBuf = new Map<number, SnapshotMsg['projectiles'][number]>();
const prevOrbBuf = new Map<number, SnapshotMsg['salvageOrbs'][number]>();
const prevDecoyBuf = new Map<number, SnapshotMsg['decoyClouds'][number]>();

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function interpolateShip(
  sa: NetShipSnapshot | undefined,
  sb: NetShipSnapshot,
  t: number,
  slotCache: ReadonlyMap<number, { revision: number; slots: readonly NetShipSlotStatic[] }>,
): ReadonlyShipView {
  const snap = sa === undefined || Math.hypot(sb.x_M - sa.x_M, sb.y_M - sa.y_M) > TELEPORT_SNAP_M;
  const x_M = snap ? sb.x_M : lerp(sa.x_M, sb.x_M, t);
  const y_M = snap ? sb.y_M : lerp(sa.y_M, sb.y_M, t);
  const rotationRad = snap ? sb.rotationRad : lerpAngleRad(sa.rotationRad, sb.rotationRad, t);
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  const cached = sb.slots ?? slotCache.get(sb.id)?.slots ?? [];

  const slots: ReadonlyShipSlotView[] = [];
  for (let idx = 0; idx < cached.length; idx += 1) {
    const sl = cached[idx];
    if (sl === undefined || !hasBlockDef(sl.blockId)) continue;
    const def = getBlockDef(sl.blockId);
    const geom = getSlotLocalGeometry(sl.gx, sl.gy, def, sl.rotation);
    const bAngle = sb.turretAngles[idx] ?? 0;
    const aAngle = sa?.turretAngles[idx];
    slots.push({
      index: sl.index, gx: sl.gx, gy: sl.gy, effW: geom.effW, effH: geom.effH,
      localX_M: geom.localX_M, localY_M: geom.localY_M,
      def, rotation: sl.rotation, fireGroup: sl.fireGroup, alive: sl.alive, hp: sl.hp,
      thrustRatio: sb.thrustRatios[idx] ?? 0,
      gimbalRad: sb.gimbalRads[idx] ?? 0,
      turretAngleRad: snap || aAngle === undefined ? bAngle : lerpAngleRad(aAngle, bAngle, t),
      weaponCooldownS: sb.weaponCooldowns[idx] ?? 0,
      justRegrewS: 0,
    });
  }

  return {
    id: sb.id, faction: sb.faction, blueprintId: sb.blueprintId, name: sb.name,
    x_M, y_M, rotationRad, vx_MS: sb.vx_MS, vy_MS: sb.vy_MS, speed_MS: Math.hypot(sb.vx_MS, sb.vy_MS),
    angvelRadS: sb.angvelRadS, massT: sb.massT, inertiaTM2: sb.inertiaTM2,
    localComX_M: sb.localComX_M, localComY_M: sb.localComY_M,
    worldComX_M: x_M + sb.localComX_M * cos - sb.localComY_M * sin,
    worldComY_M: y_M + sb.localComX_M * sin + sb.localComY_M * cos,
    aimWorldX_M: sb.aimWorldX_M, aimWorldY_M: sb.aimWorldY_M,
    fireGroupsMask: sb.fireGroupsMask, aiControlled: sb.aiControlled, isElite: sb.isElite,
    aiState: sb.aiState, aiRole: sb.aiRole, aiEvading: sb.aiEvading,
    isTaskForceFlagship: sb.isTaskForceFlagship, isGrandArmada: sb.isGrandArmada,
    aiTargetId: sb.aiTargetId, lockedTargetShipId: sb.lockedTargetShipId ?? null, aliveCount: sb.aliveCount, totalCount: sb.totalCount,
    regrowCooldownS: sb.regrowCooldownS, isReconstructing: sb.isReconstructing, hullRevision: sb.hullRevision,
    slots,
  };
}

export function interpolateDebris(
  da: NetDebrisSnap | undefined,
  db: NetDebrisSnap,
  t: number,
  debrisCache: ReadonlyMap<number, { revision: number; blocks: readonly NetDebrisBlock[] }>,
): ReadonlyDebrisView {
  const snap = da === undefined || Math.hypot(db.x_M - da.x_M, db.y_M - da.y_M) > TELEPORT_SNAP_M;
  const cachedBlocks = db.blocks ?? debrisCache.get(db.id)?.blocks ?? [];
  const blocks: ReadonlyDebrisBlockView[] = [];
  for (const b of cachedBlocks) {
    if (!hasBlockDef(b.blockId)) continue;
    const def = getBlockDef(b.blockId);
    const geom = getSlotLocalGeometry(b.gx, b.gy, def, b.rotation);
    blocks.push({
      gx: b.gx, gy: b.gy, effW: geom.effW, effH: geom.effH,
      localX_M: geom.localX_M, localY_M: geom.localY_M,
      def, rotation: b.rotation, alive: b.alive, hp: b.hp,
    });
  }
  return {
    id: db.id,
    x_M: snap ? db.x_M : lerp(da.x_M, db.x_M, t),
    y_M: snap ? db.y_M : lerp(da.y_M, db.y_M, t),
    rotationRad: snap ? db.rotationRad : lerpAngleRad(da.rotationRad, db.rotationRad, t),
    vx_MS: db.vx_MS, vy_MS: db.vy_MS, angvelRadS: db.angvelRadS,
    ageS: db.ageS, fadeAlpha: db.fadeAlpha, aliveCount: db.aliveCount, revision: db.revision,
    blocks,
  };
}

export function interpolateProjectiles(
  aList: SnapshotMsg['projectiles'],
  bList: SnapshotMsg['projectiles'],
  t: number,
): ReadonlyProjectileView[] {
  prevProjBuf.clear();
  for (const p of aList) prevProjBuf.set(p.id, p);
  return bList.map((pb) => {
    const pa = prevProjBuf.get(pb.id);
    const snap = pa === undefined || Math.hypot(pb.x_M - pa.x_M, pb.y_M - pa.y_M) > TELEPORT_SNAP_M;
    return { ...pb, x_M: snap ? pb.x_M : lerp(pa.x_M, pb.x_M, t), y_M: snap ? pb.y_M : lerp(pa.y_M, pb.y_M, t) };
  });
}

export function interpolateSalvageOrbs(
  aList: SnapshotMsg['salvageOrbs'],
  bList: SnapshotMsg['salvageOrbs'],
  t: number,
): ReadonlySalvageOrbView[] {
  prevOrbBuf.clear();
  for (const o of aList) prevOrbBuf.set(o.id, o);
  return bList.map((ob) => {
    const oa = prevOrbBuf.get(ob.id);
    const snap = oa === undefined || Math.hypot(ob.x_M - oa.x_M, ob.y_M - oa.y_M) > TELEPORT_SNAP_M;
    return { ...ob, x_M: snap ? ob.x_M : lerp(oa.x_M, ob.x_M, t), y_M: snap ? ob.y_M : lerp(oa.y_M, ob.y_M, t) };
  });
}

export function interpolateDecoyClouds(
  aList: SnapshotMsg['decoyClouds'],
  bList: SnapshotMsg['decoyClouds'],
  t: number,
): ReadonlyDecoyCloudView[] {
  prevDecoyBuf.clear();
  for (const c of aList) prevDecoyBuf.set(c.id, c);
  return bList.map((cb) => {
    const ca = prevDecoyBuf.get(cb.id);
    const snap = ca === undefined || Math.hypot(cb.x_M - ca.x_M, cb.y_M - ca.y_M) > TELEPORT_SNAP_M;
    return {
      ...cb,
      x_M: snap ? cb.x_M : lerp(ca.x_M, cb.x_M, t),
      y_M: snap ? cb.y_M : lerp(ca.y_M, cb.y_M, t),
      ageS: snap ? cb.ageS : lerp(ca.ageS, cb.ageS, t),
    };
  });
}

export function buildCoopProgressionView(
  msg: SnapshotMsg,
  localRec: CoopPlayerPublicView | null,
  flagship: ReadonlyShipView | null,
  ports: readonly ReadonlyPortView[],
): ReadonlyCampaignProgressionView {
  const p = msg.progression;
  const lx = localRec?.x_M ?? 0;
  const ly = localRec?.y_M ?? 0;
  let nearestBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null = null;
  let bestD = Infinity;
  for (const b of p.wreckBuoys) {
    const d = Math.hypot(b.x_M - lx, b.y_M - ly);
    if (d < bestD) { bestD = d; nearestBuoy = b; }
  }
  const activeEscorts = localRec?.activeEscorts ?? 0;
  const maxEscorts = localRec?.maxEscorts ?? p.maxEscorts;
  const dockedPort = localRec?.dockedPortId !== null && localRec?.dockedPortId !== undefined && (localRec?.unbankedR ?? 0) > 0 && flagship !== null
    ? ports.find((pt) => pt.id === localRec.dockedPortId)
    : undefined;
  return {
    playerFaction: p.playerFaction, bankedC: p.bankedC,
    unbankedR: localRec?.unbankedR ?? 0, cargoCapR: localRec?.cargoCapR ?? 180,
    pCap: p.pCap, rankTitle: p.rankTitle, magnetRadius_M: p.magnetRadius_M,
    salvageYieldMult: p.salvageYieldMult, repairRateMult: p.repairRateMult,
    portLogisticsBonus: p.portLogisticsBonus, maxEscorts, activeEscorts,
    portsControlled: p.portsControlled, totalPorts: p.totalPorts, theaterAlert: p.theaterAlert,
    portNetwork: p.portNetwork,
    unlockedBlockIds: new Set(p.unlockedBlockIds),
    reverseEngProgress: new Map(p.reverseEngProgress),
    upgrades: p.upgrades.map((u) => u.id === 'escorts' ? { ...u, summary: `${activeEscorts}/${maxEscorts} Active Wingmen` } : u),
    wreckBuoy: nearestBuoy,
    bankingBeam: dockedPort !== undefined && flagship !== null
      ? { fromX_M: flagship.x_M, fromY_M: flagship.y_M, toX_M: dockedPort.x_M, toY_M: dockedPort.y_M }
      : null,
    victory: {
      phase: 'expanding', dismissed: true, portControlRatio: 0, triggerThreshold: 1,
      portsNeededForFinale: 0, armadas: [], enemyShipsSunk: 0, elitesSunk: 0,
    },
    toasts: p.toasts,
  };
}

export function blueprintFromShipView(ship: ReadonlyShipView): ShipBlueprint {
  return {
    id: ship.blueprintId,
    name: ship.name,
    blocks: ship.slots.map((s) => ({ gx: s.gx, gy: s.gy, blockId: s.def.id, rotation: s.rotation, fireGroup: s.fireGroup })),
  };
}

export function stepAndBuildBursts(bursts: MutableSyntheticBurst[], dtS: number): ReadonlyImpactBurstView[] {
  for (let i = bursts.length - 1; i >= 0; i -= 1) {
    const b = bursts[i];
    if (b === undefined) continue;
    b.ageS += dtS;
    if (b.ageS >= b.durationS) bursts.splice(i, 1);
  }
  return bursts.map((b) => ({ id: b.id, x_M: b.x_M, y_M: b.y_M, radius_M: b.radius_M, ageS: b.ageS, durationS: b.durationS, color: b.color }));
}

export function pruneSnapshotCaches(
  snapshots: ReadonlyArray<{ readonly msg: SnapshotMsg }>,
  shipCache: Map<number, unknown>,
  debrisCache: Map<number, unknown>,
): void {
  const liveShips = new Set<number>();
  const liveDebris = new Set<number>();
  for (const snap of snapshots) {
    for (const s of snap.msg.ships) liveShips.add(s.id);
    for (const d of snap.msg.debris) liveDebris.add(d.id);
  }
  for (const id of shipCache.keys()) if (!liveShips.has(id)) shipCache.delete(id);
  for (const id of debrisCache.keys()) if (!liveDebris.has(id)) debrisCache.delete(id);
}
