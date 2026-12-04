import type { BlockRotation } from '../../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../../schemas/blueprint';

const b = (gx: number, gy: number, blockId: string, rotation: BlockRotation = 0): BlueprintBlock => ({
  gx, gy, blockId, rotation,
});

export const HAYABUSA_SKIFF_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:hayabusa_skiff',
  name: 'Hayabusa Fast Craft',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(2, -1, 'pacific:hull_wedge', 0), b(2, 0, 'pacific:armor_ceramic'), b(2, 1, 'pacific:hull_wedge', 1),
    b(1, -1, 'pacific:hull_stealth'), b(1, 0, 'pacific:turret_30mm_hjp'), b(1, 1, 'pacific:hull_stealth'),
    b(0, -1, 'pacific:hull_stealth'), b(0, 1, 'pacific:hull_stealth'),
    b(-1, -1, 'pacific:hull_stealth'), b(-1, 0, 'pacific:hull_stealth'), b(-1, 1, 'pacific:hull_stealth'),
    b(-2, -1, 'pacific:thruster_pumpjet', 0), b(-2, 0, 'pacific:armor_ceramic'), b(-2, 1, 'pacific:thruster_pumpjet', 0),
  ],
});

export const TYPE022_CATAMARAN_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:type022_catamaran',
  name: 'Type 022 Stealth Boat',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(3, -1, 'pacific:hull_wedge', 0), b(3, 0, 'pacific:armor_ceramic'), b(3, 1, 'pacific:hull_wedge', 1),
    b(2, -1, 'pacific:hull_stealth'), b(2, 0, 'pacific:turret_76mm_burst'), b(2, 1, 'pacific:hull_stealth'),
    b(1, -2, 'pacific:hull_wedge', 0), b(1, -1, 'pacific:turret_30mm_hjp'), b(1, 0, 'pacific:hull_stealth'), b(1, 1, 'pacific:turret_30mm_hjp'), b(1, 2, 'pacific:hull_wedge', 1),
    b(0, -2, 'pacific:armor_ceramic'), b(0, -1, 'pacific:hull_stealth'), b(0, 1, 'pacific:hull_stealth'), b(0, 2, 'pacific:armor_ceramic'),
    b(-1, -2, 'pacific:hull_wedge', 3), b(-1, -1, 'pacific:hull_stealth'), b(-1, 0, 'pacific:hull_stealth'), b(-1, 1, 'pacific:hull_stealth'), b(-1, 2, 'pacific:hull_wedge', 2),
    b(-2, -1, 'pacific:thruster_pumpjet', 0), b(-2, 0, 'pacific:armor_ceramic'), b(-2, 1, 'pacific:thruster_pumpjet', 0),
  ],
});

export const PACIFIC_DRONE_TENDER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:drone_tender',
  name: 'Trimaran Salvage Tender',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(2, -1, 'pacific:hull_trimaran_wedge', 0), b(2, 0, 'pacific:armor_ceramic'), b(2, 1, 'pacific:hull_trimaran_wedge', 1),
    b(1, -1, 'pacific:hull_trimaran'), b(1, 0, 'pacific:turret_30mm_hjp'), b(1, 1, 'pacific:hull_trimaran'),
    b(0, -1, 'pacific:hull_trimaran'), b(0, 1, 'pacific:hull_trimaran'),
    b(-1, -1, 'pacific:hull_trimaran'), b(-1, 0, 'pacific:hull_trimaran'), b(-1, 1, 'pacific:hull_trimaran'),
    b(-2, -1, 'pacific:thruster_pumpjet', 0), b(-2, 0, 'pacific:armor_ceramic'), b(-2, 1, 'pacific:thruster_pumpjet', 0),
  ],
});

