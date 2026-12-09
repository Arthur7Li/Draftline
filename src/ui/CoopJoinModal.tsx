import { useState } from 'react';
import { SQUADRON_COLORS, type CoopPlayerIdentity } from '../schemas/coop';
import { loadCoopIdentity, saveCoopIdentity, toNetworkIdentity } from './coopIdentityStorage';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface CoopJoinModalProps {
  readonly onJoin: (serverUrl: string, identity: CoopPlayerIdentity) => Promise<void>;
  readonly onClose: () => void;
}

export function CoopJoinModal({ onJoin, onClose }: CoopJoinModalProps) {
  const [stored] = useState(() => loadCoopIdentity());
  const [callsign, setCallsign] = useState(stored.callsign);
  const [colorHex, setColorHex] = useState(stored.colorHex);
  const [serverUrl, setServerUrl] = useState(stored.serverUrl);
  const [passcode, setPasscode] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connecting) return;
    const cleanCallsign = callsign.trim().slice(0, 16);
    const cleanUrl = serverUrl.trim();
    if (cleanCallsign.length === 0) {
      setError('Enter a callsign (1–16 chars).');
      return;
    }
    if (!cleanUrl.startsWith('ws://') && !cleanUrl.startsWith('wss://')) {
      setError('Server URL must start with ws:// or wss://');
      return;
    }

    const updated = {
      playerToken: stored.playerToken,
      callsign: cleanCallsign,
      colorHex,
      serverUrl: cleanUrl,
    };
    saveCoopIdentity(updated);
    setConnecting(true);
    setError(null);
    try {
      await onJoin(cleanUrl, toNetworkIdentity(updated, passcode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
      setConnecting(false);
    }
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget && !connecting) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
    >
      <CicPanel tone="accent" className="w-full max-w-md p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <h2 className="cic-title text-lg font-bold text-emerald-300">JOIN CO-OP REALM</h2>
            <CicBadge tone="ok">3+ PLAYERS</CicBadge>
          </div>
          <CicButton type="button" variant="ghost" size="xs" disabled={connecting} onClick={onClose}>Close</CicButton>
        </header>

        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">Callsign</label>
            <input
              type="text"
              maxLength={16}
              value={callsign}
              onChange={(e) => setCallsign(e.target.value)}
              disabled={connecting}
              placeholder="Admiral Callsign"
              className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">Squadron Color</label>
            <div className="flex flex-wrap gap-2">
              {SQUADRON_COLORS.map((c) => {
                const hexCss = `#${c.hex.toString(16).padStart(6, '0')}`;
                const active = colorHex === c.hex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={connecting}
                    onClick={() => setColorHex(c.hex)}
                    className={`cursor-pointer flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition ${
                      active ? 'border-white bg-slate-800 text-white' : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: hexCss }} />
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">Realm WebSocket URL</label>
            <input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              disabled={connecting}
              placeholder="wss://your-realm.example/ws"
              className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">Realm Passcode (optional)</label>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              disabled={connecting}
              placeholder="Leave blank if open"
              className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {error !== null && (
          <div className="rounded border border-red-500/60 bg-red-950/60 px-3 py-2 text-[11px] text-red-200">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <span className="text-[10px] text-slate-400">Mods sync automatically from host on connect.</span>
          <CicButton type="submit" variant="ok" size="sm" disabled={connecting} className="px-4 font-semibold">
            {connecting ? 'Connecting...' : 'Launch to Realm'}
          </CicButton>
        </div>
        </form>
      </CicPanel>
    </div>
  );
}
