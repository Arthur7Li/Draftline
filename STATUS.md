# Project Status
- **Current Milestone:** `M2 — Weapons & Combat Loop (Complete) -> Ready for M3`
- **Last Completed:** Implemented M2 weapon schemas & turret blocks (`core:turret_autocannon`, `core:turret_cannon`), `TARGET_BARGE_BLUEPRINT`, `Ship` faction/aim/fire state & `applySlotDamage`, `src/sim/turrets.ts` (`360°` traverse, spread, velocity inheritance, physical recoil), `src/sim/projectiles.ts` (Rapier `castRay` with owner-ship collider immunity, knockback impulse, linear-falloff HE splash, impact bursts), extracted `src/sim/regrowth.ts` & `src/sim/sandbox.ts`, added `src/render/combatRenderer.ts`, updated `Viewport` (`Cam: Follow (C)` default + `Cam: Free (C)` RMB pan switch, LMB/Space firing, `Alt+LMB` break), and `Hud` (`Targets / Shells`, `Respawn Targets`). (2026-11-28)
- **Verified Passing:** `typecheck` (0 errors), `test` (7 files, 24 passing in Node), `build` (`vite build` clean), and live browser verification (`http://127.0.0.1:5173/`, zero console errors, turret tracking, tracers/HE splash, self-hull immunity `61/61`, `Debris` fracture, `Cam: Follow (C)`/`Cam: Free (C)` toggle, and `Respawn Targets` verified).
- **Active Decisions / Notes:**
  - Camera defaults to `Follow (C)` and switches cleanly to `Free (C)` via `C`, the HUD toggle button, or Right/Middle-Mouse pan.
  - Ship aim & firing state (`aimWorldX_M`, `aimWorldY_M`, `fireInput`) is ship-agnostic, ready for M3 AI controllers to drive without changing weapon/projectile code.
- **Next Recommended Tasks:**
  1. Design & `/plan` **M3 — Lightweight State AI Skirmishes**:
     - State-machine fleet AI (`Approach`, `Orbit`, `Kite`, `Regroup`) driving ship helm + turret aim/fire with lead targeting.
     - Multi-ship skirmish arena (allied wingmen vs. enemy patrol squadron) with live fracture, reconstruction, and reinforcement/respawn controls.
