# CompFlow roadmap: closing the gap to best-in-class

Written 2026-12-26. Phases 0 to 5 are built, apart from the reviews and sign-offs listed under each phase. Phases 6 and 7 are proposed.

**Agreed 2026-12-26**
- Phases 0–6 are a proof of concept on synthetic data, with Oracle Fusion mocked.
- Data stays in a file-based database for the proof of concept. Moving to Oracle Database is part of the final phase.
- The Fusion tenant is connected in the final phase, after the proof of concept is complete.
- Bonus and long-term incentives are both in scope.

## 1. How CompFlow compares

Compared with Oracle Workforce Compensation (Redwood), SAP SuccessFactors Compensation, Workday Compensation, Pave and beqom, using the vendors' public documentation and product pages. Product pages are marketing, no vendor product was tested hands-on, and an empty "seen in" does not mean the others lack the feature.

✅ in CompFlow · 🆕 added in the phase shown · 🟡 partial · ❌ missing

| Capability | Seen in | CompFlow | Phase |
|---|---|---|---|
| **Planning worksheet** | | | |
| Merit, promotion and lump sum in one grid, with guidelines as warning or error | Oracle, SAP, Workday | ✅ | – |
| Fixed header and names, filters, name search, show/hide columns | Oracle | 🆕 | 1 |
| Alerts per person, split by severity | Oracle | 🆕 | 1 |
| Position in range before and after; employee detail panel | Oracle, SAP | 🆕 | 1 |
| Download the worksheet | Oracle | 🆕 CSV | 1 |
| Edit offline and upload again | Oracle | 🆕 CSV | 3 |
| Salary history in the worksheet | SAP, Oracle | 🆕 | 3 |
| Switch between plan, local and preferred currency | Oracle, SAP | 🆕 | 3 |
| Show how a value was calculated | Oracle | 🆕 | 3 |
| Notes and attachments | Oracle | 🆕 | 3 |
| Saved models applied to a team | Oracle | 🆕 | 3 |
| **Budgets, approvals, administration** | | | |
| Top-down budgets with live tracking | SAP, Workday, Pave | ✅ | – |
| Pool, policy, matrix and exchange-rate screens | SAP, beqom | 🆕 (API existed, no screen) | 1 |
| Approval queue with spend, flags and blocked teams | – | 🆕 | 1 |
| Bulk approval, delegation, reminders | Oracle (proxy) | 🆕 reminders inside CompFlow only | 3 |
| Configurable approval route | SAP | ❌ fixed bottom-up | 6 |
| Several plans at once, off-cycle changes | Workday | 🆕 several bonus and long-term plans inside one cycle; off-cycle changes with two approvals | 5 |
| Change log with who, when, before and after | SAP, Oracle | ✅ | – |
| **Insight** | | | |
| Increase by rating, compa-ratio distribution, live dashboard | SAP, Workday, Pave | ✅ charts 🆕 | 1 |
| Budget what-if | Workday, Pave | ✅ comparison with current plan 🆕 | 1 |
| Calibration in bin and grid views with distribution curves | SAP | ✅ sessions, nine-box grid, distribution against target 🆕 | 4 |
| Pay equity analysis across groups | Workday, beqom | ✅ adjusted gap, groups, costed fixes 🆕; method not signed off | 4 |
| Market data, job pricing, pay ranges | Workday, Pave | ✅ survey upload and range builder 🆕; no live provider | 4 |
| **Total rewards** | | | |
| Bonus plans with goals, proration and payout forecasts | SAP, Workday | 🆕 sample plans until yours are entered | 5 |
| Long-term incentives | SAP, beqom | 🆕 grants, vesting, cost by year; accounting not confirmed | 5 |
| Pay letters and personal statements | SAP, Oracle, Workday, Pave | 🆕 English and Arabic; wording not approved | 5 |
| Total rewards portal for employees | Pave | 🟡 one page per person, after HR releases letters | 5 |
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

### Phase 1: Interface upgrade (done)
Theme based on landmarkgroup.com (`docs/DESIGN.md`), sidebar layout, light and dark modes, rebuilt worksheet, charts with table views, approval queue, HR settings, and scenario comparison. Arabic and mobile are covered throughout.

### Phase 2: Proof-of-concept foundation (done)
- ✅ SQLite replaces `data/state.json`, behind one storage file (`server/db.js`) with numbered migrations. It needs Node 22.13 or later, and Node still labels it experimental.
- ✅ Each change is saved in a transaction before the app confirms it. The audit log can only be added to.
- ✅ Two people can edit at once. If both change the same value, the second person is told and nothing is overwritten.
- ✅ The Fusion mock serves worker and salary records, checks what it receives, and can reject lines or stop part-way. A retry sends only what was not accepted.
- ✅ `server/fusion-map.js` lists every assumed Fusion field, all marked unverified. Names found in Oracle's public documentation are marked as such.
- ✅ The REST call and the file load now send the same salary (basic plus allowances), and totals are kept per currency.
- Found on the way: Oracle's documentation lists `DateTo` and `MultipleComponents` as required when creating a salary, and does not accept `ActionCode`. The earlier request would probably have failed; it now follows the documentation.
- Still open for Phase 7: how promotions and lump sums are loaded live, and the component codes.

