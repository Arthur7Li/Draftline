import type { BlockRotation } from '../../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../../schemas/blueprint';

const b = (gx: number, gy: number, blockId: string, rotation: BlockRotation = 0): BlueprintBlock => ({
  gx, gy, blockId, rotation,
});

export const OSA_GUNBOAT_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:osa_gunboat',
  name: 'Osa Missile-Gunboat',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(2, -1, 'soviet:hull_wedge', 0), b(2, 0, 'soviet:armor_belt'), b(2, 1, 'soviet:hull_wedge', 1),
    b(1, -1, 'soviet:hull_steel'), b(1, 0, 'soviet:turret_ak230'), b(1, 1, 'soviet:hull_steel'),
    b(0, -1, 'soviet:hull_steel'), b(0, 1, 'soviet:hull_steel'),
    b(-1, -1, 'soviet:hull_steel'), b(-1, 0, 'soviet:hull_steel'), b(-1, 1, 'soviet:hull_steel'),
    b(-2, -1, 'soviet:thruster_diesel', 0), b(-2, 0, 'soviet:armor_belt'), b(-2, 1, 'soviet:thruster_diesel', 0),
  ],
});

export const TARANTUL_CORVETTE_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:tarantul_corvette',
  name: 'Tarantul Corvette',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(3, -1, 'soviet:hull_wedge', 0), b(3, 0, 'soviet:armor_belt'), b(3, 1, 'soviet:hull_wedge', 1),
    b(2, -1, 'soviet:hull_steel'), b(2, 0, 'soviet:turret_ak725'), b(2, 1, 'soviet:hull_steel'),
    b(1, -2, 'soviet:hull_wedge', 0), b(1, -1, 'soviet:turret_ak230'), b(1, 0, 'soviet:hull_steel'), b(1, 1, 'soviet:turret_ak230'), b(1, 2, 'soviet:hull_wedge', 1),
    b(0, -2, 'soviet:armor_belt'), b(0, -1, 'soviet:hull_steel'), b(0, 1, 'soviet:hull_steel'), b(0, 2, 'soviet:armor_belt'),
    b(-1, -2, 'soviet:hull_wedge', 3), b(-1, -1, 'soviet:hull_steel'), b(-1, 0, 'soviet:hull_steel'), b(-1, 1, 'soviet:hull_steel'), b(-1, 2, 'soviet:hull_wedge', 2),
    b(-2, -1, 'soviet:thruster_diesel', 0), b(-2, 0, 'soviet:armor_belt'), b(-2, 1, 'soviet:thruster_diesel', 0),
  ],
});

export const SOVIET_BARGE_TENDER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:barge_tender',
  name: 'Red Fleet Barge',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(2, -1, 'soviet:hull_wedge', 0), b(2, 0, 'soviet:armor_belt'), b(2, 1, 'soviet:hull_wedge', 1),
    b(1, -1, 'soviet:hull_casemate'), b(1, 0, 'soviet:turret_ak230'), b(1, 1, 'soviet:hull_casemate'),
    b(0, -1, 'soviet:hull_casemate'), b(0, 1, 'soviet:hull_casemate'),
    b(-1, -1, 'soviet:hull_casemate'), b(-1, 0, 'soviet:hull_casemate'), b(-1, 1, 'soviet:hull_casemate'),
    b(-2, -1, 'soviet:thruster_diesel', 0), b(-2, 0, 'soviet:armor_belt'), b(-2, 1, 'soviet:thruster_diesel', 0),
  ],
});

