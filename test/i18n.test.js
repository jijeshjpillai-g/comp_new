// Every literal UI string must have an Arabic translation – otherwise it silently falls back to English.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AR, POLICY_AR } from '../web/i18n.js';

test('every literal t(...) string and column/tile label has an Arabic translation', () => {
  const keys = new Set();
  for (const f of ['app', 'ui', 'pages', 'worksheet', 'team', 'insights']) {
    const s = fs.readFileSync(new URL(`../web/${f}.js`, import.meta.url), 'utf8');
    for (const re of [/\bt\('([^']+)'\)/g, /\b(?:kpi|fact)\('([^']+)'/g, /\b(?:num|sel|ctl|n)\('\w+', '([^']+)'/g, /label: '([^']+)'/g]) for (const m of s.matchAll(re)) keys.add(m[1]);
  }
  assert.ok(keys.size > 100, 'extraction found strings');
  assert.deepEqual([...keys].filter((k) => !(k in AR)), []);
});
test('every policy code has an Arabic message using the values the server sends', () => {
  const src = ['engine', 'service'].map((f) => fs.readFileSync(new URL(`../server/${f}.js`, import.meta.url), 'utf8')).join('\n'), codes = new Set([...src.matchAll(/code: '([A-Z_]+)'/g)].map((m) => m[1]));
  assert.ok(codes.size >= 9); assert.deepEqual([...codes].filter((c) => !POLICY_AR[c]), []);
  for (const [, code, p] of src.matchAll(/code: '([A-Z_]+)'[^\n]*?p: \{([^}]*)\}/g)) for (const [, k] of POLICY_AR[code].matchAll(/\{(\w+)\}/g)) assert.ok(new RegExp(`\\b${k}\\b`).test(p), `${code}: {${k}}`);
});
