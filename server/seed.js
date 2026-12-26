// Deterministic SYNTHETIC workforce shaped like a multi-brand GCC retail group (not real company data).
//   UAE: Group CEO > division heads per brand > regional > area > store managers > store staff, plus group functions.
//   Other GCC: Group CEO > Country MD > regional > area > store managers > multi-brand store staff.
function rng(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); }

export const COUNTRIES = {
  AE: { cur: 'AED', pay: 1.0, nat: 0.10, name: 'UAE', ar: 'الإمارات', cities: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Al Ain', 'Ajman'] },
  SA: { cur: 'SAR', pay: 1.0, nat: 0.35, name: 'KSA', ar: 'السعودية', cities: ['Riyadh', 'Jeddah', 'Dammam', 'Makkah', 'Madinah'] },
  QA: { cur: 'QAR', pay: 1.12, nat: 0.15, name: 'Qatar', ar: 'قطر', cities: ['Doha', 'Al Wakrah', 'Al Rayyan'] },
  KW: { cur: 'KWD', pay: 1.1, nat: 0.25, name: 'Kuwait', ar: 'الكويت', cities: ['Kuwait City', 'Hawalli', 'Salmiya'] },
  BH: { cur: 'BHD', pay: 0.9, nat: 0.30, name: 'Bahrain', ar: 'البحرين', cities: ['Manama', 'Riffa', 'Muharraq'] },
  OM: { cur: 'OMR', pay: 0.9, nat: 0.40, name: 'Oman', ar: 'عُمان', cities: ['Muscat', 'Salalah', 'Sohar'] },
};
/** Made-up Fusion salary basis ids, one per country. */
export const SALARY_BASIS_ID = Object.fromEntries(Object.keys(COUNTRIES).map((c, i) => [c, 300000000900001 + i]));
/** Illustrative nationalisation targets (share of headcount that are nationals) – configure per real policy. */
export const NATIONALISATION_TARGET = { AE: 0.10, SA: 0.35, QA: 0.15, KW: 0.25, BH: 0.30, OM: 0.40 };
// AED annual BASIC salary at range midpoint by grade
export const GRADE_MID = { 1: 24000, 2: 30000, 3: 42000, 4: 60000, 5: 84000, 6: 120000, 7: 180000, 8: 300000, 9: 600000 };
// local currency units per 1 AED (pegs: USD 3.6725; SAR 3.75; QAR 3.64; KWD ~0.307; BHD 0.376; OMR 0.3845)
export const FX = { AED: 1, SAR: 1.0208, QAR: 0.991, KWD: 0.0835, BHD: 0.1024, OMR: 0.1047 };

const FAM = { 'Store Operations': 1.0, Merchandising: 1.1, Technology: 1.25, Finance: 1.05, People: 1.0, Marketing: 1.05, 'Supply Chain': 0.95, Hospitality: 0.95, 'E-commerce': 1.2, Legal: 1.15, Executive: 1 };
const HQ_FAMILIES = ['Merchandising', 'Marketing', 'Finance', 'Supply Chain'];
const TITLES = { Merchandising: ['Buyer', 'Merchandise Planner', 'Visual Merchandiser'], Marketing: ['Marketing Executive', 'Brand Analyst', 'CRM Specialist'], Finance: ['Financial Analyst', 'Accountant', 'Payables Specialist'], 'Supply Chain': ['Logistics Planner', 'Inventory Analyst', 'Warehouse Coordinator'], People: ['HR Partner', 'Recruiter', 'Total Rewards Analyst', 'Payroll Specialist'], Technology: ['Software Engineer', 'Data Analyst', 'Support Engineer', 'Solutions Architect'], Legal: ['Legal Counsel', 'Compliance Analyst', 'Paralegal'], 'E-commerce': ['Digital Product Owner', 'Content Specialist', 'Fulfilment Analyst'], Hospitality: ['Guest Services Executive', 'Facilities Coordinator'] };

const NAT_M = [['Ahmed', 'أحمد'], ['Mohammed', 'محمد'], ['Khalid', 'خالد'], ['Omar', 'عمر'], ['Yousef', 'يوسف'], ['Hassan', 'حسن'], ['Ali', 'علي'], ['Rashid', 'راشد'], ['Salem', 'سالم'], ['Faisal', 'فيصل']];
const NAT_F = [['Fatima', 'فاطمة'], ['Aisha', 'عائشة'], ['Noura', 'نورة'], ['Layla', 'ليلى'], ['Mariam', 'مريم'], ['Sara', 'سارة'], ['Huda', 'هدى'], ['Maha', 'مها'], ['Latifa', 'لطيفة'], ['Reem', 'ريم']];
const NAT_L = [['Al Mansoori', 'المنصوري'], ['Al Harbi', 'الحربي'], ['Al Thani', 'آل ثاني'], ['Al Sabah', 'الصباح'], ['Al Khalifa', 'آل خليفة'], ['Al Balushi', 'البلوشي'], ['Al Qahtani', 'القحطاني'], ['Al Nuaimi', 'النعيمي'], ['Al Otaibi', 'العتيبي'], ['Al Zaabi', 'الزعابي']];
const EXP_M = ['Rahul', 'John', 'Ramon', 'Sunil', 'Ravi', 'Arjun', 'Noel', 'Tariq', 'Imran', 'Dev', 'Joseph', 'Karim'];
const EXP_F = ['Priya', 'Maria', 'Anita', 'Joy', 'Lakshmi', 'Grace', 'Sana', 'Rosa', 'Divya', 'Nadia', 'Elena', 'Mary'];
const EXP_L = ['Sharma', 'Nair', 'Santos', 'Khan', 'Reyes', 'Patel', 'Fernandes', 'Hussain', 'Singh', "D'Souza", 'Iyer', 'Cruz', 'Malik', 'Thomas', 'Gupta', 'Das', 'Ali', 'Perera', 'Menon', 'Haddad'];
const BRANDS = [['Max', 25], ['Splash', 15], ['Lifestyle', 12], ['Babyshop', 14], ['Home Centre', 12], ['Shoemart', 8], ['Emax', 8], ['Fitness First', 3]];

// headcounts at the reference size of 26,000 (scaled proportionally for smaller totals)
const REF = 26000;
const UNITS = [
  { name: 'Finance', kind: 'hq', family: 'Finance', head: 'Chief Financial Officer', hc: 300, country: 'AE' },
  { name: 'People', kind: 'hq', family: 'People', head: 'Chief People Officer', hc: 250, country: 'AE' },
  { name: 'Technology', kind: 'hq', family: 'Technology', head: 'Chief Technology Officer', hc: 400, country: 'AE' },
  { name: 'Marketing', kind: 'hq', family: 'Marketing', head: 'Chief Marketing Officer', hc: 150, country: 'AE' },
  { name: 'Legal', kind: 'hq', family: 'Legal', head: 'General Counsel', hc: 100, country: 'AE' },
  { name: 'Supply Chain', kind: 'sites', family: 'Supply Chain', head: 'Head of Supply Chain', hc: 600, hq: 0.1, site: 'Warehouse', country: 'AE' },
  ...[['Max', 1900], ['Splash', 1100], ['Lifestyle', 1300], ['Babyshop', 900], ['Home Centre', 1100], ['Shoemart', 700], ['Emax', 650]].map(([n, hc]) => ({ name: n, kind: 'sites', brand: n, family: 'Store Operations', head: `Division Head, ${n}`, hc, hq: 0.06, site: 'Store', country: 'AE' })),
  { name: 'Hospitality & Leisure', kind: 'sites', brand: 'Fitness First', family: 'Hospitality', head: 'Division Head, Hospitality & Leisure', hc: 800, hq: 0.08, site: 'Club', country: 'AE' },
  { name: 'Styli & E-commerce', kind: 'hq', family: 'E-commerce', head: 'Division Head, Styli & E-commerce', hc: 250, country: 'AE' },
  ...[['SA', 7000], ['QA', 3000], ['KW', 2700], ['BH', 1500], ['OM', 1300]].map(([c, hc]) => ({ name: COUNTRIES[c].name, kind: 'sites', multi: true, family: 'Store Operations', head: `Managing Director, ${COUNTRIES[c].name}`, hc, hq: 0.05, site: 'Store', country: c })),
];

export function generate(seed = 42, total = REF) {
  if (total < 2000) throw new Error('total must be >= 2000');
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const normal = () => (r() + r() + r() + r() - 2) / 0.58;
  const wpick = (list) => { let x = r() * list.reduce((s, b) => s + b[1], 0); for (const [n, w] of list) if ((x -= w) < 0) return n; return list[0][0]; };
  const emps = []; let seq = 1000;
  const perfDraw = () => { const x = r(); return x < 0.04 ? 1 : x < 0.15 ? 2 : x < 0.65 ? 3 : x < 0.92 ? 4 : 5; };
  const REFDATE = Date.UTC(2026, 11, 1);

  function make(o) {
    const id = 'E' + ++seq, c = COUNTRIES[o.country], g = o.grade, cur = c.cur;
    const natP = Math.min(0.95, c.nat * (o.country === 'SA' || o.country === 'OM' ? 1 : g <= 2 ? 0.4 : g <= 4 ? 0.9 : 1.2));
    const national = r() < natP;
    const female = r() < (o.family === 'People' ? 0.55 : g <= 3 ? 0.4 : g <= 5 ? 0.33 : g <= 7 ? 0.28 : 0.2);
    let name, nameAr;
    if (national) { const f = pick(female ? NAT_F : NAT_M), l = pick(NAT_L); name = `${f[0]} ${l[0]}`; nameAr = `${f[1]} ${l[1]}`; }
    else { name = `${pick(female ? EXP_F : EXP_M)} ${pick(EXP_L)}`; }
    const small = FX[cur] < 0.5, mu = small ? 10 : 100, su = small ? 1 : 10;
    const mid = Math.round((GRADE_MID[g] * (FAM[o.family] || 1) * c.pay * FX[cur]) / mu) * mu;
    const compa = Math.min(1.28, Math.max(0.74, 1 + normal() * 0.09 - (female && g < 8 ? 0.03 : 0) + (national ? 0.02 : 0)));
    const salary = Math.round((mid * compa) / su) * su;
    const frontlineExpat = g <= 2 && !national;
    const tenure = 0.15 + Math.pow(r(), 1.6) * 9;
    const hire = new Date(REFDATE - tenure * 365 * 864e5);
    const liD = new Date(Math.max(hire.getTime(), Date.UTC(2026, 3, 1) - (3 + Math.floor(r() * 20)) * 30 * 864e5));
    const e = {
      id, name, nameAr, title: o.title, family: o.family, grade: g, country: o.country, legislation: o.country, currency: cur, gender: female ? 'F' : 'M',
      nationality: national ? 'National' : 'Expat', managerId: o.mgr, division: o.division, brand: o.brand || '', site: o.site || '',
      mid, min: Math.round(mid * 0.8), max: Math.round(mid * 1.2), salary,
      housing: frontlineExpat ? 0 : Math.round((salary * 0.25) / su) * su, transport: Math.round((salary * (frontlineExpat ? 0.08 : 0.1)) / su) * su, accommodationProvided: frontlineExpat,
      perf: perfDraw(), potential: pick(['Low', 'Medium', 'Medium', 'High']),
      hireDate: hire.toISOString().slice(0, 10), lastIncreaseDate: liD.toISOString().slice(0, 10),
      marketP50: Math.round(mid * (0.96 + r() * 0.12)),
      fusion: { personId: 300000000000000 + seq, personNumber: String(seq), assignmentId: 100000000000000 + seq, assignmentNumber: 'E' + seq, salaryBasisId: SALARY_BASIS_ID[o.country], salaryBasisName: `${o.country} Annual Salary` },
      eligible: true,
    };
    if (tenure < 0.5) { e.eligible = false; e.ineligibleReason = 'Hired within last 6 months'; }
    emps.push(e); return e;
  }

  const ceo = make({ mgr: null, grade: 9, title: 'Group Chief Executive Officer', family: 'Executive', country: 'AE', division: 'Group' });
  ceo.eligible = false; ceo.ineligibleReason = 'Executive – Board comp committee'; ceo.name = 'Khalid Al Rahma'; ceo.nameAr = 'خالد الرحمة'; ceo.gender = 'M'; ceo.perf = 4; ceo.salary = ceo.mid;

  function hqTeam(head, u, h, famList) {
    if (h <= 0) return;
    if (h < 6) { for (let i = 0; i < h; i++) make({ mgr: head.id, grade: 4, title: pick(TITLES[famList[0]]), family: famList[0], country: u.country, division: u.name }); return; }
    const mgrC = Math.max(1, Math.ceil(h / 9)), dirC = Math.ceil(mgrC / 4), ic = h - mgrC - dirC;
    const dirs = Array.from({ length: dirC }, () => make({ mgr: head.id, grade: 7, title: `Director, ${u.name}`, family: famList[0], country: u.country, division: u.name }));
    const mgrs = Array.from({ length: mgrC }, (_, i) => { const f = famList[i % famList.length]; return make({ mgr: dirs[Math.floor(i / 4)].id, grade: 6, title: `Manager, ${f}`, family: f, country: u.country, division: u.name }); });
    for (let i = 0; i < ic; i++) { const m = mgrs[i % mgrC]; make({ mgr: m.id, grade: 3 + Math.floor(r() * 3), title: pick(TITLES[m.family]), family: m.family, country: u.country, division: u.name }); }
    return mgrs;
  }
  function stores(head, u, S) {
    const n = Math.max(2, Math.round(S / 17)), areas = Math.ceil(n / 8), regions = Math.ceil(areas / 5);
    const staffTotal = S - regions - areas - n, base = Math.floor(staffTotal / n), extra = staffTotal - base * n;
    const cities = COUNTRIES[u.country].cities, site = u.site || 'Store';
    const regs = Array.from({ length: regions }, (_, i) => make({ mgr: head.id, grade: 7, title: `Regional Manager, ${u.name}`, family: u.family, country: u.country, division: u.name, site: `Region ${i + 1}` }));
    const ars = Array.from({ length: areas }, (_, i) => make({ mgr: regs[Math.floor(i / 5)].id, grade: 6, title: `Area Manager, ${u.name}`, family: u.family, country: u.country, division: u.name, site: `Area ${i + 1}` }));
    for (let i = 0; i < n; i++) {
      const brand = u.brand || wpick(BRANDS), st = `${brand} ${pick(cities)} ${site} ${i + 1}`;
      const o = { country: u.country, division: u.name, brand, site: st, family: u.family };
      const sm = make({ ...o, mgr: ars[Math.floor(i / 8)].id, grade: 5, title: `${site} Manager, ${brand}` });
      const k = base + (i < extra ? 1 : 0);
      for (let j = 0; j < k; j++) {
        let grade, title;
        if (j === 0) { grade = 4; title = `Assistant ${site} Manager`; }
        else if (j <= (k >= 10 ? 2 : 1)) { grade = 3; title = 'Team Leader'; }
        else if (r() < 0.3) { grade = 2; title = 'Senior Sales Associate'; }
        else { grade = 1; title = r() < 0.2 ? 'Cashier' : 'Sales Associate'; }
        make({ ...o, mgr: sm.id, grade, title });
      }
    }
  }

  // scale headcounts so they sum to exactly `total`
  const hcs = UNITS.map((u) => Math.max(40, Math.round((u.hc * (total - 1)) / (REF - 1))));
  const big = UNITS.findIndex((u) => u.name === 'KSA'); hcs[big] += total - 1 - hcs.reduce((a, b) => a + b, 0);

  UNITS.forEach((u, i) => {
    const hc = hcs[i];
    const head = make({ mgr: ceo.id, grade: 8, title: u.head, family: u.family, country: u.country, division: u.name, brand: u.brand });
    const rest = hc - 1; let h = u.kind === 'hq' ? rest : Math.round(rest * (u.hq ?? 0.07)); let S = rest - h;
    if (S < 60) { h += S; S = 0; }
    const famList = u.kind === 'hq' ? [u.family] : u.family === 'Store Operations' || u.family === 'Hospitality' ? HQ_FAMILIES : [u.family];
    const mgrs = hqTeam(head, u, h, famList);
    if (u.name === 'People' && mgrs?.length) mgrs[0].title = 'Manager, Total Rewards';
    if (S) stores(head, u, S);
  });
  if (emps.length !== total) throw new Error(`seed produced ${emps.length}, expected ${total}`);
  return emps;
}
