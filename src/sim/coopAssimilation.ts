import { ALL_BLOCKS, getFactionPack } from '../data/blocks';
import type { PortType } from '../schemas/campaign';
import type { ArsenalFactionId } from '../schemas/faction';
import type { CampaignProgression } from './campaignProgression';

export interface AssimilationResult {
  readonly unlockedCore: boolean;
  readonly updatedBlocks: number;
}

/**
 * Dual-Path Master Faction Assimilation on Rival Port/Shipyard Capture:
 * - Any Rival Port grants +35% Intel across that superpower's blocks up to port.tier.
 * - Rival Shipyards immediately unlock that superpower's *:command Core AND lift the 25% R&D gate
 *   for all blocks of that superpower up to port.tier.
 */
export function applyRivalPortCaptureAssimilation(
  progression: CampaignProgression,
  rivalFaction: ArsenalFactionId,
  portType: PortType,
  tier: 1 | 2 | 3,
  simTimeS: number,
): AssimilationResult {
  if (rivalFaction === 'coalition') return { unlockedCore: false, updatedBlocks: 0 };

  let unlockedCore = false;
  let updatedBlocks = 0;
  const isShipyard = portType === 'shipyard';

  for (let i = 0; i < ALL_BLOCKS.length; i += 1) {
    const def = ALL_BLOCKS[i];
    if (def === undefined || def.faction !== rivalFaction) continue;

    if (isShipyard && def.category === 'core') {
      if (progression.grantBlockIntel(def.id, 100, true)) {
        unlockedCore = true;
        updatedBlocks += 1;
      }
      continue;
    }
    if (def.category === 'core' || def.techTier > tier) continue;

    const prev = progression.getIntelPct(def.id);
    const nextPct = isShipyard ? Math.max(25, prev + 40) : prev + 35;
    if (progression.grantBlockIntel(def.id, nextPct, def.unlockCost === 0)) {
      updatedBlocks += 1;
    }
  }

  if (updatedBlocks > 0) {
    const code = getFactionPack(rivalFaction).meta.code;
    const msg = isShipyard
      ? `ASSIMILATED ${code} SHIPYARD: Command Core + T${tier} R&D Unlocked!`
      : `CAPTURED ${code} TECH: +35% T${tier} Blueprint Intel`;
    progression.pushToast(msg, 'gold', simTimeS);
  }
  return { unlockedCore, updatedBlocks };
}
