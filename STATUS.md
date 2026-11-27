# Project Status
- **Current Milestone:** M0 / M1 / ...
- **Last Completed:** <1-line summary + date>
- **Verified Passing:** `typecheck`, `test` (N passing), `build`
- **Active Decisions / Notes:** <short bullets>
- **Next Recommended Tasks:**
  1. <concrete scoped task>
  2. <concrete scoped task>

# Project Status
- **Current Milestone:** M0 — Project Scaffold & Core Contracts
- **Last Completed:** Architecture and agent guidelines established
- **Verified Passing:** Pending initial scaffold
- **Active Decisions / Notes:**
  - Stack locked: TypeScript + Vite + Vitest + `@dimforge/rapier2d-compat` + PixiJS v8 + React/Tailwind + Zod.
  - Coordinate convention: SI units (m, t, s, rad), Y-down, 0 rad = East (`+X`).
- **Next Recommended Tasks:**
  1. Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, and directory tree.
  2. Implement Zod schemas (`block`, `blueprint`, `cvar`, `mod`) and `ModLoader` with sample `data/core/` JSON.
  3. Add initial Rapier2D + ModLoader Vitest smoke tests and verify `typecheck`, `test`, and `build`.
