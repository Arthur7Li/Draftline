# Project Status
- **Current Milestone:** `M1 — Compound Ship Physics, Water Keel Drag & Debug Break/Regrow Toy (Complete) -> Ready for M2`
- **Last Completed:** Implemented M1 block/blueprint schemas (`src/schemas/{block,blueprint}.ts`), core blocks & 61-block `core:corvette_mk1` blueprint (`src/data/{blocks,blueprints}.ts`), anisotropic water keel drag (`src/sim/hydrodynamics.ts`), gimbaled + differential physical helm (`src/sim/helm.ts`), compound `Ship` anchored at `(0, 0)` with live `recomputeMassPropertiesFromColliders()` & timed outward reconstruction (`src/sim/ship.ts`), zero-allocation BFS fracture into sinking `DebrisChunk`s (`src/sim/{fracture,debris}.ts`), PixiJS v8 procedural vector + `F1` CoM/vector renderer (`src/render/shipRenderer.ts`), input controller (`src/input/controller.ts`), and M1 telemetry HUD (`src/ui/Hud.tsx`). (2026-11-28)
- **Verified Passing:** `typecheck` (0 errors), `test` (6 files, 20 passing in Node), `build` (`vite build` clean), and live browser verification (`http://127.0.0.1:5173/`, zero console errors, Pause + click-to-destroy BFS pod severing + CoM shift + `W+D` flight + `Repair Hull` verified).
- **Active Decisions / Notes:**
  - `World` constructor preserves `new World(seed)` (empty world) and supports `new World({ sandbox: true })` for the interactive browser toy.
  - `body.recomputeMassPropertiesFromColliders()` is called immediately after collider attach/detach so mass, inertia, and `localCom` update even while paused.
  - Analytical O(1) point hit-testing (`findAliveSlotAtWorldPoint`) enables click-to-destroy at Tick 0 and while paused alongside `lookupSlotByCollider` for Rapier collision lookups.
- **Next Recommended Tasks:**
  1. Design & `/plan` **M2 — Weapons & Combat Loop**:
     - Turret block definitions (`360°` rotating deck mounts whose projectiles ignore same-ship colliders).
     - Ballistic projectiles / missiles with Rapier raycast or swept collision -> `lookupSlotByCollider` per-block HP damage -> triggers existing M1 BFS fracture & debris!
     - Target dummy / sparring hull to shoot apart and watch reconstruct.
