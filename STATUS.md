# Project Status
- **Version / Milestone:** `v0.1.0 — Systems MVP Declared & Verified` (`M0–M4e + MVP Holistic Hardening Complete`)
- **Last Completed:** Formally declared **Draftline `v0.1.0` (Systems MVP)**, bumped `package.json` to `0.1.0`, refreshed `README.md`, `ARCHITECTURE.md`, `STATUS.md`, and `AGENTS.md` to eliminate stale pre-MVP notes, and locked all MVP foundations atop the completed **MVP Holistic Hardening & Polish Pass** (Phases 1–6 across Zod schemas & `ModPackSchema` overlays, base-faction balance, multi-phase `ProjectileManager`/AI/Drydock physics, Grand Armada & save/load fidelity, and PixiJS v8/input/720p UX).
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `21/21` files, `82/82` tests passing in `3.71 s`)
  - `npm run build` (`vite build` clean in `320 ms`, `950` modules transformed)
  - Code modularity (`wc -l <= 300` across all `src/` files: `18,138` total lines, max `300` lines — verified in the preceding Hardening check with zero code edits since)
  - Live browser E2E (`1280×720`, `0` console/page errors — verified in the preceding Hardening check with zero code edits since)
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions (`TF-1 NATO`, `RF-2 NORTHERN`, `PF-3 PACIFIC`), drop-in M4e mod pack loader (`NL-4 NORDIC` example 4th-faction mod), interactive Drydock, `3.0–24.0 km` Campaign theaters with living ports, full save/load, and Grand Armada finale are complete.
  - **Post-MVP Visual & Audio Overhaul Next:** All visual & audio upgrades (detailed ship/hull/turret art, GLSL water shaders, persistent wakes, weapon FX, combat/UI SFX, and HUD restyle) are cleanly scoped for the next dedicated thread.
- **Next Recommended Tasks:**
  1. **Post-MVP Visual & Audio Overhaul** (ship/hull/turret art, GLSL water & persistent wake VFX, combat/UI SFX, and HUD styling upgrade).
