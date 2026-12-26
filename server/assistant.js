// The assistant: recognises a fixed set of questions in English or Arabic and answers from CompFlow's own figures. It is not an AI model,
// it changes nothing, stores nothing, and looks only at people the asker may already open. Method: docs/ASSISTANT_METHODS.md.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import { fullMonths } from './rules-math.js';
import { unusual } from './unusual.js';
import { view as equityView } from './equity.js';
import { COUNTRIES } from './seed.js';
import { list as offcycleList } from './offcycle.js';
import { list as sessionList } from './calibration.js';
import { view as plansView } from './plans.js';
import { notices } from './team.js';
import { MENU, QUESTIONS, TASKS, SCREENS, ROLE_NAMES, may, maySee, offers, screenOf } from '../web/guide.js';
import { AR } from '../web/i18n.js';

const { S, T, fail, row, own, statusOf } = svc.shared;
const int = (n) => Math.round(n).toLocaleString('en-US'), pc = (n) => `${Math.round(n * 10) / 10}%`, word = (s) => ({ t: s });
/** One spelling for comparing: lower case, no Arabic vowel marks, one form of alef, yeh, teh marbuta and hamza carriers, Latin digits. */
export const norm = (s) => String(s).toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}%' -]/gu, ' ').replace(/\s+/g, ' ').trim();

