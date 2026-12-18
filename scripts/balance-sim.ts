import { getBlockDef, getCoopArsenalFactions } from '../src/data/blocks';
import { BUILTIN_BLUEPRINTS } from '../src/data/blueprints';
import { EXAMPLE_MOD_PACK } from '../src/mods/exampleModPack';
import { applyActiveModPacks, resetActiveMods } from '../src/mods/modLoader';
import type { ShipBlueprint } from '../src/schemas/blueprint';
import { computeBlueprintPoints } from '../src/sim/blueprintStats';
import { FIXED_DT } from '../src/sim/constants';
import { initRapier } from '../src/sim/rapier';
import { World } from '../src/sim/world';

const MS_TO_KNOTS = 1.94384;
const TOP_SPEED_TICKS = 1200; // 20 s
const DUEL_MAX_TICKS = 5400; // 90 s

function measureTopSpeedMS(bp: ShipBlueprint): { massT: number; topSpeedMS: number; weaponCount: number } {
  const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', seed: 1001 });
  try {
    const ship = world.spawnShip(bp, 0, 0, 0, 'player', false);
    ship.throttleInput = 1;
    let peak = 0;
    let massT = ship.getView().massT;
    for (let i = 0; i < TOP_SPEED_TICKS; i += 1) {
      world.advanceTick();
      const live = world.getState().ships.find((s) => s.id === ship.id);
      if (live === undefined) break;
      massT = live.massT;
      if (live.speed_MS > peak) peak = live.speed_MS;
    }
    const weaponCount = bp.blocks.filter((b) => getBlockDef(b.blockId).weapon !== undefined).length;
    return { massT, topSpeedMS: peak, weaponCount };
  } finally {
    world.dispose();
  }
}

function runDuel(bpA: ShipBlueprint, bpB: ShipBlueprint, seed = 4242): {
  winner: string; ttkS: number; hpPct: number; pEff: number;
} {
  const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', seed });
  try {
    const a = world.spawnShip(bpA, -95, 0, 0, 'player', true);
    const b = world.spawnShip(bpB, 95, 0, Math.PI, 'enemy', true);
    const maxHpA = a.slots.reduce((s, sl) => s + sl.def.maxHp, 0);
    const maxHpB = b.slots.reduce((s, sl) => s + sl.def.maxHp, 0);
    for (let t = 1; t <= DUEL_MAX_TICKS; t += 1) {
      world.advanceTick();
      const ships = world.getState().ships;
      const aAlive = ships.find((s) => s.id === a.id);
      const bAlive = ships.find((s) => s.id === b.id);
      if (aAlive === undefined || bAlive === undefined) {
        const winShip = aAlive ?? bAlive;
        const winBp = aAlive !== undefined ? bpA : bpB;
        const winMax = aAlive !== undefined ? maxHpA : maxHpB;
        const winCur = winShip ? winShip.slots.reduce((s, sl) => s + (sl.alive ? sl.hp : 0), 0) : 0;
        const losePts = computeBlueprintPoints(aAlive !== undefined ? bpB : bpA);
        const winPts = Math.max(1, computeBlueprintPoints(winBp));
        return {
          winner: winShip !== undefined ? winBp.id : 'DRAW',
          ttkS: Number((t * FIXED_DT).toFixed(1)),
          hpPct: winShip !== undefined ? Math.round((winCur / Math.max(1, winMax)) * 100) : 0,
          pEff: Number((losePts / winPts).toFixed(2)),
        };
      }
    }
    return { winner: 'TIMEOUT (90s)', ttkS: 90.0, hpPct: 0, pEff: 0 };
  } finally {
    world.dispose();
  }
}

async function main(): Promise<void> {
  const withMod = process.argv.includes('--with-mod');
  await initRapier();
  if (withMod) applyActiveModPacks([EXAMPLE_MOD_PACK]);

  const seenIds = new Set<string>();
  const catalog: Array<{ faction: string; bp: ShipBlueprint }> = [];
  for (const pack of getCoopArsenalFactions()) {
    for (const bp of pack.blueprints) {
      if (seenIds.has(bp.id)) continue;
      seenIds.add(bp.id);
      catalog.push({ faction: pack.meta.id, bp });
    }
  }

  console.log(`\n# Draftline Headless Balance Telemetry (${withMod ? 'Base + Nordic Mod' : 'Built-In Arsenals'})\n`);
  console.log('## 1. Speed & Tonnage Audit (20 s full throttle)\n');
  console.log('| Blueprint | Faction | Points (P) | Mass (t) | Top Speed (m/s) | Top Speed (kn) | Weapons |');
  console.log('|---|---:|---:|---:|---:|---:|---:|');
  for (const { faction, bp } of catalog) {
    const pts = computeBlueprintPoints(bp);
    const { massT, topSpeedMS, weaponCount } = measureTopSpeedMS(bp);
    console.log(
      `| \`${bp.id}\` | ${faction} | ${pts} | ${massT.toFixed(1)} | ${topSpeedMS.toFixed(1)} | ${(topSpeedMS * MS_TO_KNOTS).toFixed(1)} | ${weaponCount} |`,
    );
  }

  const byId = new Map(BUILTIN_BLUEPRINTS.map((b) => [b.id, b]));
  const pairs: ReadonlyArray<readonly [string, string, string]> = [
    ['Corvette', 'nato:visby_stealth', 'soviet:tarantul_corvette'],
    ['Corvette', 'soviet:tarantul_corvette', 'pacific:type022_catamaran'],
    ['Corvette', 'pacific:type022_catamaran', 'nato:visby_stealth'],
    ['Destroyer', 'nato:aegis_destroyer', 'soviet:sovremenny_dd'],
    ['Destroyer', 'soviet:sovremenny_dd', 'pacific:sejong_aegis'],
    ['Destroyer', 'pacific:sejong_aegis', 'nato:aegis_destroyer'],
    ['Cruiser', 'nato:ticonderoga_cruiser', 'soviet:kirov_battlecruiser'],
    ['Cruiser', 'soviet:kirov_battlecruiser', 'pacific:type055_cruiser'],
    ['Cruiser', 'pacific:type055_cruiser', 'nato:ticonderoga_cruiser'],
  ];

  console.log('\n## 2. Seeded 1v1 AI Arena Matchups (90 s cap, seed 4242)\n');
  console.log('| Tier | Blue (`player`) | Red (`enemy`) | Winner | TTK (s) | Winner HP% | P-Eff |');
  console.log('|---|---|---|---|---:|---:|---:|');
  for (const [tier, idA, idB] of pairs) {
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (a === undefined || b === undefined) continue;
    const res = runDuel(a, b);
    console.log(`| ${tier} | \`${idA}\` | \`${idB}\` | \`${res.winner}\` | ${res.ttkS} | ${res.hpPct}% | ${res.pEff} |`);
  }

  if (withMod) resetActiveMods();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
