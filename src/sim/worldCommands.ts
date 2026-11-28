import type { SimCommand } from './commands';
import type { SeededPrng } from './prng';
import { respawnSandboxTargets, spawnSkirmishWave, type SandboxHost } from './sandbox';
import type { Ship } from './ship';

export interface WorldCommandHost extends SandboxHost {
  setPaused(paused: boolean): void;
  requestStepOnce(): void;
  resetWorld(seed?: number): void;
  getFlagship(): Ship | null;
  getPrng(): SeededPrng;
  destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean;
}

export function executeWorldCommand(host: WorldCommandHost, cmd: SimCommand): void {
  switch (cmd.type) {
    case 'set_paused': {
      host.setPaused(cmd.paused);
      break;
    }
    case 'step_once': {
      host.requestStepOnce();
      break;
    }
    case 'reset_world': {
      host.resetWorld(cmd.seed);
      break;
    }
    case 'set_helm': {
      const flagship = host.getFlagship();
      if (flagship !== null && !flagship.aiControlled) {
        flagship.throttleInput = cmd.throttle;
        flagship.turnInput = cmd.turn;
      }
      break;
    }
    case 'set_aim': {
      const flagship = host.getFlagship();
      if (flagship !== null && !flagship.aiControlled) {
        flagship.aimWorldX_M = cmd.worldX_M;
        flagship.aimWorldY_M = cmd.worldY_M;
      }
      break;
    }
    case 'set_firing': {
      const flagship = host.getFlagship();
      if (flagship !== null && !flagship.aiControlled) {
        flagship.fireInput = cmd.firing;
      }
      break;
    }
    case 'destroy_block_at_point': {
      host.destroyBlockAtPoint(cmd.worldX_M, cmd.worldY_M);
      break;
    }
    case 'repair_ship': {
      host.getFlagship()?.repairAll();
      break;
    }
    case 'respawn_targets': {
      respawnSandboxTargets(host);
      break;
    }
    case 'spawn_skirmish_wave': {
      spawnSkirmishWave(host, host.getPrng(), cmd.perSideCount ?? 4);
      break;
    }
    case 'set_flagship_ai': {
      host.getFlagship()?.setAiControlled(cmd.enabled);
      break;
    }
  }
}
