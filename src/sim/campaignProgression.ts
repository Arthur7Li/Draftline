import { ALL_BLOCKS, getBlockDef, hasBlockDef } from '../data/blocks';
import { validateBlueprintGeometry } from './footprint';
import type { ShipBlueprint } from '../schemas/blueprint';
import { DEFAULT_PORT_PRIORITY_ORDER, type AdmiraltyUpgradeId, type DifficultyMode } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import { computeBlueprintPoints, findLockedBlockIds } from './blueprintStats';
import type {
  ReadonlyAdmiraltyUpgradeView, ReadonlyBankingBeamView, ReadonlyCampaignProgressionView,
  ReadonlyCampaignToast, ReadonlyCampaignVictoryView, ReadonlyPortNetworkView, TheaterAlertLevel,
} from './worldTypes';

const DEFAULT_PORT_NETWORK: ReadonlyPortNetworkView = {
  playerTaxShare: 0.5, distributionMode: 'priority', priorityOrder: DEFAULT_PORT_PRIORITY_ORDER,
  alliedTreasuryC: 0, playerTradeRateCPerMin: 0, treasuryRateCPerMin: 0,
};
const DEFAULT_VICTORY_VIEW: ReadonlyCampaignVictoryView = {
  phase: 'expanding', dismissed: false, portControlRatio: 0, triggerThreshold: 0.6,
  portsNeededForFinale: 1, armadas: [], enemyShipsSunk: 0, elitesSunk: 0,
};

const P_CAP_RANKS: readonly number[] = [260, 420, 650, 950, 1350, 1900, 2700, 3800, 5000];
const P_CAP_TITLES: readonly string[] = [
  'Patrol Craft', 'Gunboat Cmdr', 'Corvette Capt', 'Frigate Cmdr',
  'Destroyer Capt', 'Cruiser Cmdr', 'Battlecruiser', 'Battleship', 'Super-Dreadnought',
];
const P_CAP_COSTS: readonly number[] = [140, 260, 440, 700, 1100, 1650, 2400, 3400];
const REPAIR_COSTS: readonly number[] = [150, 300, 520, 850];
const SALVAGE_COSTS: readonly number[] = [120, 250, 450, 750];
const ESCORT_COSTS: readonly number[] = [220, 450, 800, 1300];
const BANK_RATE_R_PER_S = 190;
const TOAST_TTL_S = 5.5;

export interface RefitValidation {
  readonly ok: boolean;
  readonly reason: string | null;
}

/**
 * Pure headless Campaign progression & economy store:
 * Requisition (C), Salvage Hold (R), Flagship P-Cap, 2-path Block Unlocks & Reverse-Engineering,
 * Admiralty upgrades, Casual/Hardcore refit & death rules, and UI notifications.
 */
export class CampaignProgression {
  private bankedC = 0;
  private unbankedR = 0;
  private bankTransferRemainder = 0;
  private bankCreditRemainder = 0;
  private pendingBankToastC = 0;
  private nextToastId = 1;
  private portsControlled = 1;
  private totalPorts = 1;
  private readonly levels: Record<AdmiraltyUpgradeId, number> = {
    pCap: 1, repair: 1, salvage: 1, escorts: 1,
  };
  private readonly unlockedBlockIds = new Set<string>();
  private readonly reverseEngProgress = new Map<string, number>();
  private readonly capturedOncePortIds = new Set<string>();
  private readonly toasts: ReadonlyCampaignToast[] = [];
  wreckBuoy: { readonly x_M: number; readonly y_M: number; readonly valueR: number } | null = null;
  bankingBeam: ReadonlyBankingBeamView | null = null;

  readonly playerFaction: ArsenalFactionId;

  constructor(playerFaction: ArsenalFactionId = 'nato') {
    this.playerFaction = playerFaction;
    for (let i = 0; i < ALL_BLOCKS.length; i += 1) {
      const def = ALL_BLOCKS[i];
      if (def !== undefined && def.unlockCost === 0 && def.faction === playerFaction) this.unlockedBlockIds.add(def.id);
    }
  }

