import { CORVETTE_MK1_BLUEPRINT, TARGET_BARGE_BLUEPRINT } from '../data/blueprints';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { FactionId } from './shipTypes';

export interface SandboxHost {
  spawnShip(
    blueprint: ShipBlueprint,
    x_M?: number,
    y_M?: number,
    rotationRad?: number,
    faction?: FactionId,
  ): { readonly id: number };
  spawnObstacle(x_M: number, y_M: number, radius_M: number): unknown;
  removeEnemyShips(): void;
}

export function spawnSandboxTargets(host: SandboxHost): void {
  host.spawnShip(TARGET_BARGE_BLUEPRINT, 42, 0, Math.PI * 0.5, 'enemy');
  host.spawnShip(CORVETTE_MK1_BLUEPRINT, 86, -28, Math.PI * 0.78, 'enemy');
}

export function respawnSandboxTargets(host: SandboxHost): void {
  host.removeEnemyShips();
  spawnSandboxTargets(host);
}

export function populateSandboxArena(host: SandboxHost): number {
  const flagship = host.spawnShip(CORVETTE_MK1_BLUEPRINT, 0, 0, 0, 'player');
  host.spawnObstacle(55, -24, 5.5);
  host.spawnObstacle(-48, 42, 6.5);
  host.spawnObstacle(88, 36, 7.5);
  spawnSandboxTargets(host);
  return flagship.id;
}
