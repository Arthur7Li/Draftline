import { getBlockDef, hasBlockDef } from '../data/blocks';
import type { ArenaScenarioId } from '../data/arenaScenarios';
import { ALL_MANUAL_GROUPS_MASK } from '../data/weaponGroups';
import { ShipBlueprintSchema, type ShipBlueprint } from '../schemas/blueprint';
import type { CampaignDirector, CampaignWorldHost } from './campaignDirector';
import type { SimCommand } from './commands';
import { validateBlueprintGeometry } from './footprint';
import { respawnSandboxTargets, spawnSkirmishWave, type SandboxHost } from './sandbox';

const lookupDef = (id: string) => (hasBlockDef(id) ? getBlockDef(id) : undefined);

export interface WorldCommandHost extends Omit<SandboxHost, 'spawnShip'>, CampaignWorldHost {
  setPaused(paused: boolean): void;
  requestStepOnce(): void;
  resetWorld(seed?: number): void;
  getSimTimeS(): number;
  getCampaignDirector(): CampaignDirector | null;
  destroyBlockAtPoint(worldX_M: number, worldY_M: number): boolean;
  onPlayerBlueprintChanged(bp: ShipBlueprint): void;
  takeCommandOfAlliedShip(): boolean;
  respawnFlagship(blueprint?: ShipBlueprint): import('./ship').Ship | null;
  instantDockRepair(): boolean;
  canApplyFlagshipRefit(bp: ShipBlueprint, assumeDocked?: boolean): boolean;
  loadArenaScenario(scenarioId: ArenaScenarioId): void;
  deployCountermeasures(): boolean;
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
      spawnSkirmishWave(host, host.getPrng(), cmd.perSideCount ?? 4, cmd.enemyFaction, cmd.allyFaction);
      break;
    }
    case 'set_flagship_ai': {
      host.getFlagship()?.setAiControlled(cmd.enabled);
      break;
    }
    case 'replace_flagship': {
      const bp = ShipBlueprintSchema.parse(cmd.blueprint);
      if (validateBlueprintGeometry(bp.blocks, lookupDef) !== null) break;
      const dir = host.getCampaignDirector();
      dir?.updateDockedPort(host);
      const prev = host.getFlagship();
      if (!host.canApplyFlagshipRefit(bp, prev === null)) break;
      host.onPlayerBlueprintChanged(bp);
      const preserveDamage = prev !== null && dir !== null && dir.getDockedPortName() === null;
      const fallback = prev === null && dir !== null ? dir.getSpawnCoords(host) : null;
      const x = prev !== null ? prev.body.translation().x : (fallback?.x_M ?? -95);
      const y = prev !== null ? prev.body.translation().y : (fallback?.y_M ?? 0);
      const rot = prev !== null ? prev.body.rotation() : (fallback?.rotRad ?? 0);
      const ai = prev !== null ? prev.aiControlled : false;
      const next = host.spawnShip(bp, x, y, rot, 'player', ai, 1);
      if (preserveDamage && prev !== null) next.copyDamageStateFrom(prev);
      if (prev !== null) host.removeShip(prev.id);
      host.setFlagshipId(next.id);
      break;
    }
    case 'update_flagship_bindings': {
      const bp = ShipBlueprintSchema.parse(cmd.blueprint);
      const flagship = host.getFlagship();
      if (flagship !== null) {
        flagship.applyBlueprintWeaponBindings(bp);
        host.onPlayerBlueprintChanged(flagship.blueprint);
      }
      break;
    }
    case 'spawn_blueprint_ship': {
      const bp = ShipBlueprintSchema.parse(cmd.blueprint);
      if (validateBlueprintGeometry(bp.blocks, lookupDef) !== null) break;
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
    case 'unlock_block': {
      host.getCampaignDirector()?.unlockBlock(cmd.blockId, host.getSimTimeS());
      break;
    }
    case 'buy_admiralty_upgrade': {
      host.getCampaignDirector()?.buyUpgrade(cmd.upgradeId, host.getSimTimeS());
      break;
    }
    case 'commission_escort': {
      host.getCampaignDirector()?.commissionEscort(host, ShipBlueprintSchema.parse(cmd.blueprint), host.getSimTimeS());
      break;
    }
    case 'fast_transit_port': {
      host.getCampaignDirector()?.fastTransitToPort(host, cmd.portId, host.getSimTimeS());
      break;
    }
    case 'bank_salvage_now': {
      host.getCampaignDirector()?.bankSalvageNow(host, host.getSimTimeS());
      break;
    }
    case 'set_trade_tax_share': {
      host.getCampaignDirector()?.logistics.setPlayerTaxShare(cmd.share);
      break;
    }
    case 'set_port_upgrade_policy': {
      host.getCampaignDirector()?.logistics.setUpgradePolicy(cmd.distributionMode, cmd.priorityOrder);
      break;
    }
    case 'dismiss_victory': {
      host.getCampaignDirector()?.victory.dismissVictory();
      break;
    }
    case 'load_arena_scenario': {
      host.loadArenaScenario(cmd.scenarioId);
      break;
    }
    case 'deploy_countermeasures': {
      host.deployCountermeasures();
      break;
    }
    case 'set_target_lock': {
      const flagship = host.getFlagship();
      if (flagship !== null && !flagship.aiControlled) {
        if (cmd.targetShipId === null) flagship.lockedTargetShipId = null;
        else if (host.getShips().some((s) => s.id === cmd.targetShipId && s.faction !== flagship.faction)) {
          flagship.lockedTargetShipId = cmd.targetShipId;
        }
      }
      break;
    }
  }
}
