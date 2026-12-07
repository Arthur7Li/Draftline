import { getFactionPack, getRegistryRevision } from '../data/blocks';
import type { ArsenalFactionId } from '../schemas/faction';
import type { FactionVisualTheme } from '../schemas/visualTheme';
import type { FactionId, ReadonlyShipView } from '../sim/shipTypes';

const themeCache = new Map<ArsenalFactionId, FactionVisualTheme>();
let cachedRegistryRev = -1;

function scaleHexColor(color: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((color & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function mixHexColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export function resolveFactionTheme(factionId: ArsenalFactionId): FactionVisualTheme {
  const rev = getRegistryRevision();
  if (rev !== cachedRegistryRev) {
    themeCache.clear();
    cachedRegistryRev = rev;
  }
  const existing = themeCache.get(factionId);
  if (existing !== undefined) return existing;

  const pack = getFactionPack(factionId);
  const meta = pack.meta;
  const theme: FactionVisualTheme = meta.visual ?? {
    hullBase: mixHexColor(0x334155, meta.accentColor, 0.18),
    deck: mixHexColor(0x1e293b, meta.secondaryColor, 0.16),
    trim: scaleHexColor(mixHexColor(0x0f172a, meta.accentColor, 0.1), 0.75),
    camo: 'none',
    camoAlt: mixHexColor(0x475569, meta.accentColor, 0.25),
    edgeStyle: 'chined',
    engineTint: meta.accentColor,
    wakeTint: mixHexColor(0xe0f2fe, meta.accentColor, 0.2),
  };
  themeCache.set(factionId, theme);
  return theme;
}

export function getShipArsenalFaction(ship: ReadonlyShipView): ArsenalFactionId {
  return ship.slots[0]?.def.faction ?? 'nato';
}

export function getTeamColor(faction: FactionId, colorblind: boolean): number {
  if (faction === 'player') return colorblind ? 0x3b82f6 : 0x38bdf8;
  return colorblind ? 0xf59e0b : 0xf97316;
}
