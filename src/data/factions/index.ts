import type { BlockDef, PaletteGroup } from '../../schemas/block';
import type { ShipBlueprint } from '../../schemas/blueprint';
import type { ArsenalFactionId, FactionMeta } from '../../schemas/faction';
import { COALITION_PACK } from './coalitionPack';
import { EAST_ASIA_PACK } from './eastAsiaPack';
import { NATO_PACK } from './natoPack';
import { SOVIET_PACK } from './sovietPack';
import type { FactionPack } from './types';

export type { FactionPack, FactionPortDoctrine, HomeCitadelStyle, HomePortLayoutSpec, HomeTurretMountSpec } from './types';

export const PALETTE_GROUPS: readonly { readonly id: PaletteGroup; readonly label: string }[] = [
  { id: 'structure', label: 'Hull & Armor' },
  { id: 'propulsion', label: 'Propulsion' },
  { id: 'guns', label: 'Guns & CIWS' },
  { id: 'missiles', label: 'Missiles & Torps' },
  { id: 'utility', label: 'Utility & EW' },
];

/** Immutable baseline packs restored whenever runtime mods are cleared. */
export const BASE_FACTION_PACKS: readonly FactionPack[] = [
  NATO_PACK,
  SOVIET_PACK,
  EAST_ASIA_PACK,
];

/** Co-op-only starter faction packs kept separate from Singleplayer FACTION_PACKS / FACTION_METAS. */
export const COOP_FACTION_PACKS: readonly FactionPack[] = [
  COALITION_PACK,
];

const ALL_INIT_BLOCKS: BlockDef[] = [
  ...BASE_FACTION_PACKS.flatMap((p) => p.blocks),
  ...COOP_FACTION_PACKS.flatMap((p) => p.blocks),
];

const mutableFactionPacks: FactionPack[] = [...BASE_FACTION_PACKS];
const mutableFactionMetas: FactionMeta[] = BASE_FACTION_PACKS.map((p) => p.meta);
const mutableAllBlocks: BlockDef[] = [...ALL_INIT_BLOCKS];
const mutableCoreBlocks: Record<string, BlockDef> = Object.fromEntries(ALL_INIT_BLOCKS.map((d) => [d.id, d]));
const mutablePackMap = new Map<ArsenalFactionId, FactionPack>([
  ...BASE_FACTION_PACKS.map((p) => [p.meta.id, p] as const),
  ...COOP_FACTION_PACKS.map((p) => [p.meta.id, p] as const),
]);
const mutableHarvesterIds = new Set<string>([
  ...BASE_FACTION_PACKS.map((p) => p.harvesterBlueprintId),
  ...COOP_FACTION_PACKS.map((p) => p.harvesterBlueprintId),
]);
let registryRevision = 1;

export const FACTION_PACKS: readonly FactionPack[] = mutableFactionPacks;
export const FACTION_METAS: readonly FactionMeta[] = mutableFactionMetas;
export const ALL_BLOCKS: readonly BlockDef[] = mutableAllBlocks;
export const CORE_BLOCKS: Readonly<Record<string, BlockDef>> = mutableCoreBlocks;

export function getRegistryRevision(): number {
  return registryRevision;
}

