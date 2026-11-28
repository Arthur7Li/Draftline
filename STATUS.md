# Project Status
- **Current Milestone:** `M4a.6 Complete — Drydock KeyB Fix, Combat Weapon Bindings & Destructible Sinking Debris -> Ready for M4b`
- **Last Completed:** Fixed `KeyB` Drydock `window` `keydown` cascade & preserved intact flagship state when closing unedited Drydock; replaced `RMB` pan with edge-of-screen camera panning (`C` re-follows); implemented *Reassembly*-style `1 (LMB) / 2 (RMB) / 3 (Space) / R (Fire All) / AUTO (PD)` combat weapon bindings, Drydock `Bind (K)` badges with `gy = 0` symmetry, and live HUD readiness pills; upgraded sinking `DebrisChunk`s via `DebrisManager` so wreckage inherits HP, shows damage cracks, takes direct/HE damage, and sub-fractures via BFS until destroyed. (2026-11-28)
- **Verified Passing:** `typecheck`, `test` (`12` files, `44` passing in Node), `build` (`vite build` clean), line-count check (`<= 300` lines per file in `src/`), and live browser verification.
- **Active Decisions / Notes:**
  - **3-Faction Campaign Architecture:** 1. `nato` (Western/NATO, active), 2. `soviet` (Soviet/Russian, Campaign M4c+), 3. `east_asia` (China/Japan/Korea, Campaign M4c+) — see Section 6 of `ARCHITECTURE.md`.
  - Bounded Arena (`±180 m × ±130 m` physical seawalls) serves as the customized combat/testing map; open procedural regions & Factions 2/3 arrive in **M4c+**.
- **Next Recommended Tasks:**
  1. Begin **M4b** (Hardcore Mode UI toggle, Skirmish Win/Wave Rules, and *Reassembly*-style Allied Flagship Re-Possession).
  2. Followed by **M4c** (Declarative Procedural Regions, Campaign Mode & Faction 2/3 Expansions).
