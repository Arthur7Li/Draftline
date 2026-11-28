# Project Status
- **Current Milestone:** `M3.5 Complete — Quality Polish, Caching & Bounded Arena Perimeter -> Ready for M4a+`
- **Last Completed:** Completed M3.5 quality & performance pass (`README.md`, `hullRevision` static hull `Graphics` caching, `intersectionWithShape` regrowth foreign-collider overlap check, pooled `Ray` + `O(1)` swap-pop projectiles, `ArenaTerrain` split keeping all `src/` files `<= 300` lines, `360 m × 260 m` physical Arena perimeter walls + AI perimeter steering, and auto-unlock to `Free` camera on flagship loss). (2026-11-28)
- **Verified Passing:** `typecheck` (0 errors), `test` (9 files, 32 passing in Node), `build` (`vite build` clean), line-count check (`<= 300` lines per file in `src/`), and live browser verification.
- **Active Decisions / Notes:**
  - Bounded Arena (`±180 m × ±130 m` physical seawalls) serves as the customized combat/testing map; open procedural regions will be built in **M4c**.
  - Same-faction friendly-fire pass-through (`friendlyFire: false`) is default; `friendlyFire: true` is wired and unit-tested for **M4b Hardcore/Realistic Mode**.
- **Next Recommended Tasks:**
  1. Begin **M4a** (Interactive Ship Blueprint Editor with mirror symmetry, stats, JSON import/export, and "Test in Skirmish").
  2. Or begin **M4b** (Hardcore Mode UI toggle, Skirmish objectives, and allied Flagship Re-Possession).
