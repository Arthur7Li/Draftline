# Project Status
- **Version / Milestone:** `v0.1.0 + Visual Overhaul Phase 1 Complete (Awaiting Visual Sign-Off)`
- **Last Completed:** Completed **Phase 1 (Foundations + Merged-Hull Ship Art)** of the Post-MVP Visual Overhaul:
  - **Headless VisualEventRing (`src/sim/visualEvents.ts`):** Preallocated 512-entry per-world event ring buffer emitting `muzzle`, `launch`, `hull_hit`, `water_splash`, `terrain_hit`, `intercept`, `explosion`, `block_destroyed`, and `ship_sunk` without affecting simulation determinism.
  - **Schemas & Faction Visual Themes (`src/schemas/visualTheme.ts`, `src/schemas/graphicsSettings.ts`, `src/schemas/faction.ts`):** Added optional `FactionVisualTheme` (`hullBase`, `deck`, `trim`, `camo`, `camoAlt`, `edgeStyle`, `engineTint`, `wakeTint`) across NATO, Northern, Pacific, and Nordic mod packs, plus `GraphicsSettingsSchema` (`quality`, `reduceMotion`, `colorblindTeams`) persisted in Main Menu.
  - **Render Foundations & Merged-Hull Art (`src/render/sceneRenderer.ts`, `hullGeometry.ts`, `hullArt.ts`, `shipRenderer.ts`, `combatRenderer.ts`, `viewport.ts`):** Extracted `SceneRenderer` with `preference: 'webgl'`, render-only frame interpolation, `F1` debug defaulting to OFF (adding grid + live FPS/frame-ms readout when toggled), continuous exposed-edge merged hulls with camo/bevels/panel lines/team rims/bow IFF chevrons, shared `GraphicsContext` drop shadows with quality-gated `BlurFilter`, and turret gun-houses with firing recoil.
  - **Live Doc Sync & Plan Audit:** Updated `README.md`, `ARCHITECTURE.md`, and `STATUS.md` to align with Phase 1 reality, and audited `visual_overhaul_plan.md` for layer-order, Pixi v8 UBO/ParticleContainer, and Phase 1 visual bugs.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `24/24` files, `92/92` tests passing in `3.82 s`, including `visualEvents.test.ts`, `hullGeometry.test.ts`, and `visualTheme.test.ts`)
  - `npm run build` (`vite build` clean in `326 ms`, `960` modules transformed)
  - Code modularity (`<= 300` lines max across all `src/` files; `19,200` total lines) & headless purity check (clean)
  - Live browser verification (`1280×720`, `0` console/page errors across Main Menu, Arena, and Campaign)
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions + `NL-4 NORDIC` mod pack, Drydock, `3.0–24.0 km` Campaign, save/load, and Grand Armada finale remain intact.
  - **Visual Overhaul Paused at Phase 1 Checkpoint:** Awaiting user sign-off on Phase 1 ship art and foundations before Phase 1b fixes & Phase 2.
  - **Queued Phase 1b Micro-Fixes (ahead of / folded into Phase 2):**
    1. Wire `theme.edgeStyle` (`chined`/`rounded`/`slab`) into `hullArt.ts` (currently defined in schema & faction packs, unread at render time).
    2. Split `shadowLayer` into `terrainShadowLayer` + `shipShadowLayer` and build a silhouette-only `shadowCtx` so ship shadows do not mirror the floating bow IFF chevron, team rim, or `F1` debug ghost blocks.
    3. Replace ship-local `(nx + ny < -0.1)` bevel check (which flips lighting direction when ships turn West, conflicting with fixed world-space shadows) with a heading-invariant inner hull chamfer/rim bevel.
    4. Reset `lastVisualSeq = 0` in `SceneRenderer.resetCaches()` and guard `ring.latestSeq < lastVisualSeq` when switching worlds.
- **Next Recommended Tasks:**
  1. **Post-MVP Visual Overhaul — Phase 1b Micro-Fixes + Phase 2:** Apply the 4 Phase 1b fixes above, then implement organic noise-perturbed Islands, role-specific static/dynamic Port silhouettes, Arena seawalls, and terrain drop shadows.
