import type { BlockRotation } from '../../schemas/block';
import { ShipBlueprintSchema, type BlueprintBlock, type ShipBlueprint } from '../../schemas/blueprint';

const b = (gx: number, gy: number, blockId: string, rotation: BlockRotation = 0): BlueprintBlock => ({
  gx, gy, blockId, rotation,
});

export const VISBY_STEALTH_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'nato:visby_stealth',
  name: 'Visby Stealth Littoral',
  blocks: [
    b(0, 0, 'core:command'),
    b(4, -1, 'nato:hull_composite_wedge', 0), b(4, 0, 'core:armor'), b(4, 1, 'nato:hull_composite_wedge', 1),
    b(3, -1, 'nato:hull_composite'), b(3, 0, 'nato:hull_composite'), b(3, 1, 'nato:hull_composite'),
    b(2, -2, 'nato:hull_composite_wedge', 0), b(2, -1, 'nato:hull_composite'), b(2, 0, 'nato:turret_57mm'), b(2, 1, 'nato:hull_composite'), b(2, 2, 'nato:hull_composite_wedge', 1),
    b(1, -2, 'nato:hull_composite'), b(1, -1, 'nato:hull_composite'), b(1, 0, 'nato:hull_composite'), b(1, 1, 'nato:hull_composite'), b(1, 2, 'nato:hull_composite'),
    b(0, -2, 'nato:hull_composite'), b(0, -1, 'nato:vls_harpoon'), b(0, 1, 'nato:vls_harpoon'), b(0, 2, 'nato:hull_composite'),
    b(-1, -2, 'nato:hull_composite'), b(-1, -1, 'nato:hull_composite'), b(-1, 0, 'nato:ciws_phalanx'), b(-1, 1, 'nato:hull_composite'), b(-1, 2, 'nato:hull_composite'),
    b(-2, -2, 'nato:hull_composite'), b(-2, -1, 'nato:hull_hydrofoil'), b(-2, 0, 'nato:hull_hydrofoil'), b(-2, 1, 'nato:hull_hydrofoil'), b(-2, 2, 'nato:hull_composite'),
    b(-3, -2, 'nato:hull_composite_wedge', 3), b(-3, -1, 'nato:hull_composite'), b(-3, 0, 'nato:hull_composite'), b(-3, 1, 'nato:hull_composite'), b(-3, 2, 'nato:hull_composite_wedge', 2),
    b(-4, -1, 'core:thruster', 0), b(-4, 0, 'nato:hull_composite'), b(-4, 1, 'core:thruster', 0),
  ],
});

export const ZUMWALT_RAIL_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'nato:zumwalt_rail',
  name: 'Zumwalt Rail Cruiser',
  blocks: [
    b(0, 0, 'core:command'),
    b(6, -1, 'nato:armor_wedge', 0), b(6, 0, 'core:armor'), b(6, 1, 'nato:armor_wedge', 1),
    b(5, -2, 'nato:thruster_azimuth', 3), b(5, -1, 'core:armor'), b(5, 0, 'core:armor'), b(5, 1, 'core:armor'), b(5, 2, 'nato:thruster_azimuth', 1),
    b(4, -2, 'nato:armor_wedge', 0), b(4, -1, 'core:armor'), b(4, 0, 'nato:turret_railgun'), b(4, 1, 'core:armor'), b(4, 2, 'nato:armor_wedge', 1),
    b(3, -2, 'core:armor'), b(3, -1, 'nato:citadel_bulkhead'), b(3, 0, 'core:hull'), b(3, 1, 'nato:citadel_bulkhead'), b(3, 2, 'core:armor'),
    b(2, -2, 'core:hull'), b(2, -1, 'nato:vls_harpoon'), b(2, 0, 'nato:turret_railgun'), b(2, 1, 'nato:vls_harpoon'), b(2, 2, 'core:hull'),
    b(1, -2, 'core:hull'), b(1, -1, 'nato:citadel_bulkhead'), b(1, 0, 'core:hull'), b(1, 1, 'nato:citadel_bulkhead'), b(1, 2, 'core:hull'),
    b(0, -2, 'core:hull'), b(0, -1, 'nato:ciws_phalanx'), b(0, 1, 'nato:ciws_phalanx'), b(0, 2, 'core:hull'),
    b(-1, -2, 'core:hull'), b(-1, -1, 'nato:citadel_bulkhead'), b(-1, 0, 'nato:turret_57mm'), b(-1, 1, 'nato:citadel_bulkhead'), b(-1, 2, 'core:hull'),
    b(-2, -2, 'core:armor'), b(-2, -1, 'core:hull'), b(-2, 0, 'nato:citadel_bulkhead'), b(-2, 1, 'core:hull'), b(-2, 2, 'core:armor'),
    b(-3, -2, 'core:hull_wedge', 3), b(-3, -1, 'core:hull'), b(-3, 0, 'core:hull'), b(-3, 1, 'core:hull'), b(-3, 2, 'core:hull_wedge', 2),
    b(-4, -1, 'core:hull'), b(-4, 0, 'core:hull'), b(-4, 1, 'core:hull'),
    b(-5, -1, 'nato:thruster_turbine', 0), b(-5, 0, 'nato:thruster_turbine', 0), b(-5, 1, 'nato:thruster_turbine', 0),
  ],
});

