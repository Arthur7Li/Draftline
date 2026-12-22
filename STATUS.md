# Project Status
- **Version / Milestone:** `v0.1.0 + Co-op Phase 5 + Audits (Batch 1 & 2) + Battle System Phases 1–3`
- **Last Completed:** Completed **Battle System Update — Phase 3: Standoff Missiles (`260–420 m`), Proportional Navigation, Target-Lock & VLS Ripple Fire** on `main` (building on Phases 1–2):
  - **Target-Lock Replication (`src/sim/shipTypes.ts`, `ship.ts`, `commands.ts`, `worldCommands.ts`, `src/schemas/coopNet.ts`, `coopWorld.ts`, `coopSnapshots.ts`, `src/net/clientInterp.ts`, `worldHandle.ts`):** Added `lockedTargetShipId: number | null` (cleared on `setAiControlled(true)`), `set_target_lock` command, and snapshot sync across both Single-Player and Co-op.
  - **Proportional Navigation & Lock Commitment (`src/sim/ordnance.ts`, `projectiles.ts`, `pdControl.ts`):** Added `targetShipId` lock commitment and Pro-Nav lead homing via `solveInterceptTime` (capped at `2.0 s` for missiles and `0.85 s` for torpedoes), plus `resolveOrdnanceTargetShipId` (AI target → hard lock → cursor soft-lock within `55 m`).
  - **VLS Ripple Launches & Standoff Tuning (`src/sim/turrets.ts`, `world.ts`, `coopWorld.ts`, `aiTactics.ts`, `src/data/factions/{nato,soviet,eastAsia}.ts`):** Added per-slot single-shot ripple firing (`rippleIntervalS`) and multi-bay VLS micro-stagger (`Math.min(0.28, vlsLaunchedThisTick * 0.065)`), raised `CAMPAIGN_SENSOR_RANGE_M` from `280` → `420`, tuned `sniper` AI band (`orbitScale: 1.12, kiteRatio: 0.72, approachRatio: 1.25, regroupHull: 0.70`), and rebalanced missiles, SAMs, and torpedoes (`nato:vls_harpoon` retains `rippleIntervalS: 0` for single-bay tick-1 compatibility; multi-bay Harpoon ships stagger automatically).
  - **Tests (`tests/sim/pdAndMissiles.test.ts`, `tests/net/clientWorldState.test.ts`):** Added 4 Phase 3 tests covering `320 m` Tomahawk standoff, `set_target_lock` commitment past closer screening ships, Pro-Nav lead against `28 m/s` laterally moving targets, and ESSM ripple / multi-bay Harpoon stagger.
- **Verified Passing:**
  - File size discipline: all `src/` files `<= 300` lines (`31,313` total lines across `src/`)
  - `npm run typecheck` (`0` errors) and `npm run typecheck:sim` (`0` errors)
  - `npm test` (solo run): `42/42` test files, `164/164` tests passed (`13.69 s`)
  - `npm run build` (`vite build` clean, `0` errors; main chunk `618.22 kB` / `165.64 kB` gzip)
  - `npm run balance` (exit `0`):
    - Corvette: `visby_stealth` > `tarantul_corvette` (`8.3 s`, `89%` HP), `tarantul_corvette` > `type022_catamaran` (`38 s`, `74%` HP), `visby_stealth` > `type022_catamaran` (`18.1 s`, `100%` HP)
    - Destroyer: `sovremenny_dd` > `aegis_destroyer` (`56.5 s`, `100%` HP), `sovremenny_dd` vs `sejong_aegis` `TIMEOUT (90s)`, `sejong_aegis` > `aegis_destroyer` (`20.8 s`, `100%` HP)
    - Cruiser: `kirov_battlecruiser` > `ticonderoga_cruiser` (`10.3 s`, `91%` HP), `kirov_battlecruiser` vs `type055_cruiser` `TIMEOUT (90s)`, `type055_cruiser` > `ticonderoga_cruiser` (`48.3 s`, `100%` HP)
- **Next Recommended Tasks:**
  1. **Battle System Update — Phase 4:** New multi-cell `2×1`/`2×2`/`3×1` & Utility Chaff blocks across NATO / Northern / Pacific (`{nato,soviet,eastAsia}Heavy.ts`), register `'utility'` in `PALETTE_GROUPS`, upgrade Destroyer/Cruiser blueprints (keeping uncapped *Reassembly* propulsion freedom), expand `scripts/balance-sim.ts`, and tune stats toward ~20–45 s same-tier TTK. (Update `natoArsenal.test.ts` / `factionsM4d.test.ts` block-count assertions.)
  2. **Phase 5:** Scaled multi-cell turret/VLS art, wider tactical zoom (`MIN_PPM = 0.60`), `tacticalOverlay.ts` (`X` range rings, `T` target-lock diamond, incoming ordnance edge chevrons + CIC alert chirp), decoy cloud/flak visuals, `KeyT`/`KeyF`/`KeyX` bindings, and HUD PD/CM pills.
