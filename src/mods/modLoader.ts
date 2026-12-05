import { applyRuntimeBlueprints, BASE_CORE_BLUEPRINTS } from '../data/blueprints';
import { applyRuntimeFactionOverlay, BASE_FACTION_PACKS, type FactionPack, type HomePortLayoutSpec } from '../data/factions/index';
import { BlockDefSchema, type BlockDef } from '../schemas/block';
import { ShipBlueprintSchema, type ShipBlueprint } from '../schemas/blueprint';
import { ModPackSchema, type ModFactionInput, type ModPack } from '../schemas/mod';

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

function buildHomePortLayoutFromMod(f: ModFactionInput): HomePortLayoutSpec {
  const doc = f.portDoctrine;
  if (doc.homeMountsByTier !== undefined) {
    return {
      baseRadius_M: doc.homeRadius_M,
      citadelRadius_M: 15.5,
      innerTurretRing_M: 15.5,
      outerTurretRing_M: 34,
      citadelStyle: doc.citadelStyle,
      mountsByTier: doc.homeMountsByTier,
    };
  }
  const makeTier = (ids: readonly string[], outerCount: number) => {
    const inner0 = ids[ids.length - 1] ?? ids[0]!;
    const out: Array<{ blockId: string; ring: 'inner' | 'outer'; angleRad: number }> = [
      { blockId: inner0, ring: 'inner', angleRad: 0 },
      { blockId: inner0, ring: 'inner', angleRad: Math.PI },
    ];
    for (let k = 0; k < outerCount; k += 1) {
      out.push({
        blockId: ids[k % ids.length] ?? inner0,
        ring: 'outer',
        angleRad: (k / outerCount) * Math.PI * 2 + Math.PI * 0.25,
      });
    }
    return out;
  };
  return {
    baseRadius_M: doc.homeRadius_M,
    citadelRadius_M: 15.5,
    innerTurretRing_M: 15.5,
    outerTurretRing_M: 34,
    citadelStyle: doc.citadelStyle,
    mountsByTier: {
      1: makeTier(doc.homeTurretBlockIds[1], 2),
      2: makeTier(doc.homeTurretBlockIds[2], 4),
      3: makeTier(doc.homeTurretBlockIds[3], 4),
    },
  };
}

