# Draftline (`v0.1.0` — Visual Overhaul Phases 1–7)

Modular 2D **"Naval *Reassembly*"** warship physics, shipbuilding, and campaign fleet skirmish game built with TypeScript, Rapier2D (WASM), PixiJS v8, React 19, Tailwind CSS v4, Zod, and Vitest.

> **Current Status:** **Systems MVP (`v0.1.0`) Complete & Hardened** — **Post-MVP Visual Overhaul (Phases 1–7) Complete** (Audio SFX & Weather deferred next).

## Key Features
- **Compound Rigid-Body Physics (`src/sim/`):** Warships are assembled on a `2.0 m` orthogonal grid of squares and oriented wedges anchored at a `(0, 0)` faction `*:command` core, with instant `CoM`/inertia recomputation, anisotropic hydrodynamic keel drag, hydrofoil/trimaran drag modifiers, and ERA splash resistance.
- **Fracture & Live Reconstruction:** Severed hull sections detach via single-root BFS into destructible, sub-fracturable `DebrisChunk` bodies while surviving hulls regrow missing blocks outward (deferring occupied cells and scaling with repair-bay bonuses).
- **Three Asymmetric Factions & External Mod Pack Loader (`M4d` + `M4e`):**
  - **TF-1 NATO — Atlantic Alliance** (`25` playable blocks + core, `9` blueprints): Precision 57/76mm bursts, 127/155mm artillery, piercing 32MJ railguns, Phalanx CIWS, SeaRAM SAMs, Mk 41 Harpoon/ESSM/Tomahawk VLS, Mk 32 torpedoes, and Aegis Repair Bays.
  - **RF-2 NORTHERN — Northern Red Fleet** (`24` playable blocks + core, `7` blueprints): Heavy Kontakt-5 ERA armor belts, twin 130/180mm siege turrets, RBU-6000 ripple mortars, Kinzhal SAMs, 533mm torpedoes, and supersonic Granit/Oniks salvos.
  - **PF-3 PACIFIC — Pacific Combine** (`24` playable blocks + core, `7` blueprints): Low-drag wave-piercer trimarans, 3-round burst stealth guns, layered Type 1130 + HQ-10 + LW-30 PD wall, YJ-83 racks, Yu-8 torpedoes, and YJ-18/YJ-21 hypersonic UVLS.
  - **Drop-In JSON Mod Packs (`src/mods/`):** Zod-validated `ModPackSchema` (`manifestVersion: 1`) supporting default-free partial block overrides, custom blocks, blueprints, and drop-in playable factions via the in-game **Mod Manager** (ships with toggleable/exportable **`NL-4 NORDIC`** 14-block, 4-ship example 4th-faction mod pack).
