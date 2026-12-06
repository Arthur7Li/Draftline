import { EXAMPLE_MOD_PACK } from '../mods/exampleModPack';
import { applyActiveModPacks, type ModLoadReport } from '../mods/modLoader';
import { ModPackSchema, type ModPack } from '../schemas/mod';

const MODS_STORAGE_KEY = 'draftline:mods:v1';

export interface StoredModEntry {
  readonly pack: ModPack;
  readonly enabled: boolean;
  readonly builtIn?: boolean;
}

let lastLoadReport: ModLoadReport | null = null;

export function getLastModLoadReport(): ModLoadReport | null {
  return lastLoadReport;
}

function seedDefaults(entries: StoredModEntry[]): StoredModEntry[] {
  let hasExample = false;
  const refreshed = entries.map((e) => {
    if (e.pack.id === EXAMPLE_MOD_PACK.id) {
      hasExample = true;
      return { pack: EXAMPLE_MOD_PACK, enabled: e.enabled, builtIn: true };
    }
    return e;
  });
  return hasExample ? refreshed : [{ pack: EXAMPLE_MOD_PACK, enabled: false, builtIn: true }, ...refreshed];
}

export function loadStoredMods(): StoredModEntry[] {
  try {
    const raw = window.localStorage.getItem(MODS_STORAGE_KEY);
    if (raw === null) return seedDefaults([]);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return seedDefaults([]);
    const out: StoredModEntry[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as { pack?: unknown; enabled?: unknown; builtIn?: unknown };
      if (typeof obj.pack === 'object' && obj.pack !== null && (obj.pack as { id?: unknown }).id === EXAMPLE_MOD_PACK.id) {
        out.push({ pack: EXAMPLE_MOD_PACK, enabled: Boolean(obj.enabled), builtIn: true });
        continue;
      }
      const res = ModPackSchema.safeParse(obj.pack);
      if (res.success) {
        out.push({ pack: res.data, enabled: Boolean(obj.enabled), builtIn: obj.builtIn === true });
      }
    }
    return seedDefaults(out);
  } catch {
    return seedDefaults([]);
  }
}

export function saveStoredMods(entries: readonly StoredModEntry[]): void {
  try {
    window.localStorage.setItem(MODS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors in non-persistent sandboxes.
  }
}

export function syncActiveModsFromStorage(): ModLoadReport {
  const entries = loadStoredMods();
  const enabledPacks = entries.filter((e) => e.enabled).map((e) => e.pack);
  lastLoadReport = applyActiveModPacks(enabledPacks);
  return lastLoadReport;
}

export function addOrUpdateModPack(pack: ModPack, enabled = true): StoredModEntry[] {
  const entries = loadStoredMods();
  const idx = entries.findIndex((e) => e.pack.id === pack.id);
  const next = [...entries];
  if (idx >= 0) {
    next[idx] = { pack, enabled, builtIn: entries[idx]?.builtIn };
  } else {
    next.push({ pack, enabled, builtIn: false });
  }
  saveStoredMods(next);
  syncActiveModsFromStorage();
  return next;
}

export function toggleModEnabled(id: string, enabled: boolean): StoredModEntry[] {
  const next = loadStoredMods().map((e) => (e.pack.id === id ? { ...e, enabled } : e));
  saveStoredMods(next);
  syncActiveModsFromStorage();
  return next;
}

export function moveModOrder(id: string, dir: -1 | 1): StoredModEntry[] {
  const entries = loadStoredMods();
  const idx = entries.findIndex((e) => e.pack.id === id);
  const targetIdx = idx + dir;
  if (idx < 0 || targetIdx < 0 || targetIdx >= entries.length) return entries;
  const next = [...entries];
  const [moved] = next.splice(idx, 1);
  if (moved !== undefined) next.splice(targetIdx, 0, moved);
  saveStoredMods(next);
  syncActiveModsFromStorage();
  return next;
}

export function removeModPack(id: string): StoredModEntry[] {
  const next = loadStoredMods().filter((e) => e.pack.id !== id || e.builtIn === true);
  saveStoredMods(next);
  syncActiveModsFromStorage();
  return next;
}

export function enableModIds(ids: readonly string[]): StoredModEntry[] {
  const idSet = new Set(ids);
  const next = loadStoredMods().map((e) => (idSet.has(e.pack.id) ? { ...e, enabled: true } : e));
  saveStoredMods(next);
  syncActiveModsFromStorage();
  return next;
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}
