# Architecture Specification

## 1. Design Pillars ("Naval Reassembly")
Tactile, responsive, addictive *Reassembly*-style gameplay on water takes priority over strict over-the-horizon naval realism.

1. **Compound Rigid-Body Ship Physics:** Losing or regrowing blocks immediately shifts ship mass, moment of inertia, and Center of Mass (`localCom`).
2. **Block-by-Block Destruction, Fracture & Live Reconstruction:** Ships hold an immutable `Blueprint` alongside a mutable `LiveHull`; severed sections detached from the Command Core split into drifting/sinking `DebrisChunk` bodies while surviving hulls regrow missing blocks over time.
3. **Procedural Vector & Shader Rendering (Post-MVP Phases 1–3 Active):** Crisp PixiJS v8 WebGL rendering pairing a full-screen GLSL ocean shader (`WaterMesh` with zoom-adaptive swells, specular glint, and island/port bathymetry) and persistent Kelvin V-wake/stern-wash ribbons (`WakeRenderer`) with continuous merged-hull warships (`hullGeometry`/`hullArt`), silhouette-only drop shadows, rotating turret gun-houses, and deterministic multi-band organic islands/ports (`TerrainRenderer`) for zero sprite-art bottlenecks and high combat readability; single-atlas `ParticleContainer` combat VFX, damage/sinking/camera juice, Drydock WYSIWYG, CIC HUD restyle, and combat SFX follow in Phases 4–7+.
4. **Lightweight State-Based Fleet AI:** Zero-allocation state machines (`Approach`, `Orbit`, `Kite`, `Regroup`) scaling smoothly across active simulation bubbles (`~25–150+` blocks per ship).
5. **Declarative Procedural Regions (Implemented):** Open `3.0–24.0 km` Campaign sea theaters generated deterministically from radial tier rules and `SpatialCircleGrid` spatial indexing.
6. **Schema-Validated Moddability:** Zod schemas + `"namespace:id"` string IDs with typed static core faction packs (`src/data/factions/`) layered with runtime JSON `ModPackSchema` v1 overlays (`src/mods/`).

---

