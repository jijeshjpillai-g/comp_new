# CompFlow roadmap: closing the gap to best-in-class

Written 2026-12-26. Phases 0 and 1 are built, apart from the Arabic review. Phases 2–7 are proposed.

**Agreed 2026-12-26**
- Phases 0–6 are a proof of concept on synthetic data, with Oracle Fusion mocked.
- Data stays in a file-based database for the proof of concept. Moving to Oracle Database is part of the final phase.
- The Fusion tenant is connected in the final phase, after the proof of concept is complete.
- Bonus and long-term incentives are both in scope.

## 1. How CompFlow compares

Compared with Oracle Workforce Compensation (Redwood), SAP SuccessFactors Compensation, Workday Compensation, Pave and beqom, using the vendors' public documentation and product pages. Product pages are marketing, no vendor product was tested hands-on, and an empty "seen in" does not mean the others lack the feature.

✅ in CompFlow · 🆕 added in Phase 1 · 🟡 partial · ❌ missing

| Capability | Seen in | CompFlow | Phase |
|---|---|---|---|
| **Planning worksheet** | | | |
| Merit, promotion and lump sum in one grid, with guidelines as warning or error | Oracle, SAP, Workday | ✅ | – |
| Fixed header and names, filters, name search, show/hide columns | Oracle | 🆕 | 1 |
| Alerts per person, split by severity | Oracle | 🆕 | 1 |
| Position in range before and after; employee detail panel | Oracle, SAP | 🆕 | 1 |
| Download the worksheet | Oracle | 🆕 CSV | 1 |
| Edit offline and upload again | Oracle | ❌ | 3 |
| Salary history in the worksheet | SAP, Oracle | 🟡 last increase date only | 3 |
| Switch between plan, local and preferred currency | Oracle, SAP | ❌ | 3 |
| Show how a value was calculated | Oracle | ❌ | 3 |
| Notes and attachments | Oracle | 🟡 one note per person | 3 |
| Saved models applied to a team | Oracle | 🟡 guidelines only | 3 |
| **Budgets, approvals, administration** | | | |
| Top-down budgets with live tracking | SAP, Workday, Pave | ✅ | – |
| Pool, policy, matrix and exchange-rate screens | SAP, beqom | 🆕 (API existed, no screen) | 1 |
| Approval queue with spend, flags and blocked teams | – | 🆕 | 1 |
| Bulk approval, delegation, reminders | Oracle (proxy) | ❌ | 3 |
| Configurable approval route | SAP | ❌ fixed bottom-up | 6 |
| Several plans at once, off-cycle changes | Workday | ❌ one cycle | 5 |
| Change log with who, when, before and after | SAP, Oracle | ✅ | – |
| **Insight** | | | |
| Increase by rating, compa-ratio distribution, live dashboard | SAP, Workday, Pave | ✅ charts 🆕 | 1 |
| Budget what-if | Workday, Pave | ✅ comparison with current plan 🆕 | 1 |
| Calibration in bin and grid views with distribution curves | SAP | 🟡 a cycle stage, no session tool | 4 |
| Pay equity analysis across groups | Workday, beqom | 🟡 one gender gap figure | 4 |
| Market data, job pricing, pay ranges | Workday, Pave | 🟡 one synthetic P50 per person | 4 |
| **Total rewards** | | | |
| Bonus plans with goals, proration and payout forecasts | SAP, Workday | ❌ | 5 |
| Long-term incentives | SAP, beqom | ❌ | 5 |
| Pay letters and personal statements | SAP, Oracle, Workday, Pave | ❌ | 5 |
| Total rewards portal for employees | Pave | ❌ | 5 |
| **AI** | | | |
| Compensation analyst assistant | Oracle, Workday, Pave | ❌ | 6 |

**Already specific to this market:** basic versus allowances, nationalisation shares and targets, GCC currencies, Arabic right-to-left layout, and separation of duties on your own pay. SAP also supports Arabic.

## 2. Phases

