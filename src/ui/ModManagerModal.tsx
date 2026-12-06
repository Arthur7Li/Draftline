import { useEffect, useState, type ChangeEvent } from 'react';
import { getAvailableFactions } from '../data/blocks';
import { BUILTIN_BLUEPRINTS } from '../data/blueprints';
import { parseModPackJson } from '../mods/modLoader';
import {
  addOrUpdateModPack,
  downloadJsonFile,
  getLastModLoadReport,
  loadStoredMods,
  moveModOrder,
  removeModPack,
  toggleModEnabled,
  type StoredModEntry,
} from './modStorage';

interface ModManagerModalProps {
  readonly onClose: () => void;
  readonly onModsChanged?: () => void;
}

export function ModManagerModal({ onClose, onModsChanged }: ModManagerModalProps) {
  const [mods, setMods] = useState<StoredModEntry[]>(() => loadStoredMods());
  const [pasteJson, setPasteJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (confirmRemoveId === null) return;
    const id = window.setTimeout(() => setConfirmRemoveId(null), 3000);
    return () => window.clearTimeout(id);
  }, [confirmRemoveId]);
  const report = getLastModLoadReport();
  const factions = getAvailableFactions();

  const notify = (next: StoredModEntry[], note: string | null = null) => {
    setMods(next);
    setStatusMsg(note);
    setErrorMsg(null);
    onModsChanged?.();
  };

  const handleImportRaw = (raw: string) => {
    const parsed = parseModPackJson(raw);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      setStatusMsg(null);
      return;
    }
    const next = addOrUpdateModPack(parsed.pack, true);
    setPasteJson('');
    const diag = getLastModLoadReport()?.diagnostics.find((d) => d.modId === parsed.pack.id);
    if (diag !== undefined && !diag.ok) {
      setMods(next);
      setErrorMsg(diag.error ?? 'Failed to activate mod pack.');
      setStatusMsg(null);
      onModsChanged?.();
      return;
    }
    notify(next, `Loaded & enabled "${parsed.pack.name}" (${parsed.pack.id}).`);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file === undefined) return;
    const text = await file.text();
    handleImportRaw(text);
    e.target.value = '';
  };

  const diagnosticByMod = new Map(report?.diagnostics.map((d) => [d.modId, d]) ?? []);

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 font-mono text-slate-100 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-amber-300">MOD PACK LOADER (M4e)</h2>
            <p className="text-[11px] text-slate-400">
              Active Factions: {factions.length} • Registered Blueprints: {BUILTIN_BLUEPRINTS.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Close
          </button>
        </header>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          <section className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Installed Mod Packs (Top-to-Bottom Load Priority)
            </div>
            {mods.map((entry, idx) => {
              const diag = diagnosticByMod.get(entry.pack.id);
              const factionCodes = entry.pack.factions.map((f) => f.meta.code).join(', ');
              return (
                <div
                  key={entry.pack.id}
                  className={`rounded-lg border p-3 ${
                    entry.enabled ? 'border-emerald-500/50 bg-slate-950/90' : 'border-slate-700/80 bg-slate-950/50'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-100">{entry.pack.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">{entry.pack.id}</span>
                        {entry.builtIn && (
                          <span className="rounded bg-amber-950/80 px-1.5 py-0.5 text-[10px] text-amber-300">Example Mod</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{entry.pack.description || 'Custom Draftline mod pack.'}</p>
                      <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-400">
                        <span>Blocks: +{entry.pack.blocks.length}</span>
                        <span>• Patches: {entry.pack.blockOverrides.length}</span>
                        <span>• Blueprints: +{entry.pack.blueprints.length}</span>
                        {factionCodes.length > 0 && <span className="text-sky-300">• Faction: {factionCodes}</span>}
                      </div>
                      {diag !== undefined && !diag.ok && (
                        <div className="mt-1 rounded bg-red-950/70 px-2 py-1 text-[11px] text-red-300">
                          Load Error: {diag.error}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => notify(toggleModEnabled(entry.pack.id, !entry.enabled), null)}
                        className={`cursor-pointer rounded border px-2.5 py-1 font-semibold ${
                          entry.enabled
                            ? 'border-emerald-500 bg-emerald-950/70 text-emerald-200 hover:bg-emerald-900/70'
                            : 'border-slate-600 bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {entry.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => notify(moveModOrder(entry.pack.id, -1), null)}
                        className="cursor-pointer rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-700 disabled:opacity-35"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === mods.length - 1}
                        onClick={() => notify(moveModOrder(entry.pack.id, 1), null)}
                        className="cursor-pointer rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-700 disabled:opacity-35"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadJsonFile(`${entry.pack.id.replace(/[:/]/g, '_')}.mod.json`, entry.pack)}
                        className="cursor-pointer rounded border border-sky-700/70 bg-sky-950/50 px-2 py-1 text-sky-200 hover:bg-sky-900/60"
                      >
                        Export JSON
                      </button>
                      {!entry.builtIn && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirmRemoveId === entry.pack.id) { notify(removeModPack(entry.pack.id), `Removed "${entry.pack.name}".`); setConfirmRemoveId(null); }
                            else setConfirmRemoveId(entry.pack.id);
                          }}
                          className={`cursor-pointer rounded border px-2 py-1 ${
                            confirmRemoveId === entry.pack.id
                              ? 'border-red-400 bg-red-600 font-bold text-white hover:bg-red-500'
                              : 'border-red-800/70 bg-red-950/50 text-red-200 hover:bg-red-900/60'
                          }`}
                        >
                          {confirmRemoveId === entry.pack.id ? 'Confirm?' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="rounded-lg border border-slate-700/80 bg-slate-950/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Import Mod Pack JSON
              </div>
              <label className="cursor-pointer rounded border border-sky-600/70 bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-900/70">
                Upload .json File
                <input type="file" accept=".json,application/json" className="hidden" onChange={handleFileUpload} />
              </label>
            </div>
            <textarea
              value={pasteJson}
              onChange={(e) => setPasteJson(e.target.value)}
              rows={4}
              placeholder='Paste ModPack JSON manifest (manifestVersion: 1)...'
              className="mt-2 w-full rounded border border-slate-700 bg-slate-900 p-2 text-[11px] text-slate-200 focus:border-amber-400 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="text-[11px]">
                {errorMsg !== null && <span className="text-red-300">Error: {errorMsg}</span>}
                {statusMsg !== null && <span className="text-emerald-300">{statusMsg}</span>}
              </div>
              <button
                type="button"
                disabled={pasteJson.trim().length === 0}
                onClick={() => handleImportRaw(pasteJson)}
                className="cursor-pointer rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500 disabled:opacity-40"
              >
                Import & Enable Mod
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
