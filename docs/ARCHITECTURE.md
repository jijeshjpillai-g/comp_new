# Architecture
- `server/engine.js` pure logic (matrix, row maths, checks, allocation, equity). `server/service.js` access control + workflow + analytics, memoised per `store.version()`. `server/index.js` HTTP routes, body cap (256 KB → 413), rate limit (429). `server/store.js` JSON persistence. `server/fusion.js` mock/live adapter.
- Cycle states: draft → planning → calibration → approval → finalized → published (one step forward/back; going back clears sign-offs, optional `reopen:'all'`).
- Governance: approverError() enforces SoD; BOARD persona approves the root node; `requiredSignoffs` distinct sign-offs.
- Currency: `e.fx` = local units per 1 base unit, stamped from `cycle.fx`; all roll-ups use `salB()` / `costBase`.
- Auth: demo `X-User`. For production set `AUTH_MODE=oidc` and implement token verification in `authUser()` (Oracle IAM/IDCS), mapping `sub` → employee id.
- Fusion: changes typed ASSIGNMENT → SALARY → LUMP_SUM. Live REST handles SALARY; ASSIGNMENT and LUMP_SUM are marked `SKIPPED_USE_HDL` and must be loaded via HDL.