  getBankedC(): number { return this.bankedC; } getUnbankedR(): number { return this.unbankedR; }
  getPCap(): number { return P_CAP_RANKS[this.levels.pCap - 1] ?? 5000; } getRankTitle(): string { return P_CAP_TITLES[this.levels.pCap - 1] ?? 'Super-Dreadnought'; }
  getMagnetRadiusM(): number { return 28 + (this.levels.salvage - 1) * 7.5; } getSalvageYieldMult(): number { return 1 + (this.levels.salvage - 1) * 0.12; }
  getRepairRateMult(): number { return 1 + (this.levels.repair - 1) * 0.16; }
  getCargoCapR(): number { return 240 + (this.levels.salvage - 1) * 140 + (this.levels.pCap - 1) * 90; }
  getMaxEscorts(): number { return this.levels.escorts; } getPortLogisticsBonus(): number { return Math.min(1.0, Math.max(0, this.portsControlled - 1) * 0.1); }
  getUnlockedIds(): ReadonlySet<string> { return this.unlockedBlockIds; }
  getPortsControlled(): number { return this.portsControlled; } getTotalPorts(): number { return this.totalPorts; }

  exportState() {
    return {
      bankedC: this.bankedC, unbankedR: this.unbankedR, levels: { ...this.levels },
      unlockedBlockIds: Array.from(this.unlockedBlockIds),
      reverseEng: Array.from(this.reverseEngProgress.entries()),
      capturedOncePortIds: Array.from(this.capturedOncePortIds),
      wreckBuoy: this.wreckBuoy,
    };
  }

  importState(s: Omit<ReturnType<CampaignProgression['exportState']>, 'capturedOncePortIds'> & { readonly capturedOncePortIds?: readonly string[] }): void {
    this.bankedC = s.bankedC; this.unbankedR = s.unbankedR;
    this.bankTransferRemainder = 0; this.bankCreditRemainder = 0;
    this.levels.pCap = s.levels.pCap; this.levels.repair = s.levels.repair;
    this.levels.salvage = s.levels.salvage; this.levels.escorts = s.levels.escorts;
    this.unlockedBlockIds.clear();
    for (const id of s.unlockedBlockIds) this.unlockedBlockIds.add(id);
    for (const def of ALL_BLOCKS) if (def.unlockCost === 0 && def.faction === this.playerFaction) this.unlockedBlockIds.add(def.id);
    this.reverseEngProgress.clear();
    for (const [id, pct] of s.reverseEng) this.reverseEngProgress.set(id, pct);
    this.capturedOncePortIds.clear();
    for (const id of s.capturedOncePortIds ?? []) this.capturedOncePortIds.add(id);
    this.wreckBuoy = s.wreckBuoy !== null ? { ...s.wreckBuoy } : null;
  }
  isBlockUnlocked(bId: string): boolean { return this.unlockedBlockIds.has(bId); } getIntelPct(bId: string): number { return this.reverseEngProgress.get(bId) ?? 0; }
  setPortCounts(controlled: number, total: number): void { this.portsControlled = controlled; this.totalPorts = total; }
  pushToast(text: string, tone: ReadonlyCampaignToast['tone'], simTimeS: number): void { this.toasts.push({ id: this.nextToastId++, text, tone, simTimeS }); if (this.toasts.length > 4) this.toasts.shift(); }
  stepToasts(simTimeS: number): void {
    for (let i = this.toasts.length - 1; i >= 0; i -= 1) if (simTimeS - (this.toasts[i]?.simTimeS ?? simTimeS) > TOAST_TTL_S) this.toasts.splice(i, 1);
  }

