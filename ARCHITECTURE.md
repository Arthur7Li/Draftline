# Architecture Specification

## 1. Core Stack
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Build & Dev:** Vite (fast HMR in browser, runs cleanly on macOS).
- **Physics:** `@dimforge/rapier2d-compat` (Rust WASM compiled with bundled compat loader so `RAPIER.init()` works identically in Vite browser builds and Node/Vitest headless tests without custom bundler plugins).
- **Rendering:** PixiJS v8 (WebGL2 procedural vector graphics, instanced geometry, custom GLSL shaders for bathymetry and wakes).
- **UI Overlays:** React + Tailwind CSS (HUD, Ship Blueprint Editor, Port Trade UI, CVar Debug Panel).
- **Schemas & Validation:** Zod (single source of truth for runtime mod validation and static TypeScript types).
- **Testing:** Vitest (headless simulation, physics, fracture, combat, and mod-loader tests).

---

## 2. World Coordinate System & Units
Every module inside `src/sim/` MUST use strict SI units. Pixel conversion happens exclusively in `src/render/`.

- **Distance:** Meters (`m`).
- **Ship Grid:** `1 grid cell = 4.0 m × 4.0 m`.
- **Mass:** Metric tons (`t`, i.e., `1,000 kg`) to keep warship physics numbers numerically stable in Rapier2D.
- **Time:** Seconds (`s`). Fixed simulation step `FIXED_DT = 1 / 60`.
- **Coordinate Frame (Y-Down, matches PixiJS natively to avoid Y-flip bugs):**
  - `+X` = East (Right)
  - `+Y` = South (Down)
  - `0 rad` = Facing East (`+X`)
  - Positive rotation = Clockwise (`+θ` turns from `+X` toward `+Y`)
  - Ship local forward axis = `+X` (Bow points toward `+X`, Stern toward `-X`).

---

## 3. Dependency Graph & Hard Boundaries

```text
data/ (JSON) ──▶ src/schemas/ (Zod) ──▶ src/mods/ (Registry)
                                               │
                                               ▼
                                        src/sim/ (Headless)
                                          │            │
                               (SimSnapshot)      (Commands)
                                          ▼            │
                       src/render/ (PixiJS) ◀── src/ui/ (React)