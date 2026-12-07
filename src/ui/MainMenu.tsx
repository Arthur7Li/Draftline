import { useState } from 'react';
import { getAvailableFactions } from '../data/blocks';
import type { DifficultyMode } from '../schemas/campaign';
import type { CampaignSave } from '../schemas/campaignSave';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsQuality, type GraphicsSettings } from '../schemas/graphicsSettings';
import { CampaignSavesModal } from './CampaignSavesModal';
import { ModManagerModal } from './ModManagerModal';
import { loadStoredMods } from './modStorage';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';

interface MainMenuProps {
  readonly onSelectCampaign: () => void;
  readonly onLoadCampaign: (save: CampaignSave) => void;
  readonly onStartArena: (difficulty: DifficultyMode) => void;
  readonly onModsChanged?: () => void;
  readonly graphicsSettings?: GraphicsSettings;
  readonly onUpdateGraphicsSettings?: (next: GraphicsSettings) => void;
}

export function MainMenu({
  onSelectCampaign,
  onLoadCampaign,
  onStartArena,
  onModsChanged,
  graphicsSettings = DEFAULT_GRAPHICS_SETTINGS,
  onUpdateGraphicsSettings,
}: MainMenuProps) {
  const [arenaDifficulty, setArenaDifficulty] = useState<DifficultyMode>('casual');
  const [showMods, setShowMods] = useState(false);
  const [showSaves, setShowSaves] = useState(false);
  const [, setModRev] = useState(0);
  const factions = getAvailableFactions();
  const enabledModCount = loadStoredMods().filter((m) => m.enabled).length;

  return (
    <div className="cic-backdrop pointer-events-auto fixed inset-0 flex items-start sm:items-center justify-center overflow-y-auto p-4 sm:p-6 text-slate-100">
      <CicPanel className="my-auto w-full max-w-4xl p-6 sm:p-8">
        <header className="border-b border-cic-line/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="cic-title text-4xl font-bold tracking-[0.22em] text-cic-accent-bright leading-none">
                DRAFTLINE
              </h1>
              <p className="mt-1.5 text-xs text-slate-400">
                Modular 2D Modern Naval Warship Builder &amp; Fleet Combat
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CicBadge tone="accent">
                ARSENALS: {factions.map((p) => p.meta.code).join(' • ')}
              </CicBadge>
              <CicButton variant="warn" size="xs" onClick={() => setShowMods(true)}>
                Mod Packs ({enabledModCount})
              </CicButton>
            </div>
          </div>
        </header>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <CicPanel as="section" tone="accent" className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="cic-title text-xl font-bold text-cic-accent">CAMPAIGN MODE</h2>
                <CicBadge tone="accent">M4e • {factions.length} FACTIONS</CicBadge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Start from your chosen faction&apos;s Home Harbor across a procedurally generated sea theater. Capture Naval Ports, defeat Rival Grand Armadas, and customize your flagship in Drydock.
              </p>
              <ul className="mt-3 space-y-1 text-[11px] text-slate-400">
                <li>• {factions.length} Asymmetric Factions, World Seed &amp; Theater Size (3 – 24 km)</li>
                <li>• Quick Autosave, 3 Save Slots &amp; Mod Pack Overlay Support</li>
                <li>• Live Tactical Chart (M), Port Repair Aura &amp; Re-Possession (Tab)</li>
              </ul>
            </div>
            <div className="mt-5 flex gap-2">
              <CicButton variant="primary" size="md" chamfer onClick={onSelectCampaign} className="flex-1 font-semibold">
                New Campaign →
              </CicButton>
              <CicButton variant="ok" size="md" onClick={() => setShowSaves(true)} className="font-semibold">
                Load Campaign
              </CicButton>
            </div>
          </CicPanel>

          <CicPanel as="section" tone="warn" className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="cic-title text-xl font-bold text-amber-300">ARENA MODE</h2>
                <CicBadge tone="muted">COMBAT SANDBOX</CicBadge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Jump straight into a bounded 360 m × 260 m fleet test range. Spawn custom warships on either team, spawn skirmish waves, bind weapons, and stress-test hull fracture physics.
              </p>
              <div className="mt-4">
                <div className="cic-title mb-1.5 text-[11px] font-semibold text-slate-400">ARENA RULESET</div>
                <div className="grid grid-cols-2 gap-2">
                  <CicButton
                    variant={arenaDifficulty === 'casual' ? 'ok' : 'ghost'}
                    active={arenaDifficulty === 'casual'}
                    size="sm"
                    onClick={() => setArenaDifficulty('casual')}
                    className="font-semibold"
                  >
                    Casual (FF Off)
                  </CicButton>
                  <CicButton
                    variant={arenaDifficulty === 'hardcore' ? 'hostile' : 'ghost'}
                    active={arenaDifficulty === 'hardcore'}
                    size="sm"
                    onClick={() => setArenaDifficulty('hardcore')}
                    className="font-semibold"
                  >
                    Hardcore (FF On)
                  </CicButton>
                </div>
              </div>
            </div>
            <CicButton
              variant="warn"
              size="md"
              chamfer
              onClick={() => onStartArena(arenaDifficulty)}
              className="mt-5 w-full font-semibold"
            >
              Launch Arena Sandbox →
            </CicButton>
          </CicPanel>
        </div>

        <CicPanel topAccent={false} className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="cic-title text-[11px] font-semibold text-slate-400">GRAPHICS QUALITY</span>
            {(['low', 'medium', 'high'] as const).map((q: GraphicsQuality) => (
              <CicButton
                key={q}
                variant={graphicsSettings.quality === q ? 'primary' : 'ghost'}
                active={graphicsSettings.quality === q}
                size="xs"
                onClick={() => onUpdateGraphicsSettings?.({ ...graphicsSettings, quality: q })}
                className="uppercase"
              >
                {q}
              </CicButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={graphicsSettings.reduceMotion}
                onChange={(e) => onUpdateGraphicsSettings?.({ ...graphicsSettings, reduceMotion: e.target.checked })}
                className="accent-sky-400"
              />
              Reduce Motion
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={graphicsSettings.colorblindTeams}
                onChange={(e) => onUpdateGraphicsSettings?.({ ...graphicsSettings, colorblindTeams: e.target.checked })}
                className="accent-sky-400"
              />
              Colorblind Teams
            </label>
          </div>
        </CicPanel>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-cic-line/60 pt-3.5 text-[11px] text-slate-400">
          <span>Helm: WASD / Arrows • Weapons: LMB / RMB / Space / R • Edge-Pan + C Follow</span>
          <span>Drydock: B (G Grid) • Bind Mode: K • World Chart: M • Switch Ally: Tab</span>
        </footer>
      </CicPanel>
      {showMods && <ModManagerModal onClose={() => setShowMods(false)} onModsChanged={() => { setModRev((r) => r + 1); onModsChanged?.(); }} />}
      {showSaves && <CampaignSavesModal mode="menu" onLoadSave={onLoadCampaign} onModsChanged={() => { setModRev((r) => r + 1); onModsChanged?.(); }} onClose={() => setShowSaves(false)} />}
    </div>
  );
}
