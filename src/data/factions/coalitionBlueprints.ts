import type { BlockRotation } from '../../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../../schemas/blueprint';

const b = (gx: number, gy: number, blockId: string, rotation: BlockRotation = 0): BlueprintBlock => ({
  gx, gy, blockId, rotation,
});

export const COALITION_PIONEER_CUTTER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'coalition:pioneer_cutter',
  name: 'Pioneer Cutter',
  blocks: [
    b(0, 0, 'coalition:command'),
    b(3, -1, 'coalition:wedge_modular', 0), b(3, 0, 'coalition:armor_bulkhead'), b(3, 1, 'coalition:wedge_modular', 1),
    b(2, -1, 'coalition:hull_modular'), b(2, 0, 'coalition:turret_105mm'), b(2, 1, 'coalition:hull_modular'),
    b(1, -2, 'coalition:wedge_modular', 0), b(1, -1, 'coalition:turret_35mm'), b(1, 0, 'coalition:hull_modular'), b(1, 1, 'coalition:turret_35mm'), b(1, 2, 'coalition:wedge_modular', 1),
    b(0, -2, 'coalition:armor_bulkhead'), b(0, -1, 'coalition:hull_modular'), b(0, 1, 'coalition:hull_modular'), b(0, 2, 'coalition:armor_bulkhead'),
    b(-1, -2, 'coalition:wedge_modular', 3), b(-1, -1, 'coalition:hull_modular'), b(-1, 0, 'coalition:ciws_guardian'), b(-1, 1, 'coalition:hull_modular'), b(-1, 2, 'coalition:wedge_modular', 2),
    b(-2, -1, 'coalition:hull_modular'), b(-2, 0, 'coalition:hull_modular'), b(-2, 1, 'coalition:hull_modular'),
    b(-3, -1, 'coalition:thruster_marine', 0), b(-3, 0, 'coalition:armor_bulkhead'), b(-3, 1, 'coalition:thruster_marine', 0),
  ],
});

export const COALITION_FLEET_TENDER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'coalition:fleet_tender',
  name: 'Support Tender',
  blocks: [
    b(0, 0, 'coalition:command'),
    b(3, -1, 'coalition:wedge_modular', 0), b(3, 0, 'coalition:armor_bulkhead'), b(3, 1, 'coalition:wedge_modular', 1),
    b(2, -1, 'coalition:hull_modular'), b(2, 0, 'coalition:vls_strike'), b(2, 1, 'coalition:hull_modular'),
    b(1, -2, 'coalition:wedge_modular', 0), b(1, -1, 'coalition:ciws_guardian'), b(1, 0, 'coalition:hull_modular'), b(1, 1, 'coalition:ciws_guardian'), b(1, 2, 'coalition:wedge_modular', 1),
    b(0, -2, 'coalition:hull_modular'), b(0, -1, 'coalition:repair_bay'), b(0, 1, 'coalition:repair_bay'), b(0, 2, 'coalition:hull_modular'),
    b(-1, -2, 'coalition:wedge_modular', 3), b(-1, -1, 'coalition:hull_modular'), b(-1, 0, 'coalition:turret_35mm'), b(-1, 1, 'coalition:hull_modular'), b(-1, 2, 'coalition:wedge_modular', 2),
    b(-2, -1, 'coalition:hull_modular'), b(-2, 0, 'coalition:hull_modular'), b(-2, 1, 'coalition:hull_modular'),
    b(-3, -1, 'coalition:thruster_marine', 0), b(-3, 0, 'coalition:armor_bulkhead'), b(-3, 1, 'coalition:thruster_marine', 0),
  ],
});

export const COALITION_SALVAGE_TENDER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'coalition:salvage_tender',
  name: 'Coalition Salvage Tender',
  blocks: [
    b(0, 0, 'coalition:command'),
    b(2, -1, 'coalition:wedge_modular', 0), b(2, 0, 'coalition:armor_bulkhead'), b(2, 1, 'coalition:wedge_modular', 1),
    b(1, -1, 'coalition:hull_modular'), b(1, 0, 'coalition:ciws_guardian'), b(1, 1, 'coalition:hull_modular'),
    b(0, -1, 'coalition:hull_modular'), b(0, 1, 'coalition:hull_modular'),
    b(-1, -1, 'coalition:hull_modular'), b(-1, 0, 'coalition:hull_modular'), b(-1, 1, 'coalition:hull_modular'),
    b(-2, -1, 'coalition:thruster_marine', 0), b(-2, 0, 'coalition:armor_bulkhead'), b(-2, 1, 'coalition:thruster_marine', 0),
  ],
});
