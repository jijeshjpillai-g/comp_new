import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './seed.js';
import { matrixError } from './validate.js';
import { DEFAULT_MATRIX, buildTree, autoAllocate, fitFactor } from './engine.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FILE = process.env.COMPFLOW_DATA || path.join(DIR, 'state.json');

export const STATES = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'];
const DEFAULT_FX = { USD: 1, GBP: 0.79, INR: 83, EUR: 0.92 };   // local units per 1 base-currency unit

export function freshCycle() {
  return {
    id: 'FY27-MERIT', name: 'FY27 Annual Compensation Review', state: 'draft',
    effectiveDate: '2026-12-01', currency: 'USD', fx: { ...DEFAULT_FX },
    meritPoolPct: 3.5, promoPoolPct: 0.8, holdbackPct: 10, holdbackLevels: 1, allocMethod: 'matrix',
    maxMeritPct: 10, minMonthsSinceIncrease: 9,
    budgetEnforcement: 'soft',        // soft = warn & escalate, hard = block submit
    guidelineEnforcement: 'warn',     // 'warn' | 'error'
    matrix: structuredClone(DEFAULT_MATRIX),
    execSignedOff: null, signoffs: [], requiredSignoffs: 2, rootApprovers: [],
    timeline: { planningOpens: '2026-10-19', managersDue: '2026-11-06', calibration: '2026-11-13', approvalsDue: '2026-11-20', payrollCutoff: '2026-11-25' },
  };
}

let state;
/** Stamp each employee with its currency and FX rate (local units per 1 base unit). */
export function stampFx(s = state) { for (const e of s.emps) { e.currency ||= s.cycle.currency; e.fx = s.cycle.fx?.[e.currency] ?? 1; } }

function build() {
  const emps = generate();
  const tree = buildTree(emps);
  const cycle = freshCycle();
  for (const e of emps) { e.currency ||= cycle.currency; e.fx = cycle.fx[e.currency] ?? 1; }
  const payroll = emps.filter((e) => e.eligible).reduce((s, e) => s + e.salary / e.fx, 0);
  const total = Math.round((payroll * (cycle.meritPoolPct + cycle.promoPoolPct)) / 100);
  return { cycle, emps, inputs: {}, budgets: autoAllocate(emps, tree, total, cycle), nodes: {}, audit: [], fusionLog: [], seq: 1 };
}

let _version = 0;   // bumped on every save(); calculation caches key off it
export const version = () => _version;

export function load() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { state = build(); save(); }
  state.cycle.fx ||= { ...DEFAULT_FX };
  stampFx(state);
  if (matrixError(state.cycle?.matrix)) { console.warn('Persisted matrix invalid – restoring default:', matrixError(state.cycle?.matrix)); state.cycle.matrix = structuredClone(DEFAULT_MATRIX); save(); }
  return state;
}
export function save() { _version++; try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(state)); } catch (e) { console.error('persist failed', e.message); } }
export function reset() { state = build(); save(); return state; }
export function replaceEmployees(emps) { state.emps = emps; stampFx(); save(); }
export function audit(user, action, detail) {
  state.audit.unshift({ id: state.seq++, at: new Date().toISOString(), by: user?.name || 'system', byId: user?.id, action, detail });
  if (state.audit.length > 2000) state.audit.length = 2000;
}
export { fitFactor };
