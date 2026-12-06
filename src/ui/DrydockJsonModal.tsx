import { useEffect, useState, type ChangeEvent } from 'react';
import type { ShipBlueprint } from '../schemas/blueprint';
import {
  downloadBlueprintJson,
  formatBlueprintJson,
  parseBlueprintJson,
} from './hangarStorage';

interface DrydockJsonModalProps {
  readonly blueprint: ShipBlueprint;
  readonly onImport: (bp: ShipBlueprint) => void;
  readonly onClose: () => void;
}

export function DrydockJsonModal({ blueprint, onImport, onClose }: DrydockJsonModalProps) {
  const [text, setText] = useState<string>(() => formatBlueprintJson(blueprint));
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Copied JSON to clipboard.');
      setError(null);
    } catch {
      setError('Clipboard permission unavailable — select text and copy manually.');
    }
  };

  const handleImport = () => {
    const res = parseBlueprintJson(text);
    if (!res.ok) {
      setError(res.error);
      setStatus(null);
      return;
    }
    onImport(res.blueprint);
    onClose();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file === undefined) return;
    void file.text().then((content) => {
      setText(content);
      setError(null);
      setStatus(`Loaded ${file.name}. Click Import Blueprint to apply.`);
    });
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl font-mono text-xs text-slate-200">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 mb-3">
          <span className="text-sm font-semibold text-sky-300">BLUEPRINT JSON // IMPORT & EXPORT</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-slate-700 px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            Close
          </button>
        </div>

        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          spellCheck={false}
          className="h-72 w-full rounded border border-slate-700 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
        />

        {error !== null && (
          <p className="mt-2 rounded border border-red-600/50 bg-red-950/60 px-2.5 py-1.5 text-red-300">
            {error}
          </p>
        )}
        {status !== null && (
          <p className="mt-2 rounded border border-emerald-600/50 bg-emerald-950/60 px-2.5 py-1.5 text-emerald-300">
            {status}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700"
            >
              Copy JSON
            </button>
            <button
              type="button"
              onClick={() => downloadBlueprintJson(blueprint)}
              className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700"
            >
              Download .json
            </button>
            <label className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 hover:bg-slate-700">
              Load .json File
              <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
          <button
            type="button"
            onClick={handleImport}
            className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
          >
            Import into Drydock
          </button>
        </div>
      </div>
    </div>
  );
}
