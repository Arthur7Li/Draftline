/** Fixed headless simulation step in seconds (60 Hz). */
export const FIXED_DT = 1 / 60;

/** Maximum accumulated real-time delta per animation frame to prevent spiral of death. */
export const MAX_FRAME_DELTA_S = 0.25;

/** Ship grid cell dimension in meters (2.0 m x 2.0 m). */
export const CELL_SIZE_M = 2.0;

/** Number of minor grid cells per major world grid division. */
export const MAJOR_GRID_CELLS = 10;

/** Major world grid division in meters (20.0 m). */
export const MAJOR_GRID_SIZE_M = CELL_SIZE_M * MAJOR_GRID_CELLS;

/** Seawater density in metric tons per cubic meter (t/m^3). */
export const SEAWATER_DENSITY_T_M3 = 1.025;

/** Default deterministic PRNG seed for newly initialized worlds. */
export const DEFAULT_WORLD_SEED = 0x5f3759df;
