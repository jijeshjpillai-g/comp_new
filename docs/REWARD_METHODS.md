# How CompFlow calculates bonuses, grants and off-cycle changes

**Status: a typical retail plan, for you to replace with your own rules. Finance must confirm the accounting and tax treatment.** The worked examples below are also automated tests (`test/rewards.test.js`).

## 1. Bonus
Bonus = basic pay × target % × share of the year worked × score.

- **Basic pay** is yearly basic salary on the last day of the bonus year, before the annual increase.
- **Score** = company, division and personal results, each multiplied by the weight for the person's grade. It cannot go above the plan's cap (150% unless changed).
- **Company and division results** go through a payout curve. With the sample settings: below 80% of the goal pays nothing, 80% pays 50%, 100% pays 100%, and 120% or more pays 150%, with straight lines between.
- **Personal score** starts at the target for the rating. The manager can change it; outside the guideline it needs a reason.
- **No bonus** for the lowest rating, or for less than 90 days in the bonus year.
- The result is rounded once, at the end, to the currency's decimals.

> **Example D, a full year.** Basic 120,000 AED, target 15%, weights 20/30/50. The company meets its goals (100%). The division reaches 110% of its goal, which pays 125%. Personal score 120%.
> Score = 20% × 100 + 30% × 125 + 50% × 120 = **117.5%**. Bonus = 18,000 × 117.5% = **21,150.00 AED**.

> **Example E, a joiner.** Basic 6,250 KWD, target 10%, all scores 100%, joined 1 April. 275 of 365 days.
> Bonus = 625 × 275 ÷ 365 = **470.890 KWD**.

> **Example F, a transfer.** Basic 100,000 AED. Grade 4 (target 10%) until 30 June, then grade 5 (target 12%). All scores 100%.
> 10,000 × 181 ÷ 365 + 12,000 × 184 ÷ 365 = 4,958.90 + 6,049.32 = **11,008.22 AED**. The salary on the last day is used for both parts.

**Leavers:** someone who leaves on good terms (retirement, redundancy, illness) gets the share up to their last day. Anyone else who leaves before the bonus year ends gets nothing.

**Budget:** a team's bonus budget is what it would cost if everyone had the target score for their rating. A manager who gives one person more has to give another less, or the worksheet is marked over budget.

## 2. Long-term incentives
Three award types: **phantom units** (paid in cash at the unit price), **shares**, and **deferred cash**.

- A grant is a % of basic pay, within the guideline for the grade. Nothing is granted unless a manager enters it or applies the guidelines.
- **Units are whole, rounded down.** Units × unit price is the value shown everywhere.
- Each part of the award vests on its own date. Rounding goes to the last part, so the parts add up to the grant.

> **Example G.** Basic 480,000 AED, grant 20% = 96,000. Unit price 36.00: 2,666.67, rounded down to **2,666 units**, worth **95,976.00 AED**.
> Vesting 25%, 25% and 50% after 12, 24 and 36 months: **666, 666 and 1,334 units**.

**Leavers:** vested parts stay with the person. On good terms, they also keep the served share of each unvested part. Otherwise unvested parts are lost.

> **Example H.** 1,000 units granted 1 January 2027, vesting 1 January 2030 (1,096 days). A good leaver on 1 January 2029 has served 731 days and keeps 1,000 × 731 ÷ 1,096 = **666 units**.

**Cost by year** spreads each part evenly from the grant date to its vesting date. If part of an award depends on performance, the expected result is applied.

> **Example I.** A part worth 36,000 granted 1 January 2027, vesting 1 January 2030: **11,989.05** in 2027, **12,021.90** in 2028 (a leap year) and **11,989.05** in 2029.

This is a planning estimate, not an accounting entry. IFRS 2 treats shares and cash-settled units differently, and Finance decides.

## 3. Off-cycle changes
A raise, promotion or one-time payment outside the annual review. It must take effect before the annual review's effective date.
- It needs two approvals from two different people: a manager above the person, and HR. Whoever asked cannot approve, and nobody can approve their own pay or, as HR, their own manager's.
- If every HR approver has a conflict, an executive or the Compensation Committee gives the HR approval. If nobody else is above the person, the committee gives the manager's approval.
- When both have approved, the new salary becomes the starting point for the annual review. A worksheet already submitted goes back for approval.
- A promotion during the bonus year splits the bonus at that date (Example F).

## 4. Letters and statements
Letters use the same figures as the worksheet, the approvals and the Fusion load. HR releases them after the cycle is finalized. Until then managers see a preview, and nobody sees their own.

## Open questions
- Which bonus plans, goals, weights and caps do you use today?
- Which award type suits the group, and who values the units?
- Which leaving reasons count as good terms in each country?
- Does Legal approve the letter wording, in both languages?
