import { ALL_MANUAL_GROUPS_MASK, weaponGroupToBit } from '../data/weaponGroups';
import {
  computeTorpedoEvasion,
  findFriendlyRetreatPort,
  getRoleBands,
  inferAiRole,
  selectTacticalTarget,
  steerWithArchipelagoLookahead,
} from './aiTactics';
import { FIXED_DT } from './constants';
import type { InternalProjectile } from './ordnance';
import type { Ship } from './ship';
import type { AiState } from './shipTypes';
import { isSegmentBlockedByObstacle } from './splash';
import { wrapAngleSigned } from './turrets';
import type { ReadonlyArenaBounds, ReadonlyObstacleView, ReadonlyPortView } from './worldTypes';

const targetBuf: { target: Ship | null; rawDist: number } = { target: null, rawDist: 0 };
const evadeBuf = { vx: 0, vy: 0, evading: false };
const portBuf = { x_M: 0, y_M: 0 };
const navBuf = { steerX: 0, steerY: 0, nearWall: false, reversing: false };

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Zero-allocation fleet combat & patrol AI (Patrol, Approach, Orbit, Kite, Regroup).
 * Evaluates inferred ship roles, focus-fire, torpedo evasion, 3-ray island lookahead,
 * port retreat navigation, lead aiming, and overland missile fire gating.
 */
