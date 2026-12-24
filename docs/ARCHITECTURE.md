# Architecture
- `server/engine.js` pure logic (matrix, row maths, checks, allocation, equity). `server/service.js` access control + workflow + analytics, memoised per `store.version()`. `server/index.js` HTTP routes, body cap (256 KB → 413), rate limit (429). `server/store.js` JSON persistence. `server/fusion.js` mock/live adapter.
- Cycle states: draft → planning → calibration → approval → finalized → published (one step forward/back; going back clears sign-offs, optional `reopen:'all'`).
- Governance: approverError() enforces SoD; BOARD persona approves the root node; `requiredSignoffs` distinct sign-offs.
- Currency: `e.fx` = local units per 1 base unit, stamped from `cycle.fx`; all roll-ups use `salB()` / `costBase`.
- Auth: demo `X-User`. For production set `AUTH_MODE=oidc` and implement token verification in `authUser()` (Oracle IAM/IDCS), mapping `sub` → employee id.
- Fusion: changes typed ASSIGNMENT → SALARY → LUMP_SUM. Live REST handles SALARY; ASSIGNMENT and LUMP_SUM are marked `SKIPPED_USE_HDL` and must be loaded via HDL.

## GCC retail model (26k)
- `server/seed.js`: deterministic synthetic generator – exact headcount, strictly increasing grades up the tree, countries/currencies, allowances, nationality flags, Arabic names for nationals. Grades 1–9 = sales associate … store manager (5), area (6), regional (7), division head/country MD (8), Group CEO (9).
- Persistence is debounced (`store.save()` bumps a version immediately; disk write ≤ 1 s later and on SIGTERM/exit). The org tree is cached per employee array; calculation caches per store version.
- Security posture: identity from `X-User` header only, org-boundary checks on every id-taking route (`known()` + `canView`), SoD on edit/approve/sign-off, CSP and related headers, per-identity and per-address rate limits, 256 KB body cap.
- Fusion: `SalaryComponent.dat` (BASIC/HOUSING/TRANSPORT) emitted with `MultipleComponents=Y` unless `FUSION_SALARY_COMPONENTS=N`; HDL can be filtered by legislation (`?legislation=KW`). All unverified against a tenant.
