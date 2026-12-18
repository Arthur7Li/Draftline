import { DIR_DX, DIR_DY, getBlockDef, getWedgeVertices, hasBlockDef } from '../data/blocks';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../schemas/blueprint';
import { computeSmartBlockRotation, mirrorRotationAcrossSpine } from './blueprintStamp';
import { CELL_SIZE_M, HYDRO_LIN_FWD, HYDRO_QUAD_FWD, THRUSTER_REVERSE_RATIO } from './constants';
import { areSlotsStructurallyConnected, packGridCoord } from './shipTypes';

export { computeSmartBlockRotation, mirrorRotationAcrossSpine };

export interface BlueprintAnalysis {
  readonly totalCount: number;
  readonly connectedCount: number;
  readonly disconnectedCount: number;
  readonly connectedCoords: ReadonlySet<number>;
  readonly disconnectedCoords: ReadonlySet<number>;
  readonly length_M: number;
  readonly beam_M: number;
  readonly massT: number;
  readonly totalPoints: number;
  readonly comX_M: number;
  readonly comY_M: number;
  readonly forwardThrustKN: number;
  readonly reverseThrustKN: number;
  readonly cotX_M: number;
  readonly cotY_M: number;
  readonly netYawTorqueKNM: number;
  readonly turnAuthorityKNM: number;
  readonly maxSpeed_MS: number;
  readonly maxSpeedKnots: number;
  readonly thrusterCount: number;
  readonly weaponCount: number;
  readonly ciwsCount: number;
  readonly missileCount: number;
  readonly totalDps: number;
  readonly preferredRange_M: number;
  readonly maxWeaponRange_M: number;
}

/** Runs single-root BFS structural integrity check + closed-form naval telemetry analysis. */
export function analyzeBlueprint(cells: ReadonlyMap<number, BlueprintBlock>): BlueprintAnalysis {
  const connectedCoords = new Set<number>();
  const disconnectedCoords = new Set<number>();
  const coreKey = packGridCoord(0, 0);
  const queue: number[] = [];

  if (cells.has(coreKey)) {
    connectedCoords.add(coreKey);
    queue.push(coreKey);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const key = queue[head];
    const cur = key === undefined ? undefined : cells.get(key);
    if (cur === undefined) continue;
    const curDef = getBlockDef(cur.blockId);
    for (let dir = 0; dir < 4; dir += 1) {
      const dx = DIR_DX[dir];
      const dy = DIR_DY[dir];
      if (dx === undefined || dy === undefined) continue;
      const nKey = packGridCoord(cur.gx + dx, cur.gy + dy);
      if (connectedCoords.has(nKey)) continue;
      const nb = cells.get(nKey);
      if (nb === undefined) continue;
      if (areSlotsStructurallyConnected({ def: curDef, rotation: cur.rotation }, dir, { def: getBlockDef(nb.blockId), rotation: nb.rotation })) {
        connectedCoords.add(nKey);
        queue.push(nKey);
      }
    }
  }

  let totalCount = 0;
  let minGx = 0;
  let maxGx = 0;
  let minGy = 0;
  let maxGy = 0;
  let massT = 0;
  let totalPoints = 0;
  let weightedX = 0;
  let weightedY = 0;
  let wettedSum = 0;
  let forwardThrustKN = 0;
  let reverseThrustKN = 0;
  let cotWeightedX = 0;
  let cotWeightedY = 0;
  let thrusterCount = 0;
  let weaponCount = 0;
  let ciwsCount = 0;
  let missileCount = 0;
  let totalDps = 0;
  let offensiveWeightSum = 0;
  let offensiveWeightedRange = 0;
  let allWeightedRange = 0;
  let maxWeaponRange_M = 0;
  const halfM = CELL_SIZE_M * 0.5;

  for (const [key, block] of cells.entries()) {
    totalCount += 1;
    if (!connectedCoords.has(key)) {
      disconnectedCoords.add(key);
      continue;
    }
    if (block.gx < minGx) minGx = block.gx;
    if (block.gx > maxGx) maxGx = block.gx;
    if (block.gy < minGy) minGy = block.gy;
    if (block.gy > maxGy) maxGy = block.gy;

    const def = getBlockDef(block.blockId);
    const localX = block.gx * CELL_SIZE_M;
    const localY = block.gy * CELL_SIZE_M;
    let cx = localX;
    let cy = localY;
    if (def.shape === 'wedge') {
      const [v0, v1, v2] = getWedgeVertices(halfM, block.rotation);
      cx += (v0.x + v1.x + v2.x) / 3;
      cy += (v0.y + v1.y + v2.y) / 3;
    }

    massT += def.massT;
    totalPoints += def.pointCost;
    weightedX += cx * def.massT;
    weightedY += cy * def.massT;
    wettedSum += (def.shape === 'wedge' ? 0.5 : 1.0) * def.dragMult;

    if (def.thrustKN > 0) {
      thrusterCount += 1;
      const thrustCos = Math.cos(block.rotation * (Math.PI * 0.5));
      if (thrustCos > 0.1) {
        const fwd = def.thrustKN * thrustCos;
        forwardThrustKN += fwd;
        reverseThrustKN += fwd * THRUSTER_REVERSE_RATIO;
        cotWeightedX += localX * fwd;
        cotWeightedY += localY * fwd;
      } else if (thrustCos < -0.1) {
        reverseThrustKN += def.thrustKN * Math.abs(thrustCos);
      }
    }

    const w = def.weapon;
    if (w !== undefined) {
      weaponCount += 1;
      if (w.pointDefense) ciwsCount += 1;
      if (w.projectileStyle === 'missile' || w.projectileStyle === 'torpedo' || w.projectileStyle === 'hypersonic') missileCount += 1;
      const cycleS = Math.max(w.cooldownS, (w.burstCount - 1) * w.burstIntervalS);
      const dps = (w.damage * w.salvoCount * w.burstCount) / cycleS;
      const pref = w.preferredRange_M ?? (w.splashRadius_M > 0 ? 82 : 42);
      totalDps += dps;
      allWeightedRange += pref * dps;
      if (!w.pointDefense) {
        offensiveWeightSum += dps;
        offensiveWeightedRange += pref * dps;
        maxWeaponRange_M = Math.max(maxWeaponRange_M, w.muzzleSpeed_MS * w.lifetimeS);
      }
    }
  }

  const comX_M = massT > 0 ? weightedX / massT : 0;
  const comY_M = massT > 0 ? weightedY / massT : 0;
  const cotX_M = forwardThrustKN > 0 ? cotWeightedX / forwardThrustKN : comX_M;
  const cotY_M = forwardThrustKN > 0 ? cotWeightedY / forwardThrustKN : comY_M;
  const netYawTorqueKNM = -(cotY_M - comY_M) * forwardThrustKN;

  let turnAuthorityKNM = 0;
  for (const key of connectedCoords) {
    const b = cells.get(key);
    if (b === undefined) continue;
    const def = getBlockDef(b.blockId);
    if (def.thrustKN <= 0) continue;
    const a = b.rotation * (Math.PI * 0.5);
    const ldx = Math.round(Math.cos(a));
    const ldy = Math.round(Math.sin(a));
    const rx = b.gx * CELL_SIZE_M - comX_M;
    const ry = b.gy * CELL_SIZE_M - comY_M;
    const tauAxial = Math.abs(rx * ldy - ry * ldx);
    const tauLat = Math.abs(rx * ldx + ry * ldy);
    turnAuthorityKNM += (tauAxial > 0.25 ? tauAxial * 0.75 : 0) * def.thrustKN + tauLat * 0.5 * def.thrustKN;
  }

  let maxSpeed_MS = 0;
  if (forwardThrustKN > 0 && wettedSum > 0) {
    const a = wettedSum * HYDRO_QUAD_FWD;
    const b = wettedSum * HYDRO_LIN_FWD;
    maxSpeed_MS = (-b + Math.sqrt(b * b + 4 * a * forwardThrustKN)) / (2 * a);
  }

  const preferredRange_M =
    offensiveWeightSum > 0
      ? offensiveWeightedRange / offensiveWeightSum
      : totalDps > 0
        ? allWeightedRange / totalDps
        : 55;

  return {
    totalCount,
    connectedCount: connectedCoords.size,
    disconnectedCount: disconnectedCoords.size,
    connectedCoords,
    disconnectedCoords,
    length_M: (maxGx - minGx + 1) * CELL_SIZE_M,
    beam_M: (maxGy - minGy + 1) * CELL_SIZE_M,
    massT,
    totalPoints,
    comX_M,
    comY_M,
    forwardThrustKN,
    reverseThrustKN,
    cotX_M,
    cotY_M,
    netYawTorqueKNM,
    turnAuthorityKNM,
    maxSpeed_MS,
    maxSpeedKnots: maxSpeed_MS * 1.94384,
    thrusterCount,
    weaponCount,
    ciwsCount,
    missileCount,
    totalDps,
    preferredRange_M,
    maxWeaponRange_M,
  };
}