- **Interactive Naval Drydock (`B`):** *Reassembly*-inspired category-tabbed editor (`Tab` categories, `1–7` blocks, `Q/E` rotate, `K` weapon group binding) rendering live WYSIWYG merged-hull faction art & silhouette shadows over blueprint drafting paper with a toggleable per-block grid overlay (`G`), live Port/Starboard symmetry (`M`), Smart Wedge Auto-Fairing (`F`), live Block Spec Inspector, `CoM`/`CoT`/top-speed/BFS diagnostics (`V`), atomic `Ctrl+Z/Y` undo/redo, `Shift+Drag` box fill/erase, `Ctrl+Drag` + `C/X/V` stamps, faction switching, `localStorage` Hangar, JSON import/export, and 1-click Arena hot-swap & self-duel spawning.
- **Procedural Campaign, Living Ports, Save/Load & Grand Armada Finale (`M4b–M4e`):** Switch cleanly between **Campaign Mode** (`Casual` vs `Hardcore` Friendly Fire ON) and **Arena Mode**. Generate `3.0–24.0 km` sea theaters (`Regional 4 km` to `Massive 20 km`), harvest regenerating **Resource Shoals** alongside autonomous harvesters, capture & level specialized **Home, Defense, Trade, and Shipyard** ports (`Tier 1–3`, configurable `0–90%` tax split), reverse-engineer rival tech (`>= 25%` Combat Intel), upgrade Flagship `P`-Budget (`260 → 5,000 P`), commission Allied Escorts, persist full campaign runs via **Quick Autosave + 3 manual slots + JSON export/import** (with mod-dependency validation), and trigger the **Rival Grand Armada** endgame at `60%` Port Control.
- **3-Layer Campaign AI & Ordnance Interception Matrix:** `360°` rotating turrets with per-weapon ballistic lead, Hardcore reaction-lagged friendly-fire gating (`0.34 s / 0.20 s`), island-overflying missiles, submerged terminal-homing torpedoes (`30 m` surfacing latch), universal gun/SAM point-defense, `brawler / skirmisher / sniper / escort` tactical doctrines, 3-ray archipelago steering, torpedo evasion, and flagship-led Counter-Attack Task Forces.
- **Headless Determinism:** Zero DOM/Pixi/React imports across `src/sim/`, `src/schemas/`, `src/data/`, and `src/mods/`, using `SeededPrng` and verified in Node Vitest.
- **Visual Overhaul Phases 1–7 (GLSL Ocean, Wakes, Combat VFX, Damage/Sinking Juice, Drydock WYSIWYG, Naval CIC HUD/UI, Merged Warships, Islands & Ports):** Forced-WebGL PixiJS v8 rendering via `SceneRenderer` featuring a custom GLSL ocean shader (`WaterMesh` with zoom-adaptive waves, specular glint, shallow coastal bathymetry & surf foam, and calm harbor basins), persistent ±19.5° Kelvin V-wake foam arms and stern wash (`WakeRenderer`), single-atlas `ParticleContainer` combat VFX (`FxSystem` driven by `VisualEventRing`: muzzle flashes & gun smoke, VLS backblast, surface-specific hull/water/rock hits, intercept bursts, HE fireballs/shockwaves, burning damage smoke/fire plumes via `DamageEmitter`, block shards, and sinking bubble fields), wind-drifted missile smoke ribbons & torpedo bubble trails (`TrailRenderer`), fading 30s surface oil slicks (`OilSlickRenderer`), charred hull scorch blobs + shared-silhouette hit flashes + burst turret recoil (`ShipRenderer`), velocity-interpolated darkening sinking debris (`DebrisRenderer`), `CameraTrauma` shake & zoom punch (`Reduce Motion`-aware, water-synced), WYSIWYG Drydock merged hulls on blueprint drafting paper with a toggleable block-grid overlay (`EditorRenderer`), continuous exposed-edge merged ship hulls with faction camo/`edgeStyle` (`FactionVisualTheme`), outer team IFF rims + bow chevrons, silhouette-only ship & terrain drop shadows (`BlurFilter`), deterministic multi-band organic islands, concrete caisson Arena seawalls, cached role-specific ports, persisted Main Menu graphics settings (`Low`/`Medium`/`High` quality, `Reduce Motion`, `Colorblind Teams`), and a cohesive **Naval CIC UI** built with self-hosted `Rajdhani` + `JetBrains Mono`, Tailwind v4 `@theme` tokens, corner-bracketed `CicPanel`s, chamfered `CicButton`s, hull/weapon readiness `CicMeter`s, and CIC radar-scope Tactical Charts.

## Quickstart
```bash
npm install
npm run dev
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
| `Scroll Wheel` | Zoom viewport (`px/m`) |
| `C` | Toggle camera `Follow` / `Free` |
| `M` | *(Campaign)* Toggle Zoomable Tactical World Chart + Fast-Transit (locks combat hotkeys while open) |
| `Escape` | Close open modal (`M` World Chart / Saves / Mod Manager), exit Drydock `Bind (K)` mode, or cancel Drydock |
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
npm run typecheck   # TypeScript type checking (tsc --noEmit)
npm test            # Headless Vitest suite (environment: 'node')
npm run build       # Production Vite bundle
```

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — Coordinate frame (`+X` East, `+Y` South, CW `+θ`), SI-scaled units `(m, t, s, rad)`, subsystem contracts, and Post-MVP roadmap.
- [STATUS.md](STATUS.md) — Current milestone (`v0.1.0` + Visual Overhaul Phases 1–7), verified test/build status, and next tasks.
- [AGENTS.md](AGENTS.md) — Coding invariants and workflow conventions.
