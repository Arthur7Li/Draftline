import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_CAMPAIGN_CONFIG,
  WORLD_SIZE_SPECS,
  type CampaignConfig,
  type DensityLevel,
  type DifficultyMode,
  type StarterShipId,
  type WorldSizeId,
} from '../schemas/campaign';
import { generateCampaignWorld } from '../sim/campaignGenerator';

interface CampaignSetupScreenProps {
  readonly onBack: () => void;
  readonly onLaunch: (config: CampaignConfig) => void;
}

const DENSITY_OPTIONS: readonly { readonly id: DensityLevel; readonly label: string }[] = [
  { id: 'low', label: 'Sparse' },
  { id: 'medium', label: 'Standard' },
  { id: 'high', label: 'Rich' },
];

export function CampaignSetupScreen({ onBack, onLaunch }: CampaignSetupScreenProps) {
  const [config, setConfig] = useState<CampaignConfig>(DEFAULT_CAMPAIGN_CONFIG);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plan = useMemo(() => generateCampaignWorld(config), [config]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const size = canvas.width;
    const pad = 16;
    const half = plan.halfWidth_M;
    const scale = (size - pad * 2) / (half * 2);
    const toPx = (x: number, y: number): [number, number] => [size * 0.5 + x * scale, size * 0.5 + y * scale];

    ctx.fillStyle = '#07111a';
    ctx.fillRect(0, 0, size, size);

    // Threat ring guides
    for (const frac of [0.42, 0.72, 1.0]) {
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, half * frac * scale, 0, Math.PI * 2);
      ctx.strokeStyle = frac > 0.9 ? '#1e3a5f' : 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Outer theater border
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

    // Archipelago islands
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.8;
    for (const isl of plan.islands) {
      const [ix, iy] = toPx(isl.x_M, isl.y_M);
      ctx.beginPath();
      ctx.arc(ix, iy, Math.max(1.8, isl.radius_M * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Roaming Elite Agent patrol routes + diamonds
    for (const f of plan.fleets) {
      if (!f.isElite) continue;
      ctx.beginPath();
      f.patrolWaypoints.forEach((wp, idx) => { const [wx, wy] = toPx(wp.x_M, wp.y_M); if (idx === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy); });
      ctx.closePath();
      ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
      const [fx, fy] = toPx(f.x_M, f.y_M);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(fx, fy - 4.5); ctx.lineTo(fx + 4.5, fy); ctx.lineTo(fx, fy + 4.5); ctx.lineTo(fx - 4.5, fy);
      ctx.closePath(); ctx.fill();
    }

    // Naval Ports
    for (const port of plan.ports) {
      const [px, py] = toPx(port.x_M, port.y_M);
      const color = port.faction === 'player' ? '#38bdf8' : port.faction === 'neutral' ? '#f59e0b' : '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(5, port.radius_M * scale), 0, Math.PI * 2);
      ctx.fillStyle = `${color}22`;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = port.isHomePort ? 2 : 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, port.isHomePort ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }, [plan]);

  const randomizeSeed = () => {
    setConfig((c) => ({ ...c, seed: Math.floor(100000 + Math.random() * 899999) }));
  };

  const renderDensityRow = (
    label: string,
    value: DensityLevel,
    onChange: (next: DensityLevel) => void,
    labels: readonly [string, string, string] = ['Sparse', 'Standard', 'Rich'],
  ) => (
    <div>
      <div className="mb-1 text-[11px] font-semibold text-slate-300">{label}</div>
      <div className="grid grid-cols-3 gap-1.5">
        {DENSITY_OPTIONS.map((opt, idx) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`cursor-pointer rounded border px-2 py-1 text-xs font-medium ${
              value === opt.id
                ? 'border-sky-400 bg-sky-900/60 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            {labels[idx] ?? opt.label}
          </button>
        ))}
      </div>
    </div>
  );

  const eliteCount = plan.fleets.filter((f) => f.isElite).length;

  return (
    <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/92 p-4 font-mono text-slate-100">
      <div className="grid w-full max-w-5xl gap-6 rounded-xl border border-slate-700/80 bg-slate-900/90 p-6 shadow-2xl backdrop-blur-md lg:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h1 className="text-xl font-bold tracking-wider text-sky-300">CAMPAIGN WORLD GENERATOR</h1>
                <p className="text-[11px] text-slate-400">Configure procedural sea theater, environment & ruleset</p>
              </div>
              <button
                type="button"
                onClick={onBack}
                className="cursor-pointer rounded border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-300 hover:bg-slate-700"
              >
                ← Menu
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-300">WORLD SEED</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={config.seed}
                    onChange={(e) => setConfig((c) => ({ ...c, seed: Math.trunc(Number(e.target.value) || 0) }))}
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-sky-200 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={randomizeSeed}
                    className="cursor-pointer rounded border border-cyan-700/70 bg-cyan-950/60 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/70"
                  >
                    Randomize
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold text-slate-300">WORLD SIZE</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['compact', 'standard', 'vast'] as const satisfies readonly WorldSizeId[]).map((sid) => {
                    const spec = WORLD_SIZE_SPECS[sid];
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setConfig((c) => ({ ...c, worldSize: sid }))}
                        className={`cursor-pointer rounded border px-2 py-1.5 text-xs font-semibold ${
                          config.worldSize === sid
                            ? 'border-sky-400 bg-sky-900/60 text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {renderDensityRow('ISLANDS & ARCHIPELAGOS', config.islandDensity, (v) => setConfig((c) => ({ ...c, islandDensity: v })), ['Open Sea', 'Archipelago', 'Dense'])}
              {renderDensityRow('NAVAL PORTS', config.portDensity, (v) => setConfig((c) => ({ ...c, portDensity: v })))}
              {renderDensityRow('ELITE ROAMING FLEETS ("AGENTS")', config.eliteFleetDensity, (v) => setConfig((c) => ({ ...c, eliteFleetDensity: v })), ['Low', 'Standard', 'High'])}

              <div>
                <div className="mb-1 text-[11px] font-semibold text-slate-300">DIFFICULTY & COMBAT RULES</div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['casual', 'Casual (Normal)', 'Standard repairs • No Friendly Fire'],
                    ['hardcore', 'Hardcore (Realistic)', 'Friendly Fire ON • Harsh realistic base'],
                  ] as readonly [DifficultyMode, string, string][]).map(([did, title, desc]) => (
                    <button
                      key={did}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, difficulty: did }))}
                      className={`cursor-pointer rounded border p-2 text-left transition ${
                        config.difficulty === did
                          ? did === 'hardcore'
                            ? 'border-red-400 bg-red-950/50 text-red-100'
                            : 'border-emerald-400 bg-emerald-950/50 text-emerald-100'
                          : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[10px] opacity-80">{desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold text-slate-300">STARTER GUNBOAT</div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['core:gunboat_striker', 'Gunboat Striker (25 blk)'],
                    ['core:starter_keel', 'Starter Keel (15 blk)'],
                  ] as readonly [StarterShipId, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, starterShipId: id }))}
                      className={`cursor-pointer rounded border px-2.5 py-1.5 text-xs font-medium ${
                        config.starterShipId === id
                          ? 'border-sky-400 bg-sky-900/60 text-sky-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onLaunch(config)}
            className="w-full cursor-pointer rounded bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-emerald-500"
          >
            Launch Campaign →
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/80 p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-sky-300">LIVE TACTICAL CHART PREVIEW</span>
              <span className="text-[11px] text-slate-400">
                {plan.halfWidth_M * 2}m × {plan.halfHeight_M * 2}m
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
            <div className="grid grid-cols-3 gap-2 rounded border border-slate-800 bg-slate-900/70 p-2 text-center">
              <div><div className="text-slate-400">Islands</div><div className="font-bold text-slate-100">{plan.islands.length}</div></div>
              <div><div className="text-slate-400">Naval Ports</div><div className="font-bold text-sky-300">{plan.ports.length}</div></div>
              <div><div className="text-slate-400">Elite Agents</div><div className="font-bold text-yellow-300">{eliteCount}</div></div>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400">
              <span><span className="text-sky-400">●</span> Allied Harbor</span>
              <span><span className="text-amber-400">●</span> Neutral Port</span>
              <span><span className="text-red-400">●</span> Enemy Port</span>
              <span><span className="text-yellow-400">◆</span> Elite Agent Route</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