Size is relative: S, M, L. Each phase ends with the gate in section 4.

### Phase 0: Stabilise (done, except the Arabic review)
- ✅ `npm test` no longer hangs on Windows, and test servers no longer hold each file open for 20 seconds.
- ✅ Pay amounts round half up to the currency's decimals: 3 for KWD, BHD and OMR, 2 otherwise. The Fusion export adds up exactly to the approved cost. Payroll still needs to confirm the rule.
- ✅ The restart test waits for the save the app promises, about 1 second after an edit.
- ⬜ A native Arabic speaker reviews all Arabic text.
- Still open until Phase 2: a server that is force-killed on Windows loses edits from about the last second, and one killed while it is writing could damage the data file.

### Phase 1: Interface upgrade (done)
Theme based on landmarkgroup.com (`docs/DESIGN.md`), sidebar layout, light and dark modes, rebuilt worksheet, charts with table views, approval queue, HR settings, and scenario comparison. Arabic and mobile are covered throughout.

### Phase 2: Proof-of-concept foundation (M)
Everything later is built on this, so it comes before new features.
- Replace `data/state.json` with SQLite, a database held in one file. Node includes it, so there is nothing to install, but it needs Node 22.13 or later (the project allows 20 today) and Node still labels it experimental.
- Put all data access behind one storage layer, with standard SQL and numbered migrations, so the move to Oracle Database replaces one part and not the whole app
- Save each edit in a transaction, and make the audit log append-only
- Extend the Fusion mock: realistic worker, salary and element data, plus rejected and partly failed loads
- Record every assumed Fusion field in one mapping file, marked unverified, to check in Phase 7
- Fix two Fusion gaps found in Phase 0: the REST call sends basic pay where the file load sends basic plus allowances, and the "total recurring" figure adds different currencies together
- *Done when* two people can edit at once without losing work, a forced restart loses nothing that was confirmed as saved, and the 26,000-employee limits still hold.

### Phase 3: Manager and approver productivity (M)
Bulk approve, delegation, reminders, salary history, currency switch, calculation trail, comment threads and attachments, saved models, spreadsheet upload, and policy messages in Arabic.
- *Done when* a manager can plan and submit a team of 15 without leaving the worksheet.

### Phase 4: Calibration, equity and market (L)
Calibration sessions with a performance and potential grid, pay equity analysis by comparable group, market survey import, and a pay range builder.
- *Done when* HR can find, cost and fix an equity gap inside the cycle. The statistical method needs sign-off from a compensation specialist.

### Phase 5: Total rewards (L, three releases)
**5a. Bonus**
- Plans with eligibility, target % by grade, and company, division and personal goals
- Thresholds, caps, proration for joiners, leavers and transfers, and payout forecasts
- Bonus budget and columns in the same worksheet and approval flow

**5b. Long-term incentives**
- Award types, eligibility and grant guidelines by grade
- Grant budget, vesting schedules, performance conditions, and rules for leavers
- Current value and vesting timeline per person; cost by year for Finance

**5c. Communication and further plans**
- English and Arabic pay letters, and an employee statement showing pay, bonus and incentives together
- Several concurrent plans and off-cycle changes

*Done when* one person's merit, bonus, grant and letter agree to the last decimal.

### Phase 6: Assistant and self-service setup (M)
Questions in plain language, anomaly detection, drafted justifications, configurable approval routes, and eligibility rules without code.
- *Limits:* the assistant never changes pay, only sees what the user may see, and shows its sources. Privacy review comes first.

### Phase 7: Production (L)
Starts once you accept the proof of concept. **No real pay data is loaded before this phase is complete,** because until then anyone can choose which user to be.
- **Fusion tenant:** check every assumed field, load test data both ways, reconcile totals, and rehearse a failed load
- **Oracle Database:** write the Oracle version of the storage layer, migrate, compare row counts and pay totals, and rehearse going back
- **Sign-in:** single sign-on through Oracle IAM replaces the user picker
- **Protection:** encryption, retention and purge rules, backup and restore test, independent security test
- **Launch:** parallel run against the current process, then a pilot division
- *Done when* totals match between CompFlow, Oracle Database and Fusion, and an unauthenticated request returns nothing.

