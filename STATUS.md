# Project Status
- **Version / Milestone:** `v0.1.0 + Visual Overhaul Phases 1–4 Complete`
- **Last Completed:** Completed **Phase 4 (Combat VFX & Persistent Ordnance Trails)** of the Post-MVP Visual Overhaul:
  - **Single-Atlas `ParticleContainer` FX System (`src/render/fx/fxTextures.ts`, `src/render/fx/particlePool.ts`, `src/render/fx/fxSystem.ts`):** Built a single `320×64` canvas atlas (`softDot`, `streak`, `smokePuff`, `ring`, `shard` sharing one `TextureSource`), flat typed-array `ParticlePool` (`dynamicProperties` enabled, deterministic `FxPrng`, wind-drifted puffs, quality caps `280`/`700`/`1400`, `simTimeS`-locked simulation that freezes cleanly on pause), and `FxSystem` consuming `VisualEventRing` (`muzzle`, `launch` VLS/torpedo plumes, `hull_hit`, `water_splash`, `terrain_hit`, `intercept`, and scaled `explosion` fireballs + shockwaves).
  - **Persistent Wind-Drifted Air & Torpedo Trails (`src/render/fx/trailBuffer.ts`, `src/render/fx/trailRenderer.ts`):** Added preallocated `ProjectileTrailBuffer` (`48` samples) + `computeWindDriftedPos` and layered `TrailRenderer` (`waterLayer` submerged teal / surfaced frost torpedo bubble tracks below ships; `airLayer` wind-drifted missile, rocket, hypersonic, and SAM smoke ribbons above ships; 3 fade buckets, zero per-frame allocations).
  - **Burst-Accurate Turret Recoil & Layer Coordination (`src/render/shipRenderer.ts`, `src/render/combatRenderer.ts`, `src/render/sceneRenderer.ts`):** Wired `SceneRenderer.drainVisualEvents` to `FxSystem` and `ShipRenderer.triggerMuzzleRecoil` (kicking barrels back on every burst shot), thinned `CombatRenderer` legacy `impactBursts` to subtle reference rings alongside `FxSystem`, and placed underwater trails beneath ships with air trails + additive FX above.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `27/27` files, `104/104` tests passing in `4.55 s`, including new `tests/render/trailBuffer.test.ts`)
  - `npm run build` (`vite build` clean in `332 ms`, `972` modules transformed)
  - Code modularity (`<= 300` lines max across all `src/` files) & headless purity check (clean)
  - Live browser verification (`1280×720`, `0` console/page errors): confirmed `FPS 60 (16.7 ms) | Ships 20 | Proj 104 | HIGH` in Arena 20-ship Mixed 3-Faction combat, verified `Pause` freezes ticks (`946 / 15.8 s`), particles, and smoke ribbons identically across `800 ms`, and verified active combat capture after resume (`FPS 60 (16.7 ms) | Ships 14 | Proj 70 | HIGH`).
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions + `NL-4 NORDIC` mod pack, Drydock, `3.0–24.0 km` Campaign, save/load, and Grand Armada finale remain intact.
  - **Visual Overhaul Progress:** Phases 1–4 complete; moving to Phase 5 (ship damage smoke/sparks, scorch marks, block shards, sinking sequence, camera trauma & hit flash).
- **Next Recommended Tasks:**
  1. **Post-MVP Visual Overhaul — Phase 5:** Damaged-block fire/smoke plumes, `block_destroyed` shards, `ship_sunk` multi-blast sinking/oil slicks, subtle camera trauma shake (`Reduce Motion` respected), and turret recoil polish (`shipRenderer.ts`, `hullArt.ts`, `viewport.ts`, `sceneRenderer.ts`, `fxSystem.ts`).
