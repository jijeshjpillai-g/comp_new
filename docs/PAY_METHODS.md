# How CompFlow measures pay equity, moves ratings and builds pay ranges

**Status: needs sign-off by a compensation specialist, and by legal counsel for the equity part, before use with real pay.** The worked examples below are also automated tests (`test/analysis.test.js`).

## 1. Comparable groups
People are compared only within the same **job family, grade and country**. Everyone in a group is paid in the same currency and has the same pay range. A group needs at least **5 people on each side**. Smaller groups are counted but their gap is not shown, to protect privacy and because it would mean little.

You can compare women with men, or nationals with expats. The Group CEO is left out.

## 2. Gap within a group
Gap = (average pay of the first side − average pay of the second side) ÷ average pay of the second side. Pay is yearly basic salary.

A gap is marked **"Gap"** when it is at least 1% *and* unlikely to be chance (Welch's t is 2 or more). It is marked **"Watch"** when it is at least 1% but could be chance.

> **Example A.** Women earn 96, 98, 100, 94 and 97 thousand (average 97). Men earn 100, 102, 104, 98 and 101 thousand (average 101).
> Gap = −4 ÷ 101 = **−3.96%**. The spread (variance) is 5 on both sides, so t = −4 ÷ √(5/5 + 5/5) = **−2.83**. Result: **Gap**.

## 3. Overall figures
- **Raw gap:** difference between the two averages, in AED, with no adjustment. It mostly reflects who works in which grade.
- **Adjusted gap:** a regression on the logarithm of pay that compares people only within their group and allows for years of service. It is shown with its 95% range. If the range includes 0%, the difference could be chance.
- **Rating can be added** as a further factor. It is off by default, because ratings can themselves be biased and would then hide a gap.

## 4. Closing a gap
Suggested raises go to the lower-paid side only. Nobody's pay is reduced.
1. The aim is to bring the group's gap down to the target, 1% unless changed.
2. Only people paid below the other side's average get a raise, in proportion to how far below they are.
3. No raise goes above the cap (5% unless changed) or the top of the pay range. What a capped person cannot receive is shared among the others.
4. People who are not eligible in this cycle, and the person using the tool, are never included.

> **Example B.** Example A, with target 1% and cap 5%. Women should average 101 × 0.99 = 99.99, so 14.95 thousand is needed.
> Shortfalls from 101 are 5, 3, 1, 7 and 4. The person on 94 is capped at 4.70. The remaining 10.25 is shared over 13, which is 0.788 of each shortfall.
> Raises: **4.11%, 2.41%, 0.79%, 5.00% and 3.25%**. New average 99.99, gap **−1.0%**.

**Money:** adjustments are paid from a central equity pool (0.3% of payroll unless HR changes it), not from the manager's budget. They are shown separately on the worksheet and included in the sign-off total and in the Fusion load. A worksheet that was already submitted or approved goes back for approval.

**Open questions for the specialist and counsel**
- Raising only one side of a comparison may be unlawful in some countries. Check each one before using this with real pay.
- Is basic salary the right measure, or should it be total cash?
- Are 1%, 5 people and t ≥ 2 the right limits?

## 5. Calibration
A session covers one organization and a range of grades, from 5 to 500 people. The grid shows performance (1–2, 3, 4–5) against potential (Low, Medium, High).
- Changes are proposals until HR closes the session. Each needs a reason, and the history is kept.
- Nobody sees or changes themselves in a session.
- On closing, new ratings change the merit guideline. A submitted or approved worksheet with a changed rating goes back for approval.
- The target curve (4, 11, 50, 25 and 10% for ratings 1 to 5) is an example, not a forced distribution.
- Ratings are not written back to Oracle Fusion.

## 6. Market data and pay ranges
- **Survey file:** yearly basic pay in local currency by family, grade and country, with P25, P50 and P75.
- **Ageing:** P50 today = survey P50 × (1 + yearly movement) ^ (months ÷ 12), from the survey date to the cycle's effective date.
- **Range:** midpoint = P50 × chosen position, rounded to 100 (10 for KWD, BHD and OMR). Minimum and maximum = midpoint ± the chosen width.

> **Example C.** P50 100,000 on 2026-01-01, 4% a year, effective 2027-01-01: aged P50 = **104,000**. At 95% of market the midpoint is **98,800**. With ±20% the range is **79,040 to 118,560**.

- The cost shown is what it would take to bring everyone below the new minimum up to it. It is information only; nobody's pay changes.
- Ranges can be changed only during setup or planning, and only while no worksheet is submitted or approved, because they change every guideline.
