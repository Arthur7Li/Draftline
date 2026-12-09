import { ARENA_SCENARIOS, type ArenaScenarioId } from '../data/arenaScenarios';
import { getAvailableFactions } from '../data/blocks';
import type { ArsenalFactionId } from '../schemas/faction';
import { CicButton } from './theme/CicButton';

interface HudArenaBoxProps {
  readonly scenarioId: ArenaScenarioId;
  readonly enemyFaction: ArsenalFactionId | 'mixed';
  readonly onChangeScenario: (id: ArenaScenarioId) => void;
  readonly onChangeEnemyFaction: (f: ArsenalFactionId | 'mixed') => void;
  readonly onSpawnWave: () => void;
  readonly onRepair: () => void;
}

export function HudArenaBox({
  scenarioId, enemyFaction, onChangeScenario, onChangeEnemyFaction, onSpawnWave, onRepair,
}: HudArenaBoxProps) {
  return (
    <div className="space-y-2 rounded border border-slate-800 bg-slate-950/60 p-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Arena Scenario</div>
      <select value={scenarioId} onChange={(e) => onChangeScenario(e.target.value as ArenaScenarioId)} className="w-full cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 focus:border-sky-400 focus:outline-none">
        {ARENA_SCENARIOS.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
      </select>
      <div className="grid grid-cols-2 gap-1.5">
        <CicButton variant="warn" size="xs" onClick={onSpawnWave}>+4v4 Wave</CicButton>
        <CicButton variant="secondary" size="xs" onClick={onRepair}>Repair Hull</CicButton>
      </div>
      <select value={enemyFaction} onChange={(e) => onChangeEnemyFaction(e.target.value as ArsenalFactionId | 'mixed')} className="w-full cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-amber-200 focus:border-amber-400 focus:outline-none">
        <option value="mixed">Wave Opponent: Mixed 3-Faction</option>
        {getAvailableFactions().map((p) => <option key={p.meta.id} value={p.meta.id}>Wave Opponent: {p.meta.code}</option>)}
      </select>
    </div>
  );
}