/* ---------------- understanding ---------------- */
const TERMS = { compa: "compa(-| )?ratio|نسبه المقارنه", guideline: 'guidelines?|merit matrix|الارشادات|الارشادات', merit: 'merit( increase)?|زياده الاستحقاق|الاستحقاق', market: 'market median|p50|market pay|وسيط السوق', range: 'pay range|range midpoint|midpoint|نطاق الراتب|منتصف النطاق', flag: 'flags?|a flag|التنبيه|التنبيهات', calibration: 'calibration|المعايره', holdback: 'hold ?back|الاحتياطي', equity: 'equity adjustments?|تعديل المساواه' };
const DEFINE = Object.entries(TERMS).map(([k, re]) => [k, new RegExp(`^(what (is|are|does|do)|explain|define|ما (هو|هي|معني|المقصود ب)|ما|اشرح)( an?| the| meant by)? ?(${re})( mean)?$`)]);
const HELP = /^(help|hi|hello|hey)$|(what|who) (can|do|are) (i|you) (do|help|ask)?.*(here|this (page|screen))|^what (can|do) you (do|help)|^what can i ask|(what is|explain|about|how does|help with) this (page|screen)|^(مساعده|ساعدني|مرحبا)$|(هذه|بهذه) (الصفحه|الشاشه)/;
const NEXT = /what (should|must|do) i (need to |have to )?do\b|(what('s| is)|do) next\b|my (tasks|to-?do)|ماذا (علي ان )?افعل|المطلوب مني|مهامي/;
const HOW = /^(how (do|can|to|should|could|does|would)|where (do|can|is|are|to)|can i|could i|am i able|show me how|(please |can you )?help me|open|go to|take me to|steps)\b|^(كيف|اين|هل (يمكنني|استطيع)|افتح|اذهب)/;
const GO = /^(open|go to|take me to|افتح|اذهب)/, MINE = /\bmy (own )?(new )?(pay|salary|raise|bonus|letter|increase|merit|rewards?|grade|rating|award|grant)\b|\bmy manager\b|راتبي|زيادتي|مكافاتي|خطابي|تقييمي|منحتي/;
/** First match wins, so the more specific questions come first. */
const TOPICS = [
  ['action', /^(please |can you |could you |i want to |let'?s )*(give|set|approve|submit|promote|change|reject|return|clear|delete|remove|apply|release|publish|advance|((increase|raise) .*(by|to) )|(add|enter) )|^(اعط|ارفع|زد |اعتمد|وافق|قدم |غير |احذف|ارجع|امنح|رق )/],
  ['mine', MINE],
  ['letters', /letters?\b|الخطابات/],
  ['offcycle', /off-?cycle|خارج الدوره/],
  ['fusion', /fusion|فيوجن/],
  ['deadline', /\bwhen\b|deadline|due date|which stage|what stage|stage are we|موعد|متي|اي مرحله/],
  ['unusual', /unusual|\bodd\b|outlier|anomal|strange|suspicious|غير معتاد|غير المعتاد|غريب|شاذ/],
  ['sessions', /calibrat|\bsessions?\b|معاير|جلسات/],
  ['bonus', /bonus|incentive|\bgrants?\b|مكافا|حوافز|منح/],
  ['equity', /pay (gap|equity)|gender|\bwom[ae]n\b|\bmen\b|nationalit|equity|فجوه|المساواه|بين الجنسين/],
  ['waiting', /waiting (for|on) (me|my)|\bmy (approval|decision)|(can|should|must|do) i (need to )?approve|to approve|بانتظاري|بانتظار (موافقتي|قراري)|موافقتي|قراري/],
  ['over', /over ?(their |the |its |his |her )?budget|overspen|exceed\w* .*budget|(تجاوز|فوق).*ميزاني/],
  ['status', /submi|still (open|working)|returned|progress|behind|who is late|\blate\b|لم (يقدم|يرسل|تقدم|ترسل)|التقدم|متاخر/],
  ['unplanned', /(\b(not|without|no|missing)|n't) .*(plan|entry|entries)|unplanned|not planned|to plan|لم (يخطط|تخطط)|بدون تخطيط|غير مخطط/],
  ['promotions', /promot|ترقي/],
  ['eligible', /eligib|left out|excluded|موهل|مستبعد/],
  ['stale', /(\b(no|not|without|last|since)|n't) .*(increase|raise)|\d+ (months|years)|لم يحصل.*زياد|اخر زياد/],
  ['average', /average|\bavg\b|by rating|per rating|متوسط/],
  ['low', /(below|under|low|less|behind) .*(midpoint|market|range|compa|paid)|underpaid|low paid|paid (low|less|below)|retention|at risk|(دون|اقل من|تحت) .*(السوق|المنتصف|منتصف|النطاق)/],
  ['flags', /(above|over|outside|below|exceed\w*) .*(guideline|policy|cap|limit|range)|flag|exception|attention|issue|problem|ارشاد|تنبيه|استثناء|مشكل/],
  ['budget', /budget|spen[dt]|remaining|\bleft\b|\bcosts?\b|ميزاني|انفاق|متبقي|المتبقي|تكلفه/],
  ['count', /how many|headcount|team size|كم عدد|عدد الموظفين|كم موظف/],
];
let nameFor = null, names = null, vocab = null;
/** Full names in both languages -> ids. Rebuilt only when the workforce is replaced. */
function directory() {
  if (nameFor === S().emps) return names; names = new Map(); vocab = new Set(['saudi', 'arabia', 'united', 'arab', 'emirates', 'pay', 'compa', 'merit', 'oracle', 'fusion']); const put = (n, id) => { const k = norm(n || ''); if (!k) return; if (!names.has(k)) names.set(k, []); names.get(k).push(id); };
  for (const e of S().emps) { put(e.name, e.id); put(e.nameAr, e.id); put(e.id, e.id); for (const w of norm(`${e.title} ${e.division} ${e.family} ${e.brand || ''}`).split(' ')) vocab.add(w); }
  for (const c of Object.values(COUNTRIES)) for (const w of norm(c.name).split(' ')) vocab.add(w); nameFor = S().emps; return names;
}
function findPeople(q) {
  const all = directory(), w = q.replace(/'s\b/g, '').split(' '), hit = new Set();
  for (let n = 5; n >= 1 && !hit.size; n--) for (let i = 0; i + n <= w.length; i++) { const k = w.slice(i, i + n).join(' '); if (n > 1 || /^e\d+$/.test(k)) for (const id of all.get(k) || []) hit.add(id); }
  return [...hit];
}
/** Something that looks like a name or an employee number but matched nobody the asker may see. */
const looksNamed = (raw) => { directory(); if (/\bE\d{3,}\b/i.test(raw)) return true; for (const [, a, b] of raw.replace(/^\s*\S+/, '').matchAll(/(?=\b([A-Z][a-z]+) ([A-Z][\w'-]+))/g)) if (![a, b].some((x) => vocab.has(norm(x)) || vocab.has(norm(x).replace(/s$/, '')))) return true; return false; };
function filtersIn(q) {
  const f = {}, m = (re) => q.match(re), out = [];
  const r = m(/\b(?:rated|ratings?|rating of) ?(?:is )?([1-5])\b|تقييم(?:هم|ه)? ([1-5])/); if (r) { f.perf = [Number(r[1] || r[2])]; out.push({ k: 'rating', v: r[1] || r[2] }); } else if (/top (performer|talent|people)|best performer|high performer|المتميز|افضل الموظفين/.test(q)) { f.perf = [4, 5]; out.push({ k: 'rating', v: '4–5' }); }
  const g = m(/\b(?:grade |g)([1-9])\b|درجه ([1-9])/); if (g) { f.grade = Number(g[1] || g[2]); out.push({ k: 'grade', v: 'G' + f.grade }); }
  for (const [id, c] of Object.entries(COUNTRIES)) if (new RegExp(`(^| )(ال|وال|ب|في )?(${norm(c.name)}|${norm(c.ar || c.name)})( |$)`).test(q) || (id === 'AE' && /\buae\b|\bemirates\b/.test(q)) || (id === 'SA' && /\bsaudi\b|\bksa\b/.test(q))) { f.country = id; out.push({ k: 'country', v: c.name, ar: c.ar }); break; }
  for (const d of svc.divisions()) if (!(f.country && norm(COUNTRIES[f.country].name) === norm(d)) && ` ${q} `.includes(` ${norm(d)}${d === 'People' ? ' division' : ''} `)) { f.division = d; out.push({ k: 'division', v: d }); break; }
  const mo = m(/(\d{1,3}) ?(?:months?|شهر)/), y = m(/(\d{1,2}) ?(?:years?|سن)/); if (mo || y) f.months = mo ? Number(mo[1]) : Number(y[1]) * 12; else if (/\ba year\b|\bone year\b|منذ سنه|منذ عام/.test(q)) f.months = 12;
  return { f, out };
}
const taskIn = (q) => Object.keys(TASKS).find((k) => TASKS[k].re.test(q)) || null;
/** The longest screen name in the question, in either language. */
const screenIn = (q) => Object.keys(SCREENS).map((k) => [k, [SCREENS[k].name, AR[SCREENS[k].name], ...Object.values(MENU).flat().filter(([m]) => m === k).map(([, l]) => l)].filter(Boolean).map(norm).filter((n) => ` ${q} `.includes(` ${n} `)).sort((a, b) => b.length - a.length)[0]]).filter(([, n]) => n).sort((a, b) => b[1].length - a[1].length)[0]?.[0] || null;
export function understand(raw) { const q = norm(raw), d = DEFINE.find(([, re]) => re.test(q)); if (d) return { q, topic: 'define', term: d[0] }; if (HELP.test(q)) return { q, topic: 'here' }; if (NEXT.test(q)) return { q, topic: 'next' };
  if (HOW.test(q)) { const at = screenIn(q); if (at && GO.test(q)) return { q, topic: 'here', at }; const how = taskIn(q); if (how && how !== 'myletter' && MINE.test(q)) return { q, topic: 'mine' }; if (how) return { q, topic: 'how', how }; if (at) return { q, topic: 'here', at }; }
  return { q, topic: TOPICS.find(([, re]) => re.test(q))?.[0] || null }; }

/* ---------------- answers ---------------- */
const MAX = 20, link = (mgrId) => `worksheet/${mgrId}`;
const who = (e, mgrId = e.managerId) => ({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, href: link(mgrId) });
const P = ['person', 'Employee'], W = ['person', 'Manager'];
/** say: [key, values]; the screen holds the sentences in both languages. */
const reply = (topic, say, { cols = [], rows = [], total = rows.length, page = null, checked = 0, what = 'people', more = [] } = {}) => ({ topic, say, cols, rows: rows.slice(0, MAX), total, page, checked, what, more });

const ANSWER = {
  budget({ c, orgs }) { const d = svc.dashboard(c.scope, c.u), k = d.kpi, left = k.budget - k.projected; return reply('budget', [[left < -0.5 ? 'budgetOver' : 'budget', { budget: int(k.budget), projected: int(k.projected), left: int(Math.abs(left)) }], ['entered', { x: int(k.planned) }]], { cols: [W, ['n', 'Budget (AED)'], ['n', 'Projected (AED)']], rows: orgs.children.map((o) => [{ ...who(T().byId.get(o.id), o.id) }, int(o.budget), int(o.projected)]), page: 'overview', checked: k.headcount, more: ['over', 'average'] }); },
  over({ sheets, w }) { const list = sheets.map((id) => ({ id, budget: E.directBudget(S().budgets, T(), id), spend: spend(id) })).filter((x) => x.spend > x.budget + 0.5).sort((a, b) => b.spend - b.budget - a.spend + a.budget); return reply('over', [[list.length ? 'over' : 'overNone', { n: int(list.length) }]], { cols: [W, ['n', 'Over by (AED)'], ['n', 'Budget (AED)']], rows: list.map((x) => [w(x.id), int(x.spend - x.budget), int(x.budget)]), page: 'overview', checked: sheets.length, what: 'sheets', more: ['budget', 'unusual'] }); },
  status({ sheets, w }) { const open = sheets.filter((id) => !['submitted', 'approved'].includes(statusOf(id))), done = sheets.filter((id) => statusOf(id) === 'approved').length; return reply('status', [['status', { open: int(open.length), all: int(sheets.length), sent: int(sheets.length - open.length - done), done: int(done) }]], { cols: [W, ['text', 'Status']], rows: open.map((id) => [w(id), word(statusOf(id).replace('_', ' '))]), page: 'overview', checked: sheets.length, what: 'sheets', more: ['deadline', 'unplanned'] }); },
  waiting({ c }) { const all = svc.approvals(c.u, 5000).items.filter((x) => x.canApprove), ready = all.filter((x) => !x.waitingOn); return reply('waiting', [[all.length ? 'waiting' : 'waitingNone', { n: int(all.length), ready: int(ready.length) }]], { cols: [W, ['n', 'Spend (AED)'], ['n', 'Budget (AED)'], ['n', 'Flags']], rows: all.map((x) => [who(T().byId.get(x.id), x.id), int(x.spend), int(x.budget), int(x.flags)]), page: 'approvals', checked: all.length, what: 'sheets', more: ['unusual', 'status'] }); },
  unplanned({ people }) { const el = people.filter((x) => x.eligible), l = el.filter((e) => { const i = S().inputs[e.id]; return !i || (i.merit === undefined && !i.promoTo && !i.lump); }); return reply('unplanned', [['unplanned', { n: int(l.length), all: int(el.length) }]], { cols: [P, ['n', 'Rating'], ['text', 'Manager']], rows: l.map((e) => [who(e), String(e.perf), name(e.managerId)]), page: 'worksheet', checked: el.length, more: ['budget', 'low'] }); },
  promotions({ people }) { const l = people.filter((e) => e.eligible && row(e).r.promoAmt > 0); return reply('promotions', [[l.length ? 'promotions' : 'promotionsNone', { n: int(l.length), cost: int(l.reduce((a, e) => a + row(e).r.promoAmt / (e.fx || 1), 0)) }]], { cols: [P, ['text', 'Grade'], ['n', 'Total increase']], rows: l.map((e) => [who(e), `G${e.grade} → G${row(e).r.newGrade}`, pc(row(e).r.totalPct)]), page: 'worksheet', checked: people.length, more: ['flags', 'budget'] }); },
  flags({ people }) { const l = people.map((e) => [e, row(e).flags]).filter(([, f]) => f.length).sort((a, b) => Number(b[1].some((x) => x.severity === 'error')) - Number(a[1].some((x) => x.severity === 'error'))); return reply('flags', [[l.length ? 'flags' : 'flagsNone', { n: int(l.length) }]], { cols: [P, ['flag', 'Issue']], rows: l.map(([e, f]) => [who(e), { flags: f.map(({ code, p, msg, needsNote }) => ({ code, p, msg, needsNote })) }]), page: 'worksheet', checked: people.length, more: ['unusual', 'over'] }); },
  low({ people, text }) { const by = /market|السوق/.test(text) ? 'Market' : /range|النطاق/.test(text) && !/midpoint|منتصف/.test(text) ? 'Range' : 'Mid', at = (e) => (by === 'Market' ? (e.marketP50 ? e.salary / e.marketP50 / 0.9 : 9) : by === 'Range' ? e.salary / e.min : e.salary / e.mid / 0.9), l = people.filter((e) => e.eligible && at(e) < 1).sort((a, b) => at(a) - at(b)); return reply('low', [['low' + by, { n: int(l.length), all: int(people.length) }]], { cols: [P, ['n', 'Rating'], ['n', 'Compa'], ['n', 'Pay vs market'], ['n', 'Merit %']], rows: l.map((e) => [who(e), String(e.perf), (e.salary / e.mid).toFixed(2), e.marketP50 ? pc((e.salary / e.marketP50) * 100) : '–', S().inputs[e.id]?.merit === undefined ? '–' : pc(S().inputs[e.id].merit)]), page: 'worksheet', checked: people.length, more: ['stale', 'unplanned'] }); },
  stale({ people, f }) { const n = f.months ?? 12, on = S().cycle.effectiveDate, l = people.filter((e) => e.lastIncreaseDate && fullMonths(e.lastIncreaseDate, on) >= n).sort((a, b) => a.lastIncreaseDate.localeCompare(b.lastIncreaseDate)); return reply('stale', [['stale', { n: int(l.length), m: String(n), on }]], { cols: [P, ['n', 'Rating'], ['text', 'Last increase'], ['n', 'Months']], rows: l.map((e) => [who(e), String(e.perf), e.lastIncreaseDate, String(fullMonths(e.lastIncreaseDate, on))]), page: 'worksheet', checked: people.length, more: ['low', 'average'] }); },
  eligible({ people }) { const l = people.filter((e) => !e.eligible), why = new Map(); for (const e of l) why.set(e.ineligibleReason, (why.get(e.ineligibleReason) || 0) + 1); return reply('eligible', [[l.length ? 'eligibility' : 'eligibilityNone', { n: int(l.length), all: int(people.length) }], ...[...why].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => ['reason', { why: word(k), n: int(n) }])], { cols: [P, ['text', 'Reason'], ['text', 'Hired']], rows: l.map((e) => [who(e), word(e.ineligibleReason), e.hireDate]), page: 'worksheet', checked: people.length, more: ['count', 'unplanned'] }); },
  average({ people }) {
    const el = people.filter((e) => e.eligible && S().inputs[e.id]?.merit !== undefined), of = (l) => { const pay = l.reduce((a, e) => a + E.salB(e), 0); return pay ? l.reduce((a, e) => a + (E.salB(e) * row(e).r.merit) / 100, 0) / pay * 100 : 0; };
    return reply('average', [[el.length ? 'average' : 'averageNone', { x: pc(of(el)), n: int(el.length) }]], { cols: el.length ? [['text', 'Rating'], ['n', 'Employees'], ['n', 'Average merit']] : [], rows: el.length ? [5, 4, 3, 2, 1].map((p) => { const g = el.filter((e) => e.perf === p); return [`${p}`, int(g.length), g.length ? pc(of(g)) : '–']; }) : [], page: 'overview', checked: people.length, more: ['budget', 'unusual'] });
  },
  count({ people }) { const el = people.filter((e) => e.eligible).length, by = new Map(); for (const e of people) by.set(e.country, (by.get(e.country) || 0) + 1); return reply('count', [['count', { n: int(people.length), el: int(el) }]], { cols: [['text', 'Country'], ['n', 'Employees']], rows: [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => [{ en: COUNTRIES[c]?.name || c, ar: COUNTRIES[c]?.ar }, int(n)]), page: 'overview', checked: people.length, more: ['eligible', 'average'] }); },
  deadline() { const c = S().cycle, tl = c.timeline || {}, i = store.STATES.indexOf(c.state); return reply('deadline', [['deadline', { state: word(c.state), on: c.effectiveDate }]], { cols: [['text', 'Stage'], ['text', 'Date']], rows: [['Planning opens', 'planningOpens', 1], ['Worksheets due', 'managersDue', 1], ['Calibration', 'calibration', 2], ['Approvals due', 'approvalsDue', 3], ['Payroll cut-off', 'payrollCutoff', 5]].filter(([, k, s]) => tl[k] && s >= i).map(([l, k]) => [word(l), tl[k]]), page: null, checked: 0, more: ['status', 'waiting'] }); },
  unusual({ c }) { const x = unusual({ scope: c.scope }, c.u); return reply('unusual', [[x.total ? 'unusual' : 'unusualNone', { n: int(x.total) }]], { cols: [P, ['unusual', 'Why it stands out']], rows: x.items.map((i) => [{ ...(i.emp || i.mgr), href: link(i.mgr.id) }, { unusual: { code: i.code, p: i.p } }]), total: x.total, page: 'unusual', checked: x.planned, more: ['flags', 'over'] }); },
  offcycle({ c }) { const l = offcycleList(c.u).items.filter((x) => x.status === 'waiting'), mine = l.filter((x) => x.canDecide).length; return reply('offcycle', [[l.length ? 'offcycle' : 'offcycleNone', { n: int(l.length), mine: int(mine) }]], { cols: [P, ['text', 'Change'], ['text', 'Status']], rows: l.sort((a, b) => Number(b.canDecide) - Number(a.canDecide)).map((x) => [{ id: x.empId, name: x.name, nameAr: x.nameAr, title: x.title, href: 'offcycle' }, word({ raise: 'Raise', promotion: 'Promotion', payment: 'One-time payment' }[x.kind]), word(x.canDecide ? 'Waiting for you' : 'waiting')]), page: 'offcycle', more: ['decide', 'request'] }); },
  sessions({ c }) { const l = sessionList(c.u).sessions.filter((x) => !x.closedAt); return reply('sessions', [[l.length ? 'sessions' : 'sessionsNone', { n: int(l.length) }]], { cols: [['text', 'Session'], ['text', 'Organization'], ['n', 'People'], ['n', 'Changed']], rows: l.map((x) => [x.name, { en: x.scope.name, ar: x.scope.nameAr }, int(x.people), int(x.changed)]), page: 'calibration', more: ['calibrate', 'session'] }); },
  letters() { return reply('letters', [[lettersOut() ? 'lettersYes' : 'lettersNo', {}]], { page: 'letters', more: ['release', 'print', 'myletter'] }); },
  bonus({ c }) { const v = plansView(c.u), on = v.plans.filter((p) => p.active), sum = (kind, k) => on.filter((p) => p.kind === kind).reduce((a, p) => a + p[k], 0); return reply('bonus', [on.length ? ['bonus', { f: int(sum('bonus', 'amount')), tg: int(sum('bonus', 'target')), g: int(sum('lti', 'amount')) }] : ['bonusNone', {}]], { cols: [['text', 'Plan'], ['n', 'People'], ['n', 'At target'], ['n', 'Forecast or granted']], rows: on.map((p) => [p.name, int(p.people), int(p.target), int(p.amount)]), page: 'rewards', more: ['plans', 'budget'] }); },
  fusion({ c }) { const f = svc.fusionStatus(c.u), l = f.load; return reply('fusion', [f.started || f.published ? ['fusion', { all: int(f.changes), ok: int(l.accepted), bad: int(l.rejected), wait: int(l.waiting + l.sending) }] : ['fusionNone', { all: int(f.changes) }]], { page: 'fusion', more: ['publish', 'stage'] }); },
  equity({ c }) {
    if (!['hr', 'exec'].includes(c.u.role)) return reply('equity', [['equityNo', {}]]); const v = equityView({}, c.u), a = v.today.adjusted, n = v.groups.filter((g) => g.status === 'gap').length;
    return reply('equity', [a ? ['equity', { gap: pc(Math.abs(a.gap)), dir: word(a.gap < 0 ? 'less' : 'more'), lo: pc(a.lo), hi: pc(a.hi) }] : ['equityFew', {}], ['equityGroups', { n: int(n), all: int(v.groups.length) }]], { page: 'equity', checked: v.today.n[0] + v.today.n[1], more: ['average', 'low'] });
  },
};
const spend = (id) => E.round2(T().reports(id).reduce((a, x) => { const e = T().byId.get(x); return a + (e.eligible ? row(e).r.budgetBase : 0); }, 0)), name = (id) => { const e = T().byId.get(id); return { en: e.name, ar: e.nameAr }; };
function onePerson(e) {
  const { r, input, flags } = row(e), g = E.guidelineFor(S().cycle.matrix, e), say = [['person', { who: { en: e.name, ar: e.nameAr }, title: e.title, grade: 'G' + e.grade, perf: String(e.perf), compa: (e.salary / e.mid).toFixed(2) }]];
  if (!e.eligible) say.push(['personOut', { why: word(e.ineligibleReason) }]); else {
    say.push(['personGuide', { min: pc(g[0]), max: pc(g[2]) }]); say.push(input.merit === undefined && !r.promoAmt && !r.lump ? ['personNone', {}] : ['personPlan', { m: pc(r.merit), total: pc(r.totalPct) }]); if (r.promoAmt) say.push(['personPromo', { g: 'G' + r.newGrade }]); if (r.lump) say.push(['personLump', { x: r.lump.toLocaleString('en-US'), cur: e.currency }]);
  }
  return reply('person', say, { cols: flags.length ? [P, ['flag', 'Issue']] : [], rows: flags.length ? [[who(e), { flags: flags.map(({ code, p, msg, needsNote }) => ({ code, p, msg, needsNote })) }]] : [], page: link(e.managerId), checked: 1, more: ['flags', 'low'] });
}
/* ---------------- help with CompFlow itself (web/guide.js) ---------------- */
const lettersOut = () => !!S().cycle.letters && ['finalized', 'published'].includes(S().cycle.state);
/** Someone without a team gets help with their own page only. */
const roleOf = (u) => (u.role === 'manager' && !T().isMgr(u.id) ? 'employee' : u.role);
const names_ = (roles) => ({ ts: roles.map((r) => ROLE_NAMES[r]) });
/** How to do something, and whether this person can do it now. */
function howTo(k, u, role) {
  const x = TASKS[k], state = S().cycle.state, mine = ['submitted', 'approved'].includes(statusOf(u.id)), say = [], no = !x.roles.includes(role) ? ['howNo', { who: names_(x.roles) }] : k === 'signoff' && T().reports(T().root).includes(u.id) ? ['howStake', {}] : k === 'standin' && u.actor ? ['howActing', {}] : null;
  if (no) return { ...reply('how', [no]), how: null };
  if (x.on && !x.on.includes(state)) say.push(['howLater', { on: { ts: x.on }, state: word(state) }]); else if (x.on && x.page === 'worksheet' && role === 'manager' && mine) say.push(['howLocked', { s: word(statusOf(u.id)) }]);
  if (k === 'myletter') say.push([lettersOut() ? 'lettersYes' : 'lettersNo', {}]); return { ...reply('how', say, { page: x.page }), how: k };
}
/** What is waiting for this person now: [what, how many, page]. Their own worksheet first. */
export function todo(u) {
  const role = roleOf(u), t = T(), state = S().cycle.state, out = [], add = (k, n, page) => { if (n) out.push({ k, n, page }); }; if (role === 'employee') return out;
  const edit = ['planning', 'calibration'].includes(state), final = ['finalized', 'published'].includes(state), st = role !== 'board' && t.isMgr(u.id) ? statusOf(u.id) : null, sheet = role === 'manager' ? 'worksheet' : link(u.id);
  if (edit && st && !['submitted', 'approved'].includes(st)) {
    const left = t.reports(u.id).filter((id) => { const e = t.byId.get(id), i = S().inputs[id]; return e.eligible && (!i || (i.merit === undefined && !i.promoTo && !i.lump)); }).length, fix = svc.blockers(u.id).blockers.length;
    add('returned', st === 'returned' ? 1 : 0, sheet); add('plan', left, sheet); add('fix', fix, sheet); add('submit', left || fix ? 0 : 1, sheet);
  }
  add('approve', svc.approvals(u, 5000).items.filter((x) => x.canApprove && !x.waitingOn).length, 'approvals'); add('decide', offcycleList(u).items.filter((x) => x.canDecide).length, 'offcycle');
  if (role !== 'board') add('calibrate', sessionList(u).sessions.filter((x) => x.canMove).length, 'calibration');
  if (role === 'hr' && edit) add('chase', svc.progress(u).filter((x) => !['submitted', 'approved'].includes(x.status)).length, 'hr/progress');
  if (state === 'approval' && role !== 'manager' && statusOf(t.root) === 'approved' && !t.reports(t.root).includes(u.id) && !(S().cycle.signoffs || []).some((x) => x.id === u.id)) add('sign', 1, 'hr');
  if (role === 'hr') { add('publish', state === 'finalized' ? 1 : 0, 'fusion'); add('release', final && !S().cycle.letters ? 1 : 0, 'letters'); }
  add('messages', notices(u).total, 'overview'); return out;
}
/** The screen someone is on, and the worksheet, budget or team open there. Anything unknown counts as their first page. */
function placeOf(page, role) {
  const key = typeof page === 'string' && page.length < 80 ? screenOf(page) : '', known = Object.hasOwn(SCREENS, key) && maySee(key, role), arg = known && ['worksheet', 'overview', 'budget', 'letters'].includes(key) ? page.split('/')[1] : null; return { key: known ? key : MENU[role][0][0], arg: arg || null };
}
const TEAM_HERE = /\b(this|that|their) (team|worksheet|manager|org\w*)\b|هذا (الفريق|المدير)|هذه (الورقه|الجهه)/;
const TAKES = { budget: ['team'], unusual: ['team'], over: ['team', 'country', 'division'], status: ['team', 'country', 'division'], waiting: [], deadline: [], equity: [], offcycle: [], sessions: [], letters: [], bonus: [], fusion: [] }, EVERY = ['team', 'rating', 'grade', 'country', 'division'];

export function ask({ q, page }, u) {
  if (typeof q !== 'string' || !q.trim()) fail(400, 'Type a question'); if (q.length > 300) fail(400, 'A question can have at most 300 characters');
  const role = roleOf(u), at = placeOf(page, role), a = answer(q, u, role, at); return { ...a, page: a.page && maySee(screenOf(a.page), role) ? a.page : null, more: a.more.filter((k) => may(k, role)) };
}
function answer(q, u, role, at) {
  const t = T(), { q: text, topic, term, how, at: asked } = understand(q), tips = offers(at.key, role).slice(0, 5), few = tips.slice(0, 3);
  if (topic === 'define') return reply('define', [['term.' + term, {}]], { more: few });
  if (topic === 'here') { const key = asked || at.key; if (!maySee(key, role)) return reply('here', [['howNo', { who: names_(Object.keys(MENU).filter((r) => r !== 'employee' && maySee(key, r))) }]], { more: few }); return { ...reply('here', [], { page: asked, more: offers(key, role) }), screen: key }; }
  if (topic === 'next') { if (role === 'employee') return reply('teamOnly', [['teamOnly', {}]], { more: tips }); const l = todo(u); return { ...reply('next', [[l.length ? 'next' : 'nextNone', { n: int(l.length) }]], { more: few }), todo: l }; }
  if (topic === 'how') { const a = howTo(how, u, role); return { ...a, more: few.filter((k) => k !== how) }; }
  if (topic === 'action') { const k = taskIn(text), a = k && howTo(k, u, role); return a ? { ...a, topic: 'action', say: [[a.how ? 'actionHow' : 'action0', {}], ...a.say], more: few } : reply('action', [['action', {}]], { page: MENU[role][0][0], more: few }); }
  if (topic === 'mine') return reply('mine', [['mine', {}]], { page: 'mine', more: few });
  if (role === 'employee') return reply('teamOnly', [['teamOnly', {}]], { more: tips });
  const all = t.subtree(u.scope), seen = new Set(all), found = findPeople(text);
  if (found.some((id) => own(id, u)) && !found.some((id) => seen.has(id) && !own(id, u))) return reply('mine', [['mine', {}]], { page: 'mine', more: few });
  const mayAsk = found.filter((id) => seen.has(id) && !own(id, u)).map((id) => t.byId.get(id)); if (mayAsk.length === 1) return onePerson(mayAsk[0]);
  if (mayAsk.length) return reply('several', [['several', { n: int(mayAsk.length) }]], { cols: [P, ['text', 'Employee ID'], ['text', 'Manager']], rows: mayAsk.map((e) => [who(e), e.id, name(e.managerId)]), checked: all.length });
  if (found.length || looksNamed(q)) return reply('nobody', [['nobody', {}]], { more: few });
  if (!topic) return reply('unknown', [['unknown', {}]], { more: tips });
  if (!may(topic, role)) return reply(topic, [topic === 'equity' ? ['equityNo', {}] : ['howNo', { who: names_(QUESTIONS[topic].roles) }]], { more: few });
  const { f, out } = filtersIn(text), takes = TAKES[topic] || EVERY; let scope = u.scope;
  if (at.arg && TEAM_HERE.test(text) && t.byId.has(at.arg) && t.isMgr(at.arg) && (at.arg === u.scope || seen.has(at.arg))) { const m = t.byId.get(at.arg); if (takes.includes('team')) scope = m.id; out.unshift({ k: 'team', v: m.name, ar: m.nameAr }); }
  const inside = scope === u.scope ? all : t.subtree(scope), fits = (e) => (!f.perf || f.perf.includes(e.perf)) && (!f.grade || e.grade === f.grade) && (!f.country || e.country === f.country) && (!f.division || e.division === f.division);
  const people = inside.filter((id) => !own(id, u)).map((id) => t.byId.get(id)).filter(fits), sheets = [scope, ...inside.filter((id) => t.isMgr(id))].filter((id) => (!f.country || t.byId.get(id).country === f.country) && (!f.division || t.byId.get(id).division === f.division)).sort((a, b) => t.byId.get(b).grade - t.byId.get(a).grade);
  const a = ANSWER[topic]({ c: { u, scope }, people, sheets, f, text, orgs: topic === 'budget' ? svc.orgTree(scope, u, 1) : null, w: (id) => who(t.byId.get(id), id) });
  return { ...a, filters: out.filter((x) => takes.includes(x.k)), ignored: out.filter((x) => !takes.includes(x.k)) };
}
/** What the chat shows before a question: what this screen is for, what is waiting, and what to ask. */
export const start = (u, page) => { const role = roleOf(u), { key } = placeOf(page, role); return { role, screen: key, more: offers(key, role), todo: todo(u) }; };
