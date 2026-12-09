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
  readonly localFlagship: ReadonlyShipView | null;
  readonly ships: readonly ReadonlyShipView[];
  readonly onSquadRally: (targetPlayerId: string) => void;
}

function formatDistM(dx: number, dy: number): string {
  const d = Math.hypot(dx, dy);
  return d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
}

export function CoopSquadBar({
  players,
  localPlayerId,
  realmId,
  status,
  localFlagship,
  ships,
  onSquadRally,
}: CoopSquadBarProps) {
  const onlinePlayers = players.filter((p) => p.online);
  const localPlayer = players.find((p) => p.playerId === localPlayerId);
  const enemyNearLocal = localFlagship !== null && ships.some(
    (s) => s.faction === 'enemy' && Math.hypot(s.x_M - localFlagship.x_M, s.y_M - localFlagship.y_M) <= 180,
  );

  return (
    <CicPanel as="aside" className="pointer-events-auto fixed top-3 right-3 z-10 w-64 space-y-2 p-2.5 text-[11px]">
      <header className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <div className="min-w-0 truncate">
          <span className="cic-title text-xs font-bold text-emerald-300">COALITION SQUAD</span>
          <span className="ml-1.5 font-mono text-[10px] text-slate-400">{realmId}</span>
        </div>
        <CicBadge tone={status === 'connected' ? 'ok' : status === 'error' ? 'hostile' : 'warn'}>
          {status === 'connected' ? `${onlinePlayers.length} ONLINE` : status.toUpperCase()}
        </CicBadge>
      </header>

      <div className="max-h-52 space-y-1.5 overflow-y-auto">
        {onlinePlayers.map((p) => {
          const isSelf = p.playerId === localPlayerId;
          const colorCss = `#${p.colorHex.toString(16).padStart(6, '0')}`;
          const canRally = !isSelf && localFlagship !== null && p.flagshipId !== null && !enemyNearLocal;
          const distText = isSelf || localPlayer === undefined ? null : formatDistM(p.x_M - localPlayer.x_M, p.y_M - localPlayer.y_M);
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
                      title={enemyNearLocal ? 'Enemies within 180 m' : `Warp near ${p.callsign}`}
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
    </CicPanel>
  );
}
