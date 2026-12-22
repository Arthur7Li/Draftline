import { DEFAULT_ARENA_SCENARIO_ID, type ArenaScenarioId } from '../data/arenaScenarios';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { CampaignSave } from '../schemas/campaignSave';
import type { CoopPingKind, CoopRealmSave } from '../schemas/coop';
import { getBlockDef, hasBlockDef } from '../data/blocks';
import { computeBlueprintPoints } from '../sim/blueprintStats';
import { validateBlueprintGeometry } from '../sim/footprint';
import type { SimCommand } from '../sim/commands';
import type { World } from '../sim/world';
import type { ReadonlyWorldState } from '../sim/worldTypes';
import type { CoopOverlayData } from './clientWorldState';
import type { CoopClient, CoopConnectionStatus } from './coopClient';

export interface RefitCheckResult {
  readonly ok: boolean;
  readonly reason: string | null;
}

/** Shared handle implemented by both local Singleplayer `World` and remote `CoopWorldAdapter`. */
export interface GameWorldHandle {
  readonly isCoop: boolean;
  readonly coop?: CoopWorldAdapter;
  getState(): ReadonlyWorldState;
  getFlagshipBlueprint(): ShipBlueprint | null;
  getFlagshipPosition(): { readonly x: number; readonly y: number } | null;
  getDockedPortId(): string | null;
  getArenaScenarioId(): ArenaScenarioId;
  validateFlagshipRefit(bp: ShipBlueprint, assumeDocked: boolean): RefitCheckResult;
  enqueueCommand(cmd: SimCommand): void;
  drainCommands(): void;
  advanceTick(): void;
  setPaused(paused: boolean): void;
  exportCampaignSave(slotId: string, slotName: string, requiredModIds: readonly string[]): CampaignSave | null;
  dispose(): void;
}

/** Wraps an offline Singleplayer `World` without modifying `src/sim/world.ts`. */
export function createLocalWorldHandle(world: World): GameWorldHandle {
  return {
    isCoop: false,
    getState: () => world.getState(),
    getFlagshipBlueprint: () => world.getFlagship()?.blueprint ?? null,
    getFlagshipPosition: () => {
      const pos = world.getFlagship()?.body.translation();
      return pos === undefined ? null : { x: pos.x, y: pos.y };
    },
    getDockedPortId: () => world.getCampaignDirector()?.getDockedPortId() ?? null,
    getArenaScenarioId: () => world.getArenaScenarioId(),
    validateFlagshipRefit: (bp, assumeDocked) => {
      const director = world.getCampaignDirector();
      return director !== null ? director.validateRefit(world, bp, assumeDocked) : { ok: true, reason: null };
    },
    enqueueCommand: (cmd) => world.enqueueCommand(cmd),
    drainCommands: () => world.drainCommands(),
    advanceTick: () => world.advanceTick(),
    setPaused: (paused) => world.setPaused(paused),
    exportCampaignSave: (slotId, slotName, modIds) => world.exportCampaignSave(slotId, slotName, modIds),
    dispose: () => world.dispose(),
  };
}

/** Wraps `CoopClient` as a `GameWorldHandle` so InputController, HUD, and Drydock share one API. */
export class CoopWorldAdapter implements GameWorldHandle {
  readonly isCoop = true;
  readonly coop: CoopWorldAdapter = this;
  readonly client: CoopClient;

  constructor(client: CoopClient) {
    this.client = client;
  }

  getState(): ReadonlyWorldState {
    return this.client.worldState.getState();
  }

  getFlagshipBlueprint(): ShipBlueprint | null {
    return this.client.worldState.getFlagshipBlueprint();
  }

  getFlagshipPosition(): { readonly x: number; readonly y: number } | null {
    const f = this.getState().flagship;
    return f === null ? null : { x: f.x_M, y: f.y_M };
  }

  getDockedPortId(): string | null {
    return this.client.worldState.getDockedPortId();
  }

  getArenaScenarioId(): ArenaScenarioId {
    return DEFAULT_ARENA_SCENARIO_ID;
  }

  validateFlagshipRefit(bp: ShipBlueprint, assumeDocked: boolean): RefitCheckResult {
    const st = this.getState();
    const prog = st.progression;
    if (prog === null) return { ok: true, reason: null };

    const geomErr = validateBlueprintGeometry(bp.blocks, (id) => (hasBlockDef(id) ? getBlockDef(id) : undefined));
    if (geomErr !== null) return { ok: false, reason: geomErr };
    const pts = computeBlueprintPoints(bp);
    if (pts > prog.pCap) {
      return { ok: false, reason: `Blueprint ${pts} P exceeds Fleet P-Cap (${prog.pCap} P)` };
    }
    for (const blk of bp.blocks) {
      if (!prog.unlockedBlockIds.has(blk.blockId)) {
        return { ok: false, reason: `Block "${blk.blockId}" is locked in Coalition R&D` };
      }
    }
    if (!assumeDocked && st.dockedPortName === null) {
      if (st.difficulty === 'hardcore') {
        return { ok: false, reason: 'Hardcore refits require docking at an Allied Port' };
      }
      const f = st.flagship;
      if (f !== null && st.ships.some((s) => s.faction === 'enemy' && Math.hypot(s.x_M - f.x_M, s.y_M - f.y_M) <= 140)) {
        return { ok: false, reason: 'Enemy within 140 m — disengage or dock at Allied Port to refit' };
      }
    }
    return { ok: true, reason: null };
  }