export function sanitizeSlugId(name: string): string {
  const raw = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const prefixed = /^[0-9]/.test(raw) ? `v_${raw}` : raw;
  const slug = prefixed.slice(0, 36).replace(/_+$/g, '');
  return `custom:${slug.length > 0 ? slug : 'vessel'}`;
}

export function computeBlueprintPoints(bp: ShipBlueprint): number {
  let pts = 0;
  for (let i = 0; i < bp.blocks.length; i += 1) {
    const b = bp.blocks[i];
    if (b !== undefined && hasBlockDef(b.blockId)) pts += getBlockDef(b.blockId).pointCost;
  }
  return pts;
}

export function findLockedBlockIds(bp: ShipBlueprint, unlockedIds: ReadonlySet<string>): string[] {
  const locked: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < bp.blocks.length; i += 1) {
    const b = bp.blocks[i];
    if (b === undefined || unlockedIds.has(b.blockId) || seen.has(b.blockId)) continue;
    seen.add(b.blockId);
    locked.push(b.blockId);
  }
  return locked;
}

export function buildValidatedBlueprint(
  id: string,
  name: string,
  cells: ReadonlyMap<number, BlueprintBlock>,
  excludeDisconnected = true,
  connectedCoords?: ReadonlySet<number>,
): ShipBlueprint {
  const connected = connectedCoords ?? analyzeBlueprint(cells).connectedCoords;
  const blocks: BlueprintBlock[] = [];
  for (const [key, b] of cells.entries()) {
    if (!excludeDisconnected || connected.has(key) || (b.gx === 0 && b.gy === 0)) {
      blocks.push({
        gx: b.gx,
        gy: b.gy,
        blockId: b.blockId,
        rotation: b.rotation,
        ...(b.fireGroup !== undefined ? { fireGroup: b.fireGroup } : {}),
      });
    }
  }
  blocks.sort((a, b) => (a.gx === 0 && a.gy === 0 ? -1 : b.gx === 0 && b.gy === 0 ? 1 : a.gx - b.gx || a.gy - b.gy));
  return ShipBlueprintSchema.parse({ id, name: name.trim() || 'Custom Vessel', blocks });
}
