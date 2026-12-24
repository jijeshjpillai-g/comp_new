# CompFlow – Workforce Compensation bolt-on for Oracle Fusion HCM

Plan the merit/promotion budget, cascade it through the management hierarchy, let managers allocate increases with guardrails, approve bottom-up with a Board sign-off, and publish to Oracle Fusion.

Zero runtime dependencies (Node ≥ 20). Run: `npm start` → http://localhost:3000

## Experience by role
| Role | What they get |
|---|---|
| **Manager** | Worksheet with matrix guidelines (merit × performance × compa-ratio), live budget meter, promotion/lump sum, policy flags, justification notes, submit; re-split budget to sub-managers |
| **HR** | Cockpit: cycle state machine, pool %, matrix & FX config, exceptions, org progress, Fusion HDL/REST publish, audit trail |
| **Executive** | Dashboard: budget vs projected, pay-for-performance, compa-ratio shift, equity gap, scenario planner, sign-off |
| **Board** | Approves the top (CEO) worksheet, co-signs the cycle |

## Key behaviours
- Top-down budget cascade with one-level holdback; allocation by guideline need or payroll
- Segregation of duties: nobody approves/returns/signs a worksheet that decides their own pay; 2 distinct sign-offs to finalize
- Calibration edits reopen the node and reset ancestor approvals (audited)
- Multi-currency (employee currency, cycle FX, roll-ups in base currency)
- Fusion adapter: `FUSION_MODE=mock` (default) or `live`; HDL `Assignment.dat`, `Salary.dat`, `ElementEntry.dat`; REST `POST /salaries`

## Scripts
`npm test` (26 tests) · `npm run qa` (browser QA: personas × routes, axe WCAG A/AA, mobile overflow) · `npm run bench` (~5k employees)

## Caveats (read before production)
- **Fusion field names/HDL attributes are unverified against a real tenant** – validate with your pod's REST describe and HDL templates.
- Demo auth is an `X-User` header (spoofable). `AUTH_MODE=oidc` intentionally fails closed (501) until a token verifier is wired in.
- Rate/body limits are per-process; FX rates are maintained manually; accessibility was checked with automated tools only.
- State is a JSON file (`data/state.json`); swap `server/store.js` for a database for multi-user deployment.
