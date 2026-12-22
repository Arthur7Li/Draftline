import { z } from 'zod';
import { BlockRotationSchema, ProjectileStyleSchema } from './block';
import { ShipBlueprintSchema, WeaponGroupSchema } from './blueprint';
import { DifficultyModeSchema, PortDistributionModeSchema, PortTypeSchema } from './campaign';
import {
  CoopPingKindSchema,
  CoopPlayerIdentitySchema,
  CoopPlayerPublicViewSchema,
  CoopRealmSaveSchema,
  CoopRepairAuraLinkSchema,
  CoopTacticalPingSchema,
} from './coop';
import { ArsenalFactionIdSchema } from './faction';
import { NamespacedIdSchema } from './identifiers';
import { ModPackSchema } from './mod';

export const CoopCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('replace_flagship'), blueprint: ShipBlueprintSchema }),
  z.object({ type: z.literal('update_flagship_bindings'), blueprint: ShipBlueprintSchema }),
  z.object({ type: z.literal('respawn_flagship'), portId: z.string().optional(), blueprint: ShipBlueprintSchema.optional() }),
  z.object({ type: z.literal('squad_rally'), targetPlayerId: z.string().min(1) }),
  z.object({ type: z.literal('instant_dock_repair') }),
  z.object({ type: z.literal('unlock_block'), blockId: NamespacedIdSchema }),
  z.object({ type: z.literal('buy_admiralty_upgrade'), upgradeId: z.enum(['pCap', 'repair', 'salvage', 'escorts']) }),
  z.object({ type: z.literal('commission_escort'), blueprint: ShipBlueprintSchema }),
  z.object({ type: z.literal('fast_transit_port'), portId: z.string().min(1) }),
  z.object({ type: z.literal('bank_salvage_now') }),
  z.object({ type: z.literal('set_trade_tax_share'), share: z.number().min(0).max(0.9) }),
  z.object({ type: z.literal('set_port_upgrade_policy'), distributionMode: PortDistributionModeSchema, priorityOrder: z.array(PortTypeSchema).optional() }),
  z.object({ type: z.literal('take_command_allied') }),
  z.object({ type: z.literal('set_flagship_ai'), enabled: z.boolean() }),
  z.object({ type: z.literal('deploy_countermeasures') }),
  z.object({ type: z.literal('set_target_lock'), targetShipId: z.number().int().positive().nullable() }),
]);
export type CoopCommand = z.infer<typeof CoopCommandSchema>;

export const CoopClientMsgSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), identity: CoopPlayerIdentitySchema }),
  z.object({ type: z.literal('input'), seq: z.number().int().min(0), throttle: z.number().min(-1).max(1), turn: z.number().min(-1).max(1), aimWorldX_M: z.number(), aimWorldY_M: z.number(), fireGroupsMask: z.number().int().min(0).max(7) }),
  z.object({ type: z.literal('set_drydock'), inDrydock: z.boolean() }),
  z.object({ type: z.literal('command'), cmd: CoopCommandSchema }),
  z.object({ type: z.literal('ping_map'), kind: CoopPingKindSchema, x_M: z.number(), y_M: z.number() }),
  z.object({ type: z.literal('request_backup'), passcode: z.string().max(64).optional() }),
  z.object({ type: z.literal('admin_restore_realm'), passcode: z.string().max(64), save: CoopRealmSaveSchema }),
  z.object({ type: z.literal('admin_reset_realm'), passcode: z.string().max(64), seed: z.number().int().optional() }),
  z.object({ type: z.literal('ping_rtt'), sentAtMs: z.number() }),
]);
export type CoopClientMsg = z.infer<typeof CoopClientMsgSchema>;

export const NetPortTurretSchema = z.object({
  slotIndex: z.number().int().min(0), localX_M: z.number(), localY_M: z.number(), blockId: NamespacedIdSchema,
  aimRad: z.number(), hp: z.number().min(0), maxHp: z.number().positive(), alive: z.boolean(), pointDefense: z.boolean(),
});

export const NetPortDynamicSchema = z.object({
  id: z.string(), name: z.string(), x_M: z.number(), y_M: z.number(), radius_M: z.number().positive(),
  faction: z.enum(['player', 'neutral', 'enemy']), portType: PortTypeSchema, arsenalFaction: ArsenalFactionIdSchema,
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]), isHomePort: z.boolean(),
  captureProgress: z.number().min(0).max(1), captureState: z.enum(['secure', 'capturing', 'contested']),
  turrets: z.array(NetPortTurretSchema), buildProgress: z.number().min(0).max(1), buildingName: z.string().nullable(),
  upgradeInvestedC: z.number().min(0), upgradeCostC: z.number().min(0).nullable(), convoyBonusStacks: z.number().int().min(0),
});
export type NetPortDynamic = z.infer<typeof NetPortDynamicSchema>;

