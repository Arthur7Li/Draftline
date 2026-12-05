import { CampaignSaveSchema, type CampaignSave } from '../schemas/campaignSave';
import { downloadJsonFile } from './modStorage';

const CAMPAIGN_SAVES_KEY = 'draftline:campaign_saves:v1';

export const SAVE_SLOT_IDS = ['autosave', 'slot_1', 'slot_2', 'slot_3'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];

export const SAVE_SLOT_LABELS: Record<SaveSlotId, string> = {
  autosave: 'Quick Autosave',
  slot_1: 'Manual Slot 1',
  slot_2: 'Manual Slot 2',
  slot_3: 'Manual Slot 3',
};

export function loadCampaignSaves(): Record<string, CampaignSave> {
  try {
    const raw = window.localStorage.getItem(CAMPAIGN_SAVES_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: Record<string, CampaignSave> = {};
    for (const [key, val] of Object.entries(parsed)) {
      const res = CampaignSaveSchema.safeParse(val);
      if (res.success) out[key] = res.data;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCampaignSlot(save: CampaignSave): Record<string, CampaignSave> {
  const all = loadCampaignSaves();
  all[save.slotId] = save;
  try {
    window.localStorage.setItem(CAMPAIGN_SAVES_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors in constrained sandboxes.
  }
  return all;
}

export function deleteCampaignSlot(slotId: string): Record<string, CampaignSave> {
  const all = loadCampaignSaves();
  delete all[slotId];
  try {
    window.localStorage.setItem(CAMPAIGN_SAVES_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors in constrained sandboxes.
  }
  return all;
}

export function parseCampaignSaveJson(
  raw: string,
): { readonly ok: true; readonly save: CampaignSave } | { readonly ok: false; readonly error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
  const res = CampaignSaveSchema.safeParse(parsed);
  if (!res.success) {
    const first = res.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.') || 'save'}: ${first.message}` : 'Invalid Campaign Save JSON.' };
  }
  return { ok: true, save: res.data };
}

export function downloadCampaignSaveJson(save: CampaignSave): void {
  const safeSlug = save.slotName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  downloadJsonFile(`draftline_${safeSlug}.save.json`, save);
}
