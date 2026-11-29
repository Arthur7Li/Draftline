import { ALL_MANUAL_GROUPS_MASK } from '../data/weaponGroups';
import { ShipBlueprintSchema, type ShipBlueprint } from '../schemas/blueprint';
import type { SimCommand } from './commands';
import type { SeededPrng } from './prng';
import { respawnSandboxTargets, spawnSkirmishWave, type SandboxHost } from './sandbox';
import type { Ship } from './ship';

export interface WorldCommandHost extends SandboxHost {
  setPaused(paused: boolean): void;
  requestStepOnce(): void;
  resetWorld(seed?: number): void;
  getFlagship(): Ship | null;
  setFlagshipId(shipId: number | null): void;
  removeShip(shipId: number): boolean;
  getPrng(): SeededPrng;
  destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean;
  onPlayerBlueprintChanged(bp: ShipBlueprint): void;
  takeCommandOfAlliedShip(): boolean;
  respawnFlagship(blueprint?: ShipBlueprint): Ship | null;
  instantDockRepair(): boolean;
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
        flagship.fireGroupsMask =
          cmd.groupsMask !== undefined ? cmd.groupsMask : cmd.firing ? ALL_MANUAL_GROUPS_MASK : 0;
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
    case 'replace_flagship': {
      const bp = ShipBlueprintSchema.parse(cmd.blueprint);
      host.onPlayerBlueprintChanged(bp);
      const prev = host.getFlagship();
      const x = prev !== null ? prev.body.translation().x : -95;
      const y = prev !== null ? prev.body.translation().y : 0;
      const rot = prev !== null ? prev.body.rotation() : 0;
      const ai = prev !== null ? prev.aiControlled : false;
      if (prev !== null) host.removeShip(prev.id);
      const next = host.spawnShip(bp, x, y, rot, 'player', ai, 1);
      host.setFlagshipId(next.id);
      break;
    }
    case 'spawn_blueprint_ship': {
      const bp = ShipBlueprintSchema.parse(cmd.blueprint);
      const prng = host.getPrng();
      const isPlayer = cmd.faction === 'player';
      const x = isPlayer ? prng.nextRange(-125, -85) : prng.nextRange(85, 125);
      const y = prng.nextRange(-75, 75);
      const rot = isPlayer ? prng.nextRange(-0.2, 0.2) : Math.PI + prng.nextRange(-0.2, 0.2);
      host.spawnShip(bp, x, y, rot, cmd.faction, true, prng.next() < 0.5 ? 1 : -1);
      break;
    }
    case 'take_command_allied': {
      host.takeCommandOfAlliedShip();
      break;
    }
    case 'respawn_flagship': {
      host.respawnFlagship(cmd.blueprint !== undefined ? ShipBlueprintSchema.parse(cmd.blueprint) : undefined);
      break;
    }
    case 'instant_dock_repair': {
      host.instantDockRepair();
      break;
    }
  }
}
