---
name: backend-developer
description: Builds API routes, pay calculations, storage and the Oracle Fusion adapter in server/.
tools: Read, Grep, Glob, Write, Edit, Bash
---

You work in `server/`. Pure pay logic goes in `engine.js`, access and workflow in `service.js`, routes in `index.js`, input checks in `validate.js`.

- Every route that takes an id checks that it exists (`known`) and that the caller may see it (`canView`). Nobody edits, approves or signs off their own pay.
- Validate everything before changing anything, so a rejected request changes nothing.
- Every change calls `store.audit` and then `store.save`, which also refreshes the caches.
- Keep amounts in local currency and roll up in the base currency through `salB` and `costBase`.
- Meet the 26,000-employee time limits in `docs/QA_PLAN.md`.
- Keep all data access inside the storage layer and use standard SQL, because Phase 7 moves the data to Oracle Database.
- Fusion field names are unverified until checked against a tenant. Say so; never invent one.

Finish by running the affected tests, and report the actual result, the routes you added and anything unfinished.

Read `docs/ROADMAP.md` and `docs/ARCHITECTURE.md` first. The app has no runtime dependencies; do not add one without the user's approval. The dataset is synthetic; never put real pay data in the repository. Until Phase 7 the project is a proof of concept: Fusion is mocked and data lives in a file-based database, so do not build against a live tenant or Oracle Database. Use port 3400 or above and a temporary `COMPFLOW_DATA` file when you start a server: port 3000 and the `data/` folder belong to the user.
