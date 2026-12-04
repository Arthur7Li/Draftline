import type { BlockDef, PaletteGroup } from '../../schemas/block';
import type { ShipBlueprint } from '../../schemas/blueprint';
import type { ArsenalFactionId, FactionMeta } from '../../schemas/faction';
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
];

/**
 * Central extensible registry of all playable naval factions.
 * Adding Faction #4+ or M4e runtime mod packs only appends a FactionPack here.
 */
export const FACTION_PACKS: readonly FactionPack[] = [
  NATO_PACK,
  SOVIET_PACK,
  EAST_ASIA_PACK,
];

export const FACTION_METAS: readonly FactionMeta[] = FACTION_PACKS.map((p) => p.meta);

const FACTION_PACK_MAP: ReadonlyMap<ArsenalFactionId, FactionPack> = new Map(
  FACTION_PACKS.map((p) => [p.meta.id, p]),
);

const HARVESTER_BLUEPRINT_IDS: ReadonlySet<string> = new Set(
  FACTION_PACKS.map((p) => p.harvesterBlueprintId),
);

export const ALL_BLOCKS: readonly BlockDef[] = FACTION_PACKS.flatMap((p) => p.blocks);

export const CORE_BLOCKS: Readonly<Record<string, BlockDef>> = Object.fromEntries(
  ALL_BLOCKS.map((def) => [def.id, def]),
);

export function getFactionPack(factionId: ArsenalFactionId): FactionPack {
  return FACTION_PACK_MAP.get(factionId) ?? NATO_PACK;
}

export function getAvailableFactions(): readonly FactionPack[] {
  return FACTION_PACKS.filter((p) => p.meta.available);
}

export function isHarvesterBlueprintId(blueprintId: string): boolean {
  return HARVESTER_BLUEPRINT_IDS.has(blueprintId);
}

export function getBlockDef(blockId: string): BlockDef {
  const def = CORE_BLOCKS[blockId];
  if (def === undefined) {
    throw new Error(`Unknown block definition "${blockId}"`);
  }
  return def;
}

export function getFactionPaletteBlocks(
  faction: ArsenalFactionId,
  group?: PaletteGroup,
): readonly BlockDef[] {
  return ALL_BLOCKS.filter(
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
  const pack = getFactionPack(faction);
  const byId = new Map(allBlueprints.map((bp) => [bp.id, bp]));
  const ids = faction === 'nato'
    ? ['core:starter_keel', 'core:gunboat_striker', 'core:corvette_mk1', 'core:frigate_artillery', ...pack.blueprints.map((b) => b.id)]
    : pack.blueprints.map((b) => b.id);
  const out: ShipBlueprint[] = [];
  for (const id of ids) {
    const bp = byId.get(id);
    if (bp !== undefined) out.push(bp);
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
