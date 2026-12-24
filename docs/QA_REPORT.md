# QA report
Round 1 found 16 defects (3 high: invalid matrix → 500s, promotion to unknown grade → NaN, non-deterministic reset; 7 medium; 6 low). All were fixed and each has a regression test (`test/regression.test.js`).
Current status: `npm test` 26/26, `npm run qa` 97/97 (6 persona/route sets, console clean, axe WCAG2 A/AA no serious/critical, mobile 390px no overflow), `npm run bench` at ~5.2k employees: dashboard ≈ 75 ms cold, other reads < 10 ms.
This is a rebuild of the original project after the working container was lost; behaviour was re-verified by the tests above, not byte-identical to the first build.
Not covered: manual screen-reader testing, a real Fusion tenant, multi-process deployment.