export const GRISHA_PATROL_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:grisha_patrol',
  name: 'Grisha ASW Frigate',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(4, -1, 'soviet:hull_wedge', 0), b(4, 0, 'soviet:armor_belt'), b(4, 1, 'soviet:hull_wedge', 1),
    b(3, -1, 'soviet:hull_casemate'), b(3, 0, 'soviet:rocket_rbu6000'), b(3, 1, 'soviet:hull_casemate'),
    b(2, -2, 'soviet:hull_wedge', 0), b(2, -1, 'soviet:armor_belt'), b(2, 0, 'soviet:turret_ak725'), b(2, 1, 'soviet:armor_belt'), b(2, 2, 'soviet:hull_wedge', 1),
    b(1, -2, 'soviet:hull_casemate'), b(1, -1, 'soviet:hull_steel'), b(1, 0, 'soviet:hull_steel'), b(1, 1, 'soviet:hull_steel'), b(1, 2, 'soviet:hull_casemate'),
    b(0, -2, 'soviet:armor_belt'), b(0, -1, 'soviet:turret_ak230'), b(0, 1, 'soviet:turret_ak230'), b(0, 2, 'soviet:armor_belt'),
    b(-1, -2, 'soviet:hull_steel'), b(-1, -1, 'soviet:hull_steel'), b(-1, 0, 'soviet:rocket_rbu6000'), b(-1, 1, 'soviet:hull_steel'), b(-1, 2, 'soviet:hull_steel'),
    b(-2, -2, 'soviet:hull_wedge', 3), b(-2, -1, 'soviet:armor_belt'), b(-2, 0, 'soviet:hull_steel'), b(-2, 1, 'soviet:armor_belt'), b(-2, 2, 'soviet:hull_wedge', 2),
    b(-3, -1, 'soviet:thruster_diesel', 0), b(-3, 0, 'soviet:armor_belt'), b(-3, 1, 'soviet:thruster_diesel', 0),
  ],
});

export const SOVREMENNY_DD_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:sovremenny_dd',
  name: 'Sovremenny Destroyer',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(6, -1, 'soviet:armor_wedge', 0), b(6, 0, 'soviet:armor_belt'), b(6, 1, 'soviet:armor_wedge', 1),
    b(5, -2, 'soviet:thruster_maneuver', 3), b(5, -1, 'soviet:armor_era'), b(5, 0, 'soviet:turret_ak130'), b(5, 1, 'soviet:armor_era'), b(5, 2, 'soviet:thruster_maneuver', 1),
    b(4, -2, 'soviet:armor_wedge', 0), b(4, -1, 'soviet:hull_casemate'), b(4, 0, 'soviet:rocket_rbu6000'), b(4, 1, 'soviet:hull_casemate'), b(4, 2, 'soviet:armor_wedge', 1),
    b(3, -2, 'soviet:armor_era'), b(3, -1, 'soviet:msl_moskit'), b(3, 0, 'soviet:hull_steel'), b(3, 1, 'soviet:msl_moskit'), b(3, 2, 'soviet:armor_era'),
    b(2, -2, 'soviet:hull_casemate'), b(2, -1, 'soviet:ciws_ak630'), b(2, 0, 'soviet:turret_ak100'), b(2, 1, 'soviet:ciws_ak630'), b(2, 2, 'soviet:hull_casemate'),
    b(1, -2, 'soviet:armor_belt'), b(1, -1, 'soviet:torp_533'), b(1, 0, 'soviet:repair_bulkhead'), b(1, 1, 'soviet:torp_533'), b(1, 2, 'soviet:armor_belt'),
    b(0, -2, 'soviet:armor_era'), b(0, -1, 'soviet:sam_kinzhal'), b(0, 1, 'soviet:sam_kinzhal'), b(0, 2, 'soviet:armor_era'),
    b(-1, -2, 'soviet:hull_steel'), b(-1, -1, 'soviet:hull_casemate'), b(-1, 0, 'soviet:turret_ak130'), b(-1, 1, 'soviet:hull_casemate'), b(-1, 2, 'soviet:hull_steel'),
    b(-2, -2, 'soviet:hull_wedge', 3), b(-2, -1, 'soviet:armor_belt'), b(-2, 0, 'soviet:hull_steel'), b(-2, 1, 'soviet:armor_belt'), b(-2, 2, 'soviet:hull_wedge', 2),
    b(-3, -1, 'soviet:thruster_cogag', 0), b(-3, 0, 'soviet:armor_belt'), b(-3, 1, 'soviet:thruster_cogag', 0),
  ],
});