/** Atomically replaces active faction packs & blocks in-place for M4e runtime mod overlays. */
export function applyRuntimeFactionOverlay(
  packs: readonly FactionPack[],
  blocks: readonly BlockDef[],
): number {
  mutableFactionPacks.splice(0, mutableFactionPacks.length, ...packs);
  mutableFactionMetas.splice(0, mutableFactionMetas.length, ...packs.map((p) => p.meta));

  const seenBlockIds = new Set<string>();
  const combinedBlocks: BlockDef[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const def = blocks[i];
    if (def !== undefined && !seenBlockIds.has(def.id)) {
      seenBlockIds.add(def.id);
      combinedBlocks.push(def);
    }
  }
  for (let i = 0; i < COOP_FACTION_PACKS.length; i += 1) {
    const cp = COOP_FACTION_PACKS[i];
    if (cp === undefined) continue;
    for (let j = 0; j < cp.blocks.length; j += 1) {
      const def = cp.blocks[j];
      if (def !== undefined && !seenBlockIds.has(def.id)) {
        seenBlockIds.add(def.id);
        combinedBlocks.push(def);
      }
    }
  }
  mutableAllBlocks.splice(0, mutableAllBlocks.length, ...combinedBlocks);

  for (const key of Object.keys(mutableCoreBlocks)) delete mutableCoreBlocks[key];
  for (let i = 0; i < combinedBlocks.length; i += 1) {
    const def = combinedBlocks[i];
    if (def !== undefined) mutableCoreBlocks[def.id] = def;
  }

  mutablePackMap.clear();
  mutableHarvesterIds.clear();
  for (let i = 0; i < COOP_FACTION_PACKS.length; i += 1) {
    const cp = COOP_FACTION_PACKS[i];
    if (cp !== undefined) {
      mutablePackMap.set(cp.meta.id, {
        ...cp,
        blocks: combinedBlocks.filter((d) => d.faction === cp.meta.id),
      });
      mutableHarvesterIds.add(cp.harvesterBlueprintId);
    }
  }
  for (let i = 0; i < packs.length; i += 1) {
    const p = packs[i];
    if (p !== undefined) {
      mutablePackMap.set(p.meta.id, p);
      mutableHarvesterIds.add(p.harvesterBlueprintId);
    }
  }
  registryRevision += 1;
  return registryRevision;
}

export function resetBaseFactionRegistry(): number {
  return applyRuntimeFactionOverlay(BASE_FACTION_PACKS, BASE_FACTION_PACKS.flatMap((p) => p.blocks));
}

export function getFactionPack(factionId: ArsenalFactionId): FactionPack {
  return mutablePackMap.get(factionId) ?? mutablePackMap.get('nato') ?? NATO_PACK;
}

export function hasBlockDef(blockId: string): boolean {
  return mutableCoreBlocks[blockId] !== undefined;
}

export function getAvailableFactions(): readonly FactionPack[] {
  return mutableFactionPacks.filter((p) => p.meta.available);
}

export function getCoopArsenalFactions(): readonly FactionPack[] {
  return [...COOP_FACTION_PACKS, ...getAvailableFactions()];
}

export function getCoopRivalFactions(): readonly FactionPack[] {
  return getAvailableFactions();
}

export function isHarvesterBlueprintId(blueprintId: string): boolean {
  return mutableHarvesterIds.has(blueprintId);
}

export function getBlockDef(blockId: string): BlockDef {
  const def = mutableCoreBlocks[blockId];
  if (def === undefined) {
    throw new Error(`Unknown block definition "${blockId}"`);
  }
  return def;
}

export function getFactionPaletteBlocks(
  faction: ArsenalFactionId,
  group?: PaletteGroup,
): readonly BlockDef[] {
  return mutableAllBlocks.filter(
    (def) =>
      def.faction === faction &&
      def.paletteGroup !== undefined &&
      (group === undefined || def.paletteGroup === group),
  );
}

export function getFactionBlueprints(
  faction: ArsenalFactionId,
  allBlueprints: readonly ShipBlueprint[],
): readonly ShipBlueprint[] {
  const out: ShipBlueprint[] = [];
  for (let i = 0; i < allBlueprints.length; i += 1) {
    const bp = allBlueprints[i];
    if (bp === undefined || bp.id === 'core:target_barge' || bp.id === 'core:bare_core') continue;
    const core = bp.blocks.find((blk) => blk.gx === 0 && blk.gy === 0);
    if (core === undefined) continue;
    const coreDef = mutableCoreBlocks[core.blockId];
    if (coreDef?.faction === faction) out.push(bp);
  }
  return out;
}

export function getFactionStarterBlueprints(
  faction: ArsenalFactionId,
  allBlueprints: readonly ShipBlueprint[],
): readonly ShipBlueprint[] {
  const pack = getFactionPack(faction);
  const byId = new Map(allBlueprints.map((bp) => [bp.id, bp]));
  const out: ShipBlueprint[] = [];
  for (const id of pack.starterShipIds) {
    const bp = byId.get(id);
    if (bp !== undefined) out.push(bp);
  }
  return out;
}
