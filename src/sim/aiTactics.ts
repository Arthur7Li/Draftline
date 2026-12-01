import type { InternalProjectile } from './ordnance';
import type { Ship } from './ship';
import type { AiRole } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView } from './worldTypes';

const WALL_AVOID_MARGIN_M = 32;
const WALL_REVERSE_GUARD_MARGIN_M = 20;
const LOOKAHEAD_DIST_M = 40;
const LOOKAHEAD_FEELER_RAD = 0.85;
const ESCORT_LEASH_DIST_M = 220;

export interface RoleBandSpec {
  readonly orbitScale: number;
  readonly kiteRatio: number;
  readonly approachRatio: number;
  readonly regroupHull: number;
}

const ROLE_BANDS: Readonly<Record<AiRole, RoleBandSpec>> = {
  sniper: { orbitScale: 1.08, kiteRatio: 0.76, approachRatio: 1.24, regroupHull: 0.70 },
  brawler: { orbitScale: 0.90, kiteRatio: 0.56, approachRatio: 1.18, regroupHull: 0.65 },
  escort: { orbitScale: 0.96, kiteRatio: 0.64, approachRatio: 1.20, regroupHull: 0.65 },
  skirmisher: { orbitScale: 1.0, kiteRatio: 0.68, approachRatio: 1.22, regroupHull: 0.65 },
};

export function inferAiRole(ship: Ship, hasLongStandOff: boolean, preferredRange: number): AiRole {
  if (ship.aiMem.isEscort) return 'escort';
  if (hasLongStandOff && preferredRange >= 82) return 'sniper';
  if (preferredRange < 54) return 'brawler';
  return 'skirmisher';
}

export function getRoleBands(role: AiRole): RoleBandSpec {
  return ROLE_BANDS[role];
}

export function selectTacticalTarget(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  ships: readonly Ship[],
  sensorRangeM: number,
  flagship: Ship | null,
  out: { target: Ship | null; rawDist: number },
): void {
  out.target = null;
  out.rawDist = 0;

  let flagshipPos: { readonly x: number; readonly y: number } | null = null;
  if (ship.aiMem.isEscort && flagship !== null) {
    flagshipPos = flagship.body.translation();
    if (Math.hypot(flagshipPos.x - shipPos.x, flagshipPos.y - shipPos.y) > ESCORT_LEASH_DIST_M) {
      return;
    }
  }

  let minEnemyDist = Infinity;
  for (let j = 0; j < ships.length; j += 1) {
    const other = ships[j];
    if (other === undefined || other.faction === ship.faction) continue;
    const op = other.body.translation();
    const dist = Math.hypot(op.x - shipPos.x, op.y - shipPos.y);
    if (dist < minEnemyDist) minEnemyDist = dist;
  }

  let bestScore = Infinity;
  for (let j = 0; j < ships.length; j += 1) {
    const other = ships[j];
    if (other === undefined || other.faction === ship.faction) continue;
    const op = other.body.translation();
    const dist = Math.hypot(op.x - shipPos.x, op.y - shipPos.y);
    const maxDetect = other.id === ship.aiTargetId ? sensorRangeM * 1.18 : sensorRangeM;
    if (dist > maxDetect) continue;

    let score = other.id === ship.aiTargetId ? dist * 0.85 : dist;
    if (flagship !== null && flagshipPos !== null) {
      if (other.aiTargetId === flagship.id || Math.hypot(op.x - flagshipPos.x, op.y - flagshipPos.y) <= 150) {
        score *= 0.75;
      }
    }
    if (dist <= minEnemyDist * 1.15) {
      for (let k = 0; k < ships.length; k += 1) {
        const mate = ships[k];
        if (mate !== undefined && mate.id !== ship.id && mate.faction === ship.faction && mate.aiTargetId === other.id) {
          const mp = mate.body.translation();
          if (Math.hypot(mp.x - shipPos.x, mp.y - shipPos.y) <= 160) {
            score *= 0.94;
            break;
          }
        }
      }
    }
    if (other.getAliveCount() < other.slots.length * 0.65) {
      score *= 0.88;
    }
    if (score < bestScore) {
      bestScore = score;
      out.target = other;
      out.rawDist = dist;
    }
  }
}