export const SLAVA_CRUISER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:slava_cruiser',
  name: 'Slava Missile Cruiser',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(7, -1, 'soviet:armor_wedge', 0), b(7, 0, 'soviet:citadel_bunker'), b(7, 1, 'soviet:armor_wedge', 1),
    b(6, -2, 'soviet:armor_wedge', 0), b(6, -1, 'soviet:armor_era'), b(6, 0, 'soviet:turret_ak130'), b(6, 1, 'soviet:armor_era'), b(6, 2, 'soviet:armor_wedge', 1),
    b(5, -2, 'soviet:thruster_maneuver', 3), b(5, -1, 'soviet:citadel_bunker'), b(5, 0, 'soviet:rocket_rbu6000'), b(5, 1, 'soviet:citadel_bunker'), b(5, 2, 'soviet:thruster_maneuver', 1),
    b(4, -3, 'soviet:armor_wedge', 0), b(4, -2, 'soviet:armor_era'), b(4, -1, 'soviet:msl_moskit'), b(4, 0, 'soviet:hull_casemate'), b(4, 1, 'soviet:msl_moskit'), b(4, 2, 'soviet:armor_era'), b(4, 3, 'soviet:armor_wedge', 1),
    b(3, -3, 'soviet:armor_era'), b(3, -2, 'soviet:ciws_ak630'), b(3, -1, 'soviet:citadel_bunker'), b(3, 0, 'soviet:msl_oniks'), b(3, 1, 'soviet:citadel_bunker'), b(3, 2, 'soviet:ciws_ak630'), b(3, 3, 'soviet:armor_era'),
    b(2, -3, 'soviet:hull_casemate'), b(2, -2, 'soviet:msl_granit'), b(2, -1, 'soviet:hull_steel'), b(2, 0, 'soviet:turret_b38_180'), b(2, 1, 'soviet:hull_steel'), b(2, 2, 'soviet:msl_granit'), b(2, 3, 'soviet:hull_casemate'),
    b(1, -3, 'soviet:armor_belt'), b(1, -2, 'soviet:sam_kinzhal'), b(1, -1, 'soviet:repair_bulkhead'), b(1, 0, 'soviet:hull_steel'), b(1, 1, 'soviet:repair_bulkhead'), b(1, 2, 'soviet:sam_kinzhal'), b(1, 3, 'soviet:armor_belt'),
    b(0, -3, 'soviet:armor_era'), b(0, -2, 'soviet:torp_533'), b(0, -1, 'soviet:citadel_bunker'), b(0, 1, 'soviet:citadel_bunker'), b(0, 2, 'soviet:torp_533'), b(0, 3, 'soviet:armor_era'),
    b(-1, -3, 'soviet:hull_wedge', 3), b(-1, -2, 'soviet:msl_oniks'), b(-1, -1, 'soviet:hull_casemate'), b(-1, 0, 'soviet:turret_ak130'), b(-1, 1, 'soviet:hull_casemate'), b(-1, 2, 'soviet:msl_oniks'), b(-1, 3, 'soviet:hull_wedge', 2),
    b(-2, -2, 'soviet:armor_belt'), b(-2, -1, 'soviet:ciws_ak630'), b(-2, 0, 'soviet:hull_steel'), b(-2, 1, 'soviet:ciws_ak630'), b(-2, 2, 'soviet:armor_belt'),
    b(-3, -2, 'soviet:hull_steel'), b(-3, -1, 'soviet:hull_steel'), b(-3, 0, 'soviet:armor_belt'), b(-3, 1, 'soviet:hull_steel'), b(-3, 2, 'soviet:hull_steel'),
    b(-4, -2, 'soviet:thruster_cogag', 0), b(-4, -1, 'soviet:thruster_cogag', 0), b(-4, 0, 'soviet:armor_belt'), b(-4, 1, 'soviet:thruster_cogag', 0), b(-4, 2, 'soviet:thruster_cogag', 0),
  ],
});