function mergeFactionPack(
  input: ModFactionInput,
  bpsById: ReadonlyMap<string, ShipBlueprint>,
  blocksById: ReadonlyMap<string, BlockDef>,
): FactionPack {
  const checkBlock = (id: string) => {
    if (!blocksById.has(id)) throw new Error(`Faction "${input.meta.id}" references unknown block "${id}"`);
  };
  const checkBp = (id: string) => {
    if (!bpsById.has(id)) throw new Error(`Faction "${input.meta.id}" references unknown blueprint "${id}"`);
  };
  checkBlock(input.coreBlockId);
  for (const id of input.starterShipIds) checkBp(id);
  checkBp(input.harvesterBlueprintId);
  checkBp(input.portDoctrine.alliedPatrolBlueprintId);
  for (const t of [1, 2, 3] as const) {
    for (const id of input.portDoctrine.homeTurretBlockIds[t]) checkBlock(id);
    for (const id of input.portDoctrine.defenseTurretBlockIds[t]) checkBlock(id);
    for (const r of [...input.portDoctrine.shipyardRosters[t], ...input.portDoctrine.garrisonRosters[t], ...input.portDoctrine.eliteRosters[t]]) {
      for (const id of r) checkBp(id);
    }
  }

  const doc = input.portDoctrine;
  const packBps = input.meta.id === 'nato' ? [] : Array.from(bpsById.values()).filter((bp) => {
    const core = bp.blocks.find((blk) => blk.gx === 0 && blk.gy === 0);
    return core !== undefined && blocksById.get(core.blockId)?.faction === input.meta.id;
  });

  return {
    meta: input.meta,
    coreBlockId: input.coreBlockId,
    blocks: Array.from(blocksById.values()).filter((d) => d.faction === input.meta.id),
    blueprints: packBps,
    starterShipIds: input.starterShipIds,
    harvesterBlueprintId: input.harvesterBlueprintId,
    arenaWaveIds: input.arenaWaveIds.length > 0 ? input.arenaWaveIds : input.starterShipIds,
    portDoctrine: {
      id: input.meta.id,
      homePort: buildHomePortLayoutFromMod(input),
      homeTurretBlockIds: doc.homeTurretBlockIds,
      defenseTurretBlockIds: doc.defenseTurretBlockIds,
      turretHpByTier: doc.turretHpByTier,
      harvesterBlueprintId: input.harvesterBlueprintId,
      alliedPatrolBlueprintId: doc.alliedPatrolBlueprintId,
      convoyEscortByTier: doc.convoyEscortByTier ?? {
        1: [input.harvesterBlueprintId],
        2: [input.harvesterBlueprintId, doc.alliedPatrolBlueprintId],
        3: [input.harvesterBlueprintId, doc.alliedPatrolBlueprintId],
      },
      shipyardRosters: doc.shipyardRosters,
      garrisonRosters: doc.garrisonRosters,
      eliteRosters: doc.eliteRosters,
      counterAttackRosters: doc.counterAttackRosters ?? doc.eliteRosters,
      buildSpeedMult: doc.buildSpeedMult,
      tradeIncomeMult: doc.tradeIncomeMult,
      turretHpMult: doc.turretHpMult,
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

  const packsById = new Map<string, FactionPack>(BASE_FACTION_PACKS.map((p) => [p.meta.id, p]));
  const extraBps = new Map<string, ShipBlueprint>();
  const allKnownBps = new Map<string, ShipBlueprint>();
  for (const bp of BASE_CORE_BLUEPRINTS) allKnownBps.set(bp.id, bp);
  for (const p of BASE_FACTION_PACKS) for (const bp of p.blueprints) allKnownBps.set(bp.id, bp);

  const appliedIds: string[] = [];
  const diagnostics: ModDiagnostic[] = [];

  for (const rawMod of mods) {
    const stagedBlocks = new Map(blocksById);
    const stagedPacks = new Map(packsById);
    const stagedExtraBps = new Map(extraBps);
    const stagedKnownBps = new Map(allKnownBps);

    try {
      const mod = ModPackSchema.parse(rawMod);
      for (const ov of mod.blockOverrides) {
        const base = stagedBlocks.get(ov.targetId);
        if (base === undefined) throw new Error(`Override target block "${ov.targetId}" does not exist`);
        const nextWeapon = base.weapon !== undefined || ov.patch.weapon !== undefined
          ? { ...base.weapon, ...ov.patch.weapon }
          : undefined;
        const merged = BlockDefSchema.parse({
          ...base,
          ...ov.patch,
          ...(nextWeapon !== undefined ? { weapon: nextWeapon } : {}),
        });
        stagedBlocks.set(merged.id, merged);
      }
      for (const blk of mod.blocks) stagedBlocks.set(blk.id, blk);
      for (const bp of mod.blueprints) {
        const parsedBp = ShipBlueprintSchema.parse(bp);
        for (const c of parsedBp.blocks) {
          if (!stagedBlocks.has(c.blockId)) throw new Error(`Blueprint "${parsedBp.id}" uses unknown block "${c.blockId}"`);
        }
        stagedExtraBps.set(parsedBp.id, parsedBp);
        stagedKnownBps.set(parsedBp.id, parsedBp);
      }
      for (const f of mod.factions) {
        const pack = mergeFactionPack(f, stagedKnownBps, stagedBlocks);
        stagedPacks.set(pack.meta.id, pack);
      }
      // Re-sync existing base packs' block lists after overrides/additions
      for (const [id, pack] of stagedPacks.entries()) {
        if (!mod.factions.some((mf) => mf.meta.id === id)) {
          stagedPacks.set(id, {
            ...pack,
            blocks: Array.from(stagedBlocks.values()).filter((d) => d.faction === id),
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