export const TYPE056_CORVETTE_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:type056_corvette',
  name: 'Type 056 Missile Corvette',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(4, -1, 'pacific:hull_trimaran_wedge', 0), b(4, 0, 'pacific:armor_ceramic'), b(4, 1, 'pacific:hull_trimaran_wedge', 1),
    b(3, -1, 'pacific:hull_trimaran'), b(3, 0, 'pacific:turret_76mm_burst'), b(3, 1, 'pacific:hull_trimaran'),
    b(2, -2, 'pacific:hull_trimaran_wedge', 0), b(2, -1, 'pacific:armor_ceramic'), b(2, 0, 'pacific:hull_stealth'), b(2, 1, 'pacific:armor_ceramic'), b(2, 2, 'pacific:hull_trimaran_wedge', 1),
    b(1, -2, 'pacific:hull_trimaran'), b(1, -1, 'pacific:msl_yj83'), b(1, 0, 'pacific:hull_stealth'), b(1, 1, 'pacific:msl_yj83'), b(1, 2, 'pacific:hull_trimaran'),
    b(0, -2, 'pacific:armor_ceramic'), b(0, -1, 'pacific:hull_stealth'), b(0, 1, 'pacific:hull_stealth'), b(0, 2, 'pacific:armor_ceramic'),
    b(-1, -2, 'pacific:hull_stealth'), b(-1, -1, 'pacific:turret_30mm_hjp'), b(-1, 0, 'pacific:sam_hq10'), b(-1, 1, 'pacific:turret_30mm_hjp'), b(-1, 2, 'pacific:hull_stealth'),
    b(-2, -2, 'pacific:hull_trimaran_wedge', 3), b(-2, -1, 'pacific:hull_trimaran'), b(-2, 0, 'pacific:hull_stealth'), b(-2, 1, 'pacific:hull_trimaran'), b(-2, 2, 'pacific:hull_trimaran_wedge', 2),
    b(-3, -1, 'pacific:thruster_pumpjet', 0), b(-3, 0, 'pacific:armor_ceramic'), b(-3, 1, 'pacific:thruster_pumpjet', 0),
  ],
});

export const MOGAMI_FRIGATE_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:mogami_frigate',
  name: 'Mogami Stealth Frigate',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(6, -1, 'pacific:armor_wedge', 0), b(6, 0, 'pacific:armor_ceramic'), b(6, 1, 'pacific:armor_wedge', 1),
    b(5, -2, 'pacific:thruster_vector', 3), b(5, -1, 'pacific:armor_ceramic'), b(5, 0, 'pacific:turret_130mm'), b(5, 1, 'pacific:armor_ceramic'), b(5, 2, 'pacific:thruster_vector', 1),
    b(4, -2, 'pacific:hull_trimaran_wedge', 0), b(4, -1, 'pacific:hull_trimaran'), b(4, 0, 'pacific:hull_stealth'), b(4, 1, 'pacific:hull_trimaran'), b(4, 2, 'pacific:hull_trimaran_wedge', 1),
    b(3, -2, 'pacific:armor_ceramic'), b(3, -1, 'pacific:msl_yj83'), b(3, 0, 'pacific:nanofab_bay'), b(3, 1, 'pacific:msl_yj83'), b(3, 2, 'pacific:armor_ceramic'),
    b(2, -2, 'pacific:hull_trimaran'), b(2, -1, 'pacific:ciws_type1130'), b(2, 0, 'pacific:turret_76mm_burst'), b(2, 1, 'pacific:ciws_type1130'), b(2, 2, 'pacific:hull_trimaran'),
    b(1, -2, 'pacific:armor_ceramic'), b(1, -1, 'pacific:torp_yu8'), b(1, 0, 'pacific:hull_stealth'), b(1, 1, 'pacific:torp_yu8'), b(1, 2, 'pacific:armor_ceramic'),
    b(0, -2, 'pacific:hull_trimaran'), b(0, -1, 'pacific:sam_hq10'), b(0, 1, 'pacific:sam_hq10'), b(0, 2, 'pacific:hull_trimaran'),
    b(-1, -2, 'pacific:hull_stealth'), b(-1, -1, 'pacific:hull_trimaran'), b(-1, 0, 'pacific:turret_100mm'), b(-1, 1, 'pacific:hull_trimaran'), b(-1, 2, 'pacific:hull_stealth'),
    b(-2, -2, 'pacific:hull_trimaran_wedge', 3), b(-2, -1, 'pacific:armor_ceramic'), b(-2, 0, 'pacific:hull_stealth'), b(-2, 1, 'pacific:armor_ceramic'), b(-2, 2, 'pacific:hull_trimaran_wedge', 2),
    b(-3, -1, 'pacific:thruster_hybrid', 0), b(-3, 0, 'pacific:armor_ceramic'), b(-3, 1, 'pacific:thruster_hybrid', 0),
  ],
});

