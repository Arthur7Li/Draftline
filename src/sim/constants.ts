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

/** Post-damage cooldown before automatic hull reconstruction begins (seconds). */
export const REGROW_COOLDOWN_S = 3.0;

/** Interval between reconstructing individual adjacent blocks (seconds). */
export const REGROW_STEP_S = 0.3;

/** Duration before severed debris chunks sink and are freed from Rapier (seconds). */
export const DEBRIS_LIFETIME_S = 8.0;

/** Per-block linear and quadratic hydrodynamic drag coefficients (forward vs lateral keel). */
export const HYDRO_LIN_FWD = 0.08;
export const HYDRO_QUAD_FWD = 0.018;
export const HYDRO_LIN_LAT = 2.4;
export const HYDRO_QUAD_LAT = 0.36;

/** Smart helm waterjet mixing and capped yaw-rate damping constants. */
export const THRUSTER_REVERSE_RATIO = 0.45;
export const THRUSTER_MAX_GIMBAL_RAD = Math.PI / 6;
export const HELM_YAW_DAMP_GAIN = 0.65;
export const HELM_YAW_DAMP_MAX = 0.35;

/** Bounded Skirmish / Test Arena perimeter dimensions in meters. */
export const ARENA_HALF_WIDTH_M = 180;
export const ARENA_HALF_HEIGHT_M = 130;
export const ARENA_WALL_THICKNESS_M = 6.0;