export const AEGIS_DESTROYER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'nato:aegis_destroyer',
  name: 'Aegis DDG-1 Destroyer',
  blocks: [
    b(0, 0, 'core:command'),
    b(7, -1, 'nato:armor_wedge', 0), b(7, 0, 'nato:citadel_bulkhead'), b(7, 1, 'nato:armor_wedge', 1),
    b(6, -2, 'nato:armor_wedge', 0), b(6, -1, 'core:armor'), b(6, 0, 'core:armor'), b(6, 1, 'core:armor'), b(6, 2, 'nato:armor_wedge', 1),
    b(5, -2, 'nato:thruster_azimuth', 3), b(5, -1, 'core:armor'), b(5, 0, 'nato:turret_ags_155'), b(5, 1, 'core:armor'), b(5, 2, 'nato:thruster_azimuth', 1),
    b(4, -2, 'core:armor'), b(4, -1, 'core:hull'), b(4, 0, 'nato:citadel_bulkhead'), b(4, 1, 'core:hull'), b(4, 2, 'core:armor'),
    b(3, -3, 'core:hull_wedge', 0), b(2, -3, 'core:hull'), b(2, -2, 'nato:vls_mk41_bank'), b(3, 0, 'core:hull'), b(2, 0, 'nato:searam_pd'), b(2, 1, 'nato:vls_mk41_bank'), b(3, 3, 'core:hull_wedge', 1), b(2, 3, 'core:hull'),
    b(1, -3, 'core:hull'), b(1, -2, 'nato:turret_76mm_otomat'), b(1, -1, 'core:hull'), b(1, 0, 'nato:turret_57mm'), b(1, 1, 'core:hull'), b(1, 2, 'nato:turret_76mm_otomat'), b(1, 3, 'core:hull'),
    b(0, -3, 'core:armor'), b(0, -2, 'nato:torpedo_mk32'), b(0, -1, 'nato:citadel_bulkhead'), b(0, 1, 'nato:citadel_bulkhead'), b(0, 2, 'nato:torpedo_mk32'), b(0, 3, 'core:armor'),
    b(-1, -3, 'core:hull'), b(-2, -3, 'core:hull_wedge', 3), b(-1, -2, 'core:hull'), b(-2, -2, 'nato:ciws_phalanx'),
    b(-2, -1, 'nato:armor_plate_2x1'), b(-1, 0, 'nato:chaff_srboc'), b(-2, 0, 'core:turret_cannon'), b(-2, 1, 'nato:armor_plate_2x1'),
    b(-1, 2, 'core:hull'), b(-2, 2, 'nato:ciws_phalanx'), b(-1, 3, 'core:hull'), b(-2, 3, 'core:hull_wedge', 2),
    b(-3, -2, 'core:hull'), b(-3, -1, 'core:hull'), b(-3, 0, 'core:hull'), b(-3, 1, 'core:hull'), b(-3, 2, 'core:hull'),
    b(-4, -2, 'core:armor'), b(-4, 0, 'nato:decoy_nixie'), b(-4, 2, 'core:armor'),
    b(-5, -2, 'core:hull'), b(-5, -1, 'nato:thruster_twin_lm2500', 0), b(-5, 0, 'core:armor'), b(-5, 1, 'nato:thruster_twin_lm2500', 0), b(-5, 2, 'core:hull'),
  ],
});

