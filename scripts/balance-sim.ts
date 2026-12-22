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
const SEEDS: readonly number[] = [4242, 7777, 9001];

interface DuelStats {
  winner: 'A' | 'B' | 'T' | 'D';
  ttkS: number;
  hpPct: number;
  ordLaunched: number;
  pdIntercepts: number;
  ordHits: number;
  totalHits: number;
  decoysDeployed: number;
}

function countCellsAndMulti(bp: ShipBlueprint): { cells: number; multi: number; weapons: number } {
  let cells = 0;
  let multi = 0;
  let weapons = 0;
  for (const blk of bp.blocks) {
    const def = getBlockDef(blk.blockId);
    cells += def.gridW * def.gridH;
    if (def.gridW > 1 || def.gridH > 1) multi += 1;
    if (def.weapon !== undefined) weapons += 1;
  }
  return { cells, multi, weapons };
}

function measureTopSpeedMS(bp: ShipBlueprint): { massT: number; topSpeedMS: number } {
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
    return { massT, topSpeedMS: peak };
  } finally {
    world.dispose();
  }
}

function runDuel(bpA: ShipBlueprint, bpB: ShipBlueprint, seed: number): DuelStats {
  const world = new World({ sandbox: false, mode: 'arena', difficulty: 'casual', seed });
  try {
    const a = world.spawnShip(bpA, -95, 0, 0, 'player', true);
    const b = world.spawnShip(bpB, 95, 0, Math.PI, 'enemy', true);
    const maxHpA = a.slots.reduce((s, sl) => s + sl.def.maxHp, 0);
    const maxHpB = b.slots.reduce((s, sl) => s + sl.def.maxHp, 0);

    const seenOrd = new Set<number>();
    const prevOrd = new Set<number>();
    const seenDecoys = new Set<number>();
    let lastSeq = world.getState().visualEvents.latestSeq;
    let pdIntercepts = 0;
    let ordHits = 0;
    let totalHits = 0;

    for (let t = 1; t <= DUEL_MAX_TICKS; t += 1) {
      world.advanceTick();
      const st = world.getState();

      const curOrd = new Set<number>();
      for (let i = 0; i < st.projectiles.length; i += 1) {
        const p = st.projectiles[i];
        if (p === undefined) continue;
        if (p.interceptable) {
          curOrd.add(p.id);
          seenOrd.add(p.id);
        }
      }
      let ordRemoved = 0;
      for (const id of prevOrd) {
        if (!curOrd.has(id)) ordRemoved += 1;
      }
      prevOrd.clear();
      for (const id of curOrd) prevOrd.add(id);

      for (let i = 0; i < st.decoyClouds.length; i += 1) {
        const d = st.decoyClouds[i];
        if (d !== undefined) seenDecoys.add(d.id);
      }

      const ring = st.visualEvents;
      const latest = ring.latestSeq;
      let tickIntercepts = 0;
      let tickHullHits = 0;
      const startSeq = Math.max(lastSeq + 1, latest - ring.capacity + 1);
      for (let seq = startSeq; seq <= latest; seq += 1) {
        const ev = ring.entries[seq % ring.capacity];
        if (ev === undefined || ev.seq !== seq) continue;
        if (ev.kind === 'intercept' && Math.abs(ev.scale - 1.0) < 1e-3) {
          tickIntercepts += 1;
        } else if (ev.kind === 'hull_hit') {
          tickHullHits += 1;
        }
      }
      lastSeq = latest;
      pdIntercepts += tickIntercepts;
      totalHits += tickHullHits;
      const uninterceptedOrd = Math.max(0, ordRemoved - tickIntercepts);
      ordHits += Math.min(tickHullHits, uninterceptedOrd);

      const aAlive = st.ships.find((s) => s.id === a.id);
      const bAlive = st.ships.find((s) => s.id === b.id);
      if (aAlive === undefined || bAlive === undefined) {
        const winShip = aAlive ?? bAlive;
        const winMax = aAlive !== undefined ? maxHpA : maxHpB;
        const winCur = winShip ? winShip.slots.reduce((s, sl) => s + (sl.alive ? sl.hp : 0), 0) : 0;
        return {
          winner: aAlive !== undefined ? 'A' : bAlive !== undefined ? 'B' : 'D',
          ttkS: t * FIXED_DT,
          hpPct: winShip !== undefined ? (winCur / Math.max(1, winMax)) * 100 : 0,
          ordLaunched: seenOrd.size,
          pdIntercepts,
          ordHits,
          totalHits,
          decoysDeployed: seenDecoys.size,
        };
      }
    }
    return {
      winner: 'T',
      ttkS: 90.0,
      hpPct: 0,
      ordLaunched: seenOrd.size,
      pdIntercepts,
      ordHits,
      totalHits,
      decoysDeployed: seenDecoys.size,
    };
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
  console.log('## 1. Speed, Tonnage & Multi-Cell Audit (20 s full throttle)\n');
  console.log('| Blueprint | Faction | Points (P) | Mass (t) | Top Speed (m/s) | Top Speed (kn) | Cells | Multi | Weapons |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const { faction, bp } of catalog) {
    const pts = computeBlueprintPoints(bp);
    const { massT, topSpeedMS } = measureTopSpeedMS(bp);
    const { cells, multi, weapons } = countCellsAndMulti(bp);
    console.log(
      `| \`${bp.id}\` | ${faction} | ${pts} | ${massT.toFixed(1)} | ${topSpeedMS.toFixed(1)} | ${(topSpeedMS * MS_TO_KNOTS).toFixed(1)} | ${cells} | ${multi} | ${weapons} |`,
    );
  }

  const byId = new Map(BUILTIN_BLUEPRINTS.map((b) => [b.id, b]));
  const pairs: ReadonlyArray<readonly [string, string, string]> = [
    ['Starter', 'core:starter_keel', 'soviet:osa_gunboat'],
    ['Starter', 'soviet:osa_gunboat', 'pacific:hayabusa_skiff'],
    ['Starter', 'pacific:hayabusa_skiff', 'core:starter_keel'],
    ['Corvette', 'nato:visby_stealth', 'soviet:grisha_patrol'],
    ['Corvette', 'soviet:grisha_patrol', 'pacific:type056_corvette'],
    ['Corvette', 'pacific:type056_corvette', 'nato:visby_stealth'],
    ['Destroyer', 'nato:aegis_destroyer', 'soviet:sovremenny_dd'],
    ['Destroyer', 'soviet:sovremenny_dd', 'pacific:sejong_aegis'],
    ['Destroyer', 'pacific:sejong_aegis', 'nato:aegis_destroyer'],
    ['Cruiser', 'nato:ticonderoga_cruiser', 'soviet:kirov_battlecruiser'],
    ['Cruiser', 'soviet:kirov_battlecruiser', 'pacific:type055_cruiser'],
    ['Cruiser', 'pacific:type055_cruiser', 'nato:ticonderoga_cruiser'],
  ];

  console.log(`\n## 2. Tier-Matched 3-Seed 1v1 AI Arena Matrix (90 s cap, seeds ${SEEDS.join('/')})\n`);
  console.log('| Tier | Blue (`player`) | Red (`enemy`) | W-L-T | Avg TTK (s) | Win HP% | PD Int% | Ord Share% | Decoys |');
  console.log('|---|---|---|---|---:|---:|---:|---:|---:|');
  let totalTimeouts = 0;
  for (const [tier, idA, idB] of pairs) {
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (a === undefined || b === undefined) continue;
    let wA = 0;
    let wB = 0;
    let wT = 0;
    let sumTtk = 0;
    let sumHp = 0;
    let wins = 0;
    let sumOrd = 0;
    let sumInt = 0;
    let sumOrdHits = 0;
    let sumHits = 0;
    let sumDecoys = 0;
    for (const seed of SEEDS) {
      const r = runDuel(a, b, seed);
      if (r.winner === 'A') { wA += 1; sumHp += r.hpPct; wins += 1; }
      else if (r.winner === 'B') { wB += 1; sumHp += r.hpPct; wins += 1; }
      else { wT += 1; if (r.winner === 'T') totalTimeouts += 1; }
      sumTtk += r.ttkS;
      sumOrd += r.ordLaunched;
      sumInt += r.pdIntercepts;
      sumOrdHits += r.ordHits;
      sumHits += r.totalHits;
      sumDecoys += r.decoysDeployed;
    }
    const avgTtk = (sumTtk / SEEDS.length).toFixed(1);
    const avgHp = wins > 0 ? Math.round(sumHp / wins) : 0;
    const pdPct = sumOrd > 0 ? Math.min(100, Math.round((sumInt / sumOrd) * 100)) : 0;
    const ordPct = sumHits > 0 ? Math.round((sumOrdHits / sumHits) * 100) : 0;
    console.log(
      `| ${tier} | \`${idA}\` | \`${idB}\` | ${wA}-${wB}-${wT} | ${avgTtk} | ${avgHp}% | ${pdPct}% | ${ordPct}% | ${sumDecoys} |`,
    );
  }
  console.log(`\nTotal timeouts: ${totalTimeouts}/${pairs.length * SEEDS.length}\n`);

  if (withMod) resetActiveMods();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