export const NetChunkPayloadSchema = z.object({
  cx: z.number().int(), cy: z.number().int(), biomeFaction: ArsenalFactionIdSchema,
  obstacles: z.array(z.object({ id: z.number().int(), x_M: z.number(), y_M: z.number(), radius_M: z.number().positive() })),
  ports: z.array(NetPortDynamicSchema),
  shoals: z.array(z.object({ id: z.string(), x_M: z.number(), y_M: z.number(), tier: z.union([z.literal(1), z.literal(2), z.literal(3)]), richness: z.number().positive(), activeOrbs: z.number().int().min(0) })),
});
export type NetChunkPayload = z.infer<typeof NetChunkPayloadSchema>;

export const NetShipSlotStaticSchema = z.object({
  index: z.number().int().min(0), gx: z.number().int(), gy: z.number().int(), blockId: NamespacedIdSchema,
  rotation: BlockRotationSchema, fireGroup: WeaponGroupSchema, alive: z.boolean(), hp: z.number().min(0),
});
export type NetShipSlotStatic = z.infer<typeof NetShipSlotStaticSchema>;

export const NetShipSnapshotSchema = z.object({
  id: z.number().int().positive(), faction: z.enum(['player', 'enemy']), ownerPlayerId: z.string().nullable(),
  blueprintId: NamespacedIdSchema, name: z.string(), x_M: z.number(), y_M: z.number(), rotationRad: z.number(),
  vx_MS: z.number(), vy_MS: z.number(), angvelRadS: z.number(), massT: z.number().positive(), inertiaTM2: z.number().positive(),
  localComX_M: z.number(), localComY_M: z.number(), aimWorldX_M: z.number(), aimWorldY_M: z.number(),
  fireGroupsMask: z.number().int().min(0).max(7), aiControlled: z.boolean(), isElite: z.boolean(),
  aiState: z.enum(['manual', 'patrol', 'approach', 'orbit', 'kite', 'regroup']),
  aiRole: z.enum(['brawler', 'skirmisher', 'sniper', 'escort']),
  aiEvading: z.boolean(), isTaskForceFlagship: z.boolean(), isGrandArmada: z.boolean(),
  aiTargetId: z.number().int().positive().nullable(),
  lockedTargetShipId: z.number().int().positive().nullable().default(null),
  aliveCount: z.number().int().min(0), totalCount: z.number().int().positive(),
  regrowCooldownS: z.number().min(0), isReconstructing: z.boolean(), hullRevision: z.number().int().min(0),
  slots: z.array(NetShipSlotStaticSchema).optional(),
  turretAngles: z.array(z.number()), weaponCooldowns: z.array(z.number()),
  thrustRatios: z.array(z.number()), gimbalRads: z.array(z.number()),
});
export type NetShipSnapshot = z.infer<typeof NetShipSnapshotSchema>;

export const NetDebrisSnapshotSchema = z.object({
  id: z.number().int().positive(),
  x_M: z.number(),
  y_M: z.number(),
  rotationRad: z.number(),
  vx_MS: z.number(),
  vy_MS: z.number(),
  angvelRadS: z.number(),
  ageS: z.number().min(0),
  fadeAlpha: z.number().min(0).max(1),
  aliveCount: z.number().int().min(0),
  revision: z.number().int().min(0),
  blocks: z.array(z.object({ gx: z.number().int(), gy: z.number().int(), blockId: NamespacedIdSchema, rotation: BlockRotationSchema, alive: z.boolean(), hp: z.number().min(0) })).optional(),
});

export const NetProjectileSnapshotSchema = z.object({
  id: z.number().int().positive(),
  ownerShipId: z.number().int(),
  faction: z.enum(['player', 'enemy']),
  x_M: z.number(),
  y_M: z.number(),
  vx_MS: z.number(),
  vy_MS: z.number(),
  ageS: z.number().min(0),
  lifetimeS: z.number().positive(),
  splashRadius_M: z.number().min(0),
  color: z.number().int().nonnegative().max(0xffffff),
  style: ProjectileStyleSchema,
  surfaced: z.boolean(),
  sprinting: z.boolean(),
});

export const NetDecoyCloudSchema = z.object({
  id: z.number().int().positive(), faction: z.enum(['player', 'enemy']),
  x_M: z.number(), y_M: z.number(), vx_MS: z.number(), vy_MS: z.number(),
  radius_M: z.number().positive(), ageS: z.number().min(0), durationS: z.number().positive(),
  affects: z.enum(['missile', 'torpedo', 'both']),
});

export const NetVisualEventSchema = z.object({
  seq: z.number().int().positive(),
  kind: z.enum(['muzzle', 'launch', 'hull_hit', 'water_splash', 'terrain_hit', 'intercept', 'explosion', 'block_destroyed', 'ship_sunk']),
  x_M: z.number(),
  y_M: z.number(),
  angleRad: z.number(),
  scale: z.number(),
  color: z.number().int().nonnegative().max(0xffffff),
  shipId: z.number().int(),
  armored: z.boolean(),
});

