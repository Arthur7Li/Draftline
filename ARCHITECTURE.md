# Architecture Specification

## 1. Design Pillars ("Naval Reassembly")
Tactile, responsive, addictive *Reassembly*-style gameplay on water takes priority over strict over-the-horizon naval realism.

1. **Compound Rigid-Body Ship Physics:** Losing or regrowing blocks immediately shifts ship mass, moment of inertia, and Center of Mass (`localCom`).
2. **Block-by-Block Destruction, Fracture & Live Reconstruction:** Ships hold an immutable `Blueprint` alongside a mutable `LiveHull`; severed sections detached from the Command Core split into drifting/sinking `Debris` bodies while surviving hulls regrow missing blocks over time.
3. **Procedural Vector Rendering:** Crisp PixiJS vector geometry (squares, wedges, rotating deck turrets, wakes) for zero sprite-art bottlenecks and high combat readability (custom GLSL shaders optional later).
4. **Lightweight State-Based Fleet AI:** Fast state machines (`Approach`, `Orbit`, `Kite`, `Regroup`) scaling to dozens of ships (`~50–150` blocks per average ship).
5. **Declarative Procedural Regions (Later Milestone):** Large open regions generated from biome/sector rules.
6. **Schema-Validated Moddability:** Zod schemas + `"namespace:id"` string IDs, starting with static core configs and layering external mod packs later.

---

## 2. Core Stack
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Build & Dev:** Vite (fast HMR in browser, runs cleanly on macOS).
- **Physics:** `@dimforge/rapier2d-compat` (Rust WASM compiled with bundled compat loader so `RAPIER.init()` works identically in Vite browser builds and Node/Vitest headless tests without custom bundler plugins).
- **Rendering:** PixiJS v8 (procedural vector and sprite rendering; custom GLSL shaders optional later polish).
- **UI Overlays:** React + Tailwind CSS (minimal HUD and debug overlays first; Blueprint Editor, Port Trade UI, and CVar panels deferred).
- **Schemas & Validation:** Zod (single source of truth for runtime validation and static TypeScript types).
- **Testing:** Vitest (headless simulation, physics, combat, and schema tests).

---

## 3. World Coordinate System, Units & Frame
Every module inside `src/sim/` MUST use consistent `(m, t, s, rad)` naval SI-scaled units. Pixel conversion happens exclusively in `src/render/`.

- **Coordinate Frame (Y-Down, matches PixiJS natively to avoid Y-flip bugs):**
  - `+X` = East (Right)
  - `+Y` = South (Down)
  - `0 rad` = Facing East (`+X`)
  - Positive rotation = Clockwise (`+θ` turns from `+X` toward `+Y`)
  - Ship local forward axis = `+X` (Bow points toward `+X`, Stern toward `-X`)
- **Fixed Simulation Step:** `FIXED_DT = 1 / 60` s (`60 Hz`).

### Consistent Derived Units (`m, t, s, rad`)
Because mass is in **metric tons** (`1 t = 1,000 kg`) to keep warship physics numerically well-conditioned in Rapier2D, all derived quantities scale by `1,000×` relative to `(m, kg, s)`:

| Quantity | Unit | Notes |
| :--- | :--- | :--- |
| Length / Position | `m` (meters) | World & local coordinates |
| Mass | `t` (metric tons) | `1 t = 1,000 kg` |
| Time | `s` (seconds) | `FIXED_DT = 1 / 60` |
| Angle / Angular Velocity | `rad`, `rad/s` | Clockwise positive |
| Velocity / Acceleration | `m/s`, `m/s²` | Linear motion |
| Force / Thrust / Drag | `kN` (kilonewtons) | `1 t · m/s² = 1,000 N = 1 kN` |
| Torque | `kN·m` | Rotational force |
| Impulse | `kN·s` | Linear momentum transfer |
| Energy / Work | `kJ` (kilojoules) | Kinetic / warhead energy |
| Power | `kW` (kilowatts) | Propulsion / generator output |
| Seawater Density ($\rho$) | `~1.025 t/m³` | **Never** use `1,025 kg/m³` |

---

## 4. Ship Grid, Compound Physics & Naval Hydrodynamics Contracts

### Orthogonal Block + Wedge Grid
- **Cell Size:** `1 grid cell = 2.0 m × 2.0 m` (`CELL_SIZE_M = 2.0`).
- **Block Shapes:** Supports `1×1` / multi-cell rectangles plus `1×1` and `2×1` right-triangle wedges/slopes for sharp bows and angled hulls.
- **Single Block Layer (Initially):** One block occupies a cell; `Turret` blocks are structural deck blocks whose `360°` rotating barrels ignore same-ship colliders.
- **Target Ship Block Counts:** Gunboat/Scout `15–35` blocks; Frigate/Cruiser `60–150` blocks; Capital Ship `250–450` blocks.

