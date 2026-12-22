# Draftline (`v0.1.0` — Co-op Frontier, Battle System Overhaul & Perf Pass Complete)

Modular 2D **"Naval *Reassembly*"** warship physics, shipbuilding, campaign fleet skirmish, and authoritative multiplayer Co-op game built with TypeScript, Rapier2D (WASM), PixiJS v8, React 19, Tailwind CSS v4, Zod, and Vitest.

> **Current Status:** **Systems MVP (`v0.1.0`), Visual & Audio Overhaul (Phases 1–8), Co-op Frontier Mode (Phases 1–5), Codebase Audits (Batch 1 & 2), Battle System Overhaul (Phases 1–5), Render Performance Optimization Pass & Final Audit Complete.**

## Key Features
- **Compound Rigid-Body Physics & Multi-Cell Blocks (`src/sim/`):** Warships are assembled on a `2.0 m` orthogonal grid of **`1×1`–`3×3` multi-cell blocks** (squares and `1×1` oriented wedges) anchored at a `(0, 0)` faction `*:command` core, with instant `CoM`/inertia recomputation, anisotropic hydrodynamic keel drag, hydrofoil/trimaran drag modifiers, ERA splash resistance, and uncapped *Reassembly*-style propulsion freedom.
- **Fracture & Live Reconstruction:** Severed hull sections detach via single-root BFS into destructible, sub-fracturable `DebrisChunk` bodies while surviving hulls regrow missing blocks outward (deferring occupied cells and scaling with repair-bay bonuses).
- **Three Asymmetric Factions, Co-op Master Faction & External Mod Pack Loader (`M4d`–`M4e` + Battle System Phase 4):**
  - **TF-1 NATO — Atlantic Alliance** (`33` playable blocks + core, `6` multi-cell, `2` CM pods, `9` blueprints): Precision 57/76mm DP bursts, 127/155mm artillery, piercing `3×1` 32MJ spinal railguns, Phalanx CIWS, SeaRAM & `2×2` SM-2 Area SAMs, Mk 41 Harpoon/ESSM/Tomahawk VLS, Mk 32 torpedoes, SRBOC/Nixie countermeasures, and Aegis Repair Bays.
  - **RF-2 NORTHERN — Northern Red Fleet** (`31` playable blocks + core, `5` multi-cell, `2` CM pods, `7` blueprints): Heavy Kontakt-5 ERA & `2×2` citadel armor, `2×2` twin KN-3 nuclear plants, triple 180mm siege turrets, RBU-6000 ripple mortars, Kinzhal & `2×2` S-300F Area SAMs, 533mm torpedoes, `2×2` Granit banks, and PK-10/MG-74 countermeasures.
  - **PF-3 PACIFIC — Pacific Combine** (`31` playable blocks + core, `5` multi-cell, `2` CM pods, `7` blueprints): Low-drag `2×1` wave-piercer trimarans, `2×2` IEPS drives, `3×1` spinal coilguns, layered Type 1130 + HQ-10 + LW-30 PD, `2×2` HHQ-9B Area SAMs, YJ-83 racks, Yu-8 torpedoes, `2×2` YJ-18/YJ-21 hypersonic UVLS, and Type 726 chaff/acoustic pods.
  - **CF-0 COALITION — Joint Frontier Force (Co-op)** (`12` playable blocks + core, `1` CM pod, `3` blueprints): Persistent Co-op starter doctrine that unlocks and mixes tech from every faction as the squad advances.
  - **Drop-In JSON Mod Packs (`src/mods/`):** Zod-validated `ModPackSchema` (`manifestVersion: 1`) supporting default-free partial block overrides, custom blocks, blueprints, and drop-in playable factions via the in-game **Mod Manager** (ships with toggleable/exportable **`NL-4 NORDIC`** `13` playable + core, `4`-ship example 4th-faction mod pack).