export const NetSalvageOrbSchema = z.object({
  id: z.number().int().positive(),
  x_M: z.number(),
  y_M: z.number(),
  vx_MS: z.number(),
  vy_MS: z.number(),
  valueR: z.number().min(0),
  kind: z.enum(['scrap', 'shoal', 'elite', 'wreck']),
  attractedToShipId: z.number().int().positive().nullable(),
});

export const NetFleetBlipSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.enum(['player', 'enemy']),
  isElite: z.boolean(),
  missionType: z.enum(['patrol', 'scramble', 'counter_attack', 'grand_armada', 'harvester', 'convoy', 'reinforce', 'assault']),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  x_M: z.number(),
  y_M: z.number(),
  targetX_M: z.number().nullable(),
  targetY_M: z.number().nullable(),
  active: z.boolean(),
  isGrandArmada: z.boolean().optional(),
  shipCount: z.number().int().min(0),
});

export const NetSkirmishBlipSchema = z.object({
  id: z.number().int().positive(),
  x_M: z.number(),
  y_M: z.number(),
  ageS: z.number().min(0),
  durationS: z.number().positive(),
  winnerFaction: z.enum(['player', 'enemy']).nullable(),
});

export const NetProgressionSnapshotSchema = z.object({
  playerFaction: ArsenalFactionIdSchema,
  bankedC: z.number().min(0),
  pCap: z.number().int().positive(),
  rankTitle: z.string(),
  magnetRadius_M: z.number().positive(),
  salvageYieldMult: z.number().positive(),
  repairRateMult: z.number().positive(),
  portLogisticsBonus: z.number().min(0),
  maxEscorts: z.number().int().min(0),
  portsControlled: z.number().int().min(0),
  totalPorts: z.number().int().min(0),
  theaterAlert: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  portNetwork: z.object({
    playerTaxShare: z.number(),
    distributionMode: PortDistributionModeSchema,
    priorityOrder: z.array(PortTypeSchema),
    alliedTreasuryC: z.number(),
    playerTradeRateCPerMin: z.number(),
    treasuryRateCPerMin: z.number(),
  }),
  unlockedBlockIds: z.array(z.string()),
  reverseEngProgress: z.array(z.tuple([z.string(), z.number()])),
  upgrades: z.array(z.object({
    id: z.enum(['pCap', 'repair', 'salvage', 'escorts']),
    label: z.string(),
    level: z.number().int().min(1),
    maxLevel: z.number().int().min(1),
    summary: z.string(),
    nextCostC: z.number().nullable(),
  })),
  wreckBuoys: z.array(z.object({ x_M: z.number(), y_M: z.number(), valueR: z.number().positive() })),
  toasts: z.array(z.object({ id: z.number().int(), text: z.string(), tone: z.enum(['info', 'good', 'warn', 'gold']), simTimeS: z.number() })),
});
export type NetProgressionSnapshot = z.infer<typeof NetProgressionSnapshotSchema>;

export const CoopServerMsgSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    playerId: z.string().min(1),
    realmId: z.string().min(1),
    worldSeed: z.number().int(),
    difficulty: DifficultyModeSchema,
    friendlyFire: z.boolean(),
    modPacks: z.array(ModPackSchema),
    chunks: z.array(NetChunkPayloadSchema),
    ports: z.array(NetPortDynamicSchema),
  }),
  z.object({ type: z.literal('chunk_discovered'), chunk: NetChunkPayloadSchema }),
  z.object({
    type: z.literal('snapshot'),
    tick: z.number().int().min(0),
    simTimeS: z.number().min(0),
    portRevision: z.number().int().min(1),
    ships: z.array(NetShipSnapshotSchema),
    debris: z.array(NetDebrisSnapshotSchema),
    projectiles: z.array(NetProjectileSnapshotSchema),
    decoyClouds: z.array(NetDecoyCloudSchema).default([]),
    salvageOrbs: z.array(NetSalvageOrbSchema),
    fleetBlips: z.array(NetFleetBlipSchema),
    skirmishBlips: z.array(NetSkirmishBlipSchema),
    ports: z.array(NetPortDynamicSchema).optional(),
    visualEvents: z.array(NetVisualEventSchema),
    players: z.array(CoopPlayerPublicViewSchema),
    progression: NetProgressionSnapshotSchema,
    activeCapturePort: z.object({ portId: z.string(), name: z.string(), portType: PortTypeSchema, tier: z.union([z.literal(1), z.literal(2), z.literal(3)]), progress: z.number(), state: z.enum(['secure', 'capturing', 'contested']) }).nullable(),
    pings: z.array(CoopTacticalPingSchema),
    repairLinks: z.array(CoopRepairAuraLinkSchema),
  }),
  z.object({ type: z.literal('backup_data'), save: CoopRealmSaveSchema }),
  z.object({ type: z.literal('pong_rtt'), sentAtMs: z.number() }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type CoopServerMsg = z.infer<typeof CoopServerMsgSchema>;