  addSalvageR(rawR: number, applyYield = true): number {
    if (rawR <= 0) return 0;
    const cap = this.getCargoCapR();
    const room = Math.max(0, cap - this.unbankedR);
    if (room <= 0) return 0;
    const gained = Math.min(room, Math.round(rawR * (applyYield ? this.getSalvageYieldMult() : 1)));
    this.unbankedR += gained;
    return gained;
  }

  bankSalvageStep(dt: number, simTimeS: number, instant = false, extraPortBonus = 0): number {
    if (this.unbankedR <= 0) {
      this.bankTransferRemainder = 0; this.bankCreditRemainder = 0;
      if (this.pendingBankToastC > 0) {
        const bonusPct = Math.round(this.getPortLogisticsBonus() * 100);
        this.pushToast(`BANKED +${this.pendingBankToastC} C${bonusPct > 0 ? ` (+${bonusPct}% Port)` : ''}`, 'good', simTimeS);
        this.pendingBankToastC = 0;
      }
      return 0;
    }
    const rawTake = instant ? this.unbankedR : Math.min(this.unbankedR, BANK_RATE_R_PER_S * dt + this.bankTransferRemainder);
    const takeR = instant ? this.unbankedR : Math.min(this.unbankedR, Math.floor(rawTake));
    this.bankTransferRemainder = instant ? 0 : Math.max(0, rawTake - takeR);
    if (takeR <= 0) return 0;
    this.unbankedR = Math.max(0, this.unbankedR - takeR);
    const exactC = takeR * (1 + this.getPortLogisticsBonus() + extraPortBonus) + this.bankCreditRemainder;
    const earnedC = this.unbankedR === 0 ? Math.max(1, Math.round(exactC)) : Math.floor(exactC);
    this.bankCreditRemainder = this.unbankedR === 0 ? 0 : Math.max(0, exactC - earnedC);
    this.bankedC += earnedC;
    this.pendingBankToastC += earnedC;
    if (this.unbankedR === 0 && this.pendingBankToastC > 0) {
      const bonusPct = Math.round(this.getPortLogisticsBonus() * 100);
      this.pushToast(`BANKED +${this.pendingBankToastC} C${bonusPct > 0 ? ` (+${bonusPct}% Port)` : ''}`, 'good', simTimeS);
      this.pendingBankToastC = 0;
    }
    return earnedC;
  }

  claimPortCaptureBounty(portId: string, amountC: number, label: string, simTimeS: number): boolean {
    if (this.capturedOncePortIds.has(portId)) { this.pushToast(`${label} (RECLAIMED)`, 'info', simTimeS); return false; }
    this.capturedOncePortIds.add(portId);
    this.awardCredits(amountC, label, simTimeS);
    return true;
  }

  ensureBlueprintUnlocked(bp: ShipBlueprint): void {
    for (const b of bp.blocks) this.unlockedBlockIds.add(b.blockId);
  }

  creditTradeRevenue(amountC: number): void {
    if (amountC > 0) this.bankedC += Math.round(amountC);
  }

  awardCredits(amountC: number, label: string | null, simTimeS: number): void {
    if (amountC <= 0) return;
    this.bankedC += Math.round(amountC);
    if (label !== null) this.pushToast(`${label} (+${Math.round(amountC)} C)`, 'gold', simTimeS);
  }

  spendCredits(costC: number): boolean {
    if (costC < 0 || this.bankedC < costC) return false;
    this.bankedC -= costC;
    return true;
  }

  recordEnemyBlockDestroyed(blockId: string, isElite: boolean, simTimeS: number): boolean {
    if (this.unlockedBlockIds.has(blockId)) return false;
    const def = getBlockDef(blockId);
    if (def.unlockCost === 0) {
      this.unlockedBlockIds.add(blockId);
      this.reverseEngProgress.set(blockId, 100);
      this.pushToast(`INTEL CAPTURED: ${def.name}`, 'gold', simTimeS);
      return true;
    }
    const prev = this.reverseEngProgress.get(blockId) ?? 0;
    const next = Math.min(100, prev + (isElite ? 100 : 25));
    this.reverseEngProgress.set(blockId, next);
    if (next >= 100) {
      this.unlockedBlockIds.add(blockId);
      this.pushToast(`INTEL UNLOCKED: ${def.name}!`, 'gold', simTimeS);
      return true;
    }
    if (prev === 0 || Math.floor(next / 50) > Math.floor(prev / 50)) {
      this.pushToast(`INTEL ${next}%: ${def.name}`, 'info', simTimeS);
    }
    return false;
  }

