import type { ArenaScenarioId } from '../data/arenaScenarios';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { AdmiraltyUpgradeId, PortDistributionMode, PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { FactionId } from './shipTypes';

export type SimCommand =
  | { readonly type: 'set_paused'; readonly paused: boolean }
  | { readonly type: 'step_once' }
  | { readonly type: 'reset_world'; readonly seed?: number }
  | { readonly type: 'set_helm'; readonly throttle: number; readonly turn: number }
  | { readonly type: 'set_aim'; readonly worldX_M: number; readonly worldY_M: number }
  | { readonly type: 'set_firing'; readonly groupsMask?: number; readonly firing?: boolean }
  | {
      readonly type: 'destroy_block_at_point';
      readonly worldX_M: number;
      readonly worldY_M: number;
    }
  | { readonly type: 'repair_ship' }
  | { readonly type: 'respawn_targets' }
  | {
      readonly type: 'spawn_skirmish_wave';
      readonly perSideCount?: number;
      readonly enemyFaction?: ArsenalFactionId | 'mixed';
      readonly allyFaction?: ArsenalFactionId | 'mixed';
    }
  | { readonly type: 'set_flagship_ai'; readonly enabled: boolean }
  | { readonly type: 'replace_flagship'; readonly blueprint: ShipBlueprint }
  | { readonly type: 'update_flagship_bindings'; readonly blueprint: ShipBlueprint }
  | { readonly type: 'spawn_blueprint_ship'; readonly blueprint: ShipBlueprint; readonly faction: FactionId }
  | { readonly type: 'take_command_allied' }
  | { readonly type: 'respawn_flagship'; readonly blueprint?: ShipBlueprint }
  | { readonly type: 'instant_dock_repair' }
  | { readonly type: 'unlock_block'; readonly blockId: string }
  | { readonly type: 'buy_admiralty_upgrade'; readonly upgradeId: AdmiraltyUpgradeId }
  | { readonly type: 'commission_escort'; readonly blueprint: ShipBlueprint }
  | { readonly type: 'fast_transit_port'; readonly portId: string }
  | { readonly type: 'bank_salvage_now' }
  | { readonly type: 'set_trade_tax_share'; readonly share: number }
  | { readonly type: 'set_port_upgrade_policy'; readonly distributionMode: PortDistributionMode; readonly priorityOrder?: readonly PortType[] }
  | { readonly type: 'dismiss_victory' }
  | { readonly type: 'load_arena_scenario'; readonly scenarioId: ArenaScenarioId }
  | { readonly type: 'deploy_countermeasures' }
  | { readonly type: 'set_target_lock'; readonly targetShipId: number | null };
