import { applyRuntimeBlueprints, BASE_CORE_BLUEPRINTS } from '../data/blueprints';
import { DIR_DX, DIR_DY, getSolidFaces, OPPOSITE_DIR } from '../data/blocks';
import {
  applyRuntimeFactionOverlay, BASE_FACTION_PACKS, COOP_FACTION_PACKS,
  type FactionPack, type HomePortLayoutSpec,
} from '../data/factions/index';
import { BlockDefSchema, type BlockDef } from '../schemas/block';
import { isCoreBlockId, ShipBlueprintSchema, type ShipBlueprint } from '../schemas/blueprint';
import { ModPackSchema, type ModFactionInput, type ModPack } from '../schemas/mod';
import { packGridCoord } from '../sim/shipTypes';

export interface ModDiagnostic {
  readonly modId: string;
  readonly ok: boolean;
  readonly error: string | null;
}

export interface ModLoadReport {
  readonly activeModIds: readonly string[];
  readonly diagnostics: readonly ModDiagnostic[];
  readonly registryRevision: number;
}

export interface SaveModCompatibility {
  readonly status: 'ok' | 'disabled_mods' | 'missing_mods';
  readonly disabledIds: readonly string[];
  readonly missingIds: readonly string[];
}

let activeModIds: string[] = [];

export function getActiveModIds(): readonly string[] {
  return activeModIds;
}

export function parseModPackJson(
  raw: string,
): { readonly ok: true; readonly pack: ModPack } | { readonly ok: false; readonly error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
  const res = ModPackSchema.safeParse(parsed);
  if (!res.success) {
    const first = res.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.') || 'mod'}: ${first.message}` : 'Invalid mod manifest.' };
  }
  return { ok: true, pack: res.data };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Partial<T>;
}

function hasDisconnectedCells(bp: ShipBlueprint, blocksById: ReadonlyMap<string, BlockDef>): boolean {
  const map = new Map<number, { gx: number; gy: number; solid: readonly [boolean, boolean, boolean, boolean] }>();
  for (const c of bp.blocks) {
    const def = blocksById.get(c.blockId);
    if (def === undefined) return true;
    map.set(packGridCoord(c.gx, c.gy), { gx: c.gx, gy: c.gy, solid: getSolidFaces(def.shape, c.rotation) });
  }
  const visited = new Set<number>([packGridCoord(0, 0)]);
  const queue = [packGridCoord(0, 0)];
  for (let head = 0; head < queue.length; head += 1) {
    const curKey = queue[head];
    const cur = curKey !== undefined ? map.get(curKey) : undefined;
    if (cur === undefined) continue;
    for (let d = 0; d < 4; d += 1) {
      if (!cur.solid[d]) continue;
      const dx = DIR_DX[d]; const dy = DIR_DY[d]; const opp = OPPOSITE_DIR[d];
      if (dx === undefined || dy === undefined || opp === undefined) continue;
      const nKey = packGridCoord(cur.gx + dx, cur.gy + dy);
      if (visited.has(nKey)) continue;
      const n = map.get(nKey);
      if (n !== undefined && n.solid[opp]) { visited.add(nKey); queue.push(nKey); }
    }
  }
  return visited.size !== bp.blocks.length;
}