### Phase 3: Manager and approver productivity (done)
A browser test plans and submits a team of 15 without leaving the worksheet.
- ✅ **Worksheet:** saved models with a budget preview, spreadsheet upload with a preview, currency switch, and a panel per person with the calculation steps, salary history, comments and files.
- ✅ **Approvals:** approve several worksheets at once. Any that cannot be approved are listed with the reason.
- ✅ **Stand-ins:** a manager can hand over to another manager for up to 90 days. It must be someone outside their organization, so nobody decides their own or their colleagues' pay. Everything is logged under both names.
- ✅ **Reminders:** to managers who have not submitted and approvers with worksheets waiting, at most once a day each.
- ✅ Policy messages on the worksheet are in Arabic.

Limits to know about:
- Reminders and messages appear inside CompFlow only. E-mail needs the company mail service, so it belongs in Phase 7.
- Upload accepts CSV (UTF-8), not Excel's own format.
- Salary history is invented by the Fusion mock.
- Attachments are not virus-scanned. Add scanning in Phase 7.
- Some error messages from the server are still in English only.

### Phase 4: Calibration, equity, market and mobile (built; method awaits sign-off)
A browser test finds an equity gap, costs a fix and applies it inside the cycle.
- ✅ **Calibration:** HR runs a session for an area and grade range, with a nine-box grid and the rating spread before and after. Changes need a reason and are applied together when the session closes.
- ✅ **Pay equity:** gap by comparable group (job family, grade, country) for gender or nationality, allowing for years of service. Groups with fewer than 5 people on either side show no figure.
- ✅ **Fixing a gap:** a costed preview, then adjustments paid from a separate HR pool. Managers' budgets do not change.
- ✅ **Market and ranges:** survey upload with a preview, aged to the cycle date, and a range builder that shows who falls below the new minimum and the cost of raising them.
- ✅ **Mobile:** bottom menu, tables as cards, full-width dialogs and larger touch targets on every page.

Limits to know about:
- **The equity method needs sign-off** from a compensation specialist and legal counsel before use with real pay. Formulas, worked examples and open questions are in `docs/PAY_METHODS.md`.
- Market figures are invented until a survey is uploaded.
- Changed ratings stay in CompFlow; they are not written back to Fusion.
- New pay ranges change guidelines, but budgets already given to managers are not split again.
- The phone layout was tested in Chrome at phone size, not on physical phones.

### Phase 5: Total rewards (built; rules and wording await sign-off)
An automated test checks more than 1,500 people: the worksheet, the letter and the Fusion file agree to the last decimal, including three-decimal currencies. Nothing changes until HR adds a plan.

**5a. Bonus**
- ✅ Plans with eligibility, target % by grade, and company, division and personal goals
- ✅ Thresholds, caps, proration for joiners, leavers and transfers, and payout forecasts
- ✅ Bonus budget and columns in the same worksheet and approval flow

**5b. Long-term incentives**
- ✅ Award types, eligibility and grant guidelines by grade
- ✅ Grant budget, vesting schedules, performance conditions, and rules for leavers
- ✅ Current value and vesting timeline per person; cost by year for Finance

**5c. Communication and further plans**
- ✅ English and Arabic pay letters, and an employee statement showing pay, bonus and incentives together
- ✅ Several concurrent plans and off-cycle changes

*Done when* one person's merit, bonus, grant and letter agree to the last decimal.

Limits to know about:
- **The sample plans are invented.** Replace them with your own rules before anyone relies on a figure. Formulas, worked examples and open questions are in `docs/REWARD_METHODS.md`.
- **Finance must confirm the accounting.** The cost by year is a planning estimate.
- **Legal must approve the letter wording**, in both languages.
- The bonus uses basic salary on the last day of the bonus year, not pay earned during the year.
- Goal results are typed in by HR. There is no link to a finance or performance system.
- Grants do not go to Fusion; HR downloads them as a file. Off-cycle changes are loaded with separate files.
- Grants made in this cycle are not carried into the next one automatically. Upload them as earlier awards.
- An off-cycle raise does not re-split budgets already given to managers.
- Letters are read on screen, printed or saved as PDF from the browser. They are not e-mailed.

### Phase 6: Assistant and self-service setup (built without an AI model; limits await review)
- ✅ **Assistant:** a chat button on every screen, for every role. It answers 22 kinds of question and explains how to do 38 things, in English and Arabic. It knows the screen, the role and the cycle stage: it shows what is waiting for that person, and says when a step is not theirs or not possible yet. It sees only what the person may see, never discusses their own pay, names its source, says when it leaves part of a question out, and changes nothing. Questions are not stored.
- ✅ **Menu in the order of the review:** each role sees its screens under Set up, Plan pay, Review, Finish and Any time, with the current step marked and a lock and reason on screens that are not usable yet.
- ✅ **Nothing is left out of the assistant:** `test/guide.test.js` fails when a screen, tab or action has no entry in `web/guide.js`, and the `assistant-keeper` agent writes the missing ones.
- ✅ **Unusual entries:** six checks that compare each entry with similar ones, with the reason shown. Counts also appear in the approval list. Gender and nationality are not used.
- ✅ **Drafted notes:** the facts are filled in; the manager has to add the reason before saving.
- ✅ **Approval routes:** HR adds rules, such as "over budget also needs HR". Each step needs a different person, and a route can always finish.
- ✅ **Eligibility:** HR sets who takes part, with a preview of who changes, which entries are removed and what it does to the budget total.
- ✅ Tighter rule: nobody can approve the worksheet of a manager they work under.

