import fs from 'node:fs';
import path from 'node:path';
import { applyActiveModPacks, parseModPackJson, resetActiveMods } from '../mods/modLoader';
import { CoopRealmSaveSchema, type CoopRealmSave } from '../schemas/coop';
import type { ModPack } from '../schemas/mod';

export function ensureDataDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

function tryReadSaveFile(filePath: string): CoopRealmSave | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return CoopRealmSaveSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Loads the persisted Realm save from disk, falling back to `.bak` if primary is truncated. */
export function loadRealmSave(savePath: string): CoopRealmSave | null {
  return tryReadSaveFile(savePath) ?? tryReadSaveFile(`${savePath}.bak`);
}

/** Renames unreadable save artifacts so fresh realm generation never silently destroys forensic data. */
export function quarantineCorruptSave(savePath: string): void {
  const stamp = Date.now();
  for (const candidate of [savePath, `${savePath}.bak`]) {
    if (!fs.existsSync(candidate)) continue;
    const dest = `${candidate}.corrupt-${stamp}.json`;
    try {
      fs.renameSync(candidate, dest);
      console.warn(`[CoopServer] Quarantined corrupt Realm save to ${dest}`);
    } catch (err) {
      console.error(`[CoopServer] Failed to quarantine corrupt save ${candidate}:`, err);
    }
  }
}

export function activateSavedModPacks(packs: readonly ModPack[]): ModPack[] {
  if (packs.length === 0) {
    resetActiveMods();
    return [];
  }
  const report = applyActiveModPacks(packs);
  const activeSet = new Set(report.activeModIds);
  return packs.filter((p) => activeSet.has(p.id));
}

/** Atomically writes Realm save JSON via `.tmp` + `.bak.tmp` rotation to prevent corruption on crash. */
export function saveRealmAtomic(savePath: string, save: CoopRealmSave): void {
  ensureDataDir(path.dirname(savePath));
  const tmpPath = `${savePath}.tmp`;
  const bakTmpPath = `${savePath}.bak.tmp`;
  const bakPath = `${savePath}.bak`;
  const json = JSON.stringify(save);
  fs.writeFileSync(tmpPath, json, 'utf8');
  if (fs.existsSync(savePath)) {
    fs.copyFileSync(savePath, bakTmpPath);
    fs.renameSync(bakTmpPath, bakPath);
  }
  fs.renameSync(tmpPath, savePath);
}

/**
 * Loads sorted `*.json` ModPacks from `modsDir`, applies valid packs to the headless registry,
 * and returns the exact applied ModPack list to push to joining Co-op clients.
 */
export function loadServerModPacks(modsDir: string): ModPack[] {
  if (!fs.existsSync(modsDir)) {
    resetActiveMods();
    return [];
  }
  const files = fs.readdirSync(modsDir).filter((f) => f.endsWith('.json')).sort();
  const parsed: ModPack[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    if (file === undefined) continue;
    const fullPath = path.join(modsDir, file);
    try {
      const res = parseModPackJson(fs.readFileSync(fullPath, 'utf8'));
      if (res.ok) parsed.push(res.pack);
    } catch {
      // Skip unreadable mod files safely
    }
  }
  return activateSavedModPacks(parsed);
}
