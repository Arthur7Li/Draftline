import {
  DIR_DX,
  DIR_DY,
  getBlockDef,
  getSolidFaces,
  getWedgeVertices,
  OPPOSITE_DIR,
} from '../data/blocks';
import type { BlockRotation, BlockShape } from '../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../schemas/blueprint';
import {
  CELL_SIZE_M,
  HYDRO_LIN_FWD,
  HYDRO_QUAD_FWD,
  THRUSTER_REVERSE_RATIO,
} from './constants';
import { areSlotsStructurallyConnected, packGridCoord } from './shipTypes';

export interface BlueprintAnalysis {
  readonly totalCount: number;
  readonly connectedCount: number;
  readonly disconnectedCount: number;
  readonly connectedCoords: ReadonlySet<number>;
  readonly disconnectedCoords: ReadonlySet<number>;
  readonly massT: number;
  readonly comX_M: number;
  readonly comY_M: number;
  readonly forwardThrustKN: number;
  readonly reverseThrustKN: number;
  readonly cotX_M: number;
  readonly cotY_M: number;
  readonly netYawTorqueKNM: number;
  readonly maxSpeed_MS: number;
  readonly maxSpeedKnots: number;
  readonly thrusterCount: number;
  readonly weaponCount: number;
  readonly autocannonCount: number;
  readonly cannonCount: number;
  readonly totalDps: number;
  readonly preferredRange_M: number;
  readonly maxWeaponRange_M: number;
}

/** Mirrors block rotation across the gy = 0 centerline spine (Port <-> Starboard). */
export function mirrorRotationAcrossSpine(
  shape: BlockShape,
  rot: BlockRotation,
): BlockRotation {
  if (shape === 'wedge') {
    return (rot ^ 1) as BlockRotation;
  }
  return rot === 1 ? 3 : rot === 3 ? 1 : rot;
}

/**
 * Smart Wedge Auto-Fairing: scores all 4 rotations against neighboring solid edges
 * and hull quadrant taper so wedges automatically snap flush along prows and sterns.
 */
