# Assistant and self-service setup: rules and worked examples

Written before the code. The tests use the same examples.

## 1. Assistant

**What it is.** A chat button at the bottom of every screen (right in English, left in Arabic). It recognises a fixed set of questions in English or Arabic, looks up the answer with the asker's own access, and writes the answer from CompFlow's figures. It is not an AI model. Nothing typed or shown leaves this server.

**What it uses.** The person's role, the screen they are on and the stage of the cycle.
- **Figures:** answered by the same functions as the screens, for example budgets, flags or open requests. “This team” means the worksheet or budget that is open.
- **How to:** steps for each action, from `web/guide.js`. If the role cannot do it, it says who can. If the stage does not allow it, it says when.
- **What is waiting:** the person's own open work, such as people not planned, worksheets to approve or a sign-off.
- **People without a team** get help with their own letter only. They cannot look up figures or people.

**Limits**
1. It never changes anything. Asked to give a raise, approve or submit, it says so and shows the steps.
2. It searches only people the asker may already open: a manager's own organization, or everyone for HR, executives and the committee. If a name is not found there, the answer is the same whether or not the person exists.
3. It never answers about the asker's own planned pay. It links to My rewards instead.
4. Every answer names the page the figures come from, how many people or worksheets were checked, and which filters it understood.
5. Questions are not stored or logged.
6. When it does not recognise a question it says so and offers examples. It does not guess.

**Privacy review, for Legal.** Connecting an AI model would let people phrase questions freely, but it is not built, because whether pay data may go to one, and where it may be hosted, is still undecided. The safest design, if approved: send the model only the question and the list of question types, and keep composing answers here. Names typed in a question would still leave the server.

## 2. Unusual entries

Simple comparisons, not predictions. An unusual entry is not wrong; it is worth a second look. Gender and nationality are never used here (pay equity has its own page). Only pay entries already made are compared, inside the organization being viewed.

| Check | Rule |
|---|---|
| Far from similar people | Similar means the same rating and the same compa-ratio band. Needs 8 or more with a merit entry. Unusual when the distance from the median is more than 3 × the larger of 0.5 points and 1.4826 × the median distance. |
| Higher rating, lower raise | Same team, same compa-ratio band, no promotion for either: the higher-rated person's merit is at least 1 point lower. Shown once per person, against the largest difference. |
| Same raise for everyone | 5 or more entries in a team with 3 or more different ratings, all with the same merit above 0. |
| Paid more than their manager | New basic pay goes above the manager's new basic pay, in the same country, and was not above it before. Shown only to people who may see the manager's pay. |
| Large one-time payment | Lump sum above 10% of yearly basic pay. |
| Same note on many people | The same note, ignoring case and spaces, on 5 or more people in a team. |

**Example A.** Nine people with rating 3 in one band have merit 2.8, 2.9, 3.0, 3.0, 3.0, 3.1, 3.1, 3.2 and 6.0. The median is 3.0. Distances are 0.2, 0.1, 0, 0, 0, 0.1, 0.1, 0.2 and 3.0, with median 0.1. 1.4826 × 0.1 = 0.148, so 0.5 is used and the limit is 1.5 points. Only 6.0 is unusual (3.0 points away).
**Example B.** In the same band, ratings 5, 4 and 3 get 2.0%, 4.5% and 3.0%. The person rated 5 is shown against the person rated 4 (2.5 points less). Nobody else is shown.
**Example C.** Basic 120,000 with a lump sum of 12,000 is exactly 10%, so it is not shown. 12,001 is.

## 3. Drafted notes

The draft states facts CompFlow already holds: rating, position in range, raise against the guideline, promotion, pay against market, and time since the last raise. It never mentions gender, nationality, age or leave. The manager has to add the reason in their own words before the note can be saved, because figures alone do not justify a pay decision.

**Example.** Rating 5, compa-ratio 0.85, merit 9% with a guideline of 5–8%, pay at 82% of the market median, last raise 14 months before the effective date:
“Rated 5 (Outstanding). Merit 9% against a guideline of 5–8%. Paid at 85% of the range midpoint and 82% of the market median. Last increase 14 months before the effective date.”

## 4. Approval routes

Without rules, one approval is enough, as before: a manager above, or HR. Each rule reads “when *condition*, also require *step*”.

- **Conditions:** always, over budget, at least *n* promotions, at least *n* flags, spend above *x* AED, any raise above *x*%. A rule can be limited to one division.
- **Extra steps, in this order:** a second manager above, HR, an executive (CEO or CFO).
- The steps are fixed when a worksheet is submitted. Changing a rule affects worksheets submitted afterwards. Submitting again starts the approvals again.
- Every step needs a different person. Nobody approves a worksheet that includes their own pay, or that of a manager they work under.
- If nobody can give a step, an executive who has not approved yet does; failing that, the Compensation Committee. So a route can always finish.
- The top-level worksheet always goes to the Compensation Committee, whatever the rules say.

**Example D.** Rules: over budget → HR; 2 promotions → second manager; spend above 100,000 → HR. A worksheet is over budget by 10, has 2 promotions and spends 150,000. It needs the usual approval, a second manager, then HR (once, not twice).
**Example E.** The Chief People Officer's own worksheet matches a rule that needs HR. They cannot approve it, and the other HR person reports to them. The CEO gives the usual approval, so the CFO gives the HR step.

## 5. Eligibility rules

Someone is left out of the review when any rule matches. The first matching rule gives the reason managers see.

- **Rules:** hired less than *n* months before the effective date; last raise less than *n* months before it; rating at or below *n*; or a list of grades, countries, job families or divisions.
- Whole months are counted, so a person hired on 15 July has 5 full months on 1 January.
- The CEO is always left out, and so are leavers, whatever the rules say.
- Applying a rule removes the entries of people who are no longer eligible, and reopens submitted or approved worksheets they are in. A preview shows this first.
- Budgets do not move by themselves. Saving the pool splits it again.
- HR cannot change their own eligibility. Another HR person has to apply the rules for that.
- Rules can change until the approval stage. If ratings or dates change later, the page says how many people no longer match the rules.

**Example F.** Effective date 2027-01-01, rule “hired less than 6 months before”. Hired 2026-07-01: 6 full months, eligible. Hired 2026-07-02: 5 full months, not eligible.
