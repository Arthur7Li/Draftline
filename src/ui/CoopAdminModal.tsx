import { useEffect, useState } from 'react';
import { CoopRealmSaveSchema, type CoopRealmSave } from '../schemas/coop';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface CoopAdminModalProps {
  readonly realmId: string;
  readonly onRestore: (passcode: string, save: CoopRealmSave) => void;
  readonly onReset: (passcode: string, seed?: number) => void;
  readonly onClose: () => void;
}

export function CoopAdminModal({ realmId, onRestore, onReset, onClose }: CoopAdminModalProps) {
  const [passcode, setPasscode] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [loadedSave, setLoadedSave] = useState<CoopRealmSave | null>(null);
  const [fileLabel, setFileLabel] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file === undefined) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = CoopRealmSaveSchema.safeParse(JSON.parse(String(reader.result ?? '')));
        if (!parsed.success) {
          setLoadedSave(null);
          setFileLabel(null);
          setStatusMsg(`Invalid Realm save: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`);
          return;
        }
        setLoadedSave(parsed.data);
        setFileLabel(`${file.name} (${parsed.data.discoveredChunks.length} sectors, tick ${parsed.data.tick})`);
        setStatusMsg(null);
      } catch {
        setLoadedSave(null);
        setFileLabel(null);
        setStatusMsg('Could not parse JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleRestore = () => {
    if (passcode.trim().length === 0) { setStatusMsg('Enter server ADMIN_PASSCODE.'); return; }
    if (loadedSave === null) { setStatusMsg('Choose a valid Realm .json backup first.'); return; }
    onRestore(passcode.trim(), loadedSave);
    setStatusMsg('Restore command transmitted to server.');
  };

  const handleReset = () => {
    if (passcode.trim().length === 0) { setStatusMsg('Enter server ADMIN_PASSCODE.'); return; }
    if (!confirmReset) { setConfirmReset(true); return; }
    const trimmed = seedInput.trim();
    const seedNum = trimmed.length > 0 && Number.isInteger(Number(trimmed)) ? Number(trimmed) : undefined;
    onReset(passcode.trim(), seedNum);
    setConfirmReset(false);
    setStatusMsg('Realm reset command transmitted.');
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
    >
      <CicPanel tone="warn" className="w-full max-w-md space-y-3 p-4 text-xs">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <h2 className="cic-title text-base font-bold text-amber-300">REALM ADMIN</h2>
            <CicBadge tone="muted">{realmId}</CicBadge>
          </div>
          <CicButton variant="ghost" size="xs" onClick={onClose}>Close</CicButton>
        </header>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-300">Admin Passcode</label>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Server ADMIN_PASSCODE"
            className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 focus:border-amber-400 focus:outline-none"
          />
        </div>

        <div className="space-y-2 rounded border border-slate-800 bg-slate-950/60 p-3">
          <div className="font-semibold text-sky-200">Restore From Realm Backup (.json)</div>
          <input type="file" accept=".json,application/json" onChange={handleFileChange} className="block w-full text-[11px] text-slate-300 file:mr-2 file:cursor-pointer file:rounded file:border-0 file:bg-slate-800 file:px-2.5 file:py-1 file:text-sky-200" />
          {fileLabel !== null && <div className="text-[10px] text-emerald-300">Ready: {fileLabel}</div>}
          <CicButton variant="primary" size="xs" disabled={loadedSave === null} onClick={handleRestore} className="w-full font-semibold">
            Restore Realm Save
          </CicButton>
        </div>

        <div className="space-y-2 rounded border border-red-900/60 bg-red-950/25 p-3">
          <div className="font-semibold text-red-200">Reset Realm World (Destructive)</div>
          <input
            type="text"
            value={seedInput}
            onChange={(e) => { setSeedInput(e.target.value); setConfirmReset(false); }}
            placeholder="Optional integer worldSeed (blank = random)"
            className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-100 focus:border-red-400 focus:outline-none"
          />
          <CicButton variant="hostile" size="xs" onClick={handleReset} className="w-full font-semibold">
            {confirmReset ? 'Confirm Reset Entire Realm?' : 'Reset Realm World'}
          </CicButton>
        </div>

        {statusMsg !== null && (
          <div className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
            {statusMsg}
          </div>
        )}
      </CicPanel>
    </div>
  );
}
