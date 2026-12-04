# Project Status
- **Current Milestone:** `M4d Complete — Three-Faction Arsenals (NATO+, Soviet, East Asia), Asymmetric Mechanics & Extensible FactionPack Pipeline -> Ready for M4e (Mod Pack Loader) / Post-MVP Visual Overhaul`
- **Last Completed:** Built an open, drop-in `FactionPack` registry (`src/data/factions/index.ts`, open `ArsenalFactionId` slug, `*:command` cores); added data-driven Burst Fire, Armor Piercing (`pierceCount`), Two-Stage Cruise-to-Sprint missiles (`P-800 Oniks`, `YJ-18`), Homing SAM Interception (`SeaRAM`, `Kinzhal`, `HQ-10`), `Kontakt-5` ERA splash resistance (`-55%` HE), Low-Drag hydrofoil/trimaran hulls, and Damage-Control regrowth bays; expanded **TF-1 NATO** to `25` playable blocks + `Ticonderoga Cruiser` and launched **RF-2 Northern (Soviet)** (`24` playable blocks + `7` ships + `90 m` Bastion HQ) & **PF-3 Pacific (East Asia)** (`24` playable blocks + `7` ships + `84 m` Hex HQ); wired Campaign Setup Faction Doctrine & Starters, angular Rival Sectors, Rival Combat-Intel gating (`>= 25%` Intel for R&D), Arena Faction Opponent Wave selector, and Drydock multi-faction palette/core switching. (2026-12-03)
- **Verified Passing:** `typecheck`, `test` (`vitest run`), `build` (`vite build`), `wc -l <= 300` across `src/`, and live browser verification (`0` console/page errors).
- **Active Decisions / Notes:**
  - **3 MVP Factions Active:** `nato` (TF-1 Atlantic Alliance), `soviet` (RF-2 Northern Red Fleet), `east_asia` (PF-3 Pacific Combine); open `FactionPack` pipeline leaves clean room for Faction #4+ and `M4e` JSON mods.
  - **Visuals Deferred Intentionally:** GLSL water shaders, persistent wakes, and major UI polish are deferred to the dedicated post-MVP Visual Overhaul thread.
- **Next Recommended Tasks:**
  1. **M4e — External Mod Pack Loader** (runtime JSON packs layered atop `src/schemas/` and `FACTION_PACKS`).
  2. **Post-MVP Visual & Audio Pass** (GLSL water shaders, persistent wakes, faction styling & SFX).