export function computeTorpedoEvasion(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  projectiles: readonly InternalProjectile[] | undefined,
  out: { vx: number; vy: number; evading: boolean },
): void {
  out.vx = 0;
  out.vy = 0;
  out.evading = false;
  if (projectiles === undefined || projectiles.length === 0) return;

  let closestDistSq = 55 * 55;
  for (let i = 0; i < projectiles.length; i += 1) {
    const p = projectiles[i];
    if (p === undefined || p.style !== 'torpedo' || p.faction === ship.faction) continue;
    const dx = shipPos.x - p.x_M;
    const dy = shipPos.y - p.y_M;
    const dSq = dx * dx + dy * dy;
    if (dSq >= closestDistSq || dSq < 0.25) continue;
    const spdSq = p.vx_MS * p.vx_MS + p.vy_MS * p.vy_MS;
    if (spdSq < 1) continue;
    const dot = dx * p.vx_MS + dy * p.vy_MS;
    if (dot <= 0) continue;
    const tCpa = Math.min(2.0, dot / spdSq);
    const cpaX = p.x_M + p.vx_MS * tCpa - shipPos.x;
    const cpaY = p.y_M + p.vy_MS * tCpa - shipPos.y;
    if (cpaX * cpaX + cpaY * cpaY > 14 * 14) continue;

    closestDistSq = dSq;
    const spd = Math.sqrt(spdSq);
    let px = -p.vy_MS / spd;
    let py = p.vx_MS / spd;
    const sideDot = px * cpaX + py * cpaY;
    if (sideDot > 0.25) { px = -px; py = -py; }
    else if (Math.abs(sideDot) <= 0.25) { px *= ship.aiOrbitSign; py *= ship.aiOrbitSign; }
    out.vx = px * 2.8;
    out.vy = py * 2.8;
    out.evading = true;
  }
}

export function findFriendlyRetreatPort(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  ports: readonly ReadonlyPortView[] | undefined,
  out: { x_M: number; y_M: number },
): boolean {
  if (ports === undefined || ports.length === 0) return false;
  let bestDistSq = 900 * 900;
  let found = false;
  for (let i = 0; i < ports.length; i += 1) {
    const p = ports[i];
    if (p === undefined || p.faction !== ship.faction) continue;
    const dx = p.x_M - shipPos.x;
    const dy = p.y_M - shipPos.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      out.x_M = p.x_M;
      out.y_M = p.y_M;
      found = true;
    }
  }
  return found;
}

