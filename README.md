# Draftline

Modular 2D **"Naval *Reassembly*"** warship physics and fleet skirmish game built with TypeScript, Rapier2D (WASM), PixiJS v8, React 19, Tailwind CSS v4, Zod, and Vitest.

## Key Features
- **Compound Rigid-Body Physics (`src/sim/`):** Warships are assembled on a `2.0 m` orthogonal grid of squares and oriented wedges anchored at a `(0, 0)` Command Core, with live `CoM`/inertia recomputation and anisotropic hydrodynamic keel drag.
- **Fracture & Live Reconstruction:** Severed hull sections detach via BFS into drifting `DebrisChunk` bodies while surviving hulls regrow missing blocks outward (deferring cells blocked by rocks, walls, or ships).
- **Interactive Naval Drydock (`B`):** *Reassembly*-inspired blueprint editor with live Port/Starboard symmetry (`M`), Smart Wedge Auto-Fairing (`F`), live BFS structural integrity + `CoM`/`CoT`/top-speed telemetry (`V`), `Ctrl+Z/Y` undo/redo, `Shift+Drag` box fill, `Ctrl+Drag` + `C/X/V` stamps, `localStorage` Hangar, JSON import/export, and 1-click Arena hot-swap & self-duel spawning.
- **Turrets, Swept Projectiles & 4-State Fleet AI:** `360°` rotating turrets, swept Rapier raycast projectiles with HE splash craters, bounded `360 m × 260 m` Skirmish Arena walls, and zero-allocation `Approach` / `Orbit` / `Kite` / `Regroup` fleet AI.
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
| Hold `Left-Click` or `Space` | Fire ready turrets |
| `Right-Drag` / `Middle-Drag` | Pan camera (switches to `Free` mode) |
| `Scroll Wheel` | Zoom viewport (`px/m`) |
| `C` | Toggle camera `Follow` / `Free` |
| `G` | Toggle flagship pilot (`Manual` / `AI`) |
| `B` | Open Ship Drydock / Launch updated Flagship |
| `1–6` / `Q, E` | *(Drydock)* Select block / Rotate `90°` CCW or CW |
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
