You are working on a modular modern naval warfare game built with TypeScript, Rapier2D (WASM), PixiJS v8, React, Zod, and Vitest. Follow these rules strictly on every task.

---

## 1. Session Startup Protocol (Do This First)
Before editing code or proposing a plan at the start of a session:
1. Read `ARCHITECTURE.md` to refresh coordinate conventions, module boundaries, and subsystem contracts.
2. Read `STATUS.md` to see the active milestone, recently completed tasks, and known issues.
3. Inspect the relevant Zod schemas in `src/schemas/` (once scaffolded) before changing shared data structures.

---

## 2. Hard Invariants (Never Violate)
- **Headless Simulation Purity:** NEVER import `pixi.js`, `react`, `window`, `document`, or browser globals anywhere inside `src/sim/`, `src/schemas/`, `src/data/`, or `src/mods/`.
- **Consistent Naval Units & Coordinate Frame:** `src/sim/` uses `(m, t, s, rad)` exclusively (`+X` East, `+Y` South, `0 rad` = East, `+θ` = Clockwise, ship bow = `+X`), with forces in `kN`, energy in `kJ`, and seawater density in `t/m³` (`~1.025 t/m³`). Never convert to pixels inside `src/sim/`. See `ARCHITECTURE.md` for the full derived unit table.
- **Data-Driven Definitions (Pragmatic Early Stage):** Entity and equipment definitions use Zod schemas and `"namespace:id"` string identifiers (e.g., `"core:hull_basic"`). Never introduce numeric block/faction IDs. During early prototyping, typed TypeScript config/constants modules are allowed instead of forcing every tuning number into external JSON files or `cvars.json` upfront.
- **Unidirectional State & Commands:** `src/render/` reads `Readonly` views of `World` state (no per-frame deep-clone snapshots), and `src/ui/` subscribes to coarse summaries/events. Both mutate simulation state solely via `World.enqueueCommand(...)`.
- **Deterministic Simulation:** Never call `Math.random()` inside `src/sim/`. Always use a seeded PRNG module inside `src/sim/`.

---

## 3. Code Quality & Modularity Rules
- **File Size Discipline:** Keep source files focused and under ~300 lines. If a file grows beyond that, split by single responsibility rather than accumulating god-objects.
- **Strict TypeScript:** Zero `any`, zero `@ts-ignore`, zero unsafe non-null assertions (`!`) unless guarded immediately above.
- **No Drive-By Refactors:** Only modify files directly required for the current task. Do not reformat unrelated files or rename public interfaces without explicit user approval.
- **Zero-Allocation Hot Paths:** Avoid creating temporary objects/arrays inside per-tick physics, drag, or render loops where simple math or pooled buffers suffice.
- **Rapier2D Compat Usage:** Always import from `@dimforge/rapier2d-compat` and ensure async `RAPIER.init()` is awaited once at startup (and in Vitest `beforeAll` hooks). Always call `body.recomputeMassPropertiesFromColliders()` after dynamically attaching or detaching colliders, and treat Rapier `ColliderHandle` values as opaque `number` keys (never bitwise-truncate). Never leave leaked Rapier rigid bodies or colliders when a ship or debris sinks—explicitly remove them.

---

## 4. Implementation Workflow
For feature or bugfix tasks, follow this sequence as applicable to the task scope:
1. **Plan:** State the minimal set of files to create/modify and confirm alignment with `ARCHITECTURE.md`.
2. **Schema / Data (when applicable):** Update `src/schemas/` and core data/config files if data contracts change.
3. **Headless Sim + Tests (when applicable):** Implement core logic in `src/sim/` and write deterministic Vitest unit tests in `tests/sim/` verifying edge cases (e.g., zero-speed turning, collision cleanup, deterministic stepping).
4. **Render / UI (when applicable):** Wire visual representation in `src/render/` and controls/HUD in `src/ui/` (plus debug overlays when debugging new physics, sensor, or AI behavior). Pure doc, scaffold, or headless `src/sim/` tasks do not require dummy render or UI changes.
5. **Verify:** Run all applicable quality gates before concluding.
6. **Handoff:** Update `STATUS.md` with what changed, how it was verified, and the recommended next task.

---

## 5. Mandatory Verification Gates
Once project tooling (`package.json`) is initialized in M0, a code task is NOT complete until all relevant commands succeed cleanly in the terminal:
```bash
npm run typecheck   # tsc --noEmit (must report 0 errors)
npm test            # vitest run (all sim & schema tests must pass)
npm run build       # vite build (must bundle cleanly with 0 errors)
```
