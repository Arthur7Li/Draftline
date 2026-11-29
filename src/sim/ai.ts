import { ALL_MANUAL_GROUPS_MASK, weaponGroupToBit } from '../data/weaponGroups';
import type { Ship } from './ship';
import type { AiState } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import { wrapAngleSigned } from './turrets';
import type { ReadonlyArenaBounds, ReadonlyObstacleView } from './worldTypes';

const WALL_AVOID_MARGIN_M = 32;
const WALL_REVERSE_GUARD_MARGIN_M = 20;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function applyNavAvoidance(
  ship: Ship,
  shipPos: { readonly x: number; readonly y: number },
  ships: readonly Ship[],
  obstacles: readonly ReadonlyObstacleView[],
  arenaBounds: ReadonlyArenaBounds | null,
  sx: number,
  sy: number,
): { readonly steerX: number; readonly steerY: number; readonly nearWall: boolean } {
  let steerX = sx;
  let steerY = sy;

  for (let o = 0; o < obstacles.length; o += 1) {
    const obs = obstacles[o];
    if (obs === undefined) continue;
    const safeR = obs.radius_M + 18;
    const dx = shipPos.x - obs.x_M;
    const dy = shipPos.y - obs.y_M;
    if (Math.abs(dx) > safeR || Math.abs(dy) > safeR) continue;
    const d = Math.hypot(dx, dy);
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
  return { steerX, steerY, nearWall };
}

/**
 * Zero-allocation fleet combat & patrol AI (Patrol, Approach, Orbit, Kite, Regroup).
 * Computes PD helm commands, rock/ship/wall avoidance, sensor range, lead aiming, and overland fire.
 */
export function stepFleetAi(
  ships: readonly Ship[],
  obstacles: readonly ReadonlyObstacleView[],
  arenaBounds: ReadonlyArenaBounds | null = null,
  sensorRangeM = Infinity,
): void {
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship === undefined || !ship.aiControlled) {
      continue;
    }

    let liveWeapons = 0;
    let liveThrusters = 0;
    let rangeWeightSum = 0;
    let weightedPrefRange = 0;
    let weightedMuzzleSpeed = 0;
    let maxWeaponRange = 0;

    let hasOffensiveWeapon = false;
    let overLandGroupsMask = 0;
    for (let s = 0; s < ship.slots.length; s += 1) {
      const slot = ship.slots[s];
      if (slot !== undefined && slot.alive && slot.def.weapon !== undefined) {
        if (!slot.def.weapon.pointDefense) hasOffensiveWeapon = true;
        if (slot.def.weapon.fliesOverLand) overLandGroupsMask |= weaponGroupToBit(slot.fireGroup);
      }
    }

    for (let s = 0; s < ship.slots.length; s += 1) {
      const slot = ship.slots[s];
      if (slot === undefined || !slot.alive) continue;
      if (slot.def.thrustKN > 0) liveThrusters += 1;
      const w = slot.def.weapon;
      if (w !== undefined) {
        liveWeapons += 1;
        if (hasOffensiveWeapon && w.pointDefense) continue;
        const wWeight = (w.damage * w.salvoCount) / w.cooldownS;
        const pref = w.preferredRange_M ?? (w.splashRadius_M > 0 ? 82 : 42);
        rangeWeightSum += wWeight;
        weightedPrefRange += pref * wWeight;
        weightedMuzzleSpeed += w.muzzleSpeed_MS * wWeight;
        const r = w.muzzleSpeed_MS * w.lifetimeS;
        if (r > maxWeaponRange) maxWeaponRange = r;
      }
    }

    const preferredRange = rangeWeightSum > 0 ? weightedPrefRange / rangeWeightSum : 55;
    const avgMuzzleSpeed = rangeWeightSum > 0 ? weightedMuzzleSpeed / rangeWeightSum : 80;
    if (maxWeaponRange <= 0) maxWeaponRange = 120;

    const shipPos = ship.body.translation();
    const shipRot = ship.body.rotation();
    const shipVel = ship.body.linvel();

    let bestTarget: Ship | null = null;
    let bestScore = Infinity;
    let rawDist = 0;

    for (let j = 0; j < ships.length; j += 1) {
      const other = ships[j];
      if (other === undefined || other.faction === ship.faction) continue;
      const op = other.body.translation();
      const dist = Math.hypot(op.x - shipPos.x, op.y - shipPos.y);
      const maxDetect = other.id === ship.aiTargetId ? sensorRangeM * 1.18 : sensorRangeM;
      if (dist > maxDetect) continue;
      const score = other.id === ship.aiTargetId ? dist * 0.85 : dist;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = other;
        rawDist = dist;
      }
    }

    if (bestTarget === null) {
      ship.aiTargetId = null;
      ship.fireGroupsMask = 0;
      if (ship.patrolX_M !== null && ship.patrolY_M !== null) {
        ship.aiState = 'patrol';
        const pdx = ship.patrolX_M - shipPos.x;
        const pdy = ship.patrolY_M - shipPos.y;
        const pDist = Math.hypot(pdx, pdy);
        const nav = applyNavAvoidance(
          ship, shipPos, ships, obstacles, arenaBounds,
          pDist > 1e-3 ? pdx / pDist : Math.cos(shipRot),
          pDist > 1e-3 ? pdy / pDist : Math.sin(shipRot),
        );
        const err = wrapAngleSigned(Math.atan2(nav.steerY, nav.steerX) - shipRot);
        ship.turnInput = clamp(err * 1.85 - ship.body.angvel() * 0.35, -1, 1);
        ship.throttleInput = pDist > 26 && Math.cos(err) > 0.25 ? 0.58 : 0.2;
      } else {
        ship.aiState = 'approach';
        ship.throttleInput = 0;
        ship.turnInput = 0;
      }
      continue;
    }

    ship.aiTargetId = bestTarget.id;
    const targetPos = bestTarget.body.translation();
    const safeDist = Math.max(rawDist, 1e-3);
    const tx = (targetPos.x - shipPos.x) / safeDist;
    const ty = (targetPos.y - shipPos.y) / safeDist;

    const hullRatio = ship.getAliveCount() / ship.slots.length;
    const prevState: AiState = ship.aiState === 'manual' ? 'approach' : ship.aiState;
    let nextState: AiState = prevState;

    if (prevState === 'regroup') {
      if ((hullRatio >= 0.88 && liveWeapons > 0) || liveThrusters === 0 || rawDist > 160) {
        nextState = 'approach';
      }
    } else if ((hullRatio < 0.65 || liveWeapons === 0) && liveThrusters > 0) {
      nextState = 'regroup';
    } else if (prevState === 'kite') {
      if (rawDist > preferredRange * 0.85) {
        nextState = rawDist > preferredRange * 1.22 ? 'approach' : 'orbit';
      }
    } else if (rawDist < preferredRange * 0.68) {
      nextState = 'kite';
    } else if (prevState === 'approach') {
      if (rawDist <= preferredRange * 1.05) {
        nextState = 'orbit';
      }
    } else if (rawDist > preferredRange * 1.22) {
      nextState = 'approach';
    } else {
      nextState = 'orbit';
    }

    ship.aiState = nextState;

    let steerX = tx;
    let steerY = ty;
    const tanX = -ty * ship.aiOrbitSign;
    const tanY = tx * ship.aiOrbitSign;

    if (nextState === 'regroup') {
      steerX = -tx;
      steerY = -ty;
    } else if (nextState === 'kite') {
      steerX = -tx * 0.85 + tanX * 0.52;
      steerY = -ty * 0.85 + tanY * 0.52;
    } else if (nextState === 'orbit') {
      const radialSpring = clamp((rawDist - preferredRange) / 25, -0.5, 0.5);
      steerX = tanX + tx * radialSpring;
      steerY = tanY + ty * radialSpring;
    } else if (isSegmentBlockedByObstacle(shipPos.x, shipPos.y, targetPos.x, targetPos.y, obstacles, 2.5)) {
      steerX += tanX * 0.85;
      steerY += tanY * 0.85;
    }

    const nav = applyNavAvoidance(ship, shipPos, ships, obstacles, arenaBounds, steerX, steerY);
    const desiredHeading = Math.atan2(nav.steerY, nav.steerX);
    const headingErr = wrapAngleSigned(desiredHeading - shipRot);
    ship.turnInput = clamp(headingErr * 1.85 - ship.body.angvel() * 0.35, -1, 1);

    const align = Math.cos(headingErr);
    const facingTarget = Math.abs(wrapAngleSigned(Math.atan2(ty, tx) - shipRot)) < 0.85;
    if (nextState === 'kite' && rawDist < 34 && facingTarget && !nav.nearWall) {
      ship.throttleInput = -0.45;
    } else {
      ship.throttleInput = align > 0.2 ? clamp(align, 0.45, 1.0) : 0.18;
    }

    // Relative-velocity ballistic lead & obstacle cover fire gate
    const targetCom = bestTarget.body.worldCom();
    const targetVel = bestTarget.body.linvel();
    const tLead = clamp(rawDist / avgMuzzleSpeed, 0, 1.6);
    const aimX = targetCom.x + (targetVel.x - shipVel.x) * tLead;
    const aimY = targetCom.y + (targetVel.y - shipVel.y) * tLead;

    ship.aimWorldX_M = aimX;
    ship.aimWorldY_M = aimY;

    const sightBlocked = isSegmentBlockedByObstacle(
      shipPos.x,
      shipPos.y,
      aimX,
      aimY,
      obstacles,
      0.4,
    );
    ship.fireGroupsMask =
      liveWeapons <= 0 || rawDist > maxWeaponRange * 1.02
        ? 0
        : !sightBlocked
          ? ALL_MANUAL_GROUPS_MASK
          : overLandGroupsMask;
  }
}
