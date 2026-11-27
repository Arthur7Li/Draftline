You are working on a modular modern naval warfare game built with TypeScript, Rapier2D (WASM), PixiJS v8, React, Zod, and Vitest. Follow these rules strictly on every task.

---

## 1. Session Startup Protocol (Do This First)
Before editing code or proposing a plan at the start of a session:
1. Read `ARCHITECTURE.md` to refresh coordinate conventions, module boundaries, and subsystem contracts.
2. Read `docs/STATUS.md` to see the active milestone, recently completed tasks, and known issues.
3. Inspect the relevant Zod schemas in `src/schemas/` before touching any data structure or JSON file.

---

## 2. Hard Invariants (Never Violate)
- **Headless Simulation Purity:** NEVER import `pixi.js`, `react`, `window`, `document`, or browser globals anywhere inside `src/sim/`, `src/schemas/`, or `src/mods/`.
- **SI Units & Coordinate Frame:** `src/sim/` uses meters, metric tons, seconds, and radians exclusively (`+X` East, `+Y` South, `0 rad` = East, `+θ` = Clockwise, ship bow = `+X`). Never convert to pixels inside `src/sim/`.
- **Schema-First & Data-Driven:** Never hardcode block specs, weapon stats, or tuning numbers inside TypeScript logic. Add new properties to `src/schemas/` first, populate `data/core/` or `data/cvars.json`, and read from `Registry` or `CVars`.
- **Namespaced IDs Only:** Every moddable entity uses `"namespace:id"` strings (e.g., `"core:ciws_phalanx"`). Never introduce numeric block/faction IDs.
- **Unidirectional Commands:** `src/render/` and `src/ui/` must treat `SimSnapshot` as strictly read-only and mutate simulation state solely via `World.enqueueCommand(...)`.
- **Deterministic Simulation:** Never call `Math.random()` inside `src/sim/`. Always use the seeded PRNG from `src/sim/math/prng.ts`.

---

## 3. Code Quality & Modularity Rules
- **File Size Discipline:** Keep source files focused and under ~300 lines. If a file grows beyond that, split by single responsibility rather than accumulating god-objects.
- **Strict TypeScript:** Zero `any`, zero `@ts-ignore`, zero unsafe non-null assertions (`!`) unless guarded immediately above.
- **No Drive-By Refactors:** Only modify files directly required for the current task. Do not reformat unrelated files or rename public interfaces without explicit user approval.
- **Zero-Allocation Hot Paths:** Avoid creating temporary objects/arrays inside per-tick physics, drag, or render loops (`World.step`, `Hydrodynamics`, `ShipLayer`) where simple math or pooled buffers suffice.
- **Rapier2D Compat Usage:** Always import from `@dimforge/rapier2d-compat` and ensure async `RAPIER.init()` is awaited once at startup (and in Vitest `beforeAll` hooks). Never leave leaked Rapier rigid bodies or colliders when a ship or debris sinks—explicitly remove them.

---

## 4. Implementation Workflow
For every feature or bugfix, follow this exact sequence:
1. **Plan:** State the minimal set of files to create/modify and confirm alignment with `ARCHITECTURE.md`.
2. **Schema / Data:** Update `src/schemas/` and `data/core/` (or `data/cvars.json`) if data contracts change.
3. **Headless Sim + Tests:** Implement core logic in `src/sim/` and write deterministic Vitest unit tests in `tests/sim/` verifying edge cases (e.g., zero-speed turning, multi-piece BFS fracture, island radar occlusion).
4. **Render / UI:** Wire visual representation in `src/render/` and controls/HUD in `src/ui/`. Add debug visualization to `DebugLayer.ts` (`F1`–`F3`) for any new physics, sensor, or AI behavior.
5. **Verify:** Run all quality gates before concluding.
6. **Handoff:** Update `docs/STATUS.md` with what changed, how it was verified, and the recommended next task.

---

## 5. Mandatory Verification Gates
A task is NOT complete until all relevant commands succeed cleanly in the terminal:
```bash
npm run typecheck   # tsc --noEmit (must report 0 errors)
npm test            # vitest run (all sim & mod tests must pass)
npm run build       # vite build (must bundle cleanly with 0 errors)
