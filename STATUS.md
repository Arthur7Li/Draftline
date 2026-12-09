# Project Status
- **Version / Milestone:** `v0.1.0 + Co-op Phase 1 (Schemas, Wire Protocol & CF-0 Coalition Starter Pack)`
- **Last Completed:** Completed **Co-op Phase 1 (Schemas, Wire Protocol & `CF-0 Coalition` Starter Pack)** on the `coop` branch while preserving Singleplayer (`Campaign` & `Arena`) untouched:
  - **Extended Core Schemas (`src/schemas/campaign.ts`, `src/schemas/faction.ts`):** Added `'coop'` to `GameModeSchema` and `coopOnly: boolean` (default `false`) to `FactionMetaSchema`.
  - **Co-op Domain, Save & Netcode Protocol Schemas (`src/schemas/coop.ts`, `src/schemas/coopNet.ts`):** Added Zod schemas for `CoopPlayerIdentity`, `SQUADRON_COLORS`, `CoopTacticalPing`, `CoopRepairAuraLink`, `CoopPlayerPublicView`, `CoopRealmSaveSchema` (`v1`), `CoopCommandSchema`, `CoopClientMsgSchema`, and `CoopServerMsgSchema` (including compact `hullRevision`-gated `NetShipSnapshotSchema` and `NetChunkPayloadSchema`).
  - **`CF-0 Coalition` Starter Faction (`src/data/factions/coalition.ts`, `coalitionBlueprints.ts`, `coalitionPack.ts`, `index.ts`, `src/data/blocks.ts`, `src/data/blueprints.ts`):** Added the Co-op-only `coalition` starter faction (`11` playable blocks + `coalition:command`, including `coalition:repair_bay`, `coalition:pioneer_cutter`, `coalition:fleet_tender`, and `coalition:salvage_tender`), kept `FACTION_METAS` / `FACTION_PACKS` / `getAvailableFactions()` strictly unchanged for Singleplayer, and exposed `getCoopArsenalFactions()` & `getCoopRivalFactions()` surviving runtime mod reloads.
- **Verified Passing:**
  - `npm run typecheck` (`0` errors)
  - `npm test` (`vitest run`: `34/34` files, `121/121` tests passing, adding `tests/schemas/coopSchemas.test.ts`)
  - `npm run build` (`vite build` clean, `0` errors)
  - Code modularity (`<= 300` lines max across all created/modified `src/` files) & headless purity (`0` browser/Pixi/React imports in `src/schemas/` and `src/data/`)
- **Active Decisions / Notes:**
  - **Co-op Phase 1 Complete; Phases 2–5 pending.**
- **Next Recommended Tasks:**
  1. **Co-op Phase 2 (Infinite `2×2 km` Voronoi Ocean & Chunk Streamer):** Add `ArenaTerrain.removeObstacle`, `src/sim/coopWorldGen.ts`, and `src/sim/coopChunks.ts`.
