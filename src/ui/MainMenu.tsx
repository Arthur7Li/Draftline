import { useState } from 'react';
import { getAvailableFactions } from '../data/blocks';
import type { DifficultyMode } from '../schemas/campaign';

interface MainMenuProps {
  readonly onSelectCampaign: () => void;
  readonly onStartArena: (difficulty: DifficultyMode) => void;
}

export function MainMenu({ onSelectCampaign, onStartArena }: MainMenuProps) {
  const [arenaDifficulty, setArenaDifficulty] = useState<DifficultyMode>('casual');

  return (
    <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/92 p-6 font-mono text-slate-100">
      <div className="w-full max-w-4xl rounded-xl border border-slate-700/80 bg-slate-900/90 p-8 shadow-2xl backdrop-blur-md">
        <header className="border-b border-slate-800 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-3xl font-bold tracking-wider text-sky-300">DRAFTLINE</h1>
              <p className="mt-1 text-xs text-slate-400">
                Modular 2D Modern Naval Warship Builder & Fleet Combat
              </p>
            </div>
            <span className="rounded border border-sky-500/40 bg-sky-950/60 px-3 py-1 text-xs font-semibold text-sky-200">
              ARSENALS: {getAvailableFactions().map((p) => p.meta.code).join(' • ')}
            </span>
          </div>
        </header>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <section className="flex flex-col justify-between rounded-lg border border-sky-600/60 bg-slate-950/75 p-5 shadow-lg">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-sky-300">CAMPAIGN MODE</h2>
                <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                  M4d • 3 FACTIONS
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Start from your chosen faction&apos;s Home Harbor across a procedurally generated sea theater. Explore archipelagos, capture specialized Naval Ports, reverse-engineer rival hardware, and customize your flagship in Drydock.
              </p>
              <ul className="mt-3 space-y-1 text-[11px] text-slate-400">
                <li>• 3 Asymmetric Factions, World Seed & Theater Size (3 – 24 km)</li>
                <li>• Casual (Normal) & Hardcore (Realistic • Friendly Fire ON)</li>
                <li>• Live Tactical Chart (M), Port Repair Aura & Re-Possession (Tab)</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onSelectCampaign}
              className="mt-5 w-full cursor-pointer rounded bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500"
            >
              Configure Campaign World →
            </button>
          </section>

          <section className="flex flex-col justify-between rounded-lg border border-slate-700 bg-slate-950/75 p-5 shadow-lg">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-orange-300">ARENA MODE</h2>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  COMBAT SANDBOX
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Jump straight into a bounded 360 m × 260 m fleet test range. Spawn custom warships on either team, spawn skirmish waves, bind weapons, and stress-test hull fracture physics.
              </p>
              <div className="mt-4">
                <div className="mb-1.5 text-[10px] font-semibold text-slate-400">ARENA RULESET</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setArenaDifficulty('casual')}
                    className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-semibold ${
                      arenaDifficulty === 'casual'
                        ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Casual (FF Off)
                  </button>
                  <button
                    type="button"
                    onClick={() => setArenaDifficulty('hardcore')}
                    className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-semibold ${
                      arenaDifficulty === 'hardcore'
                        ? 'border-red-400 bg-red-950/60 text-red-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hardcore (FF On)
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onStartArena(arenaDifficulty)}
              className="mt-5 w-full cursor-pointer rounded border border-orange-500/70 bg-orange-950/70 px-4 py-2.5 text-sm font-semibold text-orange-200 transition hover:bg-orange-900/80"
            >
              Launch Arena Sandbox →
            </button>
          </section>
        </div>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-[11px] text-slate-400">
          <span>Helm: WASD / Arrows • Weapons: LMB / RMB / Space / R • Edge-Pan + C Follow</span>
          <span>Drydock: B • Bind Mode: K • World Chart: M • Switch Ally: Tab</span>
        </footer>
      </div>
    </div>
  );
}
