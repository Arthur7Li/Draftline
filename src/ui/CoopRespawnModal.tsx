import { useEffect } from 'react';
import { getPortTypeSpec } from '../data/portSpecs';
import type { ReadonlyPortView } from '../sim/worldTypes';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface CoopRespawnModalProps {
  readonly ports: readonly ReadonlyPortView[];
  readonly onRespawnAtPort: (portId?: string) => void;
  readonly onOpenDrydock: () => void;
}

export function CoopRespawnModal({ ports, onRespawnAtPort, onOpenDrydock }: CoopRespawnModalProps) {
  const alliedPorts = ports.filter((p) => p.faction === 'player');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'KeyB' && !e.repeat) { e.preventDefault(); onOpenDrydock(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenDrydock]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <CicPanel tone="hostile" className="w-full max-w-md space-y-3 p-4">
        <header className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div>
            <h2 className="cic-title text-base font-bold text-red-300">FLAGSHIP LOST — DEPLOY FROM PORT</h2>
            <p className="text-[11px] text-slate-400">Select any Coalition harbor or launch straight from Drydock.</p>
          </div>
          <CicBadge tone="hostile">SUNK</CicBadge>
        </header>

        <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
          {alliedPorts.map((port) => (
            <div key={port.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-100">{port.name}</div>
                <div className="text-[10px] text-slate-400">
                  {getPortTypeSpec(port.portType).shortTag} • Tier {port.tier} • ({Math.round(port.x_M)}m, {Math.round(port.y_M)}m)
                </div>
              </div>
              <CicButton variant="ok" size="xs" onClick={() => onRespawnAtPort(port.id)}>
                Deploy
              </CicButton>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
          <CicButton variant="secondary" size="xs" onClick={onOpenDrydock}>Edit in Drydock (B)</CicButton>
          <CicButton variant="primary" size="sm" onClick={() => onRespawnAtPort(undefined)} className="font-semibold">
            Quick Respawn Nearest
          </CicButton>
        </div>
      </CicPanel>
    </div>
  );
}