  getEffectiveUnlockCost(blockId: string): number {
    if (this.unlockedBlockIds.has(blockId)) return 0;
    if (!hasBlockDef(blockId)) return Infinity;
    const def = getBlockDef(blockId);
    const intel = this.reverseEngProgress.get(blockId) ?? 0;
    return Math.max(0, Math.ceil(def.unlockCost * (1 - intel / 100)));
  }

  canPurchaseBlockUnlock(blockId: string): boolean {
    if (this.unlockedBlockIds.has(blockId) || !hasBlockDef(blockId)) return false;
    const def = getBlockDef(blockId);
    return def.faction === this.playerFaction || (this.reverseEngProgress.get(blockId) ?? 0) >= 25;
  }

  grantBlockIntel(blockId: string, targetPct: number, unlockNow = false): boolean {
    const prev = this.reverseEngProgress.get(blockId) ?? 0;
    const next = Math.min(100, Math.max(prev, Math.round(targetPct)));
    this.reverseEngProgress.set(blockId, next);
    const had = this.unlockedBlockIds.has(blockId);
    if (unlockNow || next >= 100) this.unlockedBlockIds.add(blockId);
    return (!had && this.unlockedBlockIds.has(blockId)) || next > prev;
  }

  unlockBlock(blockId: string, simTimeS: number, actorLabel?: string): boolean {
    if (!this.canPurchaseBlockUnlock(blockId)) return false;
    const def = getBlockDef(blockId); const cost = this.getEffectiveUnlockCost(blockId);
    if (!this.spendCredits(cost)) return false;
    this.unlockedBlockIds.add(blockId); this.reverseEngProgress.set(blockId, 100);
    this.pushToast(actorLabel !== undefined ? `${actorLabel} unlocked ${def.name}` : `R&D UNLOCKED: ${def.name}`, 'good', simTimeS); return true;
  }

  getNextUpgradeCost(id: AdmiraltyUpgradeId): number | null {
    const lv = this.levels[id];
    const table = id === 'pCap' ? P_CAP_COSTS : id === 'repair' ? REPAIR_COSTS : id === 'salvage' ? SALVAGE_COSTS : ESCORT_COSTS;
    return table[lv - 1] ?? null;
  }

  buyUpgrade(id: AdmiraltyUpgradeId, simTimeS: number, actorLabel?: string): boolean {
    const cost = this.getNextUpgradeCost(id);
    if (cost === null || !this.spendCredits(cost)) return false;
    this.levels[id] += 1;
    const label = id === 'pCap' ? `Tonnage Rank: ${this.getRankTitle()} (${this.getPCap()} P)`
      : id === 'repair' ? `Slipway Lv ${this.levels.repair}`
      : id === 'salvage' ? `Salvage Array Lv ${this.levels.salvage}`
      : `Escort Cap: ${this.levels.escorts} Ships`;
    this.pushToast(actorLabel !== undefined ? `${actorLabel} upgraded ${label}` : `UPGRADED: ${label}`, 'gold', simTimeS);
    return true;
  }

  onFlagshipLost(_difficulty: DifficultyMode, x_M: number, y_M: number, simTimeS: number): number {
    this.bankingBeam = null;
    const dropped = this.unbankedR;
    this.unbankedR = 0;
    if (dropped > 0) {
      this.wreckBuoy = { x_M: Math.round(x_M), y_M: Math.round(y_M), valueR: dropped };
      this.pushToast(`SHIP LOST: ${dropped} R dropped at Wreck Buoy!`, 'warn', simTimeS);
    }
    return dropped;
  }

