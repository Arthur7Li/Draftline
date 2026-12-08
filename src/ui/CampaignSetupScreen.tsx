import { useEffect, useMemo, useRef, useState } from 'react';
import { getAvailableFactions, getFactionPack, getFactionStarterBlueprints } from '../data/blocks';
import { BUILTIN_BLUEPRINTS } from '../data/blueprints';
import {
  DEFAULT_CAMPAIGN_CONFIG,
  WORLD_SIZE_PRESETS,
  type CampaignConfig,
  type DifficultyMode,
  type WorldSizePresetId,
} from '../schemas/campaign';
import { generateCampaignWorld } from '../sim/campaignGenerator';
import { drawCampaignPreview } from './CampaignPreviewCanvas';
import { CicBadge } from './theme/CicBadge';
import { CicButton } from './theme/CicButton';
import { CicSlider } from './theme/CicControls';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

type SetupTabId = 'doctrine' | 'geography';

const SETUP_TABS: readonly CicTabItem<SetupTabId>[] = [
  { id: 'doctrine', label: 'Doctrine & Rules' },
  { id: 'geography', label: 'Theater Geography' },
];

interface CampaignSetupScreenProps {
  readonly onBack: () => void;
  readonly onLaunch: (config: CampaignConfig) => void;
}

export function CampaignSetupScreen({ onBack, onLaunch }: CampaignSetupScreenProps) {
  const [config, setConfig] = useState<CampaignConfig>(DEFAULT_CAMPAIGN_CONFIG);
  const [tab, setTab] = useState<SetupTabId>('doctrine');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const availableFactions = getAvailableFactions();
  const safeFaction = availableFactions.some((f) => f.meta.id === config.playerFaction)
    ? config.playerFaction
    : (availableFactions[0]?.meta.id ?? 'nato');
  const starterBps = getFactionStarterBlueprints(safeFaction, BUILTIN_BLUEPRINTS);
  const safeStarterId = starterBps.some((b) => b.id === config.starterShipId)
    ? config.starterShipId
    : (starterBps[0]?.id ?? getFactionPack(safeFaction).starterShipIds[0] ?? config.starterShipId);
  const effectiveConfig: CampaignConfig = (safeFaction === config.playerFaction && safeStarterId === config.starterShipId)
    ? config
    : { ...config, playerFaction: safeFaction, starterShipId: safeStarterId };
  const plan = useMemo(() => generateCampaignWorld(effectiveConfig), [effectiveConfig]);

  useEffect(() => {
    if (canvasRef.current !== null) drawCampaignPreview(canvasRef.current, plan);
  }, [plan]);

  const selectPreset = (presetId: Exclude<WorldSizePresetId, 'custom'>, worldSizeKm: number) => {
    setConfig((c) => ({ ...c, worldSizePreset: presetId, worldSizeKm }));
  };

  const presetItems: CicTabItem<Exclude<WorldSizePresetId, 'custom'>>[] = WORLD_SIZE_PRESETS.map((p) => ({
    id: p.id,
    label: p.label,
  }));
  const starterItems: CicTabItem<string>[] = starterBps.map((bp) => ({
    id: bp.id,
    label: `${bp.name} (${bp.blocks.length})`,
  }));

  const eliteCount = plan.fleets.filter((f) => f.isElite).length;
  const areaKm2 = Math.round(effectiveConfig.worldSizeKm * effectiveConfig.worldSizeKm);

  return (
    <div className="cic-backdrop pointer-events-auto fixed inset-0 flex items-start md:items-center justify-center overflow-y-auto p-4 text-slate-100">
      <CicPanel className="my-auto grid w-full max-w-5xl gap-5 p-5 md:grid-cols-[1.08fr_0.92fr]">
        <div className="flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between pb-2.5">
              <div>
                <h1 className="cic-title text-xl font-bold text-slate-100">CAMPAIGN GENERATOR</h1>
                <p className="text-xs text-slate-400">Configure naval doctrine, difficulty rules, and sea theater</p>
              </div>
              <CicButton variant="secondary" size="xs" onClick={onBack}>Back to Menu</CicButton>
            </div>

            <CicTabs items={SETUP_TABS} value={tab} onChange={setTab} variant="underline" fullWidth />

            {tab === 'doctrine' && (
              <div className="mt-3.5 space-y-3">
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-slate-300">Playable Faction Doctrine</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {availableFactions.map((pack) => {
                      const active = effectiveConfig.playerFaction === pack.meta.id;
                      const hex = `#${pack.meta.accentColor.toString(16).padStart(6, '0')}`;
                      return (
                        <button
                          key={pack.meta.id}
                          type="button"
                          data-ui-sound="tab"
                          onClick={() => setConfig((c) => ({
                            ...c,
                            playerFaction: pack.meta.id,
                            starterShipId: getFactionPack(pack.meta.id).starterShipIds[0] ?? c.starterShipId,
                          }))}
                          className={`cursor-pointer rounded border p-2 text-left transition ${
                            active ? 'bg-slate-800/90 text-white shadow' : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:text-slate-200'
                          }`}
                          style={active ? { borderColor: hex } : undefined}
                        >
                          <div className="text-[11px] font-bold" style={{ color: hex }}>{pack.meta.code}</div>
                          <div className="text-[11px] font-semibold text-slate-200">{pack.meta.name}</div>
                          <div className="text-[10px] text-slate-400">{pack.meta.playstyleTags.slice(0, 2).join(' • ')}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-slate-300">Difficulty &amp; Progression Rules</div>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      ['casual', 'Casual (Normal)', 'Drops 100% R • Sea refits • No FF'],
                      ['hardcore', 'Hardcore (Realistic)', 'FF ON • Port refits • Drops 100% R'],
                    ] as readonly [DifficultyMode, string, string][]).map(([did, title, desc]) => (
                      <button
                        key={did}
                        type="button"
                        data-ui-sound="tab"
                        onClick={() => setConfig((c) => ({ ...c, difficulty: did }))}
                        className={`cursor-pointer rounded border p-2.5 text-left transition ${
                          config.difficulty === did
                            ? did === 'hardcore'
                              ? 'border-red-400/80 bg-red-950/45 text-red-100'
                              : 'border-emerald-400/80 bg-emerald-950/45 text-emerald-100'
                            : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold">{title}</div>
                        <div className="text-[10px] opacity-85">{desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-slate-300">Starter Gunboat (260 P Budget)</div>
                  <CicTabs
                    items={starterItems}
                    value={effectiveConfig.starterShipId}
                    onChange={(starterShipId) => setConfig((c) => ({ ...c, starterShipId }))}
                    variant="segmented"
                    size="xs"
                    fullWidth
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-300">Theater World Seed</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={config.seed}
                      onChange={(e) => setConfig((c) => ({ ...c, seed: Math.trunc(Number(e.target.value) || 0) }))}
                      className="font-mono flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-1 text-sm text-sky-200 focus:border-sky-400 focus:outline-none"
                    />
                    <CicButton
                      variant="secondary"
                      size="xs"
                      onClick={() => setConfig((c) => ({ ...c, seed: Math.floor(100000 + Math.random() * 899999) }))}
                    >
                      Randomize
                    </CicButton>
                  </div>
                </div>
              </div>
            )}

            {tab === 'geography' && (
              <div className="mt-3.5 space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-300">Theater Scale Presets</span>
                    {config.worldSizePreset === 'custom' && <CicBadge tone="warn">CUSTOM</CicBadge>}
                  </div>
                  <CicTabs
                    items={presetItems}
                    value={config.worldSizePreset === 'custom' ? 'theater' : config.worldSizePreset}
                    onChange={(id) => {
                      const found = WORLD_SIZE_PRESETS.find((p) => p.id === id);
                      if (found !== undefined) selectPreset(found.id, found.worldSizeKm);
                    }}
                    variant="segmented"
                    size="xs"
                    fullWidth
                  />
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded border border-slate-800 bg-slate-950/65 p-3">
                  <CicSlider
                    label="World Size"
                    value={config.worldSizeKm} min={3} max={24} step={0.5}
                    displayValue={`${config.worldSizeKm.toFixed(1)} km (${areaKm2} km²)`}
                    onChange={(v) => {
                      const match = WORLD_SIZE_PRESETS.find((p) => p.worldSizeKm === v);
                      setConfig((c) => ({ ...c, worldSizeKm: v, worldSizePreset: match?.id ?? 'custom' }));
                    }}
                  />
                  <CicSlider
                    label="Archipelago Density"
                    value={config.islandScale} min={0} max={2.5} step={0.1}
                    displayValue={`${Math.round(config.islandScale * 100)}%`}
                    onChange={(islandScale) => setConfig((c) => ({ ...c, islandScale }))}
                  />
                  <CicSlider
                    label="Island Mass / Size"
                    value={config.islandSizeScale} min={0.6} max={2.0} step={0.1}
                    displayValue={`${Math.round(config.islandSizeScale * 100)}%`}
                    onChange={(islandSizeScale) => setConfig((c) => ({ ...c, islandSizeScale }))}
                  />
                  <CicSlider
                    label="Naval Ports"
                    value={config.portScale} min={0.3} max={2.5} step={0.1}
                    displayValue={`${Math.round(config.portScale * 100)}%`}
                    onChange={(portScale) => setConfig((c) => ({ ...c, portScale }))}
                  />
                  <CicSlider
                    label="Elite Agents"
                    value={config.eliteFleetScale} min={0} max={2.5} step={0.1}
                    displayValue={`${Math.round(config.eliteFleetScale * 100)}%`}
                    onChange={(eliteFleetScale) => setConfig((c) => ({ ...c, eliteFleetScale }))}
                  />
                  <CicSlider
                    label="Resource Shoals"
                    value={config.resourceScale} min={0.4} max={2.0} step={0.1}
                    displayValue={`${Math.round(config.resourceScale * 100)}%`}
                    onChange={(resourceScale) => setConfig((c) => ({ ...c, resourceScale }))}
                  />
                </div>
              </div>
            )}
          </div>

          <CicButton variant="ok" size="md" onClick={() => onLaunch(effectiveConfig)} className="w-full font-semibold">
            Launch Campaign Operation
          </CicButton>
        </div>

        <CicPanel topAccent={false} className="flex flex-col justify-between p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="cic-title font-semibold text-sky-300">LIVE TACTICAL CHART PREVIEW</span>
              <span className="font-mono text-[11px] text-slate-400">
                {(plan.halfWidth_M * 2 / 1000).toFixed(1)} km × {(plan.halfHeight_M * 2 / 1000).toFixed(1)} km
              </span>
            </div>
            <canvas
              ref={canvasRef}
              width={380}
              height={380}
              className="mx-auto block aspect-square w-full max-w-[380px] rounded border border-slate-800"
            />
          </div>

          <div className="mt-3 space-y-2 text-[11px]">
            <div className="grid grid-cols-4 gap-1.5 rounded border border-slate-800 bg-slate-950/75 p-2 text-center">
              <div><div className="text-slate-400">Islands</div><div className="font-mono font-bold text-slate-100">{plan.islands.length}</div></div>
              <div><div className="text-slate-400">Ports</div><div className="font-mono font-bold text-sky-300">{plan.ports.length}</div></div>
              <div><div className="text-slate-400">Elites</div><div className="font-mono font-bold text-yellow-300">{eliteCount}</div></div>
              <div><div className="text-slate-400">Shoals</div><div className="font-mono font-bold text-emerald-300">{plan.shoals.length}</div></div>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400">
              <span><span className="text-sky-400">●</span> Allied • <span className="text-amber-400">●</span> Neutral • <span className="text-red-400">●</span> Enemy</span>
              <span>◎ HQ • ■ Def • ◆ Trade • ▲ Yard</span>
              <span><span className="text-emerald-400">●</span> Shoals • <span className="text-yellow-400">◆</span> Elites</span>
            </div>
          </div>
        </CicPanel>
      </CicPanel>
    </div>
  );
}
