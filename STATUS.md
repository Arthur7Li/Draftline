# Project Status
- **Current Milestone:** `M0 — Minimal Barebones Scaffold & Core Loop (In Planning)`
- **Last Completed:** Locked "Naval Reassembly" design pillars, `2.0 m` block + wedge grid, `1×1` Command Core at `(0, 0)`, 1-collider-per-block compound Rapier physics, physical thrusters + water keel drag, and M0–M4 roadmap in `ARCHITECTURE.md`; drafted M0 implementation plan for approval (2026-11-27).
- **Verified Passing:** Docs-only repo (`package.json` scaffold ready to execute upon M0 plan approval).
- **Active Decisions / Notes:**
  - Gameplay direction: *Reassembly*-inspired compound block physics, live hull reconstruction, procedural vector graphics, and scalable state AI on water.
  - Ship physics & grid locked: `CELL_SIZE_M = 2.0`, `1×1` Command Core at `(0, 0)` pinned to Rapier `RigidBody` origin, dynamic `localCom`/inertia from per-block colliders, physical `addForceAtPoint` thrusters + smart helm + anisotropic keel drag.
- **Next Recommended Tasks:**
  1. Review and approve the M0 Implementation Plan.
  2. Execute M0 scaffold (`package.json`, TypeScript/Vite/Vitest configs, Zod ID schema, headless `World` + Rapier2D + seeded PRNG, PixiJS reference grid camera, minimal React HUD, and Vitest suite).
  3. Begin M1 (Compound Ship Physics + Water Keel Drag + Debug Break/Regrow Toy).