## 2. Core Stack
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`).
- **Build & Dev:** Vite 8 (fast HMR in browser, runs cleanly on macOS).
- **Physics:** `@dimforge/rapier2d-compat` (`0.21.x`, Rust WASM compiled with bundled compat loader so `RAPIER.init()` works identically in Vite browser builds and headless Node/Vitest tests).
- **Rendering:** PixiJS v8 forced WebGL (`preference: 'webgl'`) via `SceneRenderer`, custom GLSL water shader (`WaterMesh`), persistent Kelvin wakes (`WakeRenderer`), render-only sub-tick frame interpolation, and `FactionVisualTheme`-driven procedural merged-hull art (expanded `ParticleContainer` FX queued in Phases 4–5).
- **UI Overlays:** React 19 + Tailwind CSS v4 (Formal Defense Workstation tabbed HUD `Combat`/`Operations`, `~` Developer Telemetry Console, 4-tab `Esc` Settings Modal, Interactive Naval Drydock, Zoomable World Chart, Campaign Saves & Mod Manager overlays).
- **Schemas & Validation:** Zod v4 (single source of truth for runtime validation and static TypeScript types).
- **Testing:** Vitest (`environment: 'node'` to structurally enforce headless purity).

---

## 3. World Coordinate System, Units & Frame
Every module inside `src/sim/`, `src/schemas/`, and `src/data/` MUST use consistent `(m, t, s, rad)` naval SI-scaled units. Pixel conversion happens exclusively in `src/render/`.

- **Coordinate Frame (Y-Down, matches PixiJS natively to avoid Y-flip bugs):**
  - `+X` = East (Right)
  - `+Y` = South (Down)
  - `0 rad` = Facing East (`+X`)
  - Positive rotation = Clockwise (`+θ` turns from `+X` toward `+Y`)
  - Ship local forward axis = `+X` (Bow points toward `+X`, Stern toward `-X`, Starboard toward `+Y`, Port toward `-Y`)
- **Fixed Simulation Step:** `FIXED_DT = 1 / 60` s (`60 Hz`).

### Consistent Derived Units (`m, t, s, rad`)
Because mass is in **metric tons** (`1 t = 1,000 kg`) to keep warship physics numerically well-conditioned in Rapier2D, all derived quantities scale by `1,000×` relative to `(m, kg, s)`:

| Quantity | Unit | Notes |
| :--- | :--- | :--- |
| Length / Position | `m` (meters) | World & local coordinates |
| Mass | `t` (metric tons) | `1 t = 1,000 kg` |
| Time | `s` (seconds) | `FIXED_DT = 1 / 60` |
| Angle / Angular Velocity | `rad`, `rad/s` | Clockwise positive |
| Velocity / Acceleration | `m/s`, `m/s²` | Linear motion |
| Force / Thrust / Drag | `kN` (kilonewtons) | `1 t · m/s² = 1,000 N = 1 kN` |
| Torque | `kN·m` | Rotational force |
| Impulse | `kN·s` | Linear momentum transfer |
| Energy / Work | `kJ` (kilojoules) | Kinetic / warhead energy |
| Power | `kW` (kilowatts) | Propulsion / generator output |
| Seawater Density ($\rho$) | `~1.025 t/m³` | **Never** use `1,025 kg/m³` |

---

## 4. Implemented Simulation & Combat Contracts

### Orthogonal Block + Wedge Grid
- **Cell Size:** `1 grid cell = 2.0 m × 2.0 m` (`CELL_SIZE_M = 2.0`).
- **Implemented Block Shapes:** `1×1` `square` and `1×1` right-triangle `wedge` (`0..3` CW `90°` rotations with cardinal solid-face masks `[east, south, west, north]`).
- **Single Block Layer:** One block occupies a cell; `Turret` blocks are structural deck blocks whose `360°` rotating barrels ignore same-ship colliders.
- **MVP Fleet Scale:** `25–150+` block warships across patrol boats, autonomous harvesters, corvettes, frigates, destroyers, cruisers, and Grand Armada capital flagships governed by the `260 P → 5,000 P` Naval Rank budget.

### `1×1` Command Core at `(0, 0)` & Rapier Mass Invariant
- Every blueprint anchors a single faction `*:command` block (e.g., `"core:command"`, `"soviet:command"`, `"pacific:command"`, `"nordic:command"`) at `(gx: 0, gy: 0)`, guaranteeing a true centerline spine (`gy = 0`) for mirror symmetry (`(gx, +gy)` ↔ `(gx, -gy)`).
- Rapier `RigidBody` local origin `(0, 0)` is permanently pinned to the Command Core (`body.translation()` = world position of `(0, 0)`), preventing visual jumps when blocks break off or regrow.
- Live attached blocks mount one Rapier `cuboid` or `triangle` collider at `(gx * CELL_SIZE_M, gy * CELL_SIZE_M)` with `friction = 0` and explicit `setMass(massT)`.
- `body.recomputeMassPropertiesFromColliders()` is called immediately whenever colliders are attached or detached so `mass`, `principalInertia`, and `localCom` update instantaneously (even while `PAUSED`).
- Rapier `ColliderHandle` values are treated strictly as opaque `number` keys (`Map<number, ColliderSlotRef>`, never bitwise-truncated).
- Single-root BFS from slot `0` (`(0, 0)`) across mutually solid cardinal faces detaches severed pieces into destructible, hydrodynamically damped `DebrisChunk` bodies (`8.0 s` lifetime, explicit body/collider cleanup); sinking chunks inherit remaining block HP, display progressive damage cracks, shatter block-by-block under direct/HE fire, and sub-fracture via connected-component BFS while preserving sink age; surviving hulls regrow adjacent missing blocks outward after a `3.0 s` post-damage cooldown (`0.30 s`/block), checking `rapierWorld.intersectionWithShape` so cells blocked by rocks, walls, debris, or foreign ships wait until clear.
- **Static Hull Visual Revision:** `Ship` tracks a monotonic `hullRevision` counter bumped only on block damage, attach/detach, or regrow flash expiry so `ShipRenderer` caches continuous merged-hull geometry (`hullGeometry.ts` + `hullArt.ts`) and silhouette-only drop shadows (`buildHullShadowContext` on `shipShadowLayer`) into per-ship `GraphicsContext`s, rebuilding only on `hullRevision`, debug/colorblind toggle, or mod `registryRevision` changes while redrawing rotating turrets and plumes per frame. `TerrainRenderer` caches organic islands/seawalls (`terrainRevision`) and static port structures (`portRevision` / `registryRevision` / `colorblindTeams`) with terrain shadows on `terrainShadowLayer`.

### Propulsion & Anisotropic Hydrodynamics
- **Anisotropic Water Drag ("Keel Feel"):** Shared per-block drag (`applyHydrodynamicDrag`) applies low longitudinal drag (`±X`) and `~30×` stronger lateral keel drag (`±Y`) weighted by block area (`1.0` square, `0.5` wedge) across both `Ship` and `DebrisChunk`, producing carving turns and length-scaled angular damping.
- **Physical Thrusters & Smart Helm (`applyShipHelm`):** Engine blocks apply force at their physical mount via `addForceAtPoint` with `±30°` nozzle gimbal vectoring, port/starboard differential thrust, zero-speed pivot boost, and a capped `35%` yaw-rate stabilizer.

### Weapons, Swept Projectiles & Ordnance Interception Contract (M2–M4a.7)
- **Ship-Agnostic Aim & Multi-Group Fire State:** Every `Ship` exposes `(aimWorldX_M, aimWorldY_M, fireGroupsMask)` driven identically by player `InputController` (`1` = `LMB`, `2` = `RMB`, `3` = `Space`, `R` = Fire All, including chorded `LMB + RMB` firing; combat hotkeys lock when `M` World Chart is open and combat auto-pauses behind Saves/Victory/Mod modals) or fleet AI (`0b111`, or `overLandGroupsMask` when islands block direct line-of-sight). Each turret carries a customizable `WeaponGroup` (`1 | 2 | 3 | 'auto'`) configured in Drydock `Bind (K)` mode (`Escape` exits bind mode), with role defaults (`1` Guns/Railguns, `2` Missiles, `3` Torpedoes, `'auto'` CIWS/PD).
- **Ordnance Overflight, Torpedo Surfacing & 3×3 Interception Matrix:**
  - **Flying Missiles (`fliesOverLand: true`):** Ignore rock island colliders (`ArenaTerrain.isObstacleCollider`) to fly over islands while still impacting ships, sinking debris, and Arena perimeter walls; missiles pass cleanly through other missiles and torpedoes (never intercepting ordnance even on `AUTO`).
  - **Submerged Terminal-Homing Torpedoes:** Launch `surfaced = false` (immune to all deck batteries & CIWS), home within their close forward acoustic cone (`homingRange_M = 48 m`, `homingFovRad = 0.72 rad`), **latch `surfaced = true` permanently** once within `30 m` of an opposing ship (remaining targetable afterward), and physically collide/detonate against opposing torpedoes whether submerged or surfaced.
  - **Universal Battery Point-Defense:** All gun batteries (`CIWS`, `25mm`, `57mm`, `127mm`, `Railgun`) intercept opposing missiles and surfaced torpedoes; on `AUTO`, batteries prioritize `(1) Nearest Unobstructed Missile / Surfaced Torpedo` before `(2) Nearest Unobstructed Enemy Ship`.
- **Turrets (`stepShipTurrets`):** Rotate via shortest signed angle (`turnRateRadS`), apply deterministic `SeededPrng` spread, inherit mount velocity (`velocityAtPoint`), and impart equal-and-opposite physical recoil (`applyImpulseAtPoint`).
- **Swept Raycast Projectiles (`ProjectileManager`):** Step via pooled `rapierWorld.castRay`:
  - Always ignore `ownerShipId` colliders.
  - Ignore same-faction colliders by default (`friendlyFire: false`), with `friendlyFire: true` wired in `WorldOptions` for **Hardcore / Realistic Mode**.
  - Collide with opposing hulls, floating debris, static rock islands, and bounded Arena perimeter walls.
  - Apply impact knockback (`applyImpulseAtPoint`), direct block HP damage, and linear-falloff HE splash damage feeding M1 BFS fracture.

### 5-State Fleet AI & 3-Layer Campaign AI Architecture (M3–M4c Part 3)
Autonomous AI spans three pure headless layers (`src/sim/campaignStrategy.ts`, `src/sim/ai.ts`, `src/sim/aiTactics.ts`, `src/sim/turrets.ts`):
1. **Strategic Macro World Layer (`campaignDirector.ts` + `campaignBubble.ts` + `campaignStrategy.ts`):**
   - *Active Simulation Bubble:* Streams fleets into Rapier inside `420 m` of the flagship (capped at `18` active AI ships) and hibernates outside `620 m` (`760 m` if in combat); cleared fleets respawn after `120 s` out of bubble range.
   - *Theater Alert & Port Defense:* `CampaignStrategy` tracks dynamic `theaterAlert` (`0..3`: Calm / Elevated / High Alert / Mobilized) driven by player captures, kills, and enemy port pressure. Threatened Enemy Ports trigger a **Garrison Scramble** (`2.0 s` check) redirecting dormant nearby enemy patrols (`missionType: 'scramble'`).
   - *Flagship-Led Counter-Attack Task Forces & Sector Hunt:* Periodically (and on Allied Port captures), Command dispatches Counter-Attack Task Forces (`missionType: 'counter_attack'`) prioritizing Enemy Shipyards as origin, whose **strongest ship (`bIdx === 0`) is designated Command Flagship (`isTaskForceFlagship: true`)**. Non-Home Allied Outposts (`!port.isHome`) can only be reclaimed (`18 s` unopposed) while the task force's Command Flagship stays alive inside the basin; destroying the Command Flagship immediately lifts reclamation threat (`Alpha Home Harbor` is permanently safe). High alert also vector-directs dormant Elite Hunters toward the player's sector.
   - *Living Port Logistics, Defenses & Off-Screen Skirmishes (`M4c Part 4`):* Ports differentiate into `'home'`, `'defense'`, `'trade'`, and `'shipyard'` roles governed by faction doctrines (`src/data/portSpecs.ts`, `pack.portDoctrine`). Trade Ports dispatch faction-specific Harvesters (`pack.harvesterBlueprintId`, e.g., `nato:salvage_tender`, `soviet:barge_tender`, `pacific:drone_tender`, `nordic:fjord_tender`) to real regenerating Shoals (`reserveR`), apply Supply Convoy tariff multiplier stacks (`+25%`, max `+75%`), and split `C` between player `bankedC` (`0–90%`, default `50%`) and Home Treasury (`>= 10%`) to level up Allied/Enemy ports (`Tier 1 → 2 → 3`) equally or by ranked type priority (`portLogistics.ts`, `portUpgrades.ts`). Defense/HQ ports mount bombardable rotating coastal guns & CIWS (`portDefenses.ts`) that slow capture speed (`0.35×`) while active coastal guns survive, while Shipyards continuously construct and launch autonomous fleets with deterministic off-screen skirmish auto-resolution (`portEcosystem.ts`).
2. **Tactical Helm & Doctrines (`ai.ts` + `aiTactics.ts`):**
   - *Class Doctrines (`inferAiRole`):* Infers `'brawler'`, `'skirmisher'`, `'sniper'`, or `'escort'` from weapon DPS ranges and orders (`escort` holds a `220 m` protective leash around Allied flagships and prioritizes attackers).
   - *Tactical Focus-Fire & Target Hysteresis:* Scores targets using `0.85×` current-lock bias, `1.18×` switch hysteresis, squad focus-fire proximity bonuses, and damaged-target finishing priority.
   - *States, Torpedo Evasion & Port Retreat:* 5-state FSM (`patrol` / `approach` / `orbit` / `kite` / `regroup`) plus predictive torpedo-evasion combing (`computeTorpedoEvasion`, sets `aiEvading` debug flag) and `regroup` retreats toward the nearest friendly Naval Port (`findFriendlyRetreatPort`).
   - *Archipelago Lookahead Steering (`steerWithArchipelagoLookahead`):* 3-ray `40 m` lookahead (`0.85 rad` feelers) around nearby islands plus stuck-recovery reverse-turn heuristics (`aiMem`) and additive repulsive safety forces.
3. **Per-Weapon Fire Control & Reaction-Lag Friendly-Fire Gate (`turrets.ts`):**
   - *Per-Weapon Lead & Range Gate:* Each AI turret solves its own relative-velocity ballistic lead (`muzzleSpeedMps`), skips firing beyond `0.98 × maxRange`, and respects `fliesOverLand` (only firing over intervening rocks when unobstructed weapons permit).
   - *Hardcore Reaction-Lag Friendly-Fire Prevention:* In Hardcore (`friendlyFire: true`), `isLineOfFireBlockedByAlly` immediately prevents opening fire through an ally and re-polls line-of-fire with reaction lag (`0.34 s` while firing, `0.20 s` while holding), preventing deliberate friendly fire while allowing brief realistic accidental crossfire when allies dart across live muzzle lines.
- **Customized Combat/Testing Arena (`M3.5`):** `populateSandboxArena` encloses the Skirmish Arena inside physical Rapier perimeter seawalls (`±180 m × ±130 m`) for focused testing and skirmishes, while large open procedural Campaign theaters (`3–24 km`) use uniform `SpatialCircleGrid` local obstacle queries (`950 m` radius).

---

## 5. Dependency Graph & State Boundaries

```text
src/schemas/ (Zod) ◀── src/data/ (Blocks & Blueprints)
         │
         ▼
   src/sim/ (Headless World, Physics, Fracture, Combat, AI)
     │                              ▲
     │ Readonly World View          │ World.enqueueCommand(...)
     ▼                              │
