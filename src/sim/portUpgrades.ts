import {
  getFactionPortDoctrine,
  getPortTypeSpec,
  getPortUpgradeCostC,
  PORT_CONVOY_BONUS_PER_STACK,
  PORT_CONVOY_MAX_STACKS,
  PORT_CONVOY_STACK_DURATION_S,
} from '../data/portSpecs';
import type { PortDistributionMode, PortType } from '../schemas/campaign';
import type { MutablePortRecord } from './arena';
import type { FleetRecord } from './campaignBubble';
import type { CampaignProgression } from './campaignProgression';
import { createPortTurrets } from './portDefenses';

const ENEMY_UPGRADE_ORDER: readonly PortType[] = ['defense', 'shipyard', 'trade', 'home'];
const REVENUE_WINDOW_S = 60;

export interface RevenueEvent {
  readonly t: number;
  readonly c: number;
}

export interface TreasuryState {
  alliedTreasuryC: number;
  enemyTreasuryC: number;
}

export function sumRevenueWindow(log: RevenueEvent[], simTimeS: number): number {
  let total = 0;
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const e = log[i];
    if (e === undefined || simTimeS - e.t > REVENUE_WINDOW_S) { log.splice(0, i + 1); break; }
    total += e.c;
  }
  return Math.round(total);
}

export function settleTradeRevenue(
  port: MutablePortRecord,
  cargoR: number,
  playerTaxShare: number,
  treasury: TreasuryState,
  playerLog: RevenueEvent[],
  treasuryLog: RevenueEvent[],
  progression: CampaignProgression,
  simTimeS: number,
): void {
  if (cargoR <= 0 || port.faction === 'neutral') return;
  const spec = getPortTypeSpec(port.portType);
  const doc = getFactionPortDoctrine(port.arsenalFaction);
  const mult = (1 + spec.localTradeBonusByTier[port.tier] + port.convoyBonusStacks * PORT_CONVOY_BONUS_PER_STACK
    + (port.faction === 'player' ? progression.getPortLogisticsBonus() : 0)) * doc.tradeIncomeMult;
  const grossC = Math.max(1, Math.round(cargoR * mult));
  if (port.faction === 'player') {
    const playerC = Math.round(grossC * playerTaxShare);
    const treasuryC = grossC - playerC;
    progression.creditTradeRevenue(playerC);
    treasury.alliedTreasuryC += treasuryC;
    if (playerC > 0) playerLog.push({ t: simTimeS, c: playerC });
    if (treasuryC > 0) treasuryLog.push({ t: simTimeS, c: treasuryC });
  } else {
    treasury.enemyTreasuryC += grossC;
  }
}

export function applyConvoyArrivalEffects(
  f: FleetRecord,
  dest: MutablePortRecord,
  playerTaxShare: number,
  treasury: TreasuryState,
  playerLog: RevenueEvent[],
  treasuryLog: RevenueEvent[],
  progression: CampaignProgression,
  simTimeS: number,
  removeShip: (id: number) => boolean,
): void {
  if (dest.portType === 'trade') {
    dest.convoyBonusStacks = Math.min(PORT_CONVOY_MAX_STACKS, dest.convoyBonusStacks + 1);
    dest.convoyBonusTimerS = PORT_CONVOY_STACK_DURATION_S;
  } else if (dest.portType === 'shipyard') {
    dest.buildProgress = Math.min(0.99, dest.buildProgress + 0.25);
  } else {
    for (const t of dest.turrets) { t.alive = true; t.hp = t.maxHp; t.regenDelayS = 0; }
  }
  settleTradeRevenue(dest, 18 * dest.tier, playerTaxShare, treasury, playerLog, treasuryLog, progression, simTimeS);
  if (dest.faction === 'player') progression.pushToast(`CONVOY ARRIVED: ${dest.name} Supply Boost`, 'info', simTimeS);
  for (const id of f.activeShipIds) removeShip(id);
  f.activeShipIds = [];
  f.state = 'cleared';
}

export function distributeTreasuryUpgrades(
  faction: 'player' | 'enemy',
  ports: MutablePortRecord[],
  treasury: TreasuryState,
  distributionMode: PortDistributionMode,
  priorityOrder: readonly PortType[],
  progression: CampaignProgression,
  simTimeS: number,
  bumpPortRevision: () => void,
): void {
  const budget = faction === 'player' ? treasury.alliedTreasuryC : treasury.enemyTreasuryC;
  if (budget < 1) return;
  const upgradeable = ports.filter((p) => p.faction === faction && p.tier < 3 && p.upgradeCostC !== null);
  if (upgradeable.length === 0) return;

  let targets = upgradeable;
  if (faction === 'enemy' || distributionMode === 'priority') {
    const order = faction === 'player' ? priorityOrder : ENEMY_UPGRADE_ORDER;
    for (const pType of order) {
      const matching = upgradeable.filter((p) => p.portType === pType);
      if (matching.length > 0) {
        const minTier = Math.min(...matching.map((m) => m.tier));
        targets = matching.filter((m) => m.tier === minTier);
        break;
      }
    }
  }

  const share = Math.floor(budget / targets.length);
  if (share <= 0) return;
  let spent = 0;
  let leveled = false;
  for (const p of targets) {
    if (p.upgradeCostC === null) continue;
    const needed = Math.max(0, p.upgradeCostC - p.upgradeInvestedC);
    const put = Math.min(share, needed);
    p.upgradeInvestedC += put;
    spent += put;
    if (p.upgradeInvestedC >= p.upgradeCostC && p.tier < 3) {
      p.tier = (p.tier + 1) as 1 | 2 | 3;
      p.radius_M += 4;
      p.upgradeInvestedC = 0;
      p.upgradeCostC = getPortUpgradeCostC(p.tier);
      p.turrets = createPortTurrets(p.portType, p.tier, p.arsenalFaction);
      leveled = true;
      if (faction === 'player') progression.pushToast(`PORT UPGRADED: ${p.name} -> Tier ${p.tier}!`, 'gold', simTimeS);
    }
  }
  if (faction === 'player') treasury.alliedTreasuryC = Math.max(0, treasury.alliedTreasuryC - spent);
  else treasury.enemyTreasuryC = Math.max(0, treasury.enemyTreasuryC - spent);
  if (leveled) bumpPortRevision();
}
