import type { CoopConnectionStatus } from '../net/coopClient';
import type { CoopPlayerPublicView } from '../schemas/coop';
import type { ReadonlyShipView } from '../sim/shipTypes';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicMeter } from './theme/CicMeter';
import { CicPanel } from './theme/CicPanel';

interface CoopSquadBarProps {
  readonly players: readonly CoopPlayerPublicView[];
  readonly localPlayerId: string;
  readonly realmId: string;
  readonly status: CoopConnectionStatus;
  readonly rttMs: number | null;
  readonly lastError: string | null;
  readonly localFlagship: ReadonlyShipView | null;
  readonly ships: readonly ReadonlyShipView[];
  readonly onSquadRally: (targetPlayerId: string) => void;
  readonly onDismissError: () => void;
  readonly onOpenAdmin: () => void;
}

function formatDistM(dx: number, dy: number): string {
  const d = Math.hypot(dx, dy);
  return d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
}

function hasEnemyWithin(ships: readonly ReadonlyShipView[], x: number, y: number, radiusM: number): boolean {
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i];
    if (s !== undefined && s.faction === 'enemy' && Math.hypot(s.x_M - x, s.y_M - y) <= radiusM) return true;
  }
  return false;
}

export function CoopSquadBar({
  players,
  localPlayerId,
  realmId,
  status,
  rttMs,
  lastError,
  localFlagship,
  ships,
  onSquadRally,
  onDismissError,
  onOpenAdmin,
}: CoopSquadBarProps) {
  const onlinePlayers = players.filter((p) => p.online);
  const localPlayer = players.find((p) => p.playerId === localPlayerId);
  const enemyNearLocal = localFlagship !== null && hasEnemyWithin(ships, localFlagship.x_M, localFlagship.y_M, 220);
  const rttTone = rttMs === null ? 'muted' : rttMs < 90 ? 'ok' : rttMs < 200 ? 'warn' : 'hostile';

  return (
    <CicPanel as="aside" className="pointer-events-auto fixed top-3 right-3 z-10 w-68 space-y-2 p-2.5 text-[11px]">
      <header className="flex items-center justify-between gap-1 border-b border-slate-800 pb-1.5">
        <div className="min-w-0 truncate">
          <span className="cic-title text-xs font-bold text-emerald-300">COALITION SQUAD</span>
          <span className="ml-1 font-mono text-[10px] text-slate-400">{realmId}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {rttMs !== null && <CicBadge tone={rttTone} className="font-mono text-[9px]">{rttMs}ms</CicBadge>}
          <CicBadge tone={status === 'connected' ? 'ok' : status === 'error' ? 'hostile' : 'warn'}>
            {status === 'connected' ? `${onlinePlayers.length} ON` : status === 'connecting' ? 'RECONN' : status.toUpperCase()}
          </CicBadge>
          <CicButton variant="ghost" size="xs" onClick={onOpenAdmin} className="h-5 px-1.5 text-[9px]">Admin</CicButton>
        </div>
      </header>

      {lastError !== null && (
        <div className="flex items-center justify-between gap-1.5 rounded border border-red-500/60 bg-red-950/75 px-2 py-1 text-[10px] text-red-200">
          <span className="truncate" title={lastError}>{lastError}</span>
          <button type="button" onClick={onDismissError} className="cursor-pointer font-bold text-red-300 hover:text-white">×</button>
        </div>
      )}

      <div className="max-h-52 space-y-1.5 overflow-y-auto">
        {onlinePlayers.map((p) => {
          const isSelf = p.playerId === localPlayerId;
          const colorCss = `#${p.colorHex.toString(16).padStart(6, '0')}`;
          const targetShip = p.flagshipId !== null ? ships.find((s) => s.id === p.flagshipId) : undefined;
          const enemyNearTarget = targetShip !== undefined && hasEnemyWithin(ships, targetShip.x_M, targetShip.y_M, 220);
          const canRally = !isSelf && localFlagship !== null && p.flagshipId !== null && !enemyNearLocal && !enemyNearTarget;
          const distText = isSelf || localPlayer === undefined ? null : formatDistM(p.x_M - localPlayer.x_M, p.y_M - localPlayer.y_M);
          const rallyTitle = enemyNearLocal || enemyNearTarget ? 'Enemies within 220 m of ship or target' : `Warp near ${p.callsign}`;
          return (
            <div key={p.playerId} className="rounded border border-slate-800 bg-slate-950/65 px-2 py-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorCss }} />
                  <span className="truncate font-semibold text-slate-100">{p.callsign}</span>
                  {isSelf && <span className="text-[9px] text-sky-400">(YOU)</span>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {p.inDrydock && <CicBadge tone="warn" className="text-[9px]">DRYDOCK</CicBadge>}
                  {p.flagshipId === null && <CicBadge tone="hostile" className="text-[9px]">SUNK</CicBadge>}
                  {!isSelf && distText !== null && <span className="font-mono text-[10px] text-slate-400">{distText}</span>}
                </div>
              </div>
              {p.flagshipId !== null && (
                <div className="mt-1 flex items-center gap-1.5">
                  <CicMeter ratio={p.aliveRatio} tone={p.aliveRatio < 0.5 ? 'warn' : 'ok'} className="flex-1" />
                  {!isSelf && (
                    <CicButton
                      variant="secondary"
                      size="xs"
                      disabled={!canRally}
                      title={rallyTitle}
                      onClick={() => onSquadRally(p.playerId)}
                      className="h-5 px-1.5 text-[9px]"
                    >
                      Rally
                    </CicButton>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-t border-slate-800/80 pt-1 text-[9px] text-slate-500">
        Press <span className="cic-kbd">P</span> to drop context Tactical Ping at cursor
      </div>
    </CicPanel>
  );
}
