# CompFlow – Workforce Compensation bolt-on for Oracle Fusion HCM

Plan the merit/promotion budget, cascade it through the management hierarchy, let managers allocate increases with guardrails, approve bottom-up with a Board sign-off, and publish to Oracle Fusion.

Zero runtime dependencies (Node ≥ 22.13). Run: `npm start` (or `npm run dev` to restart on server changes) → http://localhost:3000. Feature comparison and plan: `docs/ROADMAP.md`. Theme and design principles: `docs/DESIGN.md`

**Default dataset:** 26,000 synthetic employees modelled on a multi-brand GCC retail group – UAE organised by brand division (Max, Splash, Lifestyle, Babyshop, Home Centre, Shoemart, Emax, Hospitality & Leisure, Styli/E-commerce) plus group functions; KSA, Qatar, Kuwait, Bahrain and Oman organised by country MD. AED base currency; local pay in AED/SAR/QAR/KWD/BHD/OMR; basic + housing + transport; nationalisation tracking; English and Arabic (RTL) UI. Set `COMPFLOW_EMPLOYEES=3000` for a smaller org. Not real company data.

## Experience by role
| Role | What they get |
|---|---|
| **Manager** | Worksheet with matrix guidelines (merit × performance × compa-ratio), live budget bar, filters, column chooser, position in range, employee details, CSV export and upload, promotion/lump sum, bonus score and long-term grant, saved models, currency switch, calculation steps, salary history, comments with files, policy flags, notes, review before submit; bulk approval, reminders, a stand-in while away; re-split budget to sub-managers |
| **HR** | Cockpit: cycle state machine, approval routes, eligibility rules, pool %, matrix & FX config, exceptions, org progress, calibration sessions, pay equity analysis and fixes, market survey and pay ranges, bonus and long-term incentive plans, pay letters, off-cycle approvals, Fusion HDL/REST publish, audit trail |
| **Executive** | Dashboard: budget vs projected, pay-for-performance, compa-ratio shift, equity gap, scenario planner, sign-off |
| **Everyone** | Their own letter and statement (pay, bonus, awards) once HR releases them |
| **Board** | Approves the top (CEO) worksheet, co-signs the cycle |

## Key behaviours
- Top-down budget cascade with one-level holdback; allocation by guideline need or payroll
- Segregation of duties: nobody approves/returns/signs a worksheet that decides their own pay; 2 distinct sign-offs to finalize
- Calibration edits reopen the node and reset ancestor approvals (audited)
- Pay equity adjustments come from a separate HR pool and never use a manager's budget
- Bonus and grant budgets are separate from merit. Nothing changes until HR adds a plan (Bonus and incentives page)
- Off-cycle raises, promotions and payments need two different people: a manager above and HR
- A chat assistant on every screen answers a fixed set of questions and explains how to do each task, by role, in English or Arabic. It shows only what the person may already see, changes nothing, and is not an AI model
- Unusual entries lists raises and payments that differ from similar ones. A drafted note states the facts; the manager adds the reason
- HR can require extra approvals (a second manager, HR or an executive) and set who takes part in the review, without code
- Works on phones: bottom menu, tables as cards
- Multi-currency (employee currency, cycle FX, roll-ups in AED); allowances (housing/transport) shown separately – merit applies to basic, optionally linked allowances; nationalisation share/targets and increase gap
- English / Arabic (RTL) UI (language selector; `?lang=ar`)
- Fusion adapter: `FUSION_MODE=mock` (default) or `live`; HDL `Assignment.dat`, `Salary.dat`, `SalaryComponent.dat`, `ElementEntry.dat`; REST `POST /salaries`. Rejected and interrupted loads can be practised with the mock, and a retry sends only what Fusion has not accepted

## Scripts
`npm test` (131 tests: engine, teamwork, assistant and its coverage of every screen, approval routes and eligibility, calibration, equity and market, bonuses, grants, letters and off-cycle changes, domain invariants, storage and recovery, Fusion loads, regression, security, performance, full cycle) · `npm run qa` (browser QA, five parts side by side: a full plan-to-approval run, calibration, equity, market and phone layout, total rewards, and personas × routes × en/ar × desktop/mobile, axe, XSS) · `npm run bench` (26k). QA plan and skills: `docs/QA_PLAN.md`; results: `docs/QA_REPORT.md`.

## Caveats (read before production)
- **Fusion field names/HDL attributes are unverified against a real tenant** – validate with your pod's REST describe and HDL templates.
- Reminders are shown inside CompFlow only; nothing is e-mailed. Attachments (2 MB each) are checked for type but not scanned for viruses. Salary history comes from the mock and is invented.
- **The pay equity method is not signed off.** Have a compensation specialist and legal counsel review `docs/PAY_METHODS.md` before using it with real pay. Market figures are invented until a survey is uploaded.
- **The sample bonus and long-term plans are invented, and the letter wording is not approved.** Replace the plans with your own rules, have Finance confirm the yearly cost of awards, and have Legal approve the letters. Methods: `docs/REWARD_METHODS.md`.
- **The limits behind unusual entries are ours, not policy.** Have a compensation specialist review `docs/ASSISTANT_METHODS.md`. Connecting an AI model is not built; it needs Legal's decision first.
- Demo auth is an `X-User` header (spoofable). `AUTH_MODE=oidc` intentionally fails closed (501) until a token verifier is wired in.
- Rate/body limits are per-process; FX rates are maintained manually (pegged currencies); accessibility was checked with automated tools only; Arabic UI text is unreviewed by a native speaker.
- Pay amounts round half up to the currency's decimals (3 for KWD, BHD and OMR, 2 otherwise). Confirm this rule with payroll before go-live.
- Data is in one SQLite file, `data/compflow.db`. Every change is on disk before the app says it is saved. Only one server can use the file at a time. To back it up, stop the server and copy the file, plus `compflow.db-wal` if it is there. `COMPFLOW_DATA` sets a different file.
- An earlier `data/state.json` is copied into the database on the first start and left unchanged. Later changes go only to the database.
- SQLite support in Node is still labelled experimental.
