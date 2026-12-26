// Every literal UI string must have an Arabic translation – otherwise it silently falls back to English.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AR, POLICY_AR } from '../web/i18n.js';

test('every literal t(...) string and column/tile label has an Arabic translation', () => {
  const keys = new Set();
  for (const f of ['app', 'ui', 'pages', 'worksheet', 'team', 'insights', 'rewards', 'assist', 'chat']) {
    const s = fs.readFileSync(new URL(`../web/${f}.js`, import.meta.url), 'utf8');
    for (const re of [/\bt\('([^']+)'\)/g, /\b(?:kpi|fact)\('([^']+)'/g, /\b(?:num|sel|ctl|n)\('\w+', '([^']+)'/g, /label: '([^']+)'/g]) for (const m of s.matchAll(re)) keys.add(m[1]);
  }
  assert.ok(keys.size > 100, 'extraction found strings');
  assert.deepEqual([...keys].filter((k) => !(k in AR)), []);
});
test('every policy code has an Arabic message using the values the server sends', () => {
  const src = ['engine', 'service', 'rewards'].map((f) => fs.readFileSync(new URL(`../server/${f}.js`, import.meta.url), 'utf8')).join('\n'), codes = new Set([/code: '([A-Z_]+)'/g, /\badd\('([A-Z_]+)'/g, /\['\w+', '([A-Z]+_[A-Z_]+)'/g].flatMap((re) => [...src.matchAll(re)].map((m) => m[1])));
  assert.ok(['BONUS_RANGE', 'GRANT_RANGE', 'OVER_BONUS', 'OVER_GRANT'].every((c) => codes.has(c)) && codes.size >= 13); assert.deepEqual([...codes].filter((c) => !POLICY_AR[c]), []);
  for (const [, code, p] of src.matchAll(/code: '([A-Z_]+)'[^\n]*?p: \{([^}]*)\}/g)) for (const [, k] of POLICY_AR[code].matchAll(/\{(\w+)\}/g)) assert.ok(new RegExp(`\\b${k}\\b`).test(p), `${code}: {${k}}`);
});
test('every label and reason the assistant and the eligibility rules send has an Arabic translation', async () => {
  const s = fs.readFileSync(new URL('../server/assistant.js', import.meta.url), 'utf8'), { REASONS, LEAVING } = await import('../server/rules-math.js'), keys = new Set([...Object.values(REASONS), LEAVING, 'less', 'more']);
  for (const m of s.matchAll(/\['(?:person|n|text|flag|unusual)', '([A-Z][^']+)'\]/g)) keys.add(m[1]); assert.ok(keys.size > 20);
  assert.deepEqual([...keys].filter((k) => !(k in AR)), []);
});
