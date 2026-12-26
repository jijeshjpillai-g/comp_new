// Every literal UI string must have an Arabic translation – otherwise it silently falls back to English.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AR } from '../web/i18n.js';

test('every literal t(...) string and column/tile label has an Arabic translation', () => {
  const keys = new Set();
  for (const f of ['app', 'ui', 'pages', 'worksheet']) {
    const s = fs.readFileSync(new URL(`../web/${f}.js`, import.meta.url), 'utf8');
    for (const re of [/\bt\('([^']+)'\)/g, /\b(?:kpi|fact)\('([^']+)'/g, /\b(?:num|sel|ctl)\('\w+', '([^']+)'/g, /label: '([^']+)'/g]) for (const m of s.matchAll(re)) keys.add(m[1]);
  }
  assert.ok(keys.size > 100, 'extraction found strings');
  assert.deepEqual([...keys].filter((k) => !(k in AR)), []);
});
