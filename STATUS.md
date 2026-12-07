# Project Status
- **Version / Milestone:** `v0.1.0 + Visual Overhaul Phases 1–3 Complete (Awaiting Phase 3 Visual Sign-Off)`
- **Last Completed:** Completed **Phase 3 (GLSL WebGL Water & Persistent Wakes)** of the Post-MVP Visual Overhaul:
  - **Viewport Background Layer (`src/render/viewport.ts`):** Added `backgroundLayer` at stage index `0` beneath `gridGraphics` (`F1` meter grid remains readable over water) and synced `getCameraView()` on read for zero-lag water camera alignment.
  - **Full-Screen GLSL WebGL Water (`src/render/water/waterShader.ts`, `src/render/water/waterMesh.ts`):** Built `WaterMesh` with `highp` GLSL ocean swell, single-FBM + fast analytic wave normals, subtle specular sun glint, zoom-adaptive detail fade (`smoothstep(1.2, 7.5, uPpm)`), `std140`-aligned `vec4<f32>[48]` nearest visible island/port buffer (shallow turquoise coastal bathymetry + animated surf foam around islands; calm dredged harbor basin tint at ports), quality-scaled octaves (`2`/`3`/`4`), and `simTimeS`-locked animation (freezes on pause; hidden in Menu & Drydock).
  - **Persistent Kelvin V-Wakes & Stern Wash (`src/render/wakeTrail.ts`, `src/render/wakeRenderer.ts`, `src/render/sceneRenderer.ts`):** Built pure preallocated `WakeTrailBuffer` ring buffer (`Float32Array`) + `computeKelvinWakePoint` and `WakeRenderer` drawing alpha-bucketed non-overlapping stern wash quads, ±19.5° Kelvin V-wake foam arms, and moving bow wave crescents (quality-scaled `40`/`80`/`120` samples, `5.5 s`/`7.0 s`/`8.5 s` decay).
  - **Phase 2 Island Regression Fix (`src/render/islandArt.ts`):** Replaced `g.poly(sharedArray)` with zero-allocation `tracePoly` (`moveTo`/`lineTo`/`closePath`) after discovering PixiJS v8 `GraphicsPath.poly()` retains array references lazily across loop iterations.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `26/26` files, `100/100` tests passing in `3.87 s`, including new `tests/render/wakeTrail.test.ts`)
  - `npm run build` (`vite build` clean in `320 ms`, `967` modules transformed)
  - Code modularity (`<= 300` lines max across all `src/` files) & headless purity check (clean)
  - Live browser verification (`1280×720`, `0` console/page/WebGL shader errors): confirmed `FPS 60 (16.7 ms) | Ships 20 | Proj 107 | HIGH` in Arena 20-ship combat, clean Pause freeze, Drydock water hiding, and Campaign harbor/wake rendering.
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions + `NL-4 NORDIC` mod pack, Drydock, `3.0–24.0 km` Campaign, save/load, and Grand Armada finale remain intact.
  - **Visual Overhaul Paused at Phase 3 Checkpoint:** Awaiting user sign-off on Phase 3 GLSL water and persistent wakes before Phase 4.
- **Next Recommended Tasks:**
  1. **Post-MVP Visual Overhaul — Phase 4:** Single-atlas `ParticleContainer` combat VFX driven by `VisualEventRing` (surface-specific impacts, muzzle flashes + wind-drifted gun smoke, VLS backblast, HE fireballs + shockwaves, persistent missile smoke ribbons, torpedo bubble tracks, and burst-accurate turret recoil).
