import { useEffect, useState } from 'react';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  type EnvironmentPreset,
  type GraphicsQuality,
  type GraphicsSettings,
} from '../schemas/graphicsSettings';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicSlider, CicSwitch } from './theme/CicControls';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

export type SettingsTabId = 'audio' | 'graphics' | 'accessibility' | 'controls';

interface SettingsModalProps {
  readonly context: 'menu' | 'playing' | 'drydock';
  readonly isCampaign?: boolean; readonly isCoop?: boolean;
  readonly settings: GraphicsSettings;
  readonly onUpdateSettings: (next: GraphicsSettings) => void;
  readonly onTestAudio?: () => void;
  readonly onOpenSaves?: () => void;
  readonly onExitToMenu?: () => void;
  readonly onClose: () => void;
}

const SETTINGS_TABS: readonly CicTabItem<SettingsTabId>[] = [
  { id: 'audio', label: 'Audio' },
  { id: 'graphics', label: 'Graphics & Sea' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'controls', label: 'Controls' },
];

const QUALITY_OPTIONS: readonly CicTabItem<GraphicsQuality>[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const ENV_OPTIONS: readonly CicTabItem<EnvironmentPreset>[] = [
  { id: 'auto', label: 'Auto Cycle' }, { id: 'day', label: 'Clear Day' },
  { id: 'dusk', label: 'Dusk' }, { id: 'night', label: 'Night Ops' }, { id: 'storm', label: 'Storm' },
];

const HELM_CONTROLS: readonly [string, string][] = [
  ['W S / ↑ ↓', 'Throttle forward / reverse'], ['A D / ← →', 'Steer Port / Starboard'],
  ['LMB / 1', 'Fire Group 1 (Guns)'], ['RMB / 2', 'Fire Group 2 (Missiles)'],
  ['Space / 3', 'Fire Group 3 (Torpedoes)'], ['R', 'Fire All manual groups'],
  ['F', 'Deploy Countermeasures'], ['T / Shift+T', 'Lock / Clear target'],
  ['G', 'Toggle Pilot Manual / AI'],
];
const SYSTEM_CONTROLS: readonly [string, string][] = [
  ['Scroll', 'Zoom camera (px/m)'], ['C / Edge', 'Follow / Free camera pan'],
  ['X', 'Weapon / PD range rings'], ['B', 'Open / Launch Ship Drydock'],
  ['M', 'Campaign Tactical World Chart'], ['P', 'Co-op Context Tactical Ping'],
  ['Tab', 'Switch command to allied ship'], ['F1', 'Debug vectors & FPS'],
  ['Esc', 'Settings / Close modal'], ['~', 'Developer Telemetry Console'],
];

/** Unified 4-tab Settings modal accessible from Main Menu, HUD (Esc), and Drydock. */
export function SettingsModal({
  context,
  isCampaign = false, isCoop: propsIsCoop = false,
  settings,
  onUpdateSettings,
  onTestAudio,
  onOpenSaves,
  onExitToMenu,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTabId>('audio');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!confirmReset) return;
    const id = window.setTimeout(() => setConfirmReset(false), 3000);
    return () => window.clearTimeout(id);
  }, [confirmReset]);

  const updateAudio = (patch: Partial<GraphicsSettings['audio']>) => {
    onUpdateSettings({ ...settings, audio: { ...settings.audio, ...patch } });
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 text-slate-100 backdrop-blur-sm"
    >
      <CicPanel className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden p-5">
        <header className="flex items-center justify-between pb-3">
          <div>
            <h2 className="cic-title text-xl font-bold text-slate-100">SYSTEM SETTINGS</h2>
            <p className="text-xs text-slate-400">
              {context === 'playing'
                ? (propsIsCoop ? 'Live Co-op Realm • Audio, environment, display & keybindings' : 'Simulation paused • Audio, environment, display & keybindings')
                : 'Audio synthesis, shader atmosphere, accessibility & keybindings'}
            </p>
          </div>
          <CicButton variant="secondary" size="xs" onClick={onClose}>
            Close <span className="cic-kbd ml-1">Esc</span>
          </CicButton>
        </header>

        <CicTabs items={SETTINGS_TABS} value={tab} onChange={setTab} variant="underline" />

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {tab === 'audio' && (
            <>
              <CicSwitch
                label="Mute All Audio"
                description="Silences combat synthesis, ambient surf/storm audio, and workstation cues."
                checked={settings.audio.muted}
                onChange={(muted) => updateAudio({ muted })}
              />
              <div className="space-y-3 rounded border border-slate-800/90 bg-slate-950/60 p-3.5">
                <CicSlider
                  label="Master Volume"
                  displayValue={`${Math.round(settings.audio.masterVolume * 100)}%`}
                  value={settings.audio.masterVolume}
                  min={0} max={1} step={0.05}
                  disabled={settings.audio.muted}
                  onChange={(masterVolume) => updateAudio({ masterVolume })}
                />
                <CicSlider
                  label="Combat Weapons & Explosions"
                  displayValue={`${Math.round(settings.audio.sfxVolume * 100)}%`}
                  value={settings.audio.sfxVolume}
                  min={0} max={1} step={0.05}
                  disabled={settings.audio.muted}
                  onChange={(sfxVolume) => updateAudio({ sfxVolume })}
                />
                <CicSlider
                  label="Sea, Rain & Weather Ambience"
                  displayValue={`${Math.round(settings.audio.ambientVolume * 100)}%`}
                  value={settings.audio.ambientVolume}
                  min={0} max={1} step={0.05}
                  disabled={settings.audio.muted}
                  onChange={(ambientVolume) => updateAudio({ ambientVolume })}
                />
                <CicSlider
                  label="Workstation UI Cues"
                  displayValue={`${Math.round(settings.audio.uiVolume * 100)}%`}
                  value={settings.audio.uiVolume}
                  min={0} max={1} step={0.05}
                  disabled={settings.audio.muted}
                  onChange={(uiVolume) => updateAudio({ uiVolume })}
                />
              </div>
              <div className="flex items-center justify-between rounded border border-slate-800/90 bg-slate-950/50 px-3 py-2 text-xs text-slate-400">
                <span>Zero-asset Web Audio synthesis driven directly by live simulation telemetry.</span>
                <CicButton variant="primary" size="xs" onClick={() => onTestAudio?.()}>
                  Test Audio
                </CicButton>
              </div>
            </>
          )}

          {tab === 'graphics' && (
            <>
              <div className="rounded border border-slate-800/90 bg-slate-950/60 p-3.5 space-y-2">
                <div className="text-xs font-medium text-slate-200">Rendering Quality Preset</div>
                <CicTabs
                  items={QUALITY_OPTIONS}
                  value={settings.quality}
                  onChange={(quality) => onUpdateSettings({ ...settings, quality })}
                  variant="segmented"
                  fullWidth
                />
                <div className="text-[11px] text-slate-400">
                  Controls shader wave octaves, drop-shadow blur, Kelvin wake history, and rain/VFX particle density.
                </div>
              </div>

              <div className="rounded border border-slate-800/90 bg-slate-950/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">Environment &amp; Sea State</span>
                  <CicBadge tone="accent">{settings.environment === 'auto' ? 'Dynamic' : 'Manual'}</CicBadge>
                </div>
                <CicTabs
                  items={ENV_OPTIONS}
                  value={settings.environment}
                  onChange={(environment) => onUpdateSettings({ ...settings, environment })}
                  variant="segmented"
                  size="xs"
                  fullWidth
                />
                <div className="text-[11px] text-slate-400">
                  Auto Cycle transitions Campaign theaters across Clear Day, Golden Dusk, Night Ops, and Storm; Arena defaults to Clear Day unless overridden.
                </div>
              </div>

              <CicSwitch
                label="Reduce Motion & Flashes"
                description="Disables camera shake trauma, zoom punches, and storm lightning flashes."
                checked={settings.reduceMotion}
                onChange={(reduceMotion) => onUpdateSettings({ ...settings, reduceMotion })}
              />
            </>
          )}

          {tab === 'accessibility' && (
            <>
              <CicSwitch
                label="Colorblind Team Palette (Blue / Amber)"
                description="Replaces cyan/orange-red IFF rims and port markers with high-contrast blue vs amber."
                checked={settings.colorblindTeams}
                onChange={(colorblindTeams) => onUpdateSettings({ ...settings, colorblindTeams })}
              />
              <div className="flex items-center justify-between rounded border border-slate-800/90 bg-slate-950/60 px-3 py-2.5 text-xs">
                <span className="text-slate-300">Active IFF Preview</span>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] ${
                    settings.colorblindTeams ? 'border-blue-500/70 bg-blue-950/60 text-blue-200' : 'border-sky-500/70 bg-sky-950/60 text-sky-200'
                  }`}>Allied</span>
                  <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] ${
                    settings.colorblindTeams ? 'border-amber-500/70 bg-amber-950/60 text-amber-200' : 'border-orange-500/70 bg-orange-950/60 text-orange-200'
                  }`}>Hostile</span>
                </div>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-800/90 bg-slate-950/60 px-3 py-2.5 text-xs">
                <span className="text-slate-400">Restore default audio, shader, and display preferences.</span>
                <CicButton
                  variant={confirmReset ? 'hostile' : 'secondary'}
                  size="xs"
                  data-ui-sound="confirm"
                  onClick={() => {
                    if (!confirmReset) { setConfirmReset(true); return; }
                    setConfirmReset(false);
                    onUpdateSettings(DEFAULT_GRAPHICS_SETTINGS);
                  }}
                >
                  {confirmReset ? 'Confirm Reset?' : 'Reset Defaults'}
                </CicButton>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { title: 'Helm & Combat', rows: HELM_CONTROLS },
                { title: 'Navigation & System', rows: SYSTEM_CONTROLS },
              ].map((group) => (
                <div key={group.title} className="rounded border border-slate-800/90 bg-slate-950/60 p-3">
                  <div className="cic-title mb-2 text-xs font-bold text-sky-300">{group.title}</div>
                  <div className="space-y-1.5 text-[11px]">
                    {group.rows.map(([keyLabel, action]) => (
                      <div key={keyLabel} className="flex items-center justify-between gap-2">
                        <span className="cic-kbd shrink-0">{keyLabel}</span>
                        <span className="text-right text-slate-300">{action}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="flex items-center gap-2">
            {context === 'playing' && isCampaign && onOpenSaves !== undefined && (
              <CicButton variant="secondary" size="sm" onClick={onOpenSaves}>
                Campaign Saves
              </CicButton>
            )}
            {context === 'playing' && onExitToMenu !== undefined && (
              <CicButton variant="hostile" size="sm" onClick={onExitToMenu}>
                Exit to Main Menu
              </CicButton>
            )}
          </div>
          <CicButton variant="primary" size="sm" data-ui-sound="confirm" onClick={onClose}>
            {context === 'playing' ? 'Resume Simulation' : 'Done'}
          </CicButton>
        </footer>
      </CicPanel>
    </div>
  );
}