function buildHomePortLayoutFromMod(f: ModFactionInput, blocksById: ReadonlyMap<string, BlockDef>): HomePortLayoutSpec {
  const doc = f.portDoctrine;
  if (doc.homeMountsByTier !== undefined) {
    return {
      baseRadius_M: doc.homeRadius_M, citadelRadius_M: 15.5, innerTurretRing_M: 15.5, outerTurretRing_M: 34,
      citadelStyle: doc.citadelStyle, mountsByTier: doc.homeMountsByTier,
    };
  }
  const makeTier = (ids: readonly string[], outerCount: number) => {
    const pdIds = ids.filter((id) => blocksById.get(id)?.weapon?.pointDefense === true);
    const antiShipIds = ids.filter((id) => blocksById.get(id)?.weapon?.pointDefense !== true);
    const innerPool = pdIds.length > 0 ? pdIds : ids;
    const outerPool = antiShipIds.length > 0 ? antiShipIds : ids;
    const out: Array<{ blockId: string; ring: 'inner' | 'outer'; angleRad: number }> = [];
    const innerCount = outerCount >= 4 && innerPool.length > 1 ? 2 : 1;
    for (let k = 0; k < innerCount; k += 1) {
      const innerId = innerPool[k % innerPool.length];
      if (innerId !== undefined) out.push({ blockId: innerId, ring: 'inner', angleRad: (k / innerCount) * Math.PI * 2 });
    }
    for (let k = 0; k < outerCount; k += 1) {
      const outerId = outerPool[k % outerPool.length];
      if (outerId !== undefined) out.push({ blockId: outerId, ring: 'outer', angleRad: (k / outerCount) * Math.PI * 2 + Math.PI * 0.25 });
    }
    return out;
  };
  return {
    baseRadius_M: doc.homeRadius_M, citadelRadius_M: 15.5, innerTurretRing_M: 15.5, outerTurretRing_M: 34,
    citadelStyle: doc.citadelStyle,
    mountsByTier: { 1: makeTier(doc.homeTurretBlockIds[1], 2), 2: makeTier(doc.homeTurretBlockIds[2], 4), 3: makeTier(doc.homeTurretBlockIds[3], 4) },
  };
}

function mergeFactionPack(
  input: ModFactionInput,
  bpsById: ReadonlyMap<string, ShipBlueprint>,
  blocksById: ReadonlyMap<string, BlockDef>,
): FactionPack {
  const checkWeaponBlock = (id: string) => {
    const d = blocksById.get(id);
    if (d === undefined || d.weapon === undefined) throw new Error(`Faction "${input.meta.id}" turret "${id}" missing or non-weapon`);
  };
  const checkBp = (id: string) => {
    if (!bpsById.has(id)) throw new Error(`Faction "${input.meta.id}" references unknown blueprint "${id}"`);
  };
  const coreDef = blocksById.get(input.coreBlockId);
  if (coreDef === undefined || !isCoreBlockId(coreDef.id) || coreDef.category !== 'core' || coreDef.faction !== input.meta.id || coreDef.unlockCost !== 0) {
    throw new Error(`Faction "${input.meta.id}" coreBlockId "${input.coreBlockId}" invalid`);
  }
  for (const id of input.starterShipIds) {
    checkBp(id);
    const bp = bpsById.get(id);
    if (bp === undefined) continue;
    let pts = 0;
    for (const c of bp.blocks) {
      const def = blocksById.get(c.blockId);
      if (def === undefined || def.unlockCost !== 0) throw new Error(`Starter "${id}" uses locked block "${c.blockId}"`);
      pts += def.pointCost;
    }
    if (pts > 260) throw new Error(`Starter "${id}" exceeds 260 P budget (${pts} P)`);
  }
  checkBp(input.harvesterBlueprintId);
  checkBp(input.portDoctrine.alliedPatrolBlueprintId);
  for (const id of input.arenaWaveIds) checkBp(id);
  const doc = input.portDoctrine;
  if (doc.homeMountsByTier !== undefined) {
    for (const t of [1, 2, 3] as const) for (const m of doc.homeMountsByTier[t]) checkWeaponBlock(m.blockId);
  }
  for (const t of [1, 2, 3] as const) {
    for (const id of doc.homeTurretBlockIds[t]) checkWeaponBlock(id);
    for (const id of doc.defenseTurretBlockIds[t]) checkWeaponBlock(id);
    const rosters = [...doc.shipyardRosters[t], ...doc.garrisonRosters[t], ...doc.eliteRosters[t], ...(doc.convoyEscortByTier?.[t] ? [doc.convoyEscortByTier[t]] : []), ...(doc.counterAttackRosters?.[t] ?? [])];
    for (const r of rosters) for (const id of r) checkBp(id);
  }

  const packBps = Array.from(bpsById.values()).filter((bp) => {
    const core = bp.blocks.find((blk) => blk.gx === 0 && blk.gy === 0);
    return core !== undefined && blocksById.get(core.blockId)?.faction === input.meta.id;
  });

  return {
    meta: input.meta, coreBlockId: input.coreBlockId,
    blocks: Array.from(blocksById.values()).filter((d) => d.faction === input.meta.id),
    blueprints: packBps, starterShipIds: input.starterShipIds, harvesterBlueprintId: input.harvesterBlueprintId,
    arenaWaveIds: input.arenaWaveIds.length > 0 ? input.arenaWaveIds : input.starterShipIds,
    portDoctrine: {
      id: input.meta.id, homePort: buildHomePortLayoutFromMod(input, blocksById),
      homeTurretBlockIds: doc.homeTurretBlockIds, defenseTurretBlockIds: doc.defenseTurretBlockIds, turretHpByTier: doc.turretHpByTier,
      harvesterBlueprintId: input.harvesterBlueprintId, alliedPatrolBlueprintId: doc.alliedPatrolBlueprintId,
      convoyEscortByTier: doc.convoyEscortByTier ?? { 1: [input.harvesterBlueprintId], 2: [input.harvesterBlueprintId, doc.alliedPatrolBlueprintId], 3: [input.harvesterBlueprintId, doc.alliedPatrolBlueprintId] },
      shipyardRosters: doc.shipyardRosters, garrisonRosters: doc.garrisonRosters, eliteRosters: doc.eliteRosters,
      counterAttackRosters: doc.counterAttackRosters ?? doc.eliteRosters,
      buildSpeedMult: doc.buildSpeedMult, tradeIncomeMult: doc.tradeIncomeMult, turretHpMult: doc.turretHpMult,
    },
  };
}

