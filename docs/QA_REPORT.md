# QA report – 26,000-employee GCC retail model

Plan: `docs/QA_PLAN.md` (written before the run). Data: synthetic, shaped like a multi-brand GCC retail group (not real Landmark Group data – see "Limits").
Environment: Node 22, single process, Chromium (Playwright), axe-core 4.x. Commit under test: branch `gcc-26k-landmark-model`.

## Result
| Suite | Command | Result |
|---|---|---|
| Engine, domain invariants, regression, security, performance, full-cycle end-to-end | `npm test` | **54 / 54 pass** (~43 s) |
| Browser QA: 5 personas × routes × {English, Arabic} × {desktop, 390 px mobile} – renders, console clean, axe WCAG 2 A/AA, overflow, RTL, interactions, XSS | `npm run qa` | **333 / 333 pass** |
| Benchmark | `npm run bench` | see below |

The end-to-end test drives the **whole cycle for all ~2,000 managers** (plan → submit → approve bottom-up → Board + CEO sign-off → finalize → HDL → publish).

### Performance (26,000 employees, single process)
| Read | Cold | Warm (p50) | Target |
|---|---|---|---|
| Dashboard (root) | 435 ms | 246 ms | < 1,500 ms |
| Org tree (3 levels) | 39 ms | 29 ms | < 500 ms |
| Budget cascade | 17 ms | 14 ms | < 500 ms |
| Approvals progress | 30 ms | 29 ms | < 500 ms |
| Exceptions | 12 ms | 10 ms | < 500 ms |
| Fusion summary | 33 ms | 30 ms | < 800 ms |
| Store-manager worksheet | 3 ms | 2 ms | < 500 ms |
| Edit one input | 4 ms | – | < 500 ms |
| Dashboard after an edit | 333 ms | – | < 1,500 ms |

Build + load 0.2 s; server start < 5 s; persisted state 17.8 MB (limit 40 MB); heap 114 MB, RSS 199 MB; restart restores edits.

## Defects found and fixed in this run
| # | Sev | Area | Defect | Found by | Fix |
|---|---|---|---|---|---|
| 1 | High | Security/robustness | Unknown org/employee id → HTTP 500 on budget/dashboard/tree, and approve/return on an unknown id **created junk state** | Fuzz test | `known()` guard → 404 on all id-taking operations |
| 2 | High | Security (IDOR) | `GET /worksheet/:id/check` skipped the org boundary: any signed-in user could read another team's flags and employee names | Code review while writing the IDOR tests | Org check added; covered by test |
| 3 | High | Performance | Writing the whole 17 MB state on every edit, and an O(n²) lookup when building Fusion changes, would not scale to 26k | Design review, then confirmed fixed by measurement | Debounced persistence with flush on exit; `Map` lookup |
| 4 | Medium | Governance (SoD) | HR/ancestors could set the pay of someone *inside the worksheet they edit, including themselves* | Security review | Own-pay edits forbidden (403); bulk apply/clear skip own row |
| 5 | Medium | Security | Non-string `comment`, `to`, `note` → 500 (TypeError) | Fuzz test | Type checks → 400 |
| 6 | Medium | Security | Identity accepted from `?as=` on the API (leaks into logs/referers) | Security review | Header only |
| 7 | Medium | Security | Rate limit keyed only on `X-User`: rotating the header evaded it | Security test | Added per-address cap |
| 8 | Medium | Security | `/api/users` was public even with `AUTH_MODE=oidc` | Security test | Requires auth in oidc mode |
| 9 | Medium | Data | Partial FX update dropped the other currencies; FX keys unvalidated (`__proto__`, free text) | Regression review | Merge with existing; `^[A-Z]{3}$` |
| 10 | Medium | RTL | Mixed numerics reversed in Arabic ("0 / 2011", "(3.5%) 31,036,084", dates, ranges, `<0.85` bins) – **passed every automated check** | Screenshot review | `<bdi dir="ltr">` isolation |
| 11 | Low | Security | No CSP / nosniff / frame protection / request timeouts | Security test | Headers and timeouts added |
| 12 | Low | UX | A persona picker with ~2,000 managers | Design review | Limited to ~150 senior leaders plus samples |
| 13 | Low | Ops | Server logged a stack trace for every malformed client JSON | Fuzz run noise | 400 without logging |

All have a regression test (`test/security.test.js`, `test/regression.test.js`, `test/domain.test.js`) except #3, #10 and #12, which are covered by performance and browser checks instead.

## Coverage by QA skill (from the plan)
Compensation domain, GCC context, hierarchy/workflow, financial reconciliation, API automation, performance, security, accessibility (automated), localisation/RTL, browser UI, Fusion integration (structure only), data engineering, resilience/restart, exploratory – all executed at the depth listed in the plan, except where limited below.

## Limits – not verified, please read
- **Structure is approximated.** I could not read landmarkgroup.com from this environment; the model uses public information from a web search (many brands incl. Max, Splash, Lifestyle, Babyshop, Home Centre, Shoemart, Emax, Fitness First, Styli; GCC countries). Headcount split, grade ladder, pay levels, nationalisation targets and names are invented. Landmark operates in more countries than the six GCC ones modelled.
- **Fusion is mock-only.** HDL objects/attributes (Assignment, Salary with components, SalaryComponent, ElementEntry), legislation filters and REST mappings are **unverified against a real Oracle tenant**. Do not load these files into production without validation.
- **Arabic**: UI chrome translated by me, not reviewed by a native speaker. Policy/validation messages, job titles, site names and most expat names stay English. Latin digits used. Manual screen-reader testing (English or Arabic) not done; axe only finds part of accessibility issues.
- **Currency precision**: amounts are held to 2 decimals in the app; KWD/BHD/OMR are 3-decimal currencies (HDL prints 3 decimals, but sub-0.01 amounts are lost upstream). A payroll-grade rounding rule is needed before go-live.
- **Allowances**: merit applies to basic only. In "linked" mode costs include the allowance uplift, but the budget-fit scale factor and "guideline need" still use basic only.
- **Concurrency**: one Node process; the dashboard recomputes per request (~250 ms), so many simultaneous executives would queue. No multi-user load test was run.
- **Durability**: edits are flushed within ~1 s (and on graceful shutdown); a hard kill can lose the last second. JSON-file persistence is a demo choice – use a database for production.
- **Security**: automated tests and review only, not a penetration test. Authentication is the demo `X-User` header (spoofable, and the user picker is public); `AUTH_MODE=oidc` fails closed until a verifier is added. No TLS termination in the app.