export const SEJONG_AEGIS_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:sejong_aegis',
  name: 'Sejong Aegis Destroyer',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(7, -1, 'pacific:armor_wedge', 0), b(7, 0, 'pacific:citadel_composite'), b(7, 1, 'pacific:armor_wedge', 1),
    b(6, -2, 'pacific:armor_wedge', 0), b(6, -1, 'pacific:armor_ceramic'), b(6, 0, 'pacific:turret_130mm'), b(6, 1, 'pacific:armor_ceramic'), b(6, 2, 'pacific:armor_wedge', 1),
    b(5, -2, 'pacific:thruster_vector', 3), b(5, -1, 'pacific:citadel_composite'), b(5, 0, 'pacific:turret_em_coil'), b(5, 1, 'pacific:citadel_composite'), b(5, 2, 'pacific:thruster_vector', 1),
    b(4, -3, 'pacific:hull_trimaran_wedge', 0), b(4, -2, 'pacific:armor_ceramic'), b(4, -1, 'pacific:uvls_yj18'), b(4, 0, 'pacific:nanofab_bay'), b(4, 1, 'pacific:uvls_yj18'), b(4, 2, 'pacific:armor_ceramic'), b(4, 3, 'pacific:hull_trimaran_wedge', 1),
    b(3, -3, 'pacific:hull_trimaran'), b(3, -2, 'pacific:ciws_type1130'), b(3, -1, 'pacific:citadel_composite'), b(3, 0, 'pacific:turret_100mm'), b(3, 1, 'pacific:citadel_composite'), b(3, 2, 'pacific:ciws_type1130'), b(3, 3, 'pacific:hull_trimaran'),
    b(2, -3, 'pacific:armor_ceramic'), b(2, -2, 'pacific:sam_hq10'), b(2, -1, 'pacific:hull_stealth'), b(2, 0, 'pacific:ciws_laser'), b(2, 1, 'pacific:hull_stealth'), b(2, 2, 'pacific:sam_hq10'), b(2, 3, 'pacific:armor_ceramic'),
    b(1, -3, 'pacific:hull_trimaran'), b(1, -2, 'pacific:torp_yu8'), b(1, -1, 'pacific:nanofab_bay'), b(1, 0, 'pacific:hull_stealth'), b(1, 1, 'pacific:nanofab_bay'), b(1, 2, 'pacific:torp_yu8'), b(1, 3, 'pacific:hull_trimaran'),
    b(0, -3, 'pacific:armor_ceramic'), b(0, -2, 'pacific:uvls_yj18'), b(0, -1, 'pacific:citadel_composite'), b(0, 1, 'pacific:citadel_composite'), b(0, 2, 'pacific:uvls_yj18'), b(0, 3, 'pacific:armor_ceramic'),
    b(-1, -3, 'pacific:hull_trimaran_wedge', 3), b(-1, -2, 'pacific:ciws_type1130'), b(-1, -1, 'pacific:hull_stealth'), b(-1, 0, 'pacific:turret_130mm'), b(-1, 1, 'pacific:hull_stealth'), b(-1, 2, 'pacific:ciws_type1130'), b(-1, 3, 'pacific:hull_trimaran_wedge', 2),
    b(-2, -2, 'pacific:armor_ceramic'), b(-2, -1, 'pacific:hull_stealth'), b(-2, 0, 'pacific:sam_hq10'), b(-2, 1, 'pacific:hull_stealth'), b(-2, 2, 'pacific:armor_ceramic'),
    b(-3, -2, 'pacific:hull_stealth'), b(-3, -1, 'pacific:hull_stealth'), b(-3, 0, 'pacific:armor_ceramic'), b(-3, 1, 'pacific:hull_stealth'), b(-3, 2, 'pacific:hull_stealth'),
    b(-4, -2, 'pacific:thruster_hybrid', 0), b(-4, -1, 'pacific:thruster_hybrid', 0), b(-4, 0, 'pacific:armor_ceramic'), b(-4, 1, 'pacific:thruster_hybrid', 0), b(-4, 2, 'pacific:thruster_hybrid', 0),
  ],
});

