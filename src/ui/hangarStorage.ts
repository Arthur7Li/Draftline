import { getBlockDef, hasBlockDef } from '../data/blocks';
import { ShipBlueprintSchema, type ShipBlueprint } from '../schemas/blueprint';
import { validateBlueprintGeometry } from '../sim/footprint';

export function isBlueprintCompatible(bp: ShipBlueprint): boolean {
  return bp.blocks.every((b) => hasBlockDef(b.blockId));
}

const HANGAR_STORAGE_KEY = 'draftline.hangar.v1';
const DRAFT_STORAGE_KEY = 'draftline.draft.v1';

function loadRawSavedHangar(): ShipBlueprint[] {
  try {
    const raw = window.localStorage.getItem(HANGAR_STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ShipBlueprint[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const res = ShipBlueprintSchema.safeParse(parsed[i]);
      if (res.success) out.push(res.data);
    }
    return out;
  } catch {
    return [];
  }
}

export function loadSavedHangar(): ShipBlueprint[] {
  return loadRawSavedHangar().filter(isBlueprintCompatible);
}

export function saveBlueprintToHangar(bp: ShipBlueprint): ShipBlueprint[] {
  const validated = ShipBlueprintSchema.parse(bp);
  const existing = loadRawSavedHangar().filter((item) => item.id !== validated.id);
  const next = [validated, ...existing];
  try {
    window.localStorage.setItem(HANGAR_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or storage restriction errors in sandboxed frames
  }
  return next.filter(isBlueprintCompatible);
}

export function deleteFromHangar(blueprintId: string): ShipBlueprint[] {
  const next = loadRawSavedHangar().filter((item) => item.id !== blueprintId);
  try {
    window.localStorage.setItem(HANGAR_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next.filter(isBlueprintCompatible);
}

export function loadWorkingDraft(): ShipBlueprint | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw === null) return null;
    const res = ShipBlueprintSchema.safeParse(JSON.parse(raw));
    return res.success && isBlueprintCompatible(res.data) ? res.data : null;
  } catch {
    return null;
  }
}

export function saveWorkingDraft(bp: ShipBlueprint): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(bp));
  } catch {
    // Ignore storage errors
  }
}

export function formatBlueprintJson(bp: ShipBlueprint): string {
  return JSON.stringify(bp, null, 2);
}

export function parseBlueprintJson(
  raw: string,
): { readonly ok: true; readonly blueprint: ShipBlueprint } | { readonly ok: false; readonly error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
  const res = ShipBlueprintSchema.safeParse(parsed);
  if (!res.success) {
    const first = res.error.issues[0];
    return {
      ok: false,
      error: first ? `${first.path.join('.') || 'blueprint'}: ${first.message}` : 'Invalid ship blueprint schema.',
    };
  }
  const geomErr = validateBlueprintGeometry(res.data.blocks, (id) => (hasBlockDef(id) ? getBlockDef(id) : undefined));
  if (geomErr !== null) return { ok: false, error: geomErr };
  return { ok: true, blueprint: res.data };
}

export function downloadBlueprintJson(bp: ShipBlueprint): void {
  const blob = new Blob([formatBlueprintJson(bp)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = bp.id.replace(/[^a-z0-9_-]/gi, '_');
  a.href = url;
  a.download = `${slug}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