**Risk of this order:** Fusion problems surface late. The mapping file and realistic mock reduce that risk, but only the tenant removes it. Expect rework in the Fusion adapter, and request tenant access well before Phase 7.

## 3. The agent team

Defined in `.claude/agents/`. They are available in new Claude Code sessions in this repository.

| Agent | Does | Can edit |
|---|---|---|
| `comp-product-owner` | Turns a roadmap item into a short spec with worked pay examples | Docs |
| `ux-designer` | Designs the flow and states, and reviews the built screens | Docs |
| `backend-developer` | API, pay calculations, storage, Fusion adapter | `server/` |
| `frontend-developer` | Screens, charts, Arabic, accessibility | `web/` |
| `test-engineer` | Automated tests, including failure cases | `test/` |
| `qa-reviewer` | Independent check against the spec, in a browser | Nothing |
| `security-reviewer` | Access, own-pay and data exposure checks | Nothing |

**Flow for each feature:** product owner → designer → backend → frontend → test engineer → QA and security in parallel → fixes → you accept. Backend and frontend can run in parallel once the API is agreed.

The folder limits are instructions, not technical locks. The two reviewers have no Edit or Write tool, but they can run shell commands.

**To start a feature**, ask for example: *"Use the comp-product-owner agent to write the spec for bulk approval from docs/ROADMAP.md."* Agents run only when asked, and each one uses extra tokens.

## 4. Gate for every phase
1. `npm test` and `npm run qa` pass, and `npm run bench` stays within the limits in `docs/QA_PLAN.md`.
2. Every new screen works in English and Arabic, on desktop and at 390 px, in light and dark, by keyboard, with no serious axe findings.
3. Every new API route has tests for wrong role, wrong organisation and own pay.
4. Pay calculations match worked examples written before the code.
5. No open high or medium defects.

## 5. Decisions needed
| Decision | Needed before | Suggestion |
|---|---|---|
| Which market data provider? | Phase 4 | Reuse an existing survey subscription; synthetic data until then |
| Which bonus plans, goals and payout rules? | Phase 5a | Share current plan documents; otherwise model one typical retail plan |
| Which long-term incentives: shares, phantom shares or deferred cash? | Phase 5b | Start with the type you use today |
| Who confirms accounting and tax treatment of incentives? | Phase 5b | Finance; CompFlow should not assume it |
| May pay data go to an AI model, and where hosted? | Before Phase 6 uses real data | Ask Legal early; synthetic data is fine for the proof of concept |
| Who accepts the proof of concept, and against what? | Phase 7 | Agree the criteria during Phase 2 |
| Fusion test tenant and Oracle Database environment | Phase 7 | Request during Phase 5 |

## 6. Sources
- Oracle: [Redwood Workforce Compensation worksheet, 26C](https://docs.oracle.com/en/cloud/saas/readiness/hcm/26c/comp-26c/26C-compensation-wn-f41435.htm), [26C feature summary](https://docs.oracle.com/en/cloud/saas/readiness/hcm/26c/comp-26c/26C-compensation-wn-t72813.htm) (AI agent and statements; read through search results only)
- SAP: [SuccessFactors Compensation feature scope, 2025](https://assets.cdn.sap.com/agreements/product-policy/css/service-specifications/feature-scope-description-for-sap-successfactors-compensation-english-v10-2025.pdf)
- Workday: [Configurable grid](https://doc.workday.com/workday-education/en-us/course-manuals/advanced-compensation-for-administrators/configurable-grid.html), [Compensation product page](https://www.workday.com/en-ae/products/human-capital-management/human-resource-management/compensation.html)
- Pave: [Compensation planning](https://www.pave.com/products/planning)
- beqom: [Platform](https://www.beqom.com/products/platform)