- **Authoritative Co-op Frontier Mode (`src/server/`, `src/net/`):** Single-port Node WebSocket + static HTTP server (`CoopRealmServer`) running deterministic `60 Hz` `CoopWorld` simulations with `20 Hz` delta snapshots, client-side interpolation (`ClientWorldState`, including projectiles, salvage orbs, and decoy clouds), **auto-hibernation at 0% CPU when empty**, atomic `.tmp`/`.bak.tmp` realm persistence (`coop-realm.json`), passcode/admin protection with rate limiting, backup/restore, **Squad Rally**, and **Context Tactical Pings (`P`)**.
- **Interactive Naval Drydock (`B`):** *Reassembly*-inspired category-tabbed editor (`Tab` categories including **Utility & EW**, `1–7` blocks, `Q/E` rotate, `K` weapon group binding) rendering live WYSIWYG merged-hull faction art, multi-cell emblems & silhouette shadows over blueprint drafting paper with a toggleable per-block grid overlay (`G`), live Port/Starboard symmetry (`M`), Smart Wedge Auto-Fairing (`F`), live Block Spec Inspector, `CoM`/`CoT`/top-speed/BFS diagnostics (`V`), atomic `Ctrl+Z/Y` undo/redo, `Shift+Drag` box fill/erase, `Ctrl+Drag` + `C/X/V` stamps, faction switching, `localStorage` Hangar, JSON import/export (full multi-cell overlap/bounds/connectivity validation), and 1-click Arena hot-swap & self-duel spawning.
- **Procedural Campaign, Living Ports, Save/Load & Grand Armada Finale (`M4b–M4e`):** Switch cleanly between **Campaign Mode** (`Casual` vs `Hardcore` Friendly Fire ON), **Co-op Frontier**, and **Arena Mode**. Generate `3.0–24.0 km` sea theaters (`Regional 4 km` to `Massive 20 km`), harvest regenerating **Resource Shoals** alongside autonomous harvesters, capture & level specialized **Home, Defense, Trade, and Shipyard** ports (`Tier 1–3`, configurable `0–90%` tax split), reverse-engineer rival tech (`>= 25%` Combat Intel), upgrade Flagship `P`-Budget (`260 → 5,000 P`), commission Allied Escorts, persist full campaign runs via **Quick Autosave + 3 manual slots + JSON export/import**, and trigger the **Rival Grand Armada** endgame at `60%` Port Control.
- **Layered Air Defense, Standoff Pro-Nav Missiles & Active Countermeasures:** `360°` rotating turrets with exact quadratic ballistic intercept (`pdControl.ts`), **layered `canInterceptAir` roles** (Area SAMs `215–220 m`, DP light guns `25–76mm`, CIWS/Laser, while heavy `100mm+`/Railguns ignore airborne missiles and target only ships/surfaced torpedoes), non-clumping threat assignment that ignores reloading mounts, `260–420 m` standoff missiles with Proportional Navigation homing + VLS ripple stagger + `420 m` sensor range, submerged terminal-homing torpedoes (`30 m` surfacing latch), **`T`/`Shift+T` Target Lock**, **`F` Active Countermeasures** (per-threat auto-deploy chaff/acoustic decoys), **`X` Weapon/PD Range Rings**, and **CIC off-screen missile alerts**.
- **Headless Determinism:** Zero DOM/Pixi/React imports across `src/sim/`, `src/schemas/`, `src/data/`, and `src/mods/`, enforced via `npm run typecheck:sim`, `SeededPrng`, and Node Vitest.
- **Procedural Web Audio, Dynamic Environment, Tactical Overlay & Render Performance:** Zero-asset Web Audio engine (`src/audio/`) consuming `VisualEventRing` with camera-relative stereo panning, distance attenuation, CIC alert chirps, and 24-voice polyphony gating; smooth Campaign `Clear Day → Golden Dusk → Night Ops → Squall Storm` `simTimeS` cycle (`environment.ts`, `WeatherOverlay`); `5` curated **Arena Fleet Scenarios**; wider zoom (`MIN_PPM = 0.60`); `TacticalOverlayRenderer` range rings & off-screen threat chevrons; and batched projectile/trail/wake polylines, frustum `camBounds` culling, decoupled topology-hashed hull shadows, and throttled repair visual rebuilds (`-95.6%` peak combat passes in 6v6 missile storms).