Still open:
- **AI model:** not connected. Legal decides whether pay questions may go to one, and where it may be hosted. A safe design is described in `docs/ASSISTANT_METHODS.md`.
- The limits for unusual entries are our own choice and need a compensation specialist's review.
- The assistant recognises set patterns, so some phrasings will not be understood. It then says so and shows examples.
- A native speaker still has to review the Arabic questions and answers.

### Phase 7: Production (L)
Starts once you accept the proof of concept. **No real pay data is loaded before this phase is complete,** because until then anyone can choose which user to be.
- **Fusion tenant:** check every assumed field, load test data both ways, reconcile totals, and rehearse a failed load
- **Oracle Database:** write the Oracle version of the storage layer, migrate, compare row counts and pay totals, and rehearse going back
- **Sign-in:** single sign-on through Oracle IAM replaces the user picker
- **Messages:** e-mail delivery for reminders
- **Protection:** virus scanning of attachments, encryption, retention and purge rules, backup and restore test, independent security test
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
| `assistant-keeper` | Teaches the chat assistant every new screen, button and rule | Assistant files, translations, tests |
| `test-engineer` | Automated tests, including failure cases | `test/` |
| `qa-reviewer` | Independent check against the spec, in a browser | Nothing |
| `security-reviewer` | Access, own-pay and data exposure checks | Nothing |

**Flow for each feature:** product owner → designer → backend → frontend → assistant keeper → test engineer → QA and security in parallel → fixes → you accept. Backend and frontend can run in parallel once the API is agreed.

The folder limits are instructions, not technical locks. The two reviewers have no Edit or Write tool, but they can run shell commands.

**To start a feature**, ask for example: *"Use the comp-product-owner agent to write the spec for bulk approval from docs/ROADMAP.md."* Agents run only when asked, and each one uses extra tokens.

## 4. Gate for every phase
1. The assistant knows every new screen, tab and action, for each role (`assistant-keeper`; `npm test` fails otherwise).
2. `npm test` and `npm run qa` pass, and `npm run bench` stays within the limits in `docs/QA_PLAN.md`.
3. Every new screen works in English and Arabic, on desktop and at 390 px, in light and dark, by keyboard, with no serious axe findings.
4. Every new API route has tests for wrong role, wrong organisation and own pay.
5. Pay calculations match worked examples written before the code.
6. No open high or medium defects.

## 5. Decisions needed
| Decision | Needed before | Suggestion |
|---|---|---|
| Which market data provider? | Before real use | Reuse an existing survey subscription; synthetic data until then |
| Who signs off the pay equity method and its legal use? | Before real use | A compensation specialist and counsel, using `docs/PAY_METHODS.md` |
| Which bonus plans, goals and payout rules? | Before real use | Share current plan documents; invented sample plans until then |
| Which long-term incentives: shares, phantom shares or deferred cash? | Before real use | All three are supported; start with the type you use today |
| Who confirms accounting and tax treatment of incentives? | Before real use | Finance; CompFlow should not assume it |
| May pay data go to an AI model, and where hosted? | Before Phase 6 uses real data | Ask Legal early; synthetic data is fine for the proof of concept |
| Who approves the pay letter wording? | Before real use | Legal and HR, in English and Arabic |
| Who accepts the proof of concept, and against what? | Phase 7 | Agree the criteria during Phase 2 |
| Fusion test tenant and Oracle Database environment | Phase 7 | Request during Phase 5 |

## 6. Sources
- Oracle: [Redwood Workforce Compensation worksheet, 26C](https://docs.oracle.com/en/cloud/saas/readiness/hcm/26c/comp-26c/26C-compensation-wn-f41435.htm), [26C feature summary](https://docs.oracle.com/en/cloud/saas/readiness/hcm/26c/comp-26c/26C-compensation-wn-t72813.htm) (AI agent and statements; read through search results only)
- SAP: [SuccessFactors Compensation feature scope, 2025](https://assets.cdn.sap.com/agreements/product-policy/css/service-specifications/feature-scope-description-for-sap-successfactors-compensation-english-v10-2025.pdf)
- Workday: [Configurable grid](https://doc.workday.com/workday-education/en-us/course-manuals/advanced-compensation-for-administrators/configurable-grid.html), [Compensation product page](https://www.workday.com/en-ae/products/human-capital-management/human-resource-management/compensation.html)
- Pave: [Compensation planning](https://www.pave.com/products/planning)
- beqom: [Platform](https://www.beqom.com/products/platform)