export const KIROV_BATTLECRUISER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'soviet:kirov_battlecruiser',
  name: 'Kirov Battlecruiser',
  blocks: [
    b(0, 0, 'soviet:command'),
    b(9, -1, 'soviet:armor_wedge', 0), b(9, 0, 'soviet:citadel_bunker'), b(9, 1, 'soviet:armor_wedge', 1),
    b(8, -2, 'soviet:armor_wedge', 0), b(8, -1, 'soviet:armor_era'), b(8, 0, 'soviet:armor_era'), b(8, 1, 'soviet:armor_era'), b(8, 2, 'soviet:armor_wedge', 1),
    b(7, -2, 'soviet:thruster_maneuver', 3), b(7, -1, 'soviet:citadel_bunker'), b(7, 0, 'soviet:turret_b38_180'), b(7, 1, 'soviet:citadel_bunker'), b(7, 2, 'soviet:thruster_maneuver', 1),
    b(6, -3, 'soviet:armor_wedge', 0), b(6, -2, 'soviet:armor_era'), b(6, -1, 'soviet:rocket_rbu6000'), b(6, 0, 'soviet:citadel_bunker'), b(6, 1, 'soviet:rocket_rbu6000'), b(6, 2, 'soviet:armor_era'), b(6, 3, 'soviet:armor_wedge', 1),
    b(5, -3, 'soviet:armor_era'), b(5, -2, 'soviet:ciws_ak630'), b(5, -1, 'soviet:msl_granit'), b(5, 0, 'soviet:turret_ak130'), b(5, 1, 'soviet:msl_granit'), b(5, 2, 'soviet:ciws_ak630'), b(5, 3, 'soviet:armor_era'),
    b(4, -3, 'soviet:citadel_bunker'), b(4, -2, 'soviet:sam_kinzhal'), b(4, -1, 'soviet:citadel_bunker'), b(4, 0, 'soviet:repair_bulkhead'), b(4, 1, 'soviet:citadel_bunker'), b(4, 2, 'soviet:sam_kinzhal'), b(4, 3, 'soviet:citadel_bunker'),
    b(3, -3, 'soviet:armor_era'), b(3, -2, 'soviet:msl_oniks'), b(3, -1, 'soviet:msl_granit'), b(3, 0, 'soviet:turret_b38_180'), b(3, 1, 'soviet:msl_granit'), b(3, 2, 'soviet:msl_oniks'), b(3, 3, 'soviet:armor_era'),
    b(2, -3, 'soviet:hull_casemate'), b(2, -2, 'soviet:torp_533'), b(2, -1, 'soviet:citadel_bunker'), b(2, 0, 'soviet:hull_steel'), b(2, 1, 'soviet:citadel_bunker'), b(2, 2, 'soviet:torp_533'), b(2, 3, 'soviet:hull_casemate'),
    b(1, -3, 'soviet:armor_belt'), b(1, -2, 'soviet:ciws_ak630'), b(1, -1, 'soviet:repair_bulkhead'), b(1, 0, 'soviet:citadel_bunker'), b(1, 1, 'soviet:repair_bulkhead'), b(1, 2, 'soviet:ciws_ak630'), b(1, 3, 'soviet:armor_belt'),
    b(0, -3, 'soviet:armor_era'), b(0, -2, 'soviet:msl_oniks'), b(0, -1, 'soviet:citadel_bunker'), b(0, 1, 'soviet:citadel_bunker'), b(0, 2, 'soviet:msl_oniks'), b(0, 3, 'soviet:armor_era'),
    b(-1, -3, 'soviet:hull_casemate'), b(-1, -2, 'soviet:sam_kinzhal'), b(-1, -1, 'soviet:hull_steel'), b(-1, 0, 'soviet:turret_ak130'), b(-1, 1, 'soviet:hull_steel'), b(-1, 2, 'soviet:sam_kinzhal'), b(-1, 3, 'soviet:hull_casemate'),
    b(-2, -3, 'soviet:hull_wedge', 3), b(-2, -2, 'soviet:armor_era'), b(-2, -1, 'soviet:hull_casemate'), b(-2, 0, 'soviet:rocket_rbu6000'), b(-2, 1, 'soviet:hull_casemate'), b(-2, 2, 'soviet:armor_era'), b(-2, 3, 'soviet:hull_wedge', 2),
    b(-3, -2, 'soviet:armor_belt'), b(-3, -1, 'soviet:hull_steel'), b(-3, 0, 'soviet:citadel_bunker'), b(-3, 1, 'soviet:hull_steel'), b(-3, 2, 'soviet:armor_belt'),
    b(-4, -2, 'soviet:thruster_nuclear', 0), b(-4, -1, 'soviet:thruster_cogag', 0), b(-4, 0, 'soviet:thruster_nuclear', 0), b(-4, 1, 'soviet:thruster_cogag', 0), b(-4, 2, 'soviet:thruster_nuclear', 0),
  ],
});