/**
 * Validates and applies enabled ModPacks in load order onto the live faction/block/blueprint registries.
 * Invalid mods are skipped safely with diagnostics so valid mods and core data always stay intact.
 */
export function applyActiveModPacks(mods: readonly ModPack[]): ModLoadReport {
  const blocksById = new Map<string, BlockDef>();
  for (const p of BASE_FACTION_PACKS) for (const d of p.blocks) blocksById.set(d.id, d);
  for (const cp of COOP_FACTION_PACKS) for (const d of cp.blocks) blocksById.set(d.id, d);

  const packsById = new Map<string, FactionPack>(BASE_FACTION_PACKS.map((p) => [p.meta.id, p]));
  const extraBps = new Map<string, ShipBlueprint>();
  const allKnownBps = new Map<string, ShipBlueprint>();
  for (const bp of BASE_CORE_BLUEPRINTS) allKnownBps.set(bp.id, bp);
  for (const p of BASE_FACTION_PACKS) for (const bp of p.blueprints) allKnownBps.set(bp.id, bp);
  for (const cp of COOP_FACTION_PACKS) for (const bp of cp.blueprints) allKnownBps.set(bp.id, bp);

  const appliedIds: string[] = [];
  const diagnostics: ModDiagnostic[] = [];

  for (const rawMod of mods) {
    const stagedBlocks = new Map(blocksById);
    const stagedPacks = new Map(packsById);
    const stagedExtraBps = new Map(extraBps);
    const stagedKnownBps = new Map(allKnownBps);

    try {
      const mod = ModPackSchema.parse(rawMod);
      if (appliedIds.includes(mod.id)) throw new Error(`Duplicate mod id "${mod.id}"`);
      for (const ov of mod.blockOverrides) {
        const base = stagedBlocks.get(ov.targetId);
        if (base === undefined) throw new Error(`Override target block "${ov.targetId}" does not exist`);
        const cleanPatch = stripUndefined(ov.patch as Record<string, unknown>);
        const cleanWep = ov.patch.weapon !== undefined ? stripUndefined(ov.patch.weapon as Record<string, unknown>) : undefined;
        const nextWeapon = cleanWep !== undefined
          ? (base.weapon !== undefined ? { ...base.weapon, ...cleanWep } : cleanWep)
          : base.weapon;
        const merged = BlockDefSchema.parse({
          ...base,
          ...cleanPatch,
          ...(nextWeapon !== undefined ? { weapon: nextWeapon } : {}),
        });
        stagedBlocks.set(merged.id, merged);
      }
      for (const blk of mod.blocks) {
        const existing = stagedBlocks.get(blk.id);
        if (existing !== undefined && (existing.category !== blk.category || existing.shape !== blk.shape || existing.faction !== blk.faction)) {
          throw new Error(`Block "${blk.id}" cannot alter base category, shape, or faction`);
        }
        stagedBlocks.set(blk.id, blk);
      }
      for (const bp of mod.blueprints) {
        const parsedBp = ShipBlueprintSchema.parse(bp);
        if (hasDisconnectedCells(parsedBp, stagedBlocks)) {
          throw new Error(`Blueprint "${parsedBp.id}" has disconnected or unknown blocks`);
        }
        stagedExtraBps.set(parsedBp.id, parsedBp);
        stagedKnownBps.set(parsedBp.id, parsedBp);
      }
      for (const f of mod.factions) {
        if (COOP_FACTION_PACKS.some((cp) => cp.meta.id === f.meta.id)) {
          throw new Error(`Cannot overwrite reserved Co-op faction "${f.meta.id}"`);
        }
        const pack = mergeFactionPack(f, stagedKnownBps, stagedBlocks);
        stagedPacks.set(pack.meta.id, pack);
      }
      // Re-sync existing base packs' blocks & blueprints after overrides/additions
      for (const [id, pack] of stagedPacks.entries()) {
        if (!mod.factions.some((mf) => mf.meta.id === id)) {
          stagedPacks.set(id, {
            ...pack,
            blocks: Array.from(stagedBlocks.values()).filter((d) => d.faction === id),
            blueprints: pack.blueprints.map((bp) => stagedKnownBps.get(bp.id) ?? bp),
          });
        }
      }
      blocksById.clear(); for (const [k, v] of stagedBlocks) blocksById.set(k, v);
      packsById.clear(); for (const [k, v] of stagedPacks) packsById.set(k, v);
      extraBps.clear(); for (const [k, v] of stagedExtraBps) extraBps.set(k, v);
      allKnownBps.clear(); for (const [k, v] of stagedKnownBps) allKnownBps.set(k, v);
      appliedIds.push(mod.id);
      diagnostics.push({ modId: mod.id, ok: true, error: null });
    } catch (err) {
      diagnostics.push({
        modId: rawMod.id,
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to apply mod pack',
      });
    }
  }

  const finalPacks = Array.from(packsById.values());
  const rev = applyRuntimeFactionOverlay(finalPacks, Array.from(blocksById.values()));
  applyRuntimeBlueprints(finalPacks, Array.from(extraBps.values()));
  activeModIds = appliedIds;
  return { activeModIds: appliedIds, diagnostics, registryRevision: rev };
}

export function resetActiveMods(): ModLoadReport {
  return applyActiveModPacks([]);
}

export function checkSaveModCompatibility(
  requiredModIds: readonly string[],
  installedModIds: ReadonlySet<string>,
  enabledModIds: ReadonlySet<string>,
): SaveModCompatibility {
  const missingIds: string[] = [];
  const disabledIds: string[] = [];
  for (const id of requiredModIds) {
    if (!installedModIds.has(id)) missingIds.push(id);
    else if (!enabledModIds.has(id)) disabledIds.push(id);
  }
  if (missingIds.length > 0) return { status: 'missing_mods', disabledIds, missingIds };
  if (disabledIds.length > 0) return { status: 'disabled_mods', disabledIds, missingIds };
  return { status: 'ok', disabledIds, missingIds };
}
