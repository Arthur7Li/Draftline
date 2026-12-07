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
import { CicPanel } from './theme/CicPanel';

interface CampaignSetupScreenProps {
  readonly onBack: () => void;
  readonly onLaunch: (config: CampaignConfig) => void;
}

export function CampaignSetupScreen({ onBack, onLaunch }: CampaignSetupScreenProps) {
  const [config, setConfig] = useState<CampaignConfig>(DEFAULT_CAMPAIGN_CONFIG);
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

  const renderSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    displayValue: string,
    onChange: (next: number) => void,
  ) => (
    <div>
      <div className="mb-0.5 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-slate-300">{label}</span>
        <span className="tabular-nums font-bold text-sky-300">{displayValue}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-sky-400"
      />
    </div>
  );

  const eliteCount = plan.fleets.filter((f) => f.isElite).length;
  const areaKm2 = Math.round(effectiveConfig.worldSizeKm * effectiveConfig.worldSizeKm);

  return (
    <div className="cic-backdrop pointer-events-auto fixed inset-0 flex items-start lg:items-center justify-center overflow-y-auto p-4 text-slate-100">
      <CicPanel className="my-auto grid w-full max-w-5xl gap-5 p-5 lg:grid-cols-[1.08fr_0.92fr]">
        <div className="flex flex-col justify-between gap-3.5">
          <div>
            <div className="flex items-center justify-between border-b border-cic-line/70 pb-2.5">
              <div>
                <h1 className="cic-title text-xl font-bold text-cic-accent-bright">CAMPAIGN WORLD GENERATOR</h1>
                <p className="text-[11px] text-slate-400">Continuous sea-theater scale, environment &amp; ruleset</p>
              </div>
              <CicButton variant="ghost" size="xs" onClick={onBack}>← Menu</CicButton>
            </div>

            <div className="mt-3 space-y-2.5">
              <div>
                <label className="cic-title mb-1 block text-[11px] font-semibold text-slate-300">WORLD SEED</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={config.seed}
                    onChange={(e) => setConfig((c) => ({ ...c, seed: Math.trunc(Number(e.target.value) || 0) }))}
                    className="flex-1 rounded-sm border border-cic-line bg-cic-bg px-3 py-1 text-sm text-sky-200 focus:border-sky-400 focus:outline-none"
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

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="cic-title font-semibold text-slate-300">THEATER SCALE PRESETS</span>
                  {config.worldSizePreset === 'custom' && <CicBadge tone="warn">CUSTOM</CicBadge>}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {WORLD_SIZE_PRESETS.map((p) => (
                    <CicButton
                      key={p.id}
                      variant={config.worldSizePreset === p.id ? 'primary' : 'ghost'}
                      active={config.worldSizePreset === p.id}
                      size="xs"
                      onClick={() => selectPreset(p.id, p.worldSizeKm)}
                    >
                      {p.label}
                    </CicButton>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-sm border border-cic-line/70 bg-cic-bg/75 p-2.5">
                {renderSlider(
                  'World Size (Continuous)', config.worldSizeKm, 3, 24, 0.5,
                  `${config.worldSizeKm.toFixed(1)} km (${areaKm2} km²)`,
                  (v) => {
                    const match = WORLD_SIZE_PRESETS.find((p) => p.worldSizeKm === v);
                    setConfig((c) => ({ ...c, worldSizeKm: v, worldSizePreset: match?.id ?? 'custom' }));
                  },
                )}
                {renderSlider(
                  'Archipelago Density', config.islandScale, 0, 2.5, 0.1,
                  `${Math.round(config.islandScale * 100)}%`,
                  (v) => setConfig((c) => ({ ...c, islandScale: v })),
                )}
                {renderSlider(
                  'Island Mass / Size', config.islandSizeScale, 0.6, 2.0, 0.1,
                  `${Math.round(config.islandSizeScale * 100)}%`,
                  (v) => setConfig((c) => ({ ...c, islandSizeScale: v })),
                )}
                {renderSlider(
                  'Naval Ports', config.portScale, 0.3, 2.5, 0.1,
                  `${Math.round(config.portScale * 100)}%`,
                  (v) => setConfig((c) => ({ ...c, portScale: v })),
                )}
                {renderSlider(
                  'Elite Agents', config.eliteFleetScale, 0, 2.5, 0.1,
                  `${Math.round(config.eliteFleetScale * 100)}%`,
                  (v) => setConfig((c) => ({ ...c, eliteFleetScale: v })),
                )}
                {renderSlider(
                  'Resource Shoals', config.resourceScale, 0.4, 2.0, 0.1,
                  `${Math.round(config.resourceScale * 100)}%`,
                  (v) => setConfig((c) => ({ ...c, resourceScale: v })),
                )}
              </div>

              <div>
                <div className="cic-title mb-1 text-[11px] font-semibold text-slate-300">PLAYABLE FACTION DOCTRINE</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {availableFactions.map((pack) => {
                    const active = effectiveConfig.playerFaction === pack.meta.id;
                    const hex = `#${pack.meta.accentColor.toString(16).padStart(6, '0')}`;
                    return (
                      <button
                        key={pack.meta.id}
                        type="button"
                        onClick={() => setConfig((c) => ({
                          ...c,
                          playerFaction: pack.meta.id,
                          starterShipId: getFactionPack(pack.meta.id).starterShipIds[0] ?? c.starterShipId,
                        }))}
                        className={`cursor-pointer rounded-sm border p-1.5 text-left transition ${
                          active ? 'bg-cic-elevated text-white shadow' : 'border-cic-line/70 bg-cic-bg/80 text-slate-400 hover:text-slate-200'
                        }`}
                        style={active ? { borderColor: hex } : undefined}
                      >
                        <div className="text-[11px] font-bold" style={{ color: hex }}>{pack.meta.code}</div>
                        <div className="text-[10px] font-semibold text-slate-200">{pack.meta.name}</div>
                        <div className="text-[9px] text-slate-400">{pack.meta.playstyleTags.slice(0, 2).join(' • ')}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="cic-title mb-1 text-[11px] font-semibold text-slate-300">DIFFICULTY &amp; PROGRESSION RULES</div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['casual', 'Casual (Normal)', 'Drops 100% R • Sea refits • No FF'],
                    ['hardcore', 'Hardcore (Realistic)', 'FF ON • Port refits • Drops 100% R'],
                  ] as readonly [DifficultyMode, string, string][]).map(([did, title, desc]) => (
                    <button
                      key={did}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, difficulty: did }))}
                      className={`cursor-pointer rounded-sm border p-2 text-left transition ${
                        config.difficulty === did
                          ? did === 'hardcore'
                            ? 'border-red-400 bg-red-950/50 text-red-100'
                            : 'border-emerald-400 bg-emerald-950/50 text-emerald-100'
                          : 'border-cic-line/70 bg-cic-bg/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[10px] opacity-80">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="cic-title mb-1 text-[11px] font-semibold text-slate-300">STARTER GUNBOAT (260 P BUDGET)</div>
                <div className="grid grid-cols-2 gap-2">
                  {starterBps.map((bp) => (
                    <CicButton
                      key={bp.id}
                      variant={effectiveConfig.starterShipId === bp.id ? 'primary' : 'ghost'}
                      active={effectiveConfig.starterShipId === bp.id}
                      size="xs"
                      onClick={() => setConfig((c) => ({ ...c, starterShipId: bp.id }))}
                    >
                      {bp.name} ({bp.blocks.length} blk)
                    </CicButton>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <CicButton variant="ok" size="md" chamfer onClick={() => onLaunch(effectiveConfig)} className="w-full font-bold">
            Launch Campaign →
          </CicButton>
        </div>

        <CicPanel topAccent={false} className="flex flex-col justify-between p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="cic-title font-semibold text-cic-accent">LIVE TACTICAL CHART PREVIEW</span>
              <span className="text-[11px] text-slate-400">
                {(plan.halfWidth_M * 2 / 1000).toFixed(1)} km × {(plan.halfHeight_M * 2 / 1000).toFixed(1)} km
              </span>
            </div>
            <canvas
              ref={canvasRef}
              width={380}
              height={380}
              className="mx-auto block aspect-square w-full max-w-[380px] rounded-sm border border-cic-line/80"
            />
          </div>

          <div className="mt-3 space-y-2 text-[11px]">
            <div className="grid grid-cols-4 gap-1.5 rounded-sm border border-cic-line/70 bg-cic-bg/80 p-2 text-center">
              <div><div className="text-slate-400">Islands</div><div className="font-bold text-slate-100">{plan.islands.length}</div></div>
              <div><div className="text-slate-400">Ports</div><div className="font-bold text-sky-300">{plan.ports.length}</div></div>
              <div><div className="text-slate-400">Elites</div><div className="font-bold text-yellow-300">{eliteCount}</div></div>
              <div><div className="text-slate-400">Shoals</div><div className="font-bold text-emerald-300">{plan.shoals.length}</div></div>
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
