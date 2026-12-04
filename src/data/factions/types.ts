import type { BlockDef } from '../../schemas/block';
import type { ShipBlueprint } from '../../schemas/blueprint';
import type { ArsenalFactionId, FactionMeta } from '../../schemas/faction';

export type HomeCitadelStyle = 'nato_star' | 'soviet_bastion' | 'pacific_hex';

export interface HomeTurretMountSpec {
  readonly blockId: string;
  readonly ring: 'inner' | 'outer';
  readonly angleRad: number;
}

export interface HomePortLayoutSpec {
  readonly baseRadius_M: number;
  readonly citadelRadius_M: number;
  readonly innerTurretRing_M: number;
  readonly outerTurretRing_M: number;
  readonly citadelStyle: HomeCitadelStyle;
  readonly mountsByTier: Readonly<Record<1 | 2 | 3, readonly HomeTurretMountSpec[]>>;
}

export interface FactionPortDoctrine {
  readonly id: ArsenalFactionId;
  readonly homePort: HomePortLayoutSpec;
  readonly homeTurretBlockIds: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly defenseTurretBlockIds: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly turretHpByTier: Readonly<Record<1 | 2 | 3, number>>;
  readonly harvesterBlueprintId: string;
  readonly alliedPatrolBlueprintId: string;
  readonly convoyEscortByTier: Readonly<Record<1 | 2 | 3, readonly string[]>>;
  readonly shipyardRosters: Readonly<Record<1 | 2 | 3, readonly (readonly string[])[]>>;
  readonly garrisonRosters: Readonly<Record<1 | 2 | 3, readonly (readonly string[])[]>>;
  readonly eliteRosters: Readonly<Record<1 | 2 | 3, readonly (readonly string[])[]>>;
  readonly counterAttackRosters: Readonly<Record<1 | 2 | 3, readonly (readonly string[])[]>>;
  readonly buildSpeedMult: number;
  readonly tradeIncomeMult: number;
  readonly turretHpMult: number;
}

/**
 * Self-contained Faction Pack contract: one file/pack per naval faction.
 * Dropping a new FactionPack into FACTION_PACKS automatically wires Drydock, Campaign sectors,
 * Ports, Harvesters, AI rosters, and Progression unlocks.
 */
export interface FactionPack {
  readonly meta: FactionMeta;
  readonly coreBlockId: string;
  readonly blocks: readonly BlockDef[];
  readonly blueprints: readonly ShipBlueprint[];
  readonly starterShipIds: readonly string[];
  readonly harvesterBlueprintId: string;
  readonly arenaWaveIds: readonly string[];
  readonly portDoctrine: FactionPortDoctrine;
}