### `1×1` Command Core at `(0, 0)` Invariant
- Every ship blueprint anchors around a `1×1` Command Core at `(gx: 0, gy: 0)`, guaranteeing a true centerline spine (`gy = 0`) for mirror symmetry (`(gx, +gy)` ↔ `(gx, -gy)`).
- Rapier `RigidBody` local origin `(0, 0)` is permanently pinned to the Command Core (`body.translation()` = world position of `(0, 0)`), preventing visual jumps when blocks break off or regrow.
- Live attached blocks mount as Rapier box/convex colliders at `(gx * CELL_SIZE_M, gy * CELL_SIZE_M)` with `friction = 0`, enabling `O(1)` `ColliderHandle -> block` lookup while Rapier automatically recomputes `mass`, `angularInertia`, and `localCom` in WASM.
- BFS structural connectivity always starts from `(0, 0)`: connected blocks remain part of the ship; disconnected pieces spawn `Debris` rigid bodies; destroying `(0, 0)` destroys the ship.

### Propulsion & Water Keel Drag
- **Physical Thrusters (`addForceAtPoint`):** Engine/propeller blocks apply thrust at their physical local mount offset so engine or hull loss genuinely alters handling.
- **Smart Helm Allocation:** Player/AI provides high-level helm intent (throttle + turn/heading), and a per-ship helm allocator drives surviving thrusters/rudders.
- **Anisotropic Water Drag ("Keel Feel"):** Submerged blocks apply low longitudinal drag (`±X`) and strong lateral keel resistance (`±Y`) plus angular damping so ships carve wakes through water rather than sliding endlessly sideways.

---

## 5. Dependency Graph & State Boundaries

```text
src/schemas/ (Zod) ◀── src/data/ or data/core/
         │
         ▼
   src/sim/ (Headless, Deterministic)
     │                        ▲
     │ Readonly World View    │ World.enqueueCommand(...)
     ▼                        │
src/render/ (PixiJS) ◀── src/ui/ (React, ~10 Hz / Events)
```

- **Schemas & Core Data (`src/schemas/`, `src/data/` or `data/core/`):** Zod schemas validate static core definitions first. External mod-pack merging and overrides are deferred until the core gameplay loop is solid.
- **Headless Simulation (`src/sim/`):** Pure TypeScript + `@dimforge/rapier2d-compat` (`World`, physics, entities, seeded PRNG). Zero imports from `pixi.js`, `react`, `window`, `document`, or DOM globals.
- **State Read Path (Zero-Allocation Friendly):** `src/render/` reads a `Readonly` view of `World` state each animation frame (using lightweight `prev`/`curr` transform interpolation if needed—never deep-cloning the full world at 60 Hz). `src/ui/` (React) subscribes to coarse UI summaries at ~10 Hz or on discrete events.
- **Mutation Write Path:** Both `src/render/` (input controllers) and `src/ui/` treat simulation state as strictly read-only and mutate it exclusively via `World.enqueueCommand(...)`.

---

## 6. Scope Phasing & Barebones Milestone Roadmap

| Locked Now (Day-1 Foundations) | Deferred to Later Milestones |
| :--- | :--- |
| Headless `src/sim/` purity (zero Pixi/React/DOM imports) | External `ModLoader` pack/override pipeline |
| `(m, t, s, rad -> kN, kJ)` unit system & Y-down CW frame | CVar UI panel & forcing every prototype constant into external JSON |
| `2.0 m` grid + `1×1` Command Core pinned at `(0, 0)` | Custom GLSL bathymetry/wake shaders |
| Unidirectional `World.enqueueCommand(...)` + `Readonly` render views | Declarative procedural world/biome generation |
| Deterministic seeded PRNG in `src/sim/` | Island radar occlusion |
| Explicit Rapier2D body/collider cleanup & `"namespace:id"` strings | Ship Blueprint Editor & Port Trade / campaign UIs |

### Ordered Milestones
- **M0 — Minimal Barebones Scaffold & Core Loop:** `package.json`, Vite, Vitest, Rapier2D init, seeded PRNG, fixed-step `World` + command queue, PixiJS reference grid + camera pan/zoom, minimal React HUD.
- **M1 — Compound Ship Physics, Water Keel Drag & Debug Break/Regrow Toy:** Static blueprint (`Core`, squares, wedges, thrusters), smart helm + `addForceAtPoint`, anisotropic keel drag, live `CoM` debug overlay, click-to-destroy & regrow blocks + BFS debris split.
- **M2 — Weapons & Combat Loop:** Rotating turret blocks, projectiles/explosions, per-collider block damage.
- **M3 — Lightweight State AI Skirmishes:** Dozens of AI ships fighting, fracturing, and reconstructing (same-faction friendly-fire pass-through by default).
- **M4+ — Ship Builder UI, Procedural Regions, Custom Shaders, External Mod Loader & Hardcore Mode:** Layered on once M1–M3 feel genuinely addictive, including a **Hardcore / Realistic Mode** toggle (`friendlyFire: true`) where allied shots and HE splash damage friendly hulls.