  enqueueCommand(cmd: SimCommand): void {
    switch (cmd.type) {
      case 'set_helm': this.client.setHelm(cmd.throttle, cmd.turn); break;
      case 'set_aim': this.client.setAim(cmd.worldX_M, cmd.worldY_M); break;
      case 'set_firing':
        if (cmd.groupsMask !== undefined) this.client.setFiring(cmd.groupsMask);
        else if (cmd.firing !== undefined) this.client.setFiring(cmd.firing ? 1 : 0);
        break;
      case 'replace_flagship': this.client.sendCommand({ type: 'replace_flagship', blueprint: cmd.blueprint }); break;
      case 'update_flagship_bindings': this.client.sendCommand({ type: 'update_flagship_bindings', blueprint: cmd.blueprint }); break;
      case 'respawn_flagship': this.client.sendCommand({ type: 'respawn_flagship', blueprint: cmd.blueprint }); break;
      case 'instant_dock_repair': this.client.sendCommand({ type: 'instant_dock_repair' }); break;
      case 'unlock_block': this.client.sendCommand({ type: 'unlock_block', blockId: cmd.blockId }); break;
      case 'buy_admiralty_upgrade': this.client.sendCommand({ type: 'buy_admiralty_upgrade', upgradeId: cmd.upgradeId }); break;
      case 'commission_escort': this.client.sendCommand({ type: 'commission_escort', blueprint: cmd.blueprint }); break;
      case 'fast_transit_port': this.client.sendCommand({ type: 'fast_transit_port', portId: cmd.portId }); break;
      case 'bank_salvage_now': this.client.sendCommand({ type: 'bank_salvage_now' }); break;
      case 'set_trade_tax_share': this.client.sendCommand({ type: 'set_trade_tax_share', share: cmd.share }); break;
      case 'set_port_upgrade_policy':
        this.client.sendCommand({ type: 'set_port_upgrade_policy', distributionMode: cmd.distributionMode, priorityOrder: cmd.priorityOrder ? [...cmd.priorityOrder] : undefined });
        break;
      case 'take_command_allied': this.client.sendCommand({ type: 'take_command_allied' }); break;
      case 'set_flagship_ai': this.client.sendCommand({ type: 'set_flagship_ai', enabled: cmd.enabled }); break;
      case 'deploy_countermeasures': this.client.sendCommand({ type: 'deploy_countermeasures' }); break;
      case 'set_target_lock': this.client.sendCommand({ type: 'set_target_lock', targetShipId: cmd.targetShipId }); break;
      default: break;
    }
  }

  drainCommands(): void {}
  advanceTick(): void {}
  setPaused(): void {}
  exportCampaignSave(): null { return null; }

  stepClient(nowMs: number): ReadonlyWorldState { return this.client.stepFrame(nowMs); }
  setDrydock(inDrydock: boolean): void { this.client.setDrydock(inDrydock); }
  sendPing(kind: CoopPingKind, x_M: number, y_M: number): void { this.client.sendPing(kind, x_M, y_M); }
  sendContextPing(worldX_M: number, worldY_M: number): void {
    const st = this.getState();
    const nearEnemyShip = st.ships.some((s) => s.faction === 'enemy' && Math.hypot(s.x_M - worldX_M, s.y_M - worldY_M) <= 65);
    let kind: CoopPingKind = nearEnemyShip ? 'attack' : 'rally';
    if (!nearEnemyShip) {
      for (const p of st.ports) {
        if (Math.hypot(p.x_M - worldX_M, p.y_M - worldY_M) <= p.radius_M + 40) {
          kind = p.faction === 'player' ? 'defend' : 'attack';
          break;
        }
      }
    }
    this.client.sendPing(kind, worldX_M, worldY_M);
  }
  sendSquadRally(targetPlayerId: string): void { this.client.sendCommand({ type: 'squad_rally', targetPlayerId }); }
  sendRespawnAtPort(portId?: string): void { this.client.sendCommand({ type: 'respawn_flagship', portId }); }
  requestBackup(passcode?: string): void { this.client.requestBackup(passcode); }
  sendAdminRestore(passcode: string, save: CoopRealmSave): void { this.client.sendAdminRestore(passcode, save); }
  sendAdminReset(passcode: string, seed?: number): void { this.client.sendAdminReset(passcode, seed); }
  clearError(): void { this.client.clearError(); }
  hasReceivedSnapshot(): boolean { return this.client.worldState.hasReceivedSnapshot(); }
  getRttMs(): number | null { return this.client.getRttMs(); }
  getOverlayData(): CoopOverlayData { return this.client.getOverlayData(); }
  getConnectionStatus(): CoopConnectionStatus { return this.client.getStatus(); }
  getLastError(): string | null { return this.client.getLastError(); }
  subscribeStatus(fn: () => void): () => void { return this.client.subscribeStatus(fn); }
  dispose(): void { this.client.dispose(); }
}
