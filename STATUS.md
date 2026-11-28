# Project Status
- **Current Milestone:** `M0 — Minimal Barebones Scaffold & Core Loop (Complete) -> Ready for M1`
- **Last Completed:** Scaffolded M0 (`package.json`, TypeScript/Vite/Vitest/Tailwind v4 configs, Zod ID/grid schemas, headless `World` + Rapier2D compat + Mulberry32 `SeededPrng`, PixiJS v8 `2.0 m` / `20.0 m` world-space viewport with pan/zoom, and ~10 Hz React `Hud`) and verified all automated and browser checks (2026-11-27).
- **Verified Passing:** `typecheck` (0 errors), `test` (3 files, 10 passing in Node), `build` (`vite build` clean), and live browser verification (`http://127.0.0.1:5173/`, zero console errors, Pause / Step +1 / Reset verified).
- **Active Decisions / Notes:**
  - Gameplay direction: *Reassembly*-inspired compound block physics, live hull reconstruction, procedural vector graphics, and scalable state AI on water.
  - Ship physics & grid locked: `CELL_SIZE_M = 2.0`, `1×1` Command Core at `(0, 0)` pinned to Rapier `RigidBody` origin, dynamic `localCom`/inertia from per-block colliders, physical `addForceAtPoint` thrusters + smart helm + anisotropic keel drag.
  - Headless purity enforced by running Vitest in `environment: 'node'` (`typeof window === 'undefined'`).
- **Next Recommended Tasks:**
  1. Design & implement **M1 — Compound Ship Physics, Water Keel Drag & Debug Break/Regrow Toy**:
     - Zod block & blueprint schemas (`Core`, `HullSquare`, `Wedge`, `Thruster`).
     - Compound `Ship` entity (`1×1` Command Core at `(0, 0)`, 1 Rapier collider per block, `O(1)` `ColliderHandle -> block` lookup).
     - Anisotropic water keel drag + physical `addForceAtPoint` thrusters + smart helm steering (`W/A/S/D`).
     - Debug `CoM` marker + click-to-destroy block -> BFS fracture into `Debris` -> timed block regrowth.
