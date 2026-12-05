import { useState, type ChangeEvent } from 'react';
import { checkSaveModCompatibility } from '../mods/modLoader';
import type { CampaignSave } from '../schemas/campaignSave';
import {
  deleteCampaignSlot,
  downloadCampaignSaveJson,
  loadCampaignSaves,
  parseCampaignSaveJson,
  SAVE_SLOT_IDS,
  SAVE_SLOT_LABELS,
  saveCampaignSlot,
} from './campaignSaveStorage';
import { enableModIds, loadStoredMods } from './modStorage';

interface CampaignSavesModalProps {
  readonly mode: 'menu' | 'ingame';
  readonly onSaveToSlot?: (slotId: string, slotName: string) => CampaignSave | null;
  readonly onLoadSave: (save: CampaignSave) => void;
  readonly onModsChanged?: () => void;
  readonly onClose: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export function CampaignSavesModal({
  mode, onSaveToSlot, onLoadSave, onModsChanged, onClose,
}: CampaignSavesModalProps) {
  const [saves, setSaves] = useState<Record<string, CampaignSave>>(() => loadCampaignSaves());
  const [storedMods, setStoredMods] = useState(() => loadStoredMods());
  const [importError, setImportError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const installedIds = new Set(storedMods.map((m) => m.pack.id));
  const enabledIds = new Set(storedMods.filter((m) => m.enabled).map((m) => m.pack.id));

  const handleSaveSlot = (slotId: string, slotName: string) => {
    const created = onSaveToSlot?.(slotId, slotName) ?? null;
    if (created !== null) {
      setSaves(loadCampaignSaves());
      setStatusMsg(`Saved to ${slotName}.`);
      setImportError(null);
    }
  };

  const handleLoadWithMods = (save: CampaignSave, disabledIds: readonly string[]) => {
    if (disabledIds.length > 0) {
      setStoredMods(enableModIds(disabledIds));
      onModsChanged?.();
    }
    onLoadSave(save);
    onClose();
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file === undefined) return;
    const text = await file.text();
    e.target.value = '';
    const parsed = parseCampaignSaveJson(text);
    if (!parsed.ok) {
      setImportError(parsed.error);
      setStatusMsg(null);
      return;
    }
    const targetSlot = parsed.save.slotId === 'autosave' ? 'slot_1' : parsed.save.slotId;
    const imported: CampaignSave = { ...parsed.save, slotId: targetSlot };
    setSaves(saveCampaignSlot(imported));
    setImportError(null);
    setStatusMsg(`Imported "${imported.slotName}" into ${SAVE_SLOT_LABELS[targetSlot as keyof typeof SAVE_SLOT_LABELS] ?? targetSlot}.`);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 font-mono text-slate-100 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-sky-300">CAMPAIGN SAVES</h2>
            <p className="text-[11px] text-slate-400">
              Quick Autosave + 3 Manual Slots • Strict Mod Dependency Verification
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="cursor-pointer rounded border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-900/70">
              Import JSON
              <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
            </label>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        </header>

        {(importError !== null || statusMsg !== null) && (
          <div className={`mt-3 rounded border px-3 py-1.5 text-[11px] ${
            importError !== null ? 'border-red-700/70 bg-red-950/60 text-red-200' : 'border-emerald-700/70 bg-emerald-950/60 text-emerald-200'
          }`}>
            {importError ?? statusMsg}
          </div>
        )}

        <div className="mt-4 space-y-2.5 overflow-y-auto pr-1">
          {SAVE_SLOT_IDS.map((slotId) => {
            const save = saves[slotId];
            const label = SAVE_SLOT_LABELS[slotId];
            const compat = save !== undefined
              ? checkSaveModCompatibility(save.requiredModIds, installedIds, enabledIds)
              : null;
            const controlledPorts = save?.ports.filter((p) => p.faction === 'player').length ?? 0;

            return (
              <div key={slotId} className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-100">{label}</span>
                      {save !== undefined && (
                        <span className="rounded bg-sky-950/80 px-1.5 py-0.5 text-[10px] uppercase text-sky-300">
                          {save.campaignConfig.playerFaction} • {save.campaignConfig.difficulty}
                        </span>
                      )}
                    </div>
                    {save === undefined ? (
                      <div className="mt-1 text-[11px] text-slate-500">Empty slot</div>
                    ) : (
                      <div className="mt-1 space-y-0.5 text-[11px] text-slate-300">
                        <div>
                          Ports: {controlledPorts}/{save.ports.length} • Bank: {save.progression.bankedC} C • Time: {formatDuration(save.simTimeS)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Saved: {new Date(save.savedAtIso).toLocaleString()}
                          {save.requiredModIds.length > 0 && ` • Mods: ${save.requiredModIds.join(', ')}`}
                        </div>
                        {compat?.status === 'disabled_mods' && (
                          <div className="text-[10px] text-amber-300">
                            Requires disabled mods: {compat.disabledIds.join(', ')}
                          </div>
                        )}
                        {compat?.status === 'missing_mods' && (
                          <div className="text-[10px] text-red-300">
                            Missing required mods: {compat.missingIds.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {mode === 'ingame' && slotId !== 'autosave' && (
                      <button
                        type="button"
                        onClick={() => handleSaveSlot(slotId, label)}
                        className="cursor-pointer rounded border border-emerald-600/80 bg-emerald-950/70 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-900/70"
                      >
                        Save Here
                      </button>
                    )}
                    {save !== undefined && compat?.status === 'ok' && (
                      <button
                        type="button"
                        onClick={() => handleLoadWithMods(save, [])}
                        className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-500"
                      >
                        Load
                      </button>
                    )}
                    {save !== undefined && compat?.status === 'disabled_mods' && (
                      <button
                        type="button"
                        onClick={() => handleLoadWithMods(save, compat.disabledIds)}
                        className="cursor-pointer rounded bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
                      >
                        Enable Mods &amp; Load
                      </button>
                    )}
                    {save !== undefined && (
                      <>
                        <button
                          type="button"
                          onClick={() => downloadCampaignSaveJson(save)}
                          className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
                        >
                          Export
                        </button>
                        <button
                          type="button"
                          onClick={() => setSaves(deleteCampaignSlot(slotId))}
                          className="cursor-pointer rounded border border-red-800/70 bg-red-950/60 px-2 py-1 text-red-200 hover:bg-red-900/60"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
