import type { BlockDef, PaletteGroup } from '../../schemas/block';
import { FactionMetaSchema, type ArsenalFactionId, type FactionMeta } from '../../schemas/faction';
import { NATO_BLOCKS } from './nato';

export const PALETTE_GROUPS: readonly { readonly id: PaletteGroup; readonly label: string }[] = [
  { id: 'structure', label: 'Hull & Armor' },
  { id: 'propulsion', label: 'Propulsion' },
  { id: 'guns', label: 'Guns & CIWS' },
  { id: 'missiles', label: 'Missiles & Torps' },
];

export const FACTION_METAS: readonly FactionMeta[] = [
  FactionMetaSchema.parse({
    id: 'nato',
    code: 'TF-1 NATO',
    name: 'Atlantic Alliance',
    subtitle: 'Western / NATO Naval Systems',
    doctrineSummary: 'Chined stealth hulls, Mk 41 omni-VLS Harpoons, Phalanx CIWS point defense, and BAE 32MJ railgun precision.',
    available: true,
    accentColor: 0x38bdf8,
  }),
  FactionMetaSchema.parse({
    id: 'soviet',
    code: 'RF-2 NORTHERN',
    name: 'Northern Red Fleet',
    subtitle: 'Soviet / Russian Naval Systems',
    doctrineSummary: 'Campaign M4c+: Heavy casemate armor, AK-630 rotary CIWS, twin AK-130 artillery, and P-700 Granit supersonic salvos.',
    available: false,
    accentColor: 0xef4444,
  }),
  FactionMetaSchema.parse({
    id: 'east_asia',
    code: 'PF-3 PACIFIC',
    name: 'Pacific Combine',
    subtitle: 'East Asian Naval Systems (CN / JP / KR)',
    doctrineSummary: 'Campaign M4c+: Integrated stealth masts, Type 1130 11-barrel CIWS, dual-purpose UVLS cells, and agile hybrid drives.',
    available: false,
    accentColor: 0x10b981,
  }),
];

/**
 * Unified block catalog across all factions.
 * Expanding Campaign Faction 2 (Soviet) or Faction 3 (East Asia) simply spreads their pack here.
 */
export const ALL_BLOCKS: readonly BlockDef[] = [...NATO_BLOCKS];

export const CORE_BLOCKS: Readonly<Record<string, BlockDef>> = Object.fromEntries(
  ALL_BLOCKS.map((def) => [def.id, def]),
);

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
