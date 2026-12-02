# Project Status
- **Current Milestone:** `M4c (Part 4.5) Complete — Exact 100% Hauled Salvage Drops, Drydock Integrity Fix, Expanded Home Citadel & Audit Fixes -> Ready for M4d (Soviet & East Asia Factions)`
- **Last Completed:** Made every ship carrying Salvage (`R`) drop **100% of its exact hauled `R`** instantly on destruction: both Casual and Hardcore player flagships now drop 100% of `unbankedR` into persistent multi-wreck `Wreck Recovery Buoy` orbs (`salvage.ts` + `campaignProgression.ts`), while Allied/Enemy Harvesters and Convoys split exact `Math.round(dropR)` with zero rounding drift or floor inflation and hold Convoy manifests until the civilian carrier or final escort sinks (`portLogistics.ts` + `campaignDirector.ts`); following the Drydock binding integrity fix, `86 m` Home Port Citadel expansion, and 6 audit fixes. (2026-12-01)
- **Verified Passing:** `typecheck`, `test` (`17` files, `62/62` passing in Node), `build` (`vite build` clean in `303 ms`), line-count check (max file in `src/` = `299` lines), and live browser verification (`0` console/page errors).
- **Active Decisions / Notes:**
  - **3-Faction Campaign Architecture:** 1. `nato` (Western/NATO, active), 2. `soviet` (Soviet/Russian, Campaign M4d), 3. `east_asia` (China/Japan/Korea, Campaign M4d) — `FACTION_PORT_DOCTRINES` in `portSpecs.ts` already wires per-faction port build/trade/defense multipliers.
  - **Grounded Economy:** All Allied and Enemy Trade income flows strictly from real shoal `reserveR`; no credits are generated out of thin air.
- **Next Recommended Tasks:**
  1. **M4d — Faction 2 (Soviet) & Faction 3 (East Asia) Campaign Arsenals** & persistent vector water wakes / GLSL shader polish.
  2. **M4e — External Mod Pack Loader** (runtime JSON packs layered atop `src/schemas/`).