export function computeSmartBlockRotation(
  cells: ReadonlyMap<number, BlueprintBlock>,
  gx: number,
  gy: number,
  blockId: string,
  fallbackRot: BlockRotation,
): BlockRotation {
  const def = getBlockDef(blockId);
  if (def.shape !== 'wedge') {
    return fallbackRot;
  }

  let hasAnySolidNeighbor = false;
  const neighborExists = [false, false, false, false];
  const neighborSolid = [false, false, false, false];

  for (let dir = 0; dir < 4; dir += 1) {
    const dx = DIR_DX[dir];
    const dy = DIR_DY[dir];
    const opp = OPPOSITE_DIR[dir];
    if (dx === undefined || dy === undefined || opp === undefined) continue;
    const nb = cells.get(packGridCoord(gx + dx, gy + dy));
    if (nb === undefined) continue;
    neighborExists[dir] = true;
    const nbFaces = getSolidFaces(getBlockDef(nb.blockId).shape, nb.rotation);
    if (nbFaces[opp]) {
      neighborSolid[dir] = true;
      hasAnySolidNeighbor = true;
    }
  }

  if (!hasAnySolidNeighbor) {
    return fallbackRot;
  }

  let bestRot: BlockRotation = fallbackRot;
  let bestScore = -Infinity;

  for (let r = 0; r < 4; r += 1) {
    const rot = r as BlockRotation;
    const faces = getSolidFaces('wedge', rot);
    let score = rot === fallbackRot ? 0.2 : 0;

    for (let dir = 0; dir < 4; dir += 1) {
      if (faces[dir] && neighborSolid[dir]) score += 10;
      else if (!faces[dir] && neighborExists[dir]) score -= 4;
    }

    if (gy < 0 && faces[1]) score += 2.0;
    else if (gy > 0 && faces[3]) score += 2.0;

    if (gx >= 0 && faces[2]) score += 1.5;
    else if (gx < 0 && faces[0]) score += 1.5;

    if (score > bestScore) {
      bestScore = score;
      bestRot = rot;
    }
  }

  return bestRot;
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
      const nbDef = getBlockDef(nb.blockId);
      if (
        areSlotsStructurallyConnected(
          { def: curDef, rotation: cur.rotation },
          dir,
          { def: nbDef, rotation: nb.rotation },
        )
      ) {
        connectedCoords.add(nKey);
        queue.push(nKey);
      }
    }
  }

  let totalCount = 0;
  let massT = 0;
  let weightedX = 0;
  let weightedY = 0;
  let wettedSum = 0;
  let forwardThrustKN = 0;
  let reverseThrustKN = 0;
  let cotWeightedX = 0;
  let cotWeightedY = 0;
  let thrusterCount = 0;
  let weaponCount = 0;
  let autocannonCount = 0;
  let cannonCount = 0;
  let totalDps = 0;
  let weightedRange = 0;
  let maxWeaponRange_M = 0;
  const halfM = CELL_SIZE_M * 0.5;

  for (const [key, block] of cells.entries()) {
    totalCount += 1;
    if (!connectedCoords.has(key)) {
      disconnectedCoords.add(key);
      continue;
    }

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
    weightedX += cx * def.massT;
    weightedY += cy * def.massT;
    wettedSum += def.shape === 'wedge' ? 0.5 : 1.0;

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
      if (w.splashRadius_M > 0) cannonCount += 1;
      else autocannonCount += 1;
      const dps = w.damage / w.cooldownS;
      totalDps += dps;
      weightedRange += (w.splashRadius_M > 0 ? 82 : 42) * dps;
      maxWeaponRange_M = Math.max(maxWeaponRange_M, w.muzzleSpeed_MS * w.lifetimeS);
    }
  }

  const comX_M = massT > 0 ? weightedX / massT : 0;
  const comY_M = massT > 0 ? weightedY / massT : 0;
  const cotX_M = forwardThrustKN > 0 ? cotWeightedX / forwardThrustKN : comX_M;
  const cotY_M = forwardThrustKN > 0 ? cotWeightedY / forwardThrustKN : comY_M;
  const netYawTorqueKNM = -(cotY_M - comY_M) * forwardThrustKN;

  let maxSpeed_MS = 0;
  if (forwardThrustKN > 0 && wettedSum > 0) {
    const a = wettedSum * HYDRO_QUAD_FWD;
    const b = wettedSum * HYDRO_LIN_FWD;
    maxSpeed_MS = (-b + Math.sqrt(b * b + 4 * a * forwardThrustKN)) / (2 * a);
  }

  return {
    totalCount,
    connectedCount: connectedCoords.size,
    disconnectedCount: disconnectedCoords.size,
    connectedCoords,
    disconnectedCoords,
    massT,
    comX_M,
    comY_M,
    forwardThrustKN,
    reverseThrustKN,
    cotX_M,
    cotY_M,
    netYawTorqueKNM,
    maxSpeed_MS,
    maxSpeedKnots: maxSpeed_MS * 1.94384,
    thrusterCount,
    weaponCount,
    autocannonCount,
    cannonCount,
    totalDps,
    preferredRange_M: totalDps > 0 ? weightedRange / totalDps : 55,
    maxWeaponRange_M,
  };
}

export function sanitizeSlugId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return `custom:${slug.length > 0 ? slug : 'vessel'}`;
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
      blocks.push({ gx: b.gx, gy: b.gy, blockId: b.blockId, rotation: b.rotation });
    }
  }
  blocks.sort((a, b) => {
    if (a.gx === 0 && a.gy === 0) return -1;
    if (b.gx === 0 && b.gy === 0) return 1;
    return a.gx - b.gx || a.gy - b.gy;
  });
  return ShipBlueprintSchema.parse({ id, name: name.trim() || 'Custom Vessel', blocks });
}
