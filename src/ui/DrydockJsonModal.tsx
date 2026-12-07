import { useEffect, useState, type ChangeEvent } from 'react';
import type { ShipBlueprint } from '../schemas/blueprint';
import {
  downloadBlueprintJson,
  formatBlueprintJson,
  parseBlueprintJson,
} from './hangarStorage';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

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
      <CicPanel className="w-full max-w-2xl p-4 text-xs text-slate-200">
        <div className="flex items-center justify-between border-b border-cic-line/70 pb-2.5 mb-3">
          <span className="cic-title text-base font-bold text-cic-accent-bright">BLUEPRINT JSON // IMPORT &amp; EXPORT</span>
          <CicButton variant="ghost" size="xs" onClick={onClose}>Close</CicButton>
        </div>

        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          spellCheck={false}
          className="h-72 w-full rounded-sm border border-cic-line bg-cic-bg p-2.5 font-mono text-[11px] text-slate-100 focus:border-sky-400 focus:outline-none"
        />

        {error !== null && (
          <p className="mt-2 rounded-sm border border-red-600/50 bg-red-950/60 px-2.5 py-1.5 text-red-300">
            {error}
          </p>
        )}
        {status !== null && (
          <p className="mt-2 rounded-sm border border-emerald-600/50 bg-emerald-950/60 px-2.5 py-1.5 text-emerald-300">
            {status}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CicButton variant="secondary" size="sm" onClick={() => void handleCopy()}>Copy JSON</CicButton>
            <CicButton variant="secondary" size="sm" onClick={() => downloadBlueprintJson(blueprint)}>Download .json</CicButton>
            <label className="cursor-pointer rounded-sm border border-cic-line bg-cic-elevated/90 px-2.5 py-1.5 hover:border-sky-500/60 hover:bg-slate-800">
              Load .json File
              <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
          <CicButton variant="primary" size="sm" chamfer onClick={handleImport} className="font-semibold">
            Import into Drydock
          </CicButton>
        </div>
      </CicPanel>
    </div>
  );
}
