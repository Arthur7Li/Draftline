# Project Status
- **Current Milestone:** `M3 — Lightweight State AI Skirmishes (Complete) -> Ready for M4+`
- **Last Completed:** Implemented M3 4-state fleet AI (`src/sim/ai.ts`: `Approach`, `Orbit`, `Kite`, `Regroup`, relative-velocity lead aiming, rock/ship avoidance, obstacle cover fire gate), added `GUNBOAT_STRIKER_BLUEPRINT` (25 blocks) & `FRIGATE_ARTILLERY_BLUEPRINT` (75 blocks), wired `friendlyFire` toggle in `WorldOptions` & `ProjectileManager` (default `false` same-faction pass-through; `true` ready for M4+ Hardcore/Realistic Mode), extracted `shipHitTest.ts` & `worldCommands.ts`, updated `sandbox.ts` (`4v4` start + `+4v4 Wave`), `CombatRenderer` (`F1` AI state rings + target lock lines), `InputController` (`G` autopilot toggle), and `Hud.tsx`, and recorded M4+ Hardcore Mode in `ARCHITECTURE.md`. (2026-11-28)
- **Verified Passing:** `typecheck` (0 errors), `test` (8 files, 28 passing in Node including 24-ship deterministic skirmish), `build` (`vite build` clean), and live browser verification (`http://127.0.0.1:5173/`, zero console errors, `4 vs 4` -> `8 vs 8` wave skirmish, `Pilot: AI (G)`, `85` active shells, `Debris` fracture, and `F1` state rings verified).
- **Active Decisions / Notes:**
  - Same-faction friendly-fire pass-through is the default skirmish behavior (`friendlyFire: false`); `friendlyFire: true` is already wired and unit-tested for M4+ Hardcore/Realistic Mode.
  - Default viewport zoom set to `10 px/m` with `Cam: Follow (C)` so multi-ship skirmishes are immediately readable on load.
- **Next Recommended Tasks:**
  1. Design & `/plan` **M4+ — Ship Builder UI, Procedural Regions, Custom Shaders, External Mod Loader & Hardcore Mode**:
     - Choose the next vertical slice (e.g., interactive **Ship Blueprint Editor** for building/testing custom ships, **Procedural Ocean/Island Regions**, **Custom GLSL Water/Wake Shaders**, or **Hardcore Mode + External Mod Loader**).
