# Project Status
- **Version / Milestone:** `v0.1.0 + Visual Overhaul Phases 1–6 Complete`
- **Last Completed:** Completed **Phase 6 (Drydock WYSIWYG)** of the Post-MVP Visual Overhaul:
  - **Blueprint Drafting Paper & Pure Hull Adapter (`src/render/drydockBackdrop.ts`, `src/sim/blueprintEditor.ts`):** Created `drawDrydockBackdrop` (deep blueprint paper `#071829`/`#091e33`, highlighted `gy = 0` keel band, 1-cell/5-cell cyan drafting grid, double border ticks, and `+X` Bow indicator) and `buildBlueprintHullSlots` (`BlueprintBlock -> HullSlotInput` + core arsenal faction lookup); added `showBlocksGrid` and `toggleBlocksGrid()` (bumping `revision` without dirtying `draftRevision`).
  - **WYSIWYG Merged Hull Drydock Rendering (`src/render/editorRenderer.ts`, `src/appSession.ts`):** Upgraded `EditorRenderer` to draw live faction-themed `hullArt` (`buildHullContext` + shared `buildHullShadowContext` silhouette drop shadow, turret barrels, and weapon group badges) with optional per-cell overlays when `showBlocksGrid` is toggled ON, preserving `CoM`/`CoT`/range vectors, symmetry laser, BFS alerts, and dual ghosts cleanly above the hull and syncing `colorblindTeams`.
  - **`G` Hotkey & Toolbar Toggle (`src/input/editorController.ts`, `src/ui/DrydockPanel.tsx`):** Bound `KeyG` and added the `Blocks (G): ON/OFF` footer toggle and keybind hint cleanly within the `1280×720` layout.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `29/29` files, `109/109` tests passing in `3.94 s`, including new `tests/render/drydockAdapter.test.ts`)
  - `npm run build` (`vite build` clean in `323 ms`, `977` modules transformed)
  - Code modularity (`<= 300` lines max across all `src/` files) & headless purity check (clean)
  - Live browser verification (`1280×720` viewport, `0` console/page errors): verified `Kirov Battlecruiser (86/86)` in Drydock with WYSIWYG merged hull art (`Blocks (G): OFF`), toggled `G` (`Blocks (G): ON`) revealing color-coded per-cell outlines cleanly above the merged hull without UI overflow/clipping, and verified `Resume (Esc)` returns cleanly to live Arena combat (`RUNNING`, ocean/wakes/tracers).
- **Active Decisions / Notes:**
  - **Systems MVP Locked (`v0.1.0`):** Compound rigid-body ship physics, BFS fracture/regrowth, 3 asymmetric factions + `NL-4 NORDIC` mod pack, Drydock, `3.0–24.0 km` Campaign, save/load, and Grand Armada finale remain intact.
  - **Visual Overhaul Progress:** Phases 1–6 complete; moving to final Phase 7 (Naval CIC HUD & UI restyle + self-hosted fonts).
- **Next Recommended Tasks:**
  1. **Post-MVP Visual Overhaul — Phase 7:** Install `@fontsource/rajdhani` and `@fontsource-variable/jetbrains-mono`, define CIC tokens in `src/styles.css`, add `src/ui/theme/` primitives (`CicPanel`, `CicButton`, `CicBadge`, `CicMeter`), and restyle `Hud`, `MainMenu`, `CampaignSetupScreen`, Drydock panels, `chartDraw`, and modals with `1280×720` overflow checks.
