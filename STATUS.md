# Project Status
- **Version / Milestone:** `v0.1.0 + Visual Overhaul Phase 1 Complete (Awaiting Visual Sign-Off)`
- **Last Completed:** Completed **Phase 1 (Foundations + Merged-Hull Ship Art)** of the Post-MVP Visual Overhaul:
  - **Headless VisualEventRing (`src/sim/visualEvents.ts`):** Preallocated 512-entry per-world event ring buffer emitting `muzzle`, `launch`, `hull_hit`, `water_splash`, `terrain_hit`, `intercept`, `explosion`, `block_destroyed`, and `ship_sunk` without affecting simulation determinism.
  - **Schemas & Faction Visual Themes (`src/schemas/visualTheme.ts`, `src/schemas/graphicsSettings.ts`, `src/schemas/faction.ts`):** Added optional `FactionVisualTheme` (`hullBase`, `deck`, `trim`, `camo`, `camoAlt`, `edgeStyle`, `engineTint`, `wakeTint`) across NATO, Northern, Pacific, and Nordic mod packs, plus `GraphicsSettingsSchema` (`quality`, `reduceMotion`, `colorblindTeams`) persisted in Main Menu.
  - **Render Foundations & Merged-Hull Art (`src/render/sceneRenderer.ts`, `hullGeometry.ts`, `hullArt.ts`, `shipRenderer.ts`, `combatRenderer.ts`, `viewport.ts`):** Extracted `SceneRenderer` with `preference: 'webgl'`, render-only frame interpolation, `F1` debug defaulting to OFF (adding grid + live FPS/frame-ms readout when toggled), continuous exposed-edge merged hulls with camo/bevels/panel lines/team rims/bow IFF chevrons, shared `GraphicsContext` drop shadows with quality-gated `BlurFilter`, and turret gun-houses with firing recoil.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `24/24` files, `92/92` tests passing in `3.82 s`, including `visualEvents.test.ts`, `hullGeometry.test.ts`, and `visualTheme.test.ts`)
  - `npm run build` (`vite build` clean in `326 ms`, `960` modules transformed)
  - Code modularity (`<= 300` lines max across all `src/` files; `19,200` total lines) & headless purity check (clean)
  - Live browser verification (`1280×720`, `0` console/page errors across Main Menu, Arena, and Campaign)
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions + `NL-4 NORDIC` mod pack, Drydock, `3.0–24.0 km` Campaign, save/load, and Grand Armada finale remain intact.
  - **Visual Overhaul Paused at Phase 1 Checkpoint:** Awaiting user sign-off on Phase 1 ship art and foundations before Phase 2.
- **Next Recommended Tasks:**
  1. **Post-MVP Visual Overhaul — Phase 2:** Organic noise-perturbed Islands, role-specific static/dynamic Port silhouettes, Arena seawalls, and island drop shadows.
