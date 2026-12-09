import { useState } from 'react';
import { ARENA_SCENARIOS, DEFAULT_ARENA_SCENARIO_ID, type ArenaScenarioId } from '../data/arenaScenarios';
import { getAvailableFactions } from '../data/blocks';
import type { DifficultyMode } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import type { CoopPlayerIdentity } from '../schemas/coop';
import { CampaignSavesModal } from './CampaignSavesModal';
import { CoopJoinModal } from './CoopJoinModal';
import { ModManagerModal } from './ModManagerModal';
import { loadStoredMods } from './modStorage';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

interface MainMenuProps {
  readonly onSelectCampaign: () => void;
  readonly onLoadCampaign: (save: CampaignSave) => void;
  readonly onStartArena: (difficulty: DifficultyMode, scenarioId: ArenaScenarioId) => void;
  readonly onJoinCoop: (serverUrl: string, identity: CoopPlayerIdentity) => Promise<void>;
  readonly disconnectNotice?: string | null;
  readonly onDismissDisconnectNotice?: () => void;
  readonly onModsChanged?: () => void;
  readonly onOpenSettings: () => void;
}

const ARENA_DIFFICULTY_TABS: readonly CicTabItem<DifficultyMode>[] = [
  { id: 'casual', label: 'Casual (FF Off)' },
  { id: 'hardcore', label: 'Hardcore (FF On)' },
];

