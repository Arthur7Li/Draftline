import { useEffect, useState, type ChangeEvent } from 'react';
import { checkSaveModCompatibility, getActiveModIds } from '../mods/modLoader';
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
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface CampaignSavesModalProps {
  readonly mode: 'menu' | 'ingame';
  readonly canSave?: boolean;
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
  mode, canSave = true, onSaveToSlot, onLoadSave, onModsChanged, onClose,
}: CampaignSavesModalProps) {
  const [saves, setSaves] = useState<Record<string, CampaignSave>>(() => loadCampaignSaves());
  const [storedMods, setStoredMods] = useState(() => loadStoredMods());
  const [importError, setImportError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmOverwriteId, setConfirmOverwriteId] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (confirmDeleteId === null && confirmOverwriteId === null) return;
    const id = window.setTimeout(() => { setConfirmDeleteId(null); setConfirmOverwriteId(null); }, 3000);
    return () => window.clearTimeout(id);
  }, [confirmDeleteId, confirmOverwriteId]);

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
      const active = new Set(getActiveModIds());
      const stillMissing = save.requiredModIds.filter((id) => !active.has(id));
      if (stillMissing.length > 0) {
        setImportError(`Failed to activate required mods: ${stillMissing.join(', ')}`);
        setStatusMsg(null);
        return;
      }
    }
    try {
      onLoadSave(save);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to load campaign save.');
      setStatusMsg(null);
    }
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
    const manualIds = ['slot_1', 'slot_2', 'slot_3'] as const;
    const validManual = manualIds.includes(parsed.save.slotId as (typeof manualIds)[number]);
    const targetSlot = validManual ? parsed.save.slotId : (manualIds.find((id) => saves[id] === undefined) ?? 'slot_1');
    const imported: CampaignSave = { ...parsed.save, slotId: targetSlot };
    setSaves(saveCampaignSlot(imported));
    setImportError(null);
    setStatusMsg(`Imported "${imported.slotName}" into ${SAVE_SLOT_LABELS[targetSlot as keyof typeof SAVE_SLOT_LABELS] ?? targetSlot}.`);
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 text-slate-100 backdrop-blur-sm"
    >
      <CicPanel className="flex max-h-[90vh] w-full max-w-2xl flex-col p-5">
        <header className="flex items-center justify-between border-b border-cic-line/70 pb-3">
          <div>
            <h2 className="cic-title text-xl font-bold text-cic-accent-bright">CAMPAIGN SAVES</h2>
            <p className="text-[11px] text-slate-400">
              Quick Autosave + 3 Manual Slots • Strict Mod Dependency Verification
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="cursor-pointer rounded-sm border border-sky-600/70 bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-900/70">
              Import JSON
              <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
            </label>
            <CicButton variant="secondary" size="xs" onClick={onClose}>Close</CicButton>
          </div>
        </header>

        {(importError !== null || statusMsg !== null) && (
          <div className={`mt-3 rounded-sm border px-3 py-1.5 text-[11px] ${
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
              <div key={slotId} className="rounded-sm border border-cic-line/80 bg-cic-bg/85 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-100">{label}</span>
                      {save !== undefined && (
                        <CicBadge tone="accent">{save.campaignConfig.playerFaction} • {save.campaignConfig.difficulty}</CicBadge>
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
                      <CicButton
                        variant={confirmOverwriteId === slotId ? 'warn' : 'ok'} size="xs"
                        disabled={!canSave}
                        title={!canSave ? 'Respawn flagship before saving' : undefined}
                        onClick={() => {
                          if (save !== undefined && confirmOverwriteId !== slotId) { setConfirmOverwriteId(slotId); setConfirmDeleteId(null); return; }
                          setConfirmOverwriteId(null); handleSaveSlot(slotId, label);
                        }}
                      >
                        {confirmOverwriteId === slotId ? 'Confirm?' : 'Save Here'}
                      </CicButton>
                    )}
                    {save !== undefined && compat?.status === 'ok' && (
                      <CicButton variant="primary" size="xs" onClick={() => handleLoadWithMods(save, [])}>Load</CicButton>
                    )}
                    {save !== undefined && compat?.status === 'disabled_mods' && (
                      <CicButton variant="warn" size="xs" onClick={() => handleLoadWithMods(save, compat.disabledIds)}>Enable Mods &amp; Load</CicButton>
                    )}
                    {save !== undefined && (
                      <>
                        <CicButton variant="secondary" size="xs" onClick={() => downloadCampaignSaveJson(save)}>Export</CicButton>
                        <CicButton
                          variant="hostile" size="xs"
                          onClick={() => {
                            if (confirmDeleteId === slotId) { setSaves(deleteCampaignSlot(slotId)); setConfirmDeleteId(null); }
                            else setConfirmDeleteId(slotId);
                          }}
                          className={confirmDeleteId === slotId ? 'bg-red-600 font-bold text-white' : ''}
                        >
                          {confirmDeleteId === slotId ? 'Confirm?' : 'Delete'}
                        </CicButton>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CicPanel>
    </div>
  );
}
