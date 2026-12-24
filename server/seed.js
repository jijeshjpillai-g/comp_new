// Deterministic synthetic workforce used in demo ("mock Fusion") mode.
function rng(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); }

const FAMILIES = [
  { name: 'Engineering', mult: 1.15, titles: ['Software Engineer', 'Senior Engineer', 'Staff Engineer'] },
  { name: 'Sales', mult: 1.0, titles: ['Account Executive', 'Sales Specialist', 'Solutions Consultant'] },
  { name: 'Finance', mult: 0.95, titles: ['Financial Analyst', 'Accountant', 'FP&A Partner'] },
  { name: 'People', mult: 0.9, titles: ['HR Partner', 'Recruiter', 'Total Rewards Analyst'] },
  { name: 'Operations', mult: 0.85, titles: ['Operations Analyst', 'Program Manager', 'Support Lead'] },
];
export const GRADE_MID = { 1: 42000, 2: 52000, 3: 65000, 4: 82000, 5: 102000, 6: 128000, 7: 160000, 8: 205000, 9: 280000 };
const LOCS = [['US', 1.0, 'USD'], ['UK', 0.88, 'GBP'], ['IN', 0.35, 'INR'], ['DE', 0.92, 'EUR']];
export const FX = { USD: 1, GBP: 0.79, INR: 83, EUR: 0.92 }; // local units per 1 USD
const FN = ['Aarav', 'Maya', 'Liam', 'Sofia', 'Noah', 'Priya', 'Ethan', 'Chloe', 'Arjun', 'Emma', 'Lucas', 'Zara', 'Omar', 'Hana', 'Diego', 'Nora', 'Kenji', 'Ava', 'Ravi', 'Isla', 'Mateo', 'Leah', 'Ivan', 'Anya'];
const LN = ['Sharma', 'Patel', 'Nguyen', 'Garcia', 'Smith', 'Kim', 'Okafor', 'Muller', 'Rossi', 'Khan', 'Silva', 'Brown', 'Tanaka', 'Singh', 'Cohen', 'Lopez', 'Ivanov', 'Das', 'Young', 'Meyer'];

export function generate(seed = 42) {
  // PRNG is created per call so the same seed always yields the identical workforce (reset is reproducible).
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const normal = () => (r() + r() + r() + r() - 2) / 0.58; // ~N(0,1)
  const emps = []; let seq = 1000;
  const perfDraw = () => { const x = r(); return x < 0.04 ? 1 : x < 0.15 ? 2 : x < 0.65 ? 3 : x < 0.92 ? 4 : 5; };
  function make(managerId, grade, title, family, forceF) {
    const id = 'E' + ++seq;
    const loc = pick(LOCS), gender = forceF ?? (r() < 0.42 ? 'F' : 'M');
    const mid = Math.round((GRADE_MID[grade] * family.mult * loc[1] * FX[loc[2]]) / 100) * 100; // local currency
    const compa = Math.min(1.28, Math.max(0.74, 1 + normal() * 0.09 - (gender === 'F' && grade < 8 ? 0.035 : 0)));
    const tenure = Math.max(0.1, r() * 9);
    const hire = new Date(Date.UTC(2026, 3, 1) - tenure * 365 * 864e5);
    const li = new Date(Date.UTC(2026, 3, 1) - (3 + Math.floor(r() * 20)) * 30 * 864e5);
    const e = {
      id, name: `${pick(FN)} ${pick(LN)}`, title, family: family.name, grade, country: loc[0], currency: loc[2], gender,
      managerId, mid, min: Math.round(mid * 0.8), max: Math.round(mid * 1.2),
      salary: Math.round((mid * compa) / 10) * 10, perf: perfDraw(), potential: pick(['Low', 'Medium', 'Medium', 'High']),
      hireDate: hire.toISOString().slice(0, 10), lastIncreaseDate: li.toISOString().slice(0, 10),
      marketP50: Math.round(mid * (0.96 + r() * 0.12)),
      // identifiers a real Fusion pull would populate
      fusion: { personId: 300000000000000 + seq, personNumber: String(seq), assignmentId: 100000000000000 + seq, assignmentNumber: 'E' + seq, salaryBasisName: 'Annual Salary' },
    };
    e.eligible = true;
    if (tenure < 0.5) { e.eligible = false; e.ineligibleReason = 'Hired within last 6 months'; }
    emps.push(e); return e;
  }
  const ceo = make(null, 9, 'Chief Executive Officer', FAMILIES[2], 'F'); ceo.eligible = false; ceo.ineligibleReason = 'Executive – Board comp committee'; ceo.perf = 4; ceo.name = 'Elena Voss'; ceo.salary = ceo.mid;
  const svpNames = [['Engineering', 0], ['Sales', 1], ['Finance', 2], ['Operations', 4]];
  for (const [fam, fi] of svpNames) {
    const f = FAMILIES[fi]; const svp = make(ceo.id, 8, `SVP ${fam}`, f);
    for (let d = 0; d < 2 + Math.floor(r() * 2); d++) {
      const dir = make(svp.id, 7, `Director, ${f.name}`, f);
      for (let m = 0; m < 2 + Math.floor(r() * 2); m++) {
        const mg = make(dir.id, 6, `Manager, ${f.name}`, f);
        for (let i = 0; i < 4 + Math.floor(r() * 4); i++) make(mg.id, 2 + Math.floor(r() * 4), pick(f.titles), f);
      }
      for (let i = 0; i < 2; i++) make(dir.id, 4, pick(f.titles), f); // some ICs reporting directly to directors
    }
  }
  // People team under CHRO (HR partner persona) – reports to CEO
  const chro = make(ceo.id, 8, 'Chief People Officer', FAMILIES[3], 'F'); chro.name = 'Marcus Hale'; chro.gender = 'M';
  const hrm = make(chro.id, 6, 'Manager, Total Rewards', FAMILIES[3]);
  for (let i = 0; i < 4; i++) make(hrm.id, 3 + (i % 3), pick(FAMILIES[3].titles), FAMILIES[3]);
  const cfo = emps.find((e) => e.title === 'SVP Finance'); cfo.title = 'Chief Financial Officer'; cfo.name = 'Daniel Okoro';
  return emps;
}