export const TYPE055_CRUISER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'pacific:type055_cruiser',
  name: 'Type 055 Stealth Cruiser',
  blocks: [
    b(0, 0, 'pacific:command'),
    b(8, -1, 'pacific:armor_wedge', 0), b(8, 0, 'pacific:citadel_composite'), b(8, 1, 'pacific:armor_wedge', 1),
    b(7, -2, 'pacific:armor_wedge', 0), b(7, -1, 'pacific:armor_ceramic'), b(7, 0, 'pacific:turret_em_coil'), b(7, 1, 'pacific:armor_ceramic'), b(7, 2, 'pacific:armor_wedge', 1),
    b(6, -2, 'pacific:thruster_vector', 3), b(6, -1, 'pacific:citadel_composite'), b(6, 0, 'pacific:turret_130mm'), b(6, 1, 'pacific:citadel_composite'), b(6, 2, 'pacific:thruster_vector', 1),
    b(5, -3, 'pacific:hull_trimaran_wedge', 0), b(5, -2, 'pacific:armor_ceramic'), b(5, -1, 'pacific:uvls_yj21'), b(5, 0, 'pacific:citadel_composite'), b(5, 1, 'pacific:uvls_yj21'), b(5, 2, 'pacific:armor_ceramic'), b(5, 3, 'pacific:hull_trimaran_wedge', 1),
    b(4, -3, 'pacific:hull_trimaran'), b(4, -2, 'pacific:ciws_type1130'), b(4, -1, 'pacific:uvls_yj18'), b(4, 0, 'pacific:nanofab_bay'), b(4, 1, 'pacific:uvls_yj18'), b(4, 2, 'pacific:ciws_type1130'), b(4, 3, 'pacific:hull_trimaran'),
    b(3, -3, 'pacific:armor_ceramic'), b(3, -2, 'pacific:sam_hq10'), b(3, -1, 'pacific:citadel_composite'), b(3, 0, 'pacific:ciws_laser'), b(3, 1, 'pacific:citadel_composite'), b(3, 2, 'pacific:sam_hq10'), b(3, 3, 'pacific:armor_ceramic'),
    b(2, -3, 'pacific:hull_trimaran'), b(2, -2, 'pacific:uvls_yj21'), b(2, -1, 'pacific:nanofab_bay'), b(2, 0, 'pacific:turret_em_coil'), b(2, 1, 'pacific:nanofab_bay'), b(2, 2, 'pacific:uvls_yj21'), b(2, 3, 'pacific:hull_trimaran'),
    b(1, -3, 'pacific:armor_ceramic'), b(1, -2, 'pacific:torp_yu8'), b(1, -1, 'pacific:citadel_composite'), b(1, 0, 'pacific:hull_stealth'), b(1, 1, 'pacific:citadel_composite'), b(1, 2, 'pacific:torp_yu8'), b(1, 3, 'pacific:armor_ceramic'),
    b(0, -3, 'pacific:hull_trimaran'), b(0, -2, 'pacific:uvls_yj18'), b(0, -1, 'pacific:citadel_composite'), b(0, 1, 'pacific:citadel_composite'), b(0, 2, 'pacific:uvls_yj18'), b(0, 3, 'pacific:hull_trimaran'),
    b(-1, -3, 'pacific:armor_ceramic'), b(-1, -2, 'pacific:ciws_type1130'), b(-1, -1, 'pacific:hull_stealth'), b(-1, 0, 'pacific:ciws_laser'), b(-1, 1, 'pacific:hull_stealth'), b(-1, 2, 'pacific:ciws_type1130'), b(-1, 3, 'pacific:armor_ceramic'),
    b(-2, -3, 'pacific:hull_trimaran_wedge', 3), b(-2, -2, 'pacific:sam_hq10'), b(-2, -1, 'pacific:hull_trimaran'), b(-2, 0, 'pacific:turret_100mm'), b(-2, 1, 'pacific:hull_trimaran'), b(-2, 2, 'pacific:sam_hq10'), b(-2, 3, 'pacific:hull_trimaran_wedge', 2),
    b(-3, -2, 'pacific:armor_ceramic'), b(-3, -1, 'pacific:hull_stealth'), b(-3, 0, 'pacific:citadel_composite'), b(-3, 1, 'pacific:hull_stealth'), b(-3, 2, 'pacific:armor_ceramic'),
    b(-4, -2, 'pacific:thruster_ieps', 0), b(-4, -1, 'pacific:thruster_hybrid', 0), b(-4, 0, 'pacific:thruster_ieps', 0), b(-4, 1, 'pacific:thruster_hybrid', 0), b(-4, 2, 'pacific:thruster_ieps', 0),
  ],
});
