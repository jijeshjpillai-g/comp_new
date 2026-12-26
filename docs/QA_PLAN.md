# CompFlow QA Plan – skills-focused (26,000-employee GCC retail group)

Status: written **before** the QA run. Results are recorded in `docs/QA_REPORT.md`.

## 1. System under test
CompFlow, a compensation-planning bolt-on for Oracle Fusion HCM, loaded with a **synthetic** 26,000-employee workforce modelled on the *public* shape of a multi-brand GCC retail group (it is not real Landmark Group data):

| Dimension | Model |
|---|---|
| Hierarchy (UAE) | Group CEO → division heads per brand (Max, Splash, Lifestyle, Babyshop, Home Centre, Shoemart, Emax, Hospitality & Leisure, Styli/E-commerce) → regional → area → store managers → store staff; plus group functions (Finance, People, Technology, Marketing, Legal, Supply Chain) |
| Hierarchy (other GCC) | Group CEO → Country MD (KSA, Qatar, Kuwait, Bahrain, Oman) → regional → area → store managers → multi-brand store staff |
| Currencies | AED base; local AED, SAR, QAR, KWD, BHD, OMR (3-decimal currencies included) |
| Pay structure | Basic + housing + transport. Merit/promotion applies to **basic**; allowances fixed or linked (cycle setting) |
| Nationalisation | National vs expat flag, per-country targets (Emiratisation / Saudisation etc.), reporting on share and increase gap |
| UI | English LTR and Arabic RTL |
| Integration | Fusion HDL (Assignment, Salary, SalaryComponent, ElementEntry) and REST; mock mode only – **never run against a real tenant** |

## 2. Skills the QA team needs (and where each is exercised)

| # | Skill | Why it matters for this system | Depth | Suite / tool in repo |
|---|---|---|---|---|
| 1 | **Compensation domain** (merit matrix, compa-ratio, range penetration, promotions, lump sums, calibration) | Oracle of correctness: can you tell if a 4.5 % raise for a rating-4 at compa 0.93 is right? | Expert | `test/engine.test.js`, worksheet checks |
| 2 | **GCC HR/payroll context** (basic vs allowances, gratuity, WPS, nationalisation quotas, Saudisation/Emiratisation, pegged FX, 3-decimal currencies) | Wrong rounding or a mis-scoped allowance is a payroll defect in the field | Strong | seed model, FX/rounding tests, nationalisation tests |
| 3 | **Organisational hierarchy & workflow testing** (bottom-up approval, SoD, calibration reopen, cycle state machine) | 5–6 management layers and ~2,000 managers | Strong | `test/e2e.test.js`, `test/regression.test.js` |
| 4 | **Financial reconciliation** (budget cascade ties out, base-currency roll-ups, no money created or lost) | Pool must equal the sum of allocations; FX must round-trip | Strong | allocation/FX invariant tests |
| 5 | **API & functional automation** (Node `node:test`, HTTP black-box) | Fast regression of every rule | Strong | `npm test` |
| 6 | **Performance & scalability** (latency percentiles, memory, payload and persistence size at 26k) | Dashboard, tree and approvals over ~26k rows | Strong | `npm run bench`, `test/perf.test.js` |
| 7 | **Security testing** (authN/Z matrix, SoD, IDOR, injection, XSS, path traversal, prototype pollution, rate limiting, DoS limits, headers, CSRF) | Pay data is highly sensitive | Strong | `test/security.test.js` |
| 8 | **Accessibility** (WCAG 2.1 A/AA, keyboard, screen-reader semantics; Arabic) | Compliance and usability | Working + manual SR | axe-core in `npm run qa` (manual SR **not** covered) |
| 9 | **Localisation / RTL** (Arabic strings, mirrored layout, mixed-direction numbers/names, Latin digits) | Arabic-first managers | Working (Arabic reading) | RTL pass in `npm run qa` |
| 10 | **Browser/mobile UI automation** (Playwright) | Responsive store-manager use | Working | `npm run qa` |
| 11 | **Oracle Fusion HCM integration** (HDL syntax, REST resources, legislation-specific salary bases, effective-dated changes, error handling) | Wrong HDL silently corrupts salary history | Expert | HDL structure tests; **unverified against a real tenant** |
| 12 | **Data & test-data engineering** (deterministic seed, exact headcount, distribution realism) | Reproducible, representative 26k dataset | Strong | `server/seed.js`, headcount invariants |
| 13 | **Resilience / state** (persistence, restart, concurrent edits, large JSON) | Single JSON store at scale | Working | persistence/restart tests |
| 14 | **Exploratory testing & risk analysis** | Finds what scripted tests miss | Strong | session notes in the report |

Roles: a *compensation SME* (skills 1–2, 11), a *QA automation engineer* (3–6, 10, 12–13), a *security tester* (7), an *accessibility/localisation specialist* (8–9). One person can cover several; skills 1, 2 and 11 are the hardest to cover without domain expertise.

## 3. Scope and test types
- **Functional**: cycle state machine, budget cascade, worksheet rules, approvals, sign-offs, calibration edits, Fusion export.
- **Domain invariants** (property-style): headcount equals 26,000 exactly; every employee has a valid manager chain to the CEO; pool = Σ allocations; Σ child budgets ≤ parent; base-currency cost never uses the wrong FX; basic-only merit never changes allowances unless linked; nobody edits or approves their own pay.
- **Performance at 26k**: cold/warm latency for dashboard, tree, worksheet, budget, progress, exceptions, HDL; persistence size; memory.
- **Security**: see skill 7.
- **UI / accessibility / localisation**: every persona × route in English and Arabic, desktop and 390 px mobile.
- **Out of scope**: real Fusion tenant, SSO/OIDC verifier (fails closed), manual screen-reader testing, multi-process deployment, load from many concurrent users.

## 4. Entry and exit criteria
- Entry: build starts, `npm install` done, port 3000+ range free.
- Exit: all suites green; **no open high/medium defects**; low defects either fixed or documented; performance targets met (below); every known limitation listed in the report.

| Target | Threshold (26,000 employees, single process) |
|---|---|
| Dashboard (cold) | < 1,500 ms |
| Worksheet / budget / tree / progress / exceptions | < 500 ms |
| Persisted state | recorded; < 40 MB |
| Server start (cold, seeded) | < 5 s |

## 5. How to run
```
npm install
npm test        # engine, regression, security, performance, end-to-end
npm run qa      # browser QA: personas × routes × {en, ar} × {desktop, mobile}, axe
npm run bench   # latency / memory / size at 26k
```

## 6. Risks to watch
Single-file persistence at 26k; synchronous JSON writes; O(n²) hot spots; rate-limit evasion by rotating identity; demo authentication; FX/rounding on 3-decimal currencies; unverified Fusion mappings.
