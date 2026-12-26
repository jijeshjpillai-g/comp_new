# Architecture
- `server/engine.js` pure logic (matrix, row maths, checks, allocation, equity). `server/service.js` access control + workflow + analytics, memoised per `store.version()`. `server/index.js` HTTP routes, body cap (256 KB → 413), rate limit (429). `server/store.js` state in memory, saved as one transaction per request. `server/db.js` the only file with SQL; `server/migrations/` numbered schema changes. `server/fusion.js` mock/live adapter, `server/fusion-map.js` every Fusion field name, `server/fusion-mock.js` the stand-in.
- Cycle states: draft → planning → calibration → approval → finalized → published (one step forward/back; going back clears sign-offs, optional `reopen:'all'`).
- Governance: approverError() enforces SoD; BOARD persona approves the root node; `requiredSignoffs` distinct sign-offs.
- Currency: `e.fx` = local units per 1 base unit, stamped from `cycle.fx`; all roll-ups use `salB()` / `costBase`.
- Auth: demo `X-User`. For production set `AUTH_MODE=oidc` and implement token verification in `authUser()` (Oracle IAM/IDCS), mapping `sub` → employee id.
- Storage: each non-GET request runs inside `store.tx()`; if anything fails, memory goes back to what is on disk. Change pay entries only through `store.putInput()`, or they are not saved. The audit log refuses updates and deletes (a database trigger, so it stops mistakes in the app, not someone with full access to the file).
- Two people at once: an edit carries `was`, the value the person saw. If it has changed since, the server answers 409 and keeps the other person's value. Without `was`, the last write wins.
- Schema changes: add `server/migrations/NNN-name.sql`; never edit one that has been released. For Oracle Database, rewrite `openDb()` and check the migrations; `002` is SQLite only.
- Fusion load: each line is saved as `sending` before it goes out, then `accepted`, `rejected` or `waiting`. A line left at `sending` had no answer, so the adapter looks it up in Fusion before sending it again. The cycle becomes `published` only when nothing is rejected or waiting. Once a line is accepted, settings and cycle state are locked.
- Fusion: changes typed ASSIGNMENT → SALARY → LUMP_SUM. Live REST handles SALARY; ASSIGNMENT and LUMP_SUM are marked `SKIPPED_USE_HDL` and must be loaded via HDL.

## GCC retail model (26k)
- `server/seed.js`: deterministic synthetic generator – exact headcount, strictly increasing grades up the tree, countries/currencies, allowances, nationality flags, Arabic names for nationals. Grades 1–9 = sales associate … store manager (5), area (6), regional (7), division head/country MD (8), Group CEO (9).
- `store.save()` bumps a version that calculation caches key off. The org tree is cached per employee array; calculation caches per store version.
- Security posture: identity from `X-User` header only, org-boundary checks on every id-taking route (`known()` + `canView`), SoD on edit/approve/sign-off, CSP and related headers, per-identity and per-address rate limits, 256 KB body cap.
- Fusion: `SalaryComponent.dat` (BASIC/HOUSING/TRANSPORT) emitted with `MultipleComponents=Y` unless `FUSION_SALARY_COMPONENTS=N`; HDL can be filtered by legislation (`?legislation=KW`). All unverified against a tenant.