export function MainMenu({
  onSelectCampaign,
  onLoadCampaign,
  onStartArena,
  onJoinCoop,
  disconnectNotice = null,
  onDismissDisconnectNotice,
  onModsChanged,
  onOpenSettings,
}: MainMenuProps) {
  const [arenaDifficulty, setArenaDifficulty] = useState<DifficultyMode>('casual');
  const [arenaScenario, setArenaScenario] = useState<ArenaScenarioId>(DEFAULT_ARENA_SCENARIO_ID);
  const [showMods, setShowMods] = useState(false);
  const [showSaves, setShowSaves] = useState(false);
  const [showCoopJoin, setShowCoopJoin] = useState(false);
  const [, setModRev] = useState(0);
  const factions = getAvailableFactions();
  const enabledModCount = loadStoredMods().filter((m) => m.enabled).length;
  const activeScenario = ARENA_SCENARIOS.find((s) => s.id === arenaScenario) ?? ARENA_SCENARIOS[0];

  return (
    <div className="cic-backdrop pointer-events-auto fixed inset-0 flex items-start sm:items-center justify-center overflow-y-auto p-4 sm:p-6 text-slate-100">
      <CicPanel className="my-auto w-full max-w-5xl p-6 sm:p-8">
        <header className="border-b border-slate-800 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="cic-title text-4xl font-bold tracking-[0.2em] text-slate-100 leading-none">
                DRAFTLINE
              </h1>
              <p className="mt-1.5 text-xs text-slate-400">
                Modular 2D Modern Naval Warship Builder &amp; Fleet Command Workstation
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CicBadge tone="accent">
                {factions.length} ARSENALS: {factions.map((p) => p.meta.code).join(' • ')}
              </CicBadge>
              <CicButton variant="secondary" size="sm" onClick={() => setShowMods(true)}>
                Mod Packs ({enabledModCount})
              </CicButton>
              <CicButton variant="primary" size="sm" onClick={onOpenSettings}>
                Settings
              </CicButton>
            </div>
          </div>
        </header>

        {disconnectNotice !== null && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded border border-amber-500/60 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
            <span>Co-op Realm disconnected: {disconnectNotice}</span>
            <CicButton variant="ghost" size="xs" onClick={onDismissDisconnectNotice}>Dismiss</CicButton>
          </div>
        )}

        <div className="mt-5 grid gap-5 md:grid-cols-3">
          <CicPanel as="section" tone="accent" className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="cic-title text-xl font-bold text-sky-300">CAMPAIGN OPERATIONS</h2>
                <CicBadge tone="accent">{factions.length} FACTIONS</CicBadge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Command your flagship from Home Harbor across a procedural sea theater with dynamic weather &amp; time-of-day, Living Ports, Rival Grand Armadas, and Drydock fleet refits.
              </p>
              <ul className="mt-3 space-y-1 text-xs text-slate-400">
                <li>• {factions.length} Asymmetric Factions &amp; Configurable 3–24 km Theaters</li>
                <li>• Dynamic Sea Cycle (Day / Dusk / Night / Storm) &amp; Spatial Audio</li>
                <li>• Quick Autosave, 3 Save Slots &amp; Tactical World Chart</li>
              </ul>
            </div>
            <div className="mt-5 flex gap-2">
              <CicButton variant="primary" size="md" onClick={onSelectCampaign} className="flex-1 font-semibold">
                New Campaign
              </CicButton>
              <CicButton variant="ok" size="md" onClick={() => setShowSaves(true)} className="font-semibold">
                Load Save
              </CicButton>
            </div>
          </CicPanel>

          <CicPanel as="section" tone="warn" className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="cic-title text-xl font-bold text-amber-300">ARENA TEST RANGE</h2>
                <CicBadge tone="muted">FLEET SANDBOX</CicBadge>
              </div>
              <div className="mt-3 space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">Fleet Scenario</label>
                  <select
                    value={arenaScenario}
                    onChange={(e) => setArenaScenario(e.target.value as ArenaScenarioId)}
                    className="w-full cursor-pointer rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    {ARENA_SCENARIOS.map((sc) => (
                      <option key={sc.id} value={sc.id}>{sc.name}</option>
                    ))}
                  </select>
                  {activeScenario !== undefined && (
                    <p className="mt-1 text-[11px] text-slate-400">{activeScenario.summary}</p>
                  )}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-medium text-slate-400">Engagement Ruleset</div>
                  <CicTabs
                    items={ARENA_DIFFICULTY_TABS}
                    value={arenaDifficulty}
                    onChange={setArenaDifficulty}
                    variant="segmented"
                    size="xs"
                    fullWidth
                  />
                </div>
              </div>
            </div>
            <CicButton
              variant="warn"
              size="md"
              onClick={() => onStartArena(arenaDifficulty, arenaScenario)}
              className="mt-5 w-full font-semibold"
            >
              Launch Arena Scenario
            </CicButton>
          </CicPanel>

          <CicPanel as="section" tone="ok" className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="cic-title text-xl font-bold text-emerald-300">CO-OP REALM</h2>
                <CicBadge tone="ok">3+ PLAYERS</CicBadge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Drop in anytime to a persistent auto-hibernating Coalition sea theater. Start as <span className="font-semibold text-emerald-200">CF-0 Coalition</span> and reverse-engineer or capture rival superpower fleets.
              </p>
              <ul className="mt-3 space-y-1 text-xs text-slate-400">
                <li>• Infinite Procedural Voronoi Ocean &amp; Deep Citadels</li>
                <li>• Shared War Chest, P-Cap &amp; Multi-Faction Drydock</li>
                <li>• 50m Repair-Aura, Tactical Pings &amp; Squad Rally</li>
              </ul>
            </div>
            <CicButton
              variant="ok"
              size="md"
              onClick={() => setShowCoopJoin(true)}
              className="mt-5 w-full font-semibold"
            >
              Join Co-op Realm
            </CicButton>
          </CicPanel>
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3.5 text-[11px] text-slate-400">
          <span>
            <span className="cic-kbd">WASD</span> Helm • <span className="cic-kbd">LMB/RMB/Space</span> Fire • <span className="cic-kbd">B</span> Drydock • <span className="cic-kbd">M</span> Chart
          </span>
          <span>
            <span className="cic-kbd">Esc</span> Settings • <span className="cic-kbd">~</span> Dev Console
          </span>
        </footer>
      </CicPanel>

      {showMods && (
        <ModManagerModal
          onClose={() => setShowMods(false)}
          onModsChanged={() => { setModRev((r) => r + 1); onModsChanged?.(); }}
        />
      )}
      {showSaves && (
        <CampaignSavesModal
          mode="menu"
          onLoadSave={onLoadCampaign}
          onModsChanged={() => { setModRev((r) => r + 1); onModsChanged?.(); }}
          onClose={() => setShowSaves(false)}
        />
      )}
      {showCoopJoin && (
        <CoopJoinModal
          onJoin={onJoinCoop}
          onClose={() => setShowCoopJoin(false)}
        />
      )}
    </div>
  );
}