  validateRefit(bp: ShipBlueprint, difficulty: DifficultyMode, docked: boolean, enemyWithin140M: boolean): RefitValidation {
    const geomErr = validateBlueprintGeometry(bp.blocks, (id) => (hasBlockDef(id) ? getBlockDef(id) : undefined));
    if (geomErr !== null) return { ok: false, reason: geomErr };
    const locked = findLockedBlockIds(bp, this.unlockedBlockIds);
    if (locked.length > 0 && locked[0] !== undefined) return { ok: false, reason: `Locked: ${getBlockDef(locked[0]).name}` };
    const pts = computeBlueprintPoints(bp);
    const cap = this.getPCap();
    if (pts > cap) return { ok: false, reason: `Over Budget: ${pts} / ${cap} P` };
    if (difficulty === 'hardcore' && !docked) return { ok: false, reason: 'Hardcore: Dock at Allied Port to refit' };
    if (difficulty === 'casual' && !docked && enemyWithin140M) return { ok: false, reason: 'Enemies within 140m — clear or dock' };
    return { ok: true, reason: null };
  }

  getView(
    activeEscorts: number,
    theaterAlert: TheaterAlertLevel = 0,
    portNetwork: ReadonlyPortNetworkView = DEFAULT_PORT_NETWORK,
    victory: ReadonlyCampaignVictoryView = DEFAULT_VICTORY_VIEW,
  ): ReadonlyCampaignProgressionView {
    const upgrades: ReadonlyAdmiraltyUpgradeView[] = [
      { id: 'pCap', label: 'Flagship P-Cap', level: this.levels.pCap, maxLevel: P_CAP_RANKS.length, summary: `${this.getRankTitle()} (${this.getPCap()} P)`, nextCostC: this.getNextUpgradeCost('pCap') },
      { id: 'repair', label: 'Slipway Repair', level: this.levels.repair, maxLevel: REPAIR_COSTS.length + 1, summary: `${Math.round(this.getRepairRateMult() * 100)}% Regrow Speed`, nextCostC: this.getNextUpgradeCost('repair') },
      { id: 'salvage', label: 'Salvage Array', level: this.levels.salvage, maxLevel: SALVAGE_COSTS.length + 1, summary: `${this.getMagnetRadiusM().toFixed(0)}m Tractor • +${Math.round((this.getSalvageYieldMult() - 1) * 100)}% Yield`, nextCostC: this.getNextUpgradeCost('salvage') },
      { id: 'escorts', label: 'Escort Fleet', level: this.levels.escorts, maxLevel: ESCORT_COSTS.length + 1, summary: `${activeEscorts}/${this.getMaxEscorts()} Active Wingmen`, nextCostC: this.getNextUpgradeCost('escorts') },
    ];
    return {
      playerFaction: this.playerFaction, bankedC: this.bankedC, unbankedR: this.unbankedR, cargoCapR: this.getCargoCapR(),
      pCap: this.getPCap(), rankTitle: this.getRankTitle(), magnetRadius_M: this.getMagnetRadiusM(), salvageYieldMult: this.getSalvageYieldMult(),
      repairRateMult: this.getRepairRateMult(), portLogisticsBonus: this.getPortLogisticsBonus(), maxEscorts: this.getMaxEscorts(),
      activeEscorts, portsControlled: this.portsControlled, totalPorts: this.totalPorts, theaterAlert, portNetwork, victory,
      unlockedBlockIds: new Set(this.unlockedBlockIds), reverseEngProgress: new Map(this.reverseEngProgress),
      upgrades, wreckBuoy: this.wreckBuoy, bankingBeam: this.bankingBeam, toasts: this.toasts.slice(),
    };
  }
}