export function steerWithArchipelagoLookahead(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  shipVel: { readonly x: number; readonly y: number },
  obstacles: readonly ReadonlyObstacleView[],
  ships: readonly Ship[],
  arenaBounds: ReadonlyArenaBounds | null,
  sx: number,
  sy: number,
  dt: number,
  out: { steerX: number; steerY: number; nearWall: boolean; reversing: boolean },
): void {
  let steerX = sx;
  let steerY = sy;

  // 1. 3-Ray Archipelago Lookahead Feelers
  const desiredMag = Math.hypot(sx, sy);
  if (desiredMag > 1e-3 && obstacles.length > 0) {
    const baseAngle = Math.atan2(sy, sx);
    const ux = sx / desiredMag;
    const uy = sy / desiredMag;
    if (isSegmentBlockedByObstacle(shipPos.x, shipPos.y, shipPos.x + ux * LOOKAHEAD_DIST_M, shipPos.y + uy * LOOKAHEAD_DIST_M, obstacles, 8.5)) {
      const a1 = baseAngle + ship.aiOrbitSign * LOOKAHEAD_FEELER_RAD;
      const a2 = baseAngle - ship.aiOrbitSign * LOOKAHEAD_FEELER_RAD;
      const c1Blocked = isSegmentBlockedByObstacle(shipPos.x, shipPos.y, shipPos.x + Math.cos(a1) * LOOKAHEAD_DIST_M, shipPos.y + Math.sin(a1) * LOOKAHEAD_DIST_M, obstacles, 8.5);
      const c2Blocked = isSegmentBlockedByObstacle(shipPos.x, shipPos.y, shipPos.x + Math.cos(a2) * LOOKAHEAD_DIST_M, shipPos.y + Math.sin(a2) * LOOKAHEAD_DIST_M, obstacles, 8.5);
      const chosenA = !c1Blocked ? a1 : !c2Blocked ? a2 : baseAngle + ship.aiOrbitSign * 1.35;
      steerX = Math.cos(chosenA) * Math.max(1.2, desiredMag);
      steerY = Math.sin(chosenA) * Math.max(1.2, desiredMag);
    }
  }

  // 2. Reactive Rock, Ship & Perimeter Wall Separation
  let minRockClearance = Infinity;
  for (let o = 0; o < obstacles.length; o += 1) {
    const obs = obstacles[o];
    if (obs === undefined) continue;
    const safeR = obs.radius_M + 18;
    const dx = shipPos.x - obs.x_M;
    const dy = shipPos.y - obs.y_M;
    if (Math.abs(dx) > safeR || Math.abs(dy) > safeR) continue;
    const d = Math.hypot(dx, dy);
    const clear = d - obs.radius_M;
    if (clear < minRockClearance) minRockClearance = clear;
    if (d < safeR && d > 1e-3) {
      const w = ((safeR - d) / safeR) * 2.4;
      steerX += (dx / d) * w;
      steerY += (dy / d) * w;
    }
  }

  for (let j = 0; j < ships.length; j += 1) {
    const other = ships[j];
    if (other === undefined || other.id === ship.id) continue;
    const op = other.body.translation();
    const dx = shipPos.x - op.x;
    const dy = shipPos.y - op.y;
    if (Math.abs(dx) > 22 || Math.abs(dy) > 22) continue;
    const d = Math.hypot(dx, dy);
    if (d < 22 && d > 1e-3) {
      const w = ((22 - d) / 22) * 1.35;
      steerX += (dx / d) * w;
      steerY += (dy / d) * w;
    }
  }

  let nearWall = false;
  if (arenaBounds !== null) {
    const hw = arenaBounds.halfWidth_M;
    const hh = arenaBounds.halfHeight_M;
    const sSign = ship.aiOrbitSign;
    nearWall = Math.abs(shipPos.x) > hw - WALL_REVERSE_GUARD_MARGIN_M || Math.abs(shipPos.y) > hh - WALL_REVERSE_GUARD_MARGIN_M;
    const dWest = shipPos.x + hw;
    if (dWest < WALL_AVOID_MARGIN_M) { const w = (Math.max(0, WALL_AVOID_MARGIN_M - dWest) / WALL_AVOID_MARGIN_M) * 2.8; steerX += w; steerY += sSign * w * 0.65; }
    const dEast = hw - shipPos.x;
    if (dEast < WALL_AVOID_MARGIN_M) { const w = (Math.max(0, WALL_AVOID_MARGIN_M - dEast) / WALL_AVOID_MARGIN_M) * 2.8; steerX -= w; steerY -= sSign * w * 0.65; }
    const dNorth = shipPos.y + hh;
    if (dNorth < WALL_AVOID_MARGIN_M) { const w = (Math.max(0, WALL_AVOID_MARGIN_M - dNorth) / WALL_AVOID_MARGIN_M) * 2.8; steerY += w; steerX -= sSign * w * 0.65; }
    const dSouth = hh - shipPos.y;
    if (dSouth < WALL_AVOID_MARGIN_M) { const w = (Math.max(0, WALL_AVOID_MARGIN_M - dSouth) / WALL_AVOID_MARGIN_M) * 2.8; steerY -= w; steerX += sSign * w * 0.65; }
  }

  // 3. Rock Snag Detection & Reversing Recovery
  let reversing = false;
  if (ship.aiMem.unstuckTimerS > 0) {
    ship.aiMem.unstuckTimerS = Math.max(0, ship.aiMem.unstuckTimerS - dt);
    reversing = !nearWall;
  } else if (minRockClearance < 18 && Math.hypot(shipVel.x, shipVel.y) < 2.5) {
    ship.aiMem.navStuckTimerS += dt;
    if (ship.aiMem.navStuckTimerS >= 1.2) {
      ship.aiMem.navStuckTimerS = 0;
      ship.aiMem.unstuckTimerS = 0.8;
      ship.aiOrbitSign = ship.aiOrbitSign === 1 ? -1 : 1;
      reversing = !nearWall;
    }
  } else {
    ship.aiMem.navStuckTimerS = Math.max(0, ship.aiMem.navStuckTimerS - dt * 2);
  }

  out.steerX = steerX;
  out.steerY = steerY;
  out.nearWall = nearWall;
  out.reversing = reversing;
}