## Quickstart
```bash
npm install
npm run dev          # Single-player Vite dev client
npm run dev:server   # Authoritative Co-op Realm dev server (default :8787)
npm run start:server # Production Co-op server serving ./dist + /ws
```

## Controls
| Input | Action |
| :--- | :--- |
| `W` / `S` or `↑` / `↓` | Throttle forward / reverse *(also pans camera in Drydock)* |
| `A` / `D` or `←` / `→` | Steer Port / Starboard (zero-speed pivot supported) *(also pans camera in Drydock)* |
| Mouse Move | Aim all turrets toward cursor (`Manual` pilot) |
| Edge of Screen (or `MMB Drag`) | Pan camera (switches to `Free` mode; pauses on HUD) |
| `LMB` / `1` | Fire Weapon Group `1` (Primary Batteries / Guns — supports chorded `LMB + RMB`) |
| `RMB` / `2` | Fire Weapon Group `2` (Secondary Ordnance / Missiles — supports chorded `LMB + RMB`) |
| `Space` / `3` | Fire Weapon Group `3` (Tertiary Ordnance / Torpedoes) |
| `R` | Fire All manual weapon groups (`1 + 2 + 3`) (`AUTO` fires PD & auto turrets automatically) |
| `F` | Deploy Active Countermeasures (Chaff/Flares & Acoustic Decoys) |
| `T` / `Shift+T` | Lock hovered enemy (or nearest within `420 m`) for homing ordnance / Clear lock |
| `X` | Toggle Weapon, SAM & PD Range Rings (`TacticalOverlayRenderer`) |
| `P` | *(Co-op)* Broadcast Context Tactical Ping at cursor/camera center |
| `Scroll Wheel` | Zoom viewport (`0.60 – 26 px/m`) |
| `C` | Toggle camera `Follow` / `Free` |
| `M` | *(Campaign / Co-op)* Toggle Zoomable Tactical World Chart + Fast-Transit / Squad Rally |
| `Escape` | Open/Close `System Settings` (auto-pauses mid-game), close open modal (`M` Chart / Saves / Mods), or exit Drydock |
| `~` | Toggle Developer Telemetry Console (Tick, Rapier Bodies/Colliders, CoM, Step `+1` SP, `F1` debug) |
| `Tab` | *(Fleet)* Switch Flagship command to nearest surviving Ally |
| `G` | Toggle flagship pilot (`Manual` / `AI`) |
| `B` | Open Ship Drydock / Launch updated Flagship |
| `K` | *(Drydock)* Toggle Weapon Group Binding Mode (click turret or press `1–4`; `Escape` exits) |
| `Tab` / `1–7` / `Q, E` | *(Drydock)* Switch category / Select block / Rotate `90°` (`[`/`]` step) |
| `M` / `F` / `V` / `G` | *(Drydock)* Toggle Mirror Symmetry / Auto-Fair Wedges / Vectors / Per-Block Grid Overlay |
| `Shift+Drag` / `Alt+Click` | *(Drydock)* Rectangle fill or erase / Eyedropper clone |
| `Ctrl+Drag` / `C, X, V` | *(Drydock)* Box select + Copy / Cut / Paste Stamp (`Z`/`Y` Undo/Redo) |
| `Alt + Left-Click` | *(Skirmish)* Instant debug break block (works while `PAUSED`) |
| `F1` | Toggle physics, `CoM`, thrust & AI debug overlay, combat meter grid, and live FPS/frame-ms readout *(defaults to `OFF`)* |

## Verification
```bash
npm run typecheck      # Full TypeScript check (tsc --noEmit)
npm run typecheck:sim  # Headless simulation purity check (src/sim, schemas, data, mods)
npm test               # Headless Vitest suite (environment: 'node')
npm run build          # Production Vite bundle
npm run balance        # 4-tier × 3-seed (36-duel) balance simulation matrix
```

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — Coordinate frame (`+X` East, `+Y` South, CW `+θ`), SI-scaled units `(m, t, s, rad)`, subsystem contracts, Co-op server/client replication, and milestone history.
- [STATUS.md](STATUS.md) — Active status, latest audit fixes, verified test/build metrics, and next tasks.
- [AGENTS.md](AGENTS.md) — Coding invariants and workflow conventions.
