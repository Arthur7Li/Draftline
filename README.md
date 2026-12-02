# Draftline

Modular 2D **"Naval *Reassembly*"** warship physics and fleet skirmish game built with TypeScript, Rapier2D (WASM), PixiJS v8, React 19, Tailwind CSS v4, Zod, and Vitest.

## Key Features
- **Compound Rigid-Body Physics (`src/sim/`):** Warships are assembled on a `2.0 m` orthogonal grid of squares and oriented wedges anchored at a `(0, 0)` Command Core, with live `CoM`/inertia recomputation and anisotropic hydrodynamic keel drag.
- **Fracture & Live Reconstruction:** Severed hull sections detach via BFS into drifting `DebrisChunk` bodies while surviving hulls regrow missing blocks outward (deferring cells blocked by rocks, walls, or ships).
- **Interactive Naval Drydock (`B`):** *Reassembly*-inspired category-tabbed editor (`Tab` categories, `1–7` blocks, `Q/E` rotate) with live Port/Starboard symmetry (`M`), Smart Wedge Auto-Fairing (`F`), live Block Spec Inspector, `CoM`/`CoT`/top-speed/BFS diagnostics (`V`), `Ctrl+Z/Y` undo/redo, `Shift+Drag` box fill, `Ctrl+Drag` + `C/X/V` stamps, `localStorage` Hangar, JSON import/export, and 1-click Arena hot-swap & self-duel spawning.
- **3-Faction Modern Naval Architecture (`M4a.5`):** Expanded **Faction 1 (Western / NATO)** arsenal (`17` playable blocks + `Aegis CIC Core` including Phalanx CIWS, 32MJ Railgun, `360°` homing Harpoon VLS, Mk 32 Torpedoes, LM2500 turbines, Azimuth bow thrusters, and composite stealth hulls) alongside showcase NATO warships (*Visby*, *Zumwalt*, *Aegis DDG-1*), with drop-in registry support for Faction 2 (Soviet/Russian) and Faction 3 (East Asia) in Campaign Mode (`M4c+`).
- **Massive Continuous Worldgen, Specialized Ports & Living Economy (`M4b + M4c`):** Switch cleanly between **Campaign Mode** and **Arena Mode**. Generate `3.0–24.0 km` sea theaters (`Regional 4 km`, `Theater 8 km`, `Oceanic 14 km`, `Massive 20 km` presets + continuous sliders), harvest regenerating **Resource Shoals** alongside autonomous Trade Harvesters (`nato:salvage_tender`), capture specialized **Home, Defense (armed sentry turrets + CIWS), Trade (convoys + `0–90%` tax split into **Port Leveling Tier 1–3**), and Shipyard (autonomous fleet construction)** ports, unlock blocks via R&D or **Combat Reverse-Engineering**, upgrade **Flagship `P`-Budget (`260 → 5,000 P`)**, commission **Allied Escorts**, and manage upgrade priority & **Allied Fast-Transit** from the zoomable **`M` World Chart**.
- **3-Layer Campaign AI & Per-Weapon Fire Control (`M3–M4c Part 3`):** `360°` rotating turrets with per-weapon ballistic lead, Hardcore reaction-lagged friendly-fire gating (`0.34 s / 0.20 s`), swept Rapier raycast projectiles with HE splash craters, `brawler / skirmisher / sniper / escort` tactical doctrines, 3-ray archipelago steering, torpedo evasion, friendly-port retreat, and strategic theater alert scrambles.
- **Headless Determinism:** `src/sim/` has zero DOM/Pixi/React imports and uses a seeded PRNG (`SeededPrng`), enforced by running Vitest in `environment: 'node'`.

## Quickstart
```bash
npm install
npm run dev
```

## Controls
| Input | Action |
| :--- | :--- |
| `W` / `S` or `↑` / `↓` | Throttle forward / reverse |
| `A` / `D` or `←` / `→` | Steer Port / Starboard (zero-speed pivot supported) |
| Mouse Move | Aim all turrets toward cursor (`Manual` pilot) |
| Edge of Screen (or `MMB Drag`) | Pan camera (switches to `Free` mode; pauses on HUD) |
| `LMB` / `1` | Fire Weapon Group `1` (Primary Batteries / Guns) |
| `RMB` / `2` | Fire Weapon Group `2` (Secondary Ordnance / Missiles) |
| `Space` / `3` | Fire Weapon Group `3` (Tertiary Ordnance / Torpedoes) |
| `R` | Fire All manual weapon groups (`1 + 2 + 3`) (`AUTO` fires PD & auto turrets automatically) |
| `Scroll Wheel` | Zoom viewport (`px/m`) |
| `C` | Toggle camera `Follow` / `Free` |
| `M` | *(Campaign)* Toggle Zoomable Tactical World Chart + Fast-Transit |
| `Tab` | *(Fleet)* Switch Flagship command to nearest surviving Ally |
| `G` | Toggle flagship pilot (`Manual` / `AI`) |
| `B` | Open Ship Drydock / Launch updated Flagship |
| `K` | *(Drydock)* Toggle Weapon Group Binding Mode (click turret or press `1–4`) |
| `Tab` / `1–7` / `Q, E` | *(Drydock)* Switch category / Select block / Rotate `90°` (`[`/`]` step) |
| `M` / `F` / `V` | *(Drydock)* Toggle Mirror Symmetry / Auto-Fair Wedges / Vectors |
| `Shift+Drag` / `Alt+Click` | *(Drydock)* Rectangle fill or erase / Eyedropper clone |
| `Ctrl+Drag` / `C, X, V` | *(Drydock)* Box select + Copy / Cut / Paste Stamp (`Z`/`Y` Undo/Redo) |
| `Alt + Left-Click` | *(Skirmish)* Instant debug break block (works while `PAUSED`) |
| `F1` | Toggle physics, `CoM`, thrust & AI debug overlay |

## Verification
```bash
npm run typecheck   # TypeScript type checking (tsc --noEmit)
npm test            # Headless Vitest suite (environment: 'node')
npm run build       # Production Vite bundle
```

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — Coordinate frame (`+X` East, `+Y` South, CW `+θ`), SI-scaled units `(m, t, s, rad)`, subsystem contracts, and M4+ roadmap.
- [STATUS.md](STATUS.md) — Active milestone progress and recent verification notes.
- [AGENTS.md](AGENTS.md) — Coding invariants and workflow conventions.