export const SALVAGE_TENDER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'nato:salvage_tender',
  name: 'Salvage Tender',
  blocks: [
    b(0, 0, 'core:command'),
    b(2, -1, 'nato:hull_composite_wedge', 0), b(2, 0, 'core:armor'), b(2, 1, 'nato:hull_composite_wedge', 1),
    b(1, -1, 'nato:hull_composite'), b(1, 0, 'core:turret_autocannon'), b(1, 1, 'nato:hull_composite'),
    b(0, -1, 'nato:hull_composite'), b(0, 1, 'nato:hull_composite'),
    b(-1, -1, 'nato:hull_composite'), b(-1, 0, 'nato:hull_composite'), b(-1, 1, 'nato:hull_composite'),
    b(-2, -1, 'core:thruster', 0), b(-2, 0, 'core:armor'), b(-2, 1, 'core:thruster', 0),
  ],
});

export const TICONDEROGA_CRUISER_BLUEPRINT: ShipBlueprint = ShipBlueprintSchema.parse({
  id: 'nato:ticonderoga_cruiser',
  name: 'Ticonderoga Cruiser',
  blocks: [
    b(0, 0, 'core:command'),
    b(9, -1, 'nato:armor_wedge', 0), b(9, 0, 'nato:citadel_bulkhead'), b(9, 1, 'nato:armor_wedge', 1),
    b(8, -2, 'nato:armor_wedge', 0), b(8, -1, 'core:armor'), b(8, 0, 'core:armor'), b(8, 1, 'core:armor'), b(8, 2, 'nato:armor_wedge', 1),
    b(7, -2, 'nato:thruster_azimuth', 3), b(6, -2, 'core:armor'), b(5, -2, 'core:armor'),
    b(7, -1, 'core:armor'), b(6, -1, 'nato:citadel_bulkhead'), b(5, -1, 'core:armor'),
    b(5, 0, 'nato:turret_railgun_spinal'),
    b(7, 1, 'core:armor'), b(6, 1, 'nato:citadel_bulkhead'), b(5, 1, 'core:armor'),
    b(7, 2, 'nato:thruster_azimuth', 1), b(6, 2, 'core:armor'), b(5, 2, 'core:armor'),
    b(4, -3, 'nato:armor_wedge', 0), b(3, -3, 'core:armor'), b(3, -2, 'nato:turret_dual_155'),
    b(4, 0, 'nato:citadel_bulkhead'), b(3, 0, 'nato:damage_control'),
    b(3, 1, 'nato:turret_dual_155'), b(4, 3, 'nato:armor_wedge', 1), b(3, 3, 'core:armor'),
    b(2, -3, 'core:hull'), b(1, -3, 'core:hull'), b(1, -2, 'nato:vls_mk41_bank'),
    b(2, 0, 'nato:turret_76mm_otomat'), b(1, 0, 'nato:chaff_srboc'),
    b(1, 1, 'nato:vls_mk41_bank'), b(2, 3, 'core:hull'), b(1, 3, 'core:hull'),
    b(0, -3, 'core:armor'), b(0, -2, 'nato:torpedo_mk32'), b(0, -1, 'nato:citadel_bulkhead'), b(0, 1, 'nato:citadel_bulkhead'), b(0, 2, 'nato:torpedo_mk32'), b(0, 3, 'core:armor'),
    b(-2, -3, 'nato:armor_plate_2x1'), b(-2, -2, 'nato:sam_sm2_vls'),
    b(-1, 0, 'nato:decoy_nixie'), b(-2, 0, 'nato:damage_control'),
    b(-2, 1, 'nato:sam_sm2_vls'), b(-2, 3, 'nato:armor_plate_2x1'),
    b(-3, -3, 'core:hull_wedge', 3), b(-3, -2, 'nato:ciws_phalanx'), b(-3, -1, 'core:hull'), b(-3, 0, 'nato:vls_tomahawk'), b(-3, 1, 'core:hull'), b(-3, 2, 'nato:ciws_phalanx'), b(-3, 3, 'core:hull_wedge', 2),
    b(-4, -2, 'core:armor'), b(-4, -1, 'core:hull'), b(-4, 0, 'core:hull'), b(-4, 1, 'core:hull'), b(-4, 2, 'core:armor'),
    b(-5, -2, 'core:armor'), b(-6, -2, 'core:hull'), b(-6, -1, 'nato:thruster_twin_lm2500', 0),
    b(-5, 0, 'core:armor'), b(-6, 0, 'nato:thruster_iep', 0),
    b(-6, 1, 'nato:thruster_twin_lm2500', 0), b(-5, 2, 'core:armor'), b(-6, 2, 'core:hull'),
  ],
});