export function stepFleetAi(
  ships: readonly Ship[],
  obstacles: readonly ReadonlyObstacleView[],
  arenaBounds: ReadonlyArenaBounds | null = null,
  sensorRangeM = Infinity,
  activeProjectiles?: readonly InternalProjectile[],
  ports?: readonly ReadonlyPortView[],
  flagshipId: number | null = null,
  dt = FIXED_DT,
  resolveEscortFlagship?: (shipId: number) => Ship | null,
): void {
  let flagship: Ship | null = null;
  if (flagshipId !== null) {
    for (let i = 0; i < ships.length; i += 1) {
      if (ships[i]?.id === flagshipId) { flagship = ships[i] ?? null; break; }
    }
  }

  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship === undefined || !ship.aiControlled) continue;

    let liveWeapons = 0;
    let liveThrusters = 0;
    let rangeWeightSum = 0;
    let weightedPrefRange = 0;
    let weightedMuzzleSpeed = 0;
    let maxWeaponRange = 0;
    let hasOffensiveWeapon = false;
    let hasLongStandOff = false;
    let overLandGroupsMask = 0;

    for (let s = 0; s < ship.slots.length; s += 1) {
      const slot = ship.slots[s];
      if (slot !== undefined && slot.alive && slot.def.weapon !== undefined) {
        const w = slot.def.weapon;
        if (!w.pointDefense) hasOffensiveWeapon = true;
        if (w.projectileStyle === 'rail_slug' || w.projectileStyle === 'missile' || w.projectileStyle === 'hypersonic') hasLongStandOff = true;
        if (w.fliesOverLand) overLandGroupsMask |= weaponGroupToBit(slot.fireGroup);
      }
    }

    for (let s = 0; s < ship.slots.length; s += 1) {
      const slot = ship.slots[s];
      if (slot === undefined || !slot.alive) continue;
      if (slot.def.thrustKN > 0) liveThrusters += 1;
      const w = slot.def.weapon;
      if (w !== undefined) {
        if (!w.antiMissileOnly) liveWeapons += 1;
        if (w.antiMissileOnly || (hasOffensiveWeapon && w.pointDefense)) continue;
        const cycleS = Math.max(w.cooldownS, (w.burstCount - 1) * w.burstIntervalS);
        const wWeight = (w.damage * w.salvoCount * w.burstCount) / cycleS;
        const pref = w.preferredRange_M ?? (w.splashRadius_M > 0 ? 82 : 42);
        rangeWeightSum += wWeight;
        weightedPrefRange += pref * wWeight;
        weightedMuzzleSpeed += w.muzzleSpeed_MS * wWeight;
        const r = w.muzzleSpeed_MS * w.lifetimeS * (w.sprintSpeedMult > 1 ? 1.15 : 1);
        if (r > maxWeaponRange) maxWeaponRange = r;
      }
    }

    const basePreferredRange = rangeWeightSum > 0 ? weightedPrefRange / rangeWeightSum : 55;
    const avgMuzzleSpeed = rangeWeightSum > 0 ? weightedMuzzleSpeed / rangeWeightSum : 80;
    if (maxWeaponRange <= 0) maxWeaponRange = 120;

    const role = inferAiRole(ship, hasLongStandOff, basePreferredRange);
    ship.aiMem.role = role;
    const bands = getRoleBands(role);
    const preferredRange = basePreferredRange * bands.orbitScale;

    const shipPos = ship.body.translation();
    const shipRot = ship.body.rotation();
    const shipVel = ship.body.linvel();

    computeTorpedoEvasion(ship, shipPos, activeProjectiles, evadeBuf);
    ship.aiMem.evading = evadeBuf.evading;

    const effectiveFlagship = ship.aiMem.isEscort && resolveEscortFlagship !== undefined ? resolveEscortFlagship(ship.id) : flagship;
    selectTacticalTarget(ship, shipPos, ships, sensorRangeM, effectiveFlagship, targetBuf);
    const bestTarget = targetBuf.target;
    const rawDist = targetBuf.rawDist;

    if (ship.aiMem.isCivilian) {
      ship.aiTargetId = bestTarget !== null && rawDist <= maxWeaponRange ? bestTarget.id : null;
      if (ship.patrolX_M !== null && ship.patrolY_M !== null) {
        ship.aiState = 'patrol';
        const pdx = ship.patrolX_M - shipPos.x;
        const pdy = ship.patrolY_M - shipPos.y;
        const pDist = Math.hypot(pdx, pdy);
        const dirX = (pDist > 1e-3 ? pdx / pDist : Math.cos(shipRot)) + evadeBuf.vx;
        const dirY = (pDist > 1e-3 ? pdy / pDist : Math.sin(shipRot)) + evadeBuf.vy;
        steerWithArchipelagoLookahead(ship, shipPos, shipVel, obstacles, ships, arenaBounds, dirX, dirY, dt, navBuf);
        const err = wrapAngleSigned(Math.atan2(navBuf.steerY, navBuf.steerX) - shipRot);
        ship.turnInput = clamp(err * 1.85 - ship.body.angvel() * 0.35, -1, 1);
        ship.throttleInput = navBuf.reversing ? -0.45 : pDist > 14 ? (Math.cos(err) > 0.2 ? 0.72 : 0.25) : 0.1;
      } else {
        ship.throttleInput = 0; ship.turnInput = 0;
      }
      if (bestTarget !== null && liveWeapons > 0 && rawDist <= maxWeaponRange * 0.92) {
        const targetCom = bestTarget.body.worldCom();
        const targetVel = bestTarget.body.linvel();
        const tLead = clamp(rawDist / avgMuzzleSpeed, 0, 1.2);
        ship.aimWorldX_M = targetCom.x + (targetVel.x - shipVel.x) * tLead;
        ship.aimWorldY_M = targetCom.y + (targetVel.y - shipVel.y) * tLead;
        ship.fireGroupsMask = isSegmentBlockedByObstacle(shipPos.x, shipPos.y, ship.aimWorldX_M, ship.aimWorldY_M, obstacles, 0.4)
          ? overLandGroupsMask : ALL_MANUAL_GROUPS_MASK;
      } else {
        ship.fireGroupsMask = 0;
      }
      continue;
    }

    if (bestTarget === null) {
      ship.aiTargetId = null;
      ship.fireGroupsMask = 0;
      if (ship.patrolX_M !== null && ship.patrolY_M !== null) {
        ship.aiState = 'patrol';
        const pdx = ship.patrolX_M - shipPos.x;
        const pdy = ship.patrolY_M - shipPos.y;
        const pDist = Math.hypot(pdx, pdy);
        const dirX = (pDist > 1e-3 ? pdx / pDist : Math.cos(shipRot)) + evadeBuf.vx;
        const dirY = (pDist > 1e-3 ? pdy / pDist : Math.sin(shipRot)) + evadeBuf.vy;
        steerWithArchipelagoLookahead(ship, shipPos, shipVel, obstacles, ships, arenaBounds, dirX, dirY, dt, navBuf);
        const err = wrapAngleSigned(Math.atan2(navBuf.steerY, navBuf.steerX) - shipRot);
        ship.turnInput = clamp(err * 1.85 - ship.body.angvel() * 0.35, -1, 1);
        ship.throttleInput = navBuf.reversing ? -0.45 : pDist > 26 && Math.cos(err) > 0.25 ? 0.62 : 0.2;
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
      if ((hullRatio >= 0.88 && liveWeapons > 0) || liveThrusters === 0) {
        nextState = 'approach';
      }
    } else if ((hullRatio < bands.regroupHull || liveWeapons === 0) && liveThrusters > 0) {
      nextState = 'regroup';
    } else if (prevState === 'kite') {
      if (rawDist > preferredRange * 0.85) {
        nextState = rawDist > preferredRange * bands.approachRatio ? 'approach' : 'orbit';
      }
    } else if (rawDist < preferredRange * bands.kiteRatio) {
      nextState = 'kite';
    } else if (prevState === 'approach') {
      if (rawDist <= preferredRange * 1.05) {
        nextState = 'orbit';
      }
    } else if (rawDist > preferredRange * bands.approachRatio) {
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
      if (findFriendlyRetreatPort(ship, shipPos, ports, portBuf)) {
        const pdx = portBuf.x_M - shipPos.x;
        const pdy = portBuf.y_M - shipPos.y;
        const pLen = Math.max(Math.hypot(pdx, pdy), 1e-3);
        steerX = (pdx / pLen) * 0.68 - tx * 0.32;
        steerY = (pdy / pLen) * 0.68 - ty * 0.32;
      } else {
        steerX = -tx;
        steerY = -ty;
      }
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

    steerX += evadeBuf.vx;
    steerY += evadeBuf.vy;

    steerWithArchipelagoLookahead(ship, shipPos, shipVel, obstacles, ships, arenaBounds, steerX, steerY, dt, navBuf);
    const desiredHeading = Math.atan2(navBuf.steerY, navBuf.steerX);
    const headingErr = wrapAngleSigned(desiredHeading - shipRot);
    ship.turnInput = clamp(headingErr * 1.85 - ship.body.angvel() * 0.35, -1, 1);

    const align = Math.cos(headingErr);
    const facingTarget = Math.abs(wrapAngleSigned(Math.atan2(ty, tx) - shipRot)) < 0.85;
    if (navBuf.reversing || ((nextState === 'kite' && rawDist < 34 && facingTarget || nextState === 'regroup' && align < -0.25) && !navBuf.nearWall)) {
      ship.throttleInput = -0.5;
    } else {
      ship.throttleInput = align > 0.2 ? clamp(align, 0.45, 1.0) : 0.18;
    }

    const targetCom = bestTarget.body.worldCom();
    const targetVel = bestTarget.body.linvel();
    const tLead = clamp(rawDist / avgMuzzleSpeed, 0, 1.6);
    const aimX = targetCom.x + (targetVel.x - shipVel.x) * tLead;
    const aimY = targetCom.y + (targetVel.y - shipVel.y) * tLead;

    ship.aimWorldX_M = aimX;
    ship.aimWorldY_M = aimY;

    const sightBlocked = isSegmentBlockedByObstacle(shipPos.x, shipPos.y, aimX, aimY, obstacles, 0.4);
    ship.fireGroupsMask =
      liveWeapons <= 0 || rawDist > maxWeaponRange * 1.02
        ? 0
        : !sightBlocked
          ? ALL_MANUAL_GROUPS_MASK
          : overLandGroupsMask;
  }
}
