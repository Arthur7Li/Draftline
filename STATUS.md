# Project Status
- **Current Milestone:** `M4a.7 Complete — Missile Overflight, Submerged Torpedo Latch & 3x3 Interception Matrix -> Ready for M4b`
- **Last Completed:** Enabled VLS missiles (`fliesOverLand: true`) to fly over rock islands while gun shells/torpedoes stop on land (and allowed AI ships to fire overland Group `2` missiles over cover); gave `Mk 32` torpedoes submerged launch (`surfaced = false`, immune to guns), close forward acoustic-cone homing (`48 m`, `±0.72 rad`), and a one-way `<= 30 m` permanent surface latch; expanded battery interception to all guns (`AUTO` Priority `1` Missiles & Surfaced Torpedoes -> Priority `2` Ships), prevented missile-vs-ordnance collisions, and enabled underwater torpedo-vs-torpedo interception. (2026-11-28)
- **Verified Passing:** `typecheck`, `test` (`13` files, `47` passing in Node), `build` (`vite build` clean), line-count check (`<= 299` lines per file in `src/`), and live browser verification.
- **Active Decisions / Notes:**
  - **3-Faction Campaign Architecture:** 1. `nato` (Western/NATO, active), 2. `soviet` (Soviet/Russian, Campaign M4c+), 3. `east_asia` (China/Japan/Korea, Campaign M4c+) — see Section 6 of `ARCHITECTURE.md`.
  - Bounded Arena (`±180 m × ±130 m` physical seawalls) serves as the customized combat/testing map; open procedural regions & Factions 2/3 arrive in **M4c+**.
- **Next Recommended Tasks:**
  1. Begin **M4b** (Hardcore Mode UI toggle, Skirmish Win/Wave Rules, and *Reassembly*-style Allied Flagship Re-Possession).
  2. Followed by **M4c** (Declarative Procedural Regions, Campaign Mode & Faction 2/3 Expansions).