src/render/ (PixiJS v8)    src/input/ (Keyboard & Mouse)
     ▲                              ▲
     └────────── src/ui/ (React ~10 Hz HUD)
```

- **Schemas, Core Data & Mods (`src/schemas/`, `src/data/`, `src/mods/`):** Zod schemas validate static core block/blueprint/save definitions, optional `FactionVisualTheme` palettes (`src/schemas/visualTheme.ts`), `GraphicsSettings` (`src/schemas/graphicsSettings.ts`), and external `ModPackSchema` manifests (`src/mods/modLoader.ts`), keeping runtime overlays atomic and purely headless.
- **Headless Simulation (`src/sim/`):** Pure TypeScript + `@dimforge/rapier2d-compat`. Zero imports from `pixi.js`, `react`, `window`, `document`, or DOM globals (enforced by running Vitest in `environment: 'node'`).
- **State Read Path (Zero-Allocation Friendly):** `src/render/` (`SceneRenderer` coordinating `evaluateEnvironment`, `WaterMesh` on `backgroundLayer`, `TerrainRenderer` + `terrainShadowLayer`, `WakeRenderer`, `OilSlickRenderer`, `TrailRenderer` `waterLayer`/`airLayer`, `ShipRenderer` (`DebrisRenderer` + `shipShadowLayer`), `DamageEmitter`, `FxSystem`, `CombatRenderer`, `WeatherOverlay`, and `CameraTrauma`, with render-only frame interpolation) and `src/audio/` (`AudioEngine` synthesizing spatialized combat voices, weather-adaptive sea/rain/thunder/radar ambience, and UI ticks) read `Readonly` views of `World` state each animation frame (never deep-cloning the world at 60 Hz) and drain discrete events from the shared `VisualEventRing` ([visualEvents.ts](file:///Users/arthurli/Draftline/src/sim/visualEvents.ts)) via independent cursors. `src/ui/` (React) polls coarse UI summaries at `10 Hz` (`100 ms`).
- **Mutation Write Path:** `src/input/` and `src/ui/` mutate simulation state exclusively via `World.enqueueCommand(...)`.

---

## 6. Three-Faction Naval Arsenal & Drop-In Expansion Workflow (Campaign Design)

To mirror *Reassembly*'s replayability and distinct visual identities in a modern naval setting, Draftline separates **Campaign Arsenal Doctrine** (open slug `ArsenalFactionId` via `ArsenalFactionIdSchema` in [faction.ts](file:///Users/arthurli/Draftline/src/schemas/faction.ts), defaulting to `CORE_FACTION_IDS = ['nato', 'soviet', 'east_asia']`) from **Tactical Combat Team Allegiance** (`FactionId = 'player' | 'enemy'` in [shipTypes.ts](file:///Users/arthurli/Draftline/src/sim/shipTypes.ts)). Beyond the three core factions below, **`NL-4 NORDIC`** (`mod:nordic_corsairs`, `13` playable blocks + core, `4` coastal warships) ships as the built-in toggleable/exportable `M4e` example 4th-faction mod pack.

| # | Faction ID | Display Code & Name | Modern Naval Style & *Reassembly* Silhouette | Weapon & Hull Doctrine | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `'nato'` | **TF-1 NATO — Atlantic Alliance** (Western / NATO) | Navy slate/sky-blue chined stealth hulls, carbon-rib LCS composites, hydrofoils, hexagonal citadels, octagonal Aegis radar cores, white Phalanx radomes, and Mk 41 VLS hatches | Precision 57mm/76mm bursts, 127mm/155mm artillery, piercing BAE 32MJ railguns, SeaRAM SAMs, Mk 41 Harpoon/ESSM/Tomahawk VLS, Mk 32 torpedoes & repair bays | **Active (`M4d`, 25 playable + core, 9 blueprints)** |
| **2** | `'soviet'` | **RF-2 NORTHERN — Northern Red Fleet** (Soviet / Russian) | Red-ochre casemate hulls, Kontakt-5 ERA bricks, bunker citadels, KN-3 nuclear cores, AK-630 rotary domes, twin AK-130/SM-48 turrets, RBU-6000 pods & inclined missile racks | Heavy blast-resistant ERA survivability, twin-barrel 130/180mm artillery, close-range RBU-6000 ripple rockets, Kinzhal SAMs, 533mm torpedoes & supersonic Granit/Oniks salvos | **Active (`M4d`, 24 playable + core, 7 blueprints)** |
| **3** | `'east_asia'` | **PF-3 PACIFIC — Pacific Combine** (China / Japan / Korea) | Sleek wave-piercer trimaran hulls, ceramic-Ti composites, modular repair bays, Type 1130 11-barrel domes, optical PD lenses, concentric UVLS & fast coilguns | High-speed low-drag trimarans, 3-round burst stealth guns, layered Type 1130 + HQ-10 + LW-30 PD, early YJ-83 racks, Yu-8 torpedoes, YJ-18 cruise-sprint & piercing YJ-21 hypersonics | **Active (`M4d`, 24 playable + core, 7 blueprints)** |

### Drop-In Workflow for Adding Faction #4+ or Mod Packs (`M4e`)
Because schemas (`ArsenalFactionId` slug + `*:command` core convention, optional `meta.visual` via `FactionVisualThemeSchema` with accent-color fallback in `factionTheme.ts`), the self-contained **`FactionPack`** registry (`src/data/factions/index.ts`), renderer emblems/mounts (`weaponShapes.ts`, `combatRenderer.ts`), and tactical/ordnance mechanics (`burstCount`, `pierceCount`, `sprintRange_M`, `sam_interceptor`, `splashResist`, `dragMult`, `regrowBonus`) are **100% data-driven**, adding a 4th naval faction requires zero core engine edits:
1. **Create `<faction>.ts`, `<faction>Blueprints.ts`, and `<faction>Pack.ts` under `src/data/factions/`:** Export a `FactionPack` containing its `meta`, `coreBlockId`, `BlockDef[]`, connected symmetric `ShipBlueprint[]`, starter/harvester IDs, and `FactionPortDoctrine`.
2. **Register in `src/data/factions/index.ts`:** Append the pack to `FACTION_PACKS` (`ALL_BLOCKS`, `BUILTIN_BLUEPRINTS`, Campaign rival sectors, Port logistics, and Drydock/Setup UI update automatically).
3. **Verify:** Run `npm run typecheck && npm test && npm run build`.

---

## 7. Milestone Status & Post-MVP Roadmap

| Locked MVP Foundations (`v0.1.0`) | Post-MVP Visual & Audio Overhaul |
| :--- | :--- |
| Headless `src/sim/`, `src/schemas/`, `src/data/`, `src/mods/` purity | **Phase 1 & 1b `[Complete]`:** `VisualEventRing`, `FactionVisualTheme`, `GraphicsSettings`, `SceneRenderer`, interpolation, merged-hull art (`edgeStyle` + heading-invariant bevels), silhouette drop shadows & turret recoil |
| `(m, t, s, rad -> kN, kJ)` unit system & Y-down CW frame | **Phase 2 `[Complete]`:** Deterministic multi-band organic islands (`islandGeometry`/`islandArt`), concrete seawalls, cached role-specific ports (`portArt`), and split `terrainShadowLayer` / `shipShadowLayer` |
| `2.0 m` grid + `1×1` `*:command` core pinned at `(0, 0)` | **Phase 3 `[Complete]`:** Full-screen GLSL WebGL water (`WaterMesh`) & persistent Kelvin/stern wakes (`WakeTrailBuffer` / `WakeRenderer`) |
| Unidirectional `World.enqueueCommand(...)` + `Readonly` views | **Phases 5–6 `[Complete]`:** Damage plumes, hull scorch, `DebrisRenderer`, `OilSlickRenderer`, hit flashes, `CameraTrauma`, Drydock WYSIWYG & 12-bug audit pass |
| Deterministic `SeededPrng`, Campaign Save/Load & `ModPackSchema` v1 | **Phases 7–8 `[Complete]`:** Formal Defense Workstation UI (`CicTabs`, `CicSwitch`, `CicSlider`, 4-tab `Esc` `SettingsModal`, tabbed `Hud`, `~` `DevConsolePanel`), Procedural Web Audio (`AudioEngine`), Dynamic Sea/Weather Cycle (`environment.ts`/`WeatherOverlay`) & `5` Arena Scenarios |

### Completed Milestones (`M0–M4e` + MVP Hardening)
- **M0 — Minimal Barebones Scaffold & Core Loop `[Complete]`:** Vite 8 + TypeScript + Tailwind CSS v4 + Vitest (Node), Zod identifier/grid schemas, `SeededPrng`, `World` fixed-step loop + command queue, PixiJS v8 meter grid & pan/zoom `Viewport`, and `10 Hz` React `Hud`.
- **M1 — Compound Ship Physics, Water Keel Drag & Debug Break/Regrow Toy `[Complete]`:** Block/blueprint schemas (`square`, `wedge`), anisotropic water keel drag, physical `addForceAtPoint` gimbaled thrusters, live `recomputeMassPropertiesFromColliders()` `CoM`/inertia updates, single-root BFS fracture into `DebrisChunk`s, timed outward reconstruction, and `F1` physics debug vectors.
- **M2 — Weapons & Combat Loop `[Complete]`:** `360°` rotating turret blocks (`core:turret_autocannon`, `core:turret_cannon`), swept `castRay` projectiles with owner-hull immunity & rock occlusion, recoil/knockback impulses, per-block HP & HE splash craters, tracer/shockwave rendering, and `Follow (C)` / `Free (C)` camera switching.
- **M3 — Lightweight State AI Skirmishes `[Complete]`:** 4-state fleet AI (`Approach`, `Orbit`, `Kite`, `Regroup`), `Gunboat Striker` & `Artillery Frigate` blueprints, lead aiming, rock/ship avoidance, `4v4` skirmish + `+4v4 Wave` spawner, `Pilot: Manual / AI (G)` toggle, `F1` AI state rings, and `friendlyFire` toggle (`false` default; `true` wired for M4+).
- **M3.5 — Skirmish Polish, Caching & Bounded Arena `[Complete]`:** Per-ship `hullRevision` static hull `Graphics` caching, Rapier `intersectionWithShape` regrowth overlap guard, pooled `Ray` + `O(1)` swap-pop projectile cleanup, `ArenaTerrain` extraction (`src/sim/world.ts <= 300` lines), `360 m × 260 m` physical Arena perimeter seawalls + AI wall-skim steering, dead-flagship auto-unlock to `Free` cam, and root `README.md`.
- **M4a — Interactive Naval Drydock & Ship Blueprint Editor `[Complete]`:** Pure headless `BlueprintEditor` + `analyzeBlueprint` (`src/sim/blueprintEditor.ts`, `blueprintStats.ts`), live `gy = 0` mirror symmetry (`M`), Smart Wedge Auto-Fairing (`F`), live `CoM`/`CoT`/top-speed & BFS structural integrity diagnostics (`V`), *Reassembly*-style hotkeys (`1–6`, `Q/E`, eyedropper, `Shift+Drag` rect, `Ctrl+Drag/DblClick` + `C/X/V` stamps, `Ctrl+Z/Y`), `Starter Keel` + fleet presets, `localStorage` Hangar + JSON import/export, and `replace_flagship` / `spawn_blueprint_ship` live Arena hot-swapping.
- **M4a.5 — Drydock Polish, 3-Faction Pipeline & Faction 1 NATO Arsenal `[Complete]`:** Drop-in 3-faction schema & registry (`nato` active; `soviet` & `east_asia` metadata wired for Campaign `M4c+`), `17` playable NATO blocks + `Aegis CIC Core`, autonomous `Mk 15 Phalanx CIWS` missile/torpedo interception, `360°` homing `Mk 41 VLS (Harpoon)` & `Mk 32 Triple Torpedo` salvos, `BAE 32MJ Railgun`, lateral `Azimuth Bow Thruster`, *Reassembly*-flavored procedural weapon/emblem silhouettes, `3` showcase NATO warships (*Visby*, *Zumwalt*, *Aegis DDG-1*), and Category-Tabbed (`Tab` / `1–7`) Drydock + Live Block Spec Inspector.
- **M4a.6 — Drydock `B` Fix, Edge-Pan + Combat Weapon Bindings & Destructible Sinking Wreckage `[Complete]`:** Fixed `KeyB` `window` listener event cascade and unedited-ship resume on Drydock exit, switched Skirmish camera pan to edge-of-screen cursor movement (`C` re-follow), implemented *Reassembly*-style `1 (LMB) / 2 (RMB) / 3 (Space) / R (Fire All) / AUTO (PD)` combat bindings + Drydock `Bind (K)` badges + live HUD weapon readiness pills, and made sinking `DebrisChunk`s destructible and BFS sub-fracturable with `DebrisManager`.
- **M4a.7 — Missile Island Overflight, Submerged Terminal-Homing Torpedoes & 3×3 Interception Matrix `[Complete]`:** Allowed flying missiles (`fliesOverLand`) to pass over rock islands (while guns/torpedoes remain blocked), gave torpedoes submerged launch + permanent `30 m` surfacing latch + `48 m / ±41°` terminal homing cone, enabled universal gun battery interception (Missiles & Surfaced Torpedoes) with `AUTO` Priority `1` Ordnance -> Priority `2` Ships, prevented missile-vs-ordnance collisions, and enabled submerged/surfaced counter-torpedo collisions.
- **M4b + M4c (Part 1) — Mode Hub, Procedural Campaign World Generator, Hardcore Mode & Active Bubble `[Complete]`:** Added the Main Menu Mode Hub (switching cleanly between Campaign and Arena), interactive Campaign World Settings screen with live Tactical Chart preview, `Casual` vs `Hardcore (Realistic • Friendly Fire ON)` rulesets, deterministic `generateCampaignWorld` (`SeededPrng` radial tiers, Home Harbor at `(0, 0)`, clear straits/harbors, Naval Ports, Elite Agent fleets), `CampaignDirector` Active Simulation Bubble (`420 m`/`620 m`, dormant off-screen Elite patrols, `2×` port repair aura, instant dock repair), Allied Re-Possession (`Tab`) without losing custom flagship designs, Home Port respawn, and HUD Radar Minimap / `M` World Chart.
- **M4c (Part 1.5 + Part 2) — Massive `3–24 km` Worldgen, Salvage Economy, Unlocks, Admiralty Upgrades & Port Capture `[Complete]`:** Upgraded Campaign generation to continuous `3.0–24.0 km` scale (`Regional 4 km`, `Theater 8 km`, `Oceanic 14 km`, `Massive 20 km` presets + continuous sliders for Archipelago Density, Island Size, Ports, Elite Agents, and Resource Shoals) accelerated by `SpatialCircleGrid` (`256 m` hash cells + `950 m` local AI/turret queries) and split `islandGraphics` / `portGraphics` caches; implemented floating **Salvage Orbs (`R`)**, regenerating **Resource Shoals**, magnetic recovery beams, **Port Banking (`R → C`)** with `+10%/port` Logistics Bonus, `100%` hauled `R` **Wreck Recovery Buoy** drops on flagship sink in both modes with Casual (`No FF` / sea refits) vs Hardcore (`FF ON` / port-only refits) rules, **Hull Point Budget (`260 P → 5,000 P` across 9 Naval Ranks)**, **2-path Block Unlocks** (R&D buy + **Combat Reverse-Engineering** `+25%` / `+100%` Elite intel), **Admiralty Upgrades & Custom Allied Escorts**, **Naval Port Capturing** with live radial capture rings + `+150/+350/+700 C` bounties + allied garrisons, and scroll-zoom/drag-pan **World Chart (`M`)** with **Allied Port Fast-Transit**.
- **M4c (Part 3) — Campaign Tactical & Strategic AI Overhaul `[Complete]`:** Implemented per-weapon relative-velocity ballistic lead + range gating (`0.98×`) and Hardcore reaction-lagged friendly-fire gating (`0.34 s / 0.20 s` lag so accidental crossfire occurs only on sudden crossings); class doctrines (`brawler`, `skirmisher`, `sniper`, `escort` `220 m` leash), squad focus-fire, torpedo evasion combing (`aiEvading`), friendly-port `regroup` retreats, and `40 m` 3-ray archipelago lookahead steering; plus `CampaignStrategy` (`theaterAlert` `0..3`, `2.0 s` Garrison Scramble, Elite Sector Hunt, and **Command Flagship-led Counter-Attack Task Forces** where only a living Flagship (`isTaskForceFlagship: true`) can reclaim non-Home Allied Outposts, visualized via Command Flagship rings and `M` Chart chevrons/`ALERT` badge).
- **M4c (Part 4) — Grounded Port Logistics Network, Port Leveling & Living Autonomous World `[Complete]`:** Added four faction-extensible Naval Port types (`home`, `defense`, `trade`, `shipyard` in `src/data/portSpecs.ts`); armed Home & Defense Ports with destructible rotating coastal artillery + CIWS (`portDefenses.ts`); replaced passive income with autonomous `nato:salvage_tender` Harvesters harvesting real `reserveR` shoals, Inter-Port Supply Convoys (`+25%` tariff stacks / build surges / turret repairs), configurable **`0–90%` Player vs `>= 10%` Home Treasury split**, and **`Equal All` / `Priority Rank` Port Leveling (`Tier 1 → 2 → 3`)**; plus autonomous Shipyard fleet production and off-screen skirmish auto-resolution with pulsing `skirmishBlips` and live `M` Chart **Port Logistics Bar** controls.

- **M4d — Three-Faction Naval Arsenals, Asymmetric Combat Mechanics & Extensible `FactionPack` Pipeline `[Complete]`:** Replaced closed faction enums with open slug IDs, `*:command` cores, and self-contained `FactionPack` registration; added data-driven Burst Fire, Armor Piercing (`pierceCount`), 2-Stage Cruise-to-Sprint Missiles (`sprintRange_M` / `sprintSpeedMult`), Homing SAM Interception (`sam_interceptor` / `antiMissileOnly`), ERA Splash Resistance (`splashResist`), Hydrofoil/Trimaran Low-Drag (`dragMult`), and Repair-Bay Regrowth (`regrowBonus`); expanded **TF-1 NATO** (`25` playable blocks + core, `9` blueprints) and launched **RF-2 Northern** (`24` playable blocks + core, `7` ships) & **PF-3 Pacific** (`24` playable blocks + core, `7` ships); added Campaign Faction Selection, angular Rival Faction Sectors, Rival Combat-Intel reverse-engineering gates (`>= 25%` Intel), distinct Home Citadel visuals, Drydock faction switching, and Arena Wave Opponent selector.
- **M4e + Systems MVP — External Mod Pack Loader, Campaign Save/Load & Rival Grand Armada Victory Loop `[Complete]`:**
  - **Mod Pack Loader (`src/schemas/mod.ts`, `src/mods/modLoader.ts`, `src/mods/exampleModPack.ts`):** Added Zod `ModPackSchema` (`manifestVersion: 1`) supporting default-free partial `blockOverrides`, new blocks, blueprints, and drop-in playable factions (`applyRuntimeFactionOverlay` & `applyRuntimeBlueprints` with monotonic `registryRevision`, hijack/disconnect/duplicate guards, and per-mod atomic staged rollback on load errors), plus built-in toggleable/exportable `NL-4 NORDIC` (`mod:nordic_corsairs`, `13` playable blocks + `nordic:command`, `fjord_tender`, `4` warships) and `ModManagerModal` JSON file/paste manager persisted in `localStorage`.
  - **Campaign Save/Load (`src/schemas/campaignSave.ts`, `src/sim/campaignSave.ts`, `src/ui/campaignSaveStorage.ts`, `src/ui/CampaignSavesModal.tsx`):** Backwards-compatible `CampaignSaveSchema` (`v1`) snapshotting PRNG state, config, flagship alive/pos/lastDeathPos/slotHp & escort slotHp, progression (`capturedOncePortIds`), logistics treasury/policy, strategy, victory state, port states/turret HP+regen/builds/convoys, surviving off-screen/active fleets, shoal reserves, and multi-buoy persistence; wired Quick Autosave + 3 manual slots + JSON export/import + strict mod-dependency checks.
  - **Rival Grand Armada Finale (`src/sim/campaignVictory.ts`, `src/ui/CampaignVictoryModal.tsx`):** Triggers at `60%` Port Control (`GRAND_ARMADA_PORT_THRESHOLD = 0.6`), spawning one offensive Grand Armada per rival faction marching on Allied ports with distinct pulsing world rings and `M` Chart diamonds; sinking all Grand Flagships (`+500 C` bounty each) unlocks the Victory Summary modal with *"Continue Sandbox"*.
- **MVP Holistic Hardening & Polish Pass (`v0.1.0`) `[Complete]`:** Audited all 4 layers (Schemas/Mods, Combat/AI Physics, Strategic Campaign/Saves, PixiJS/Input/UI) and completed Phases 1–6: hardened `ModPackSchema` partial weapon patches & validation + expanded `NL-4 NORDIC`, balanced base-faction T1 autocannons/rosters & `turretHpByTier` + `visby_stealth` hydrofoil + `ciws_phalanx` T3 defense, upgraded `ProjectileManager` multi-phase interception + `sam_interceptor` lead & ship exclusion + island-LOS turret firing + AI `regroup` zero-speed oscillation + `boundingRadius_M` splash + atomic Drydock undo, added Grand Armada tiny-map floor (`>= 4`) + rolling non-Home targets + `0.35×` live-turret capture slowdown + complete combat/port save fidelity, and fixed PixiJS v8 `beginPath()` arcs, wedge damage overlays, always-visible crosshair & Elite rings, chorded `LMB+RMB` firing, modal hotkey/auto-pause locks, `Escape` closing, two-click `Confirm?`, and 720p overflow guards.

### Post-MVP Roadmap
1. **Post-MVP Visual Overhaul (Phases 1–7 `[Complete]`):**
   - **Phases 1 & 1b `[Complete]`:** Headless `VisualEventRing`, `FactionVisualTheme` & `GraphicsSettings` schemas, `SceneRenderer`, WebGL preference + interpolation, merged-hull procedural warship art (`edgeStyle` + heading-invariant bevels), silhouette drop shadows, and turret gun-house recoil.
   - **Phase 2 `[Complete]`:** Deterministic collider-matched organic islands (`islandGeometry.ts`, `islandArt.ts`), concrete caisson Arena seawalls, cached static role-specific port layouts (`portArt.ts`, `TerrainRenderer`), and split `terrainShadowLayer` / `shipShadowLayer`.
   - **Phase 3 `[Complete]`:** Full-screen GLSL WebGL ocean shader (`WaterMesh` with coastal bathymetry, surf foam, harbor basins, and zoom-adaptive waves) and persistent Kelvin V-wakes + stern wash (`WakeTrailBuffer`, `WakeRenderer`).
   - **Phase 4 `[Complete]`:** Single-atlas `ParticleContainer` FX (`FxTextures`, `ParticlePool`, `FxSystem` driven by `VisualEventRing`), wind-drifted missile smoke ribbons & torpedo bubble tracks (`ProjectileTrailBuffer`, `TrailRenderer`), and `muzzle`-triggered burst turret recoil (`ShipRenderer`).
   - **Phase 5 `[Complete]`:** Charred hull scorch & shared-silhouette hit flashes (`hullArt.ts`, `ShipRenderer`), interpolated sinking debris darkening (`DebrisRenderer` + `ReadonlyDebrisView` velocities), continuous `DamageEmitter` smoke/fire plumes, `OilSlickRenderer` + sinking bubble fields, and locked `CameraTrauma` shake (`Viewport.getRenderCameraView()`).
   - **Phase 6 `[Complete]`:** Blueprint drafting backdrop & hull adapter (`drydockBackdrop.ts`), Drydock WYSIWYG `hullArt` + silhouette shadow rendering (`EditorRenderer`), and `G` block-grid overlay toggle (`BlueprintEditor`, `EditorController`, `DrydockPanel`).
   - **Phase 7 `[Complete]`:** Self-hosted `@fontsource/rajdhani` & `@fontsource-variable/jetbrains-mono` typography, Tailwind v4 `@theme` tokens (`src/styles.css`), `src/ui/theme/` primitives, CIC radar scope `chartDraw`, and complete UI/HUD/Drydock/modal restyle.
2. **Post-MVP Audio, Phase 8 Content & Workstation UI (`[Complete]`):**
   - **Procedural Web Audio (`src/audio/`):** Zero-asset Web Audio engine (`AudioEngine`, `SoundCooldownGate`, `combatVoices`, `ambientLoop`) consuming `VisualEventRing` via its own cursor with spatial stereo panning, distance attenuation, 24-voice polyphony gating, zoom/storm-reactive sea/rain/thunder/radar ambience, and workstation UI feedback.
   - **Dynamic Environment & Arena Fleet Scenarios (`src/render/environment.ts`, `WeatherOverlay`, `src/data/arenaScenarios.ts`):** Smooth `simTimeS`-driven Campaign Day/Dusk/Night/Storm cycle with manual override driving GLSL water lighting, rain streaks, and lightning flashes, plus `5` curated Arena Fleet Scenarios (`load_arena_scenario`).
   - **Formal Defense Workstation UI Upgrade:** `CicTabs`, `CicSwitch`, `CicSlider`, 4-tab `SettingsModal` (`Esc` across Menu, HUD, and Drydock), 2-tab Player `Hud` (`Combat` | `Operations`), 2-tab `CampaignSetupScreen`, and dedicated `~` `DevConsolePanel`.
3. **Future Content Expansion (Remaining Optional):** Additional built-in core factions beyond the `3` core packs + `NL-4 NORDIC` example mod pack.
