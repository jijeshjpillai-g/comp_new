// What the assistant knows about CompFlow itself: every screen, what it is for, and how to do each thing on it, by role.
// One place on purpose. A new screen, tab or action is added here, and test/guide.test.js fails until it is. Plain data, read by the browser and the server.
// Words in [square brackets] are labels on the screen: they are translated and shown in bold, and the test checks that the label exists.
const M = 'manager', H = 'hr', X = 'exec', B = 'board', E = 'employee', TEAM = [M, H, X, B], EDIT = ['planning', 'calibration'];

/**
 * The menu for each role, in the order of the review. Headings: '' none, then set up, plan, review, finish and any time.
 * tabs: the four that are always visible on a phone; the rest are under More.
 */
export const STEPS = { setup: 'Set up', plan: 'Plan pay', review: 'Review', finish: 'Finish', any: 'Any time' };
export const STEP_OF = { draft: 'setup', planning: 'plan', calibration: 'review', approval: 'review', finalized: 'finish', published: 'finish' };
const REVIEW = [['calibration', 'Calibration'], ['equity', 'Pay equity'], ['unusual', 'Unusual entries'], ['approvals', 'Approvals']], ANY = [['offcycle', 'Off-cycle changes'], ['mine', 'My rewards']], only = (l, ...keys) => l.filter(([k]) => keys.includes(k));
export const MENU_STEPS = {
  manager: { '': [['overview', 'Overview']], plan: [['worksheet', 'Worksheet'], ['budget', 'Budget'], ['scenario', 'Scenarios']], review: only(REVIEW, 'calibration', 'unusual', 'approvals'), finish: [['letters', 'Letters']], any: ANY },
  exec: { '': [['overview', 'Overview']], setup: [['rewards', 'Bonus and incentives'], ['scenario', 'Scenarios']], plan: [['budget', 'Budget']], review: REVIEW, finish: [['hr', 'Cycle & Governance'], ['letters', 'Letters']], any: ANY },
  hr: { '': [['overview', 'Overview']], setup: [['hr', 'HR Cockpit'], ['market', 'Market and ranges'], ['rewards', 'Bonus and incentives'], ['scenario', 'Scenarios']], plan: [['budget', 'Budget'], ['worksheet', 'Worksheet']], review: REVIEW, finish: [['letters', 'Letters'], ['fusion', 'Fusion'], ['audit', 'Audit']], any: ANY },
  board: { '': [['overview', 'Overview']], review: only(REVIEW, 'unusual', 'approvals'), finish: [['hr', 'Governance'], ['audit', 'Audit']], any: only(ANY, 'offcycle') },
  employee: { '': only(ANY, 'mine') },
};
export const TABS = { manager: ['overview', 'worksheet', 'approvals', 'budget'], exec: ['overview', 'approvals', 'budget', 'unusual'], hr: ['overview', 'hr', 'worksheet', 'approvals'], board: ['overview', 'approvals', 'hr', 'audit'], employee: ['mine'] };
export const MENU = Object.fromEntries(Object.entries(MENU_STEPS).map(([r, m]) => [r, Object.values(m).flat()]));
/** Stages when a screen can do its job. Not listed: always. roles: only these people see the mark, because the others only read the screen. */
const STAGES = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'];
export const USABLE = {
  worksheet: { on: EDIT }, calibration: { on: EDIT }, budget: { on: ['draft', 'planning', 'calibration'], roles: [M, H] }, unusual: { on: STAGES.slice(1) }, approvals: { on: ['planning', 'calibration', 'approval'] }, offcycle: { on: ['draft', 'planning', 'calibration'] },
  market: { on: STAGES.slice(0, 4) }, rewards: { on: STAGES.slice(0, 4), roles: [H] }, letters: { on: STAGES.slice(4) }, fusion: { on: STAGES.slice(4) }, mine: { on: STAGES.slice(4), letters: true },
};
/** Why a screen cannot be used now, or '' when it can. `letters`: whether HR has released them. */
export function notYet(key, role, { state, letters } = {}) {
  const x = USABLE[key]; if (!x || !state || (x.roles && !x.roles.includes(role))) return ''; if (x.letters) return x.on.includes(state) && letters ? '' : 'Opens when letters are released'; if (x.on.includes(state)) return '';
  return STAGES.indexOf(state) > STAGES.indexOf(x.on.at(-1)) ? 'Closed for this review' : x.on[0] === 'finalized' ? 'Opens when finalized' : 'Opens in Planning';
}
export const HR_TABS = [['cycle', 'Cycle', [H, X, B]], ['progress', 'Progress', [H, X]], ['exceptions', 'Exceptions', [H, X]], ['routes', 'Approval routes', [H]], ['eligibility', 'Eligibility', [H]], ['settings', 'Settings', [H]]];

/** Questions about figures. The server finds the answer (server/assistant.js); this is the wording offered and who may ask. */
export const QUESTIONS = {
  next: { q: 'What should I do next?', roles: TEAM }, here: { q: 'What can I do on this page?', roles: [...TEAM, E] },
  budget: { q: 'How much budget is left?', roles: TEAM }, over: { q: 'Which teams are over budget?', roles: TEAM }, status: { q: 'Who has not submitted yet?', roles: TEAM }, waiting: { q: 'What is waiting for my approval?', roles: TEAM },
  unplanned: { q: 'Who has not been planned yet?', roles: TEAM }, promotions: { q: 'Who is being promoted?', roles: TEAM }, flags: { q: 'Who has flags to review?', roles: TEAM }, low: { q: 'Which top performers are paid below the midpoint?', roles: TEAM }, stale: { q: 'Who has not had a raise for 18 months?', roles: TEAM },
  eligible: { q: 'Who is not eligible, and why?', roles: TEAM }, average: { q: 'What is the average merit by rating?', roles: TEAM }, count: { q: 'How many people are in each country?', roles: TEAM }, deadline: { q: 'When are worksheets due?', roles: TEAM }, unusual: { q: 'Is anything unusual?', roles: TEAM },
  equity: { q: 'What is the gender pay gap?', roles: [H, X] }, offcycle: { q: 'Are any off-cycle requests waiting?', roles: TEAM }, sessions: { q: 'Which calibration sessions are open?', roles: [M, H, X] }, letters: { q: 'Have the letters been released?', roles: [M, H, X] }, bonus: { q: 'What will bonuses and grants cost?', roles: [H, X] }, fusion: { q: 'What has been sent to Fusion?', roles: [H] },
};

/**
 * How to do each thing. First match wins, so specific tasks come first.
 * re: words that mean this task, matched after norm() in server/assistant.js (Arabic without hamza, teh marbuta as heh).
 * on: cycle stages when it is possible (left out: always). api: the server routes it covers.
 */
export const TASKS = {
  survey: { q: 'How do I upload a market survey?', roles: [H], page: 'market', on: ['draft', 'planning', 'calibration', 'approval'], re: /survey|مسح/, api: ['POST /api/market/import'], steps: ['Open [Market and ranges] and choose [Download template].', 'Put your survey figures in the file and save it as CSV UTF-8.', 'Choose [Upload a market survey], check the result, then choose [Use this survey].'] },
  awards: { q: 'How do I upload earlier awards?', roles: [H], page: 'rewards', on: ['draft', 'planning', 'calibration', 'approval'], re: /\bawards?\b|المنح السابقه/, api: ['POST /api/rewards/awards'], steps: ['Open [Bonus and incentives] and choose [Upload earlier awards].', 'Choose the CSV file and check the result.', 'Choose [Use these awards]. The file replaces the awards uploaded before.'] },
  leaver: { q: 'How do I record a leaver or a transfer?', roles: [H], page: 'rewards', on: EDIT, re: /leaver|transfer|(leav|left|quit)\w* .*(company|job)|مغادر|نقله|نقل موظف/, api: ['POST /api/rewards/events', 'DELETE /api/rewards/events/:id'], steps: ['Open [Bonus and incentives] and choose [Record a leaver or transfer].', 'Find the person, then set what happened and the date.', 'To undo it, choose [Remove] next to the entry.'] },
  plans: { q: 'How do I set up a bonus or incentive plan?', roles: [H], page: 'rewards', on: ['draft', 'planning', 'calibration'], re: /(bonus|incentive|grant|reward) .*plans?\b|plans? for (bonus|grant)|خطه (مكافا|حوافز|منح)/, api: ['POST /api/rewards/plans', 'DELETE /api/rewards/plans/:id', 'POST /api/rewards/samples'], steps: ['Open [Bonus and incentives]. With no plans yet, choose [Use the sample plans] or [Build your own].', 'Later, choose [Add a plan], or [Edit] next to a plan.', 'Set who is covered, the targets and the goals, then save. Plans are fixed once a worksheet is submitted.'] },
  ranges: { q: 'How do I change pay ranges?', roles: [H], page: 'market', on: ['draft', 'planning'], re: /(build|change|set|update|apply|edit) .*ranges?\b|pay ranges?\b|نطاقات/, api: ['POST /api/ranges'], steps: ['Open [Market and ranges], then choose a country and a job family.', 'Set the midpoint and the width, then choose [Build ranges] to see a preview.', 'Choose [Apply ranges] before any worksheet is submitted. Pay does not change, but guidelines do.'] },
  eligibility: { q: 'How do I change who is eligible?', roles: [H], page: 'hr/eligibility', on: ['draft', 'planning', 'calibration'], re: /eligib|takes? part|موهل|اهليه/, api: ['POST /api/eligibility'], steps: ['Open [HR Cockpit] and choose the [Eligibility] tab.', 'Choose [Add a rule] and set who is left out.', 'Choose [Preview and apply] to see who changes before you confirm.'] },
  routes: { q: 'How do I add an extra approval step?', roles: [H], page: 'hr/routes', re: /approval (routes?|rules?|steps?)|(extra|second|another) approv|مسار|خطوه موافقه/, api: ['POST /api/approval-rules/preview', 'PUT /api/cycle'], steps: ['Open [HR Cockpit] and choose the [Approval routes] tab.', 'Choose [Add a rule], then set the condition and who else has to approve.', 'Choose [Test the rules] to see what it affects today, then [Save rules].'] },
  settings: { q: 'How do I change the budget pool or the merit matrix?', roles: [H], page: 'hr/settings', re: /\bpool\b|matrix|exchange rate|settings?\b|policy rule|holdback|مصفوفه|وعاء|اسعار الصرف|الاعدادات/, api: ['PUT /api/cycle', 'POST /api/pool'], steps: ['Open [HR Cockpit] and choose the [Settings] tab.', 'Change the pool, the policy rules, the merit matrix or the exchange rates.', 'Save that section. Saving the pool splits every budget again, and is possible until the approval stage.'] },
  stage: { q: 'How do I move the cycle to the next stage?', roles: [H], page: 'hr', re: /(next|previous) stage|(move|advance|start|open|close) .*(cycle|stage|planning|review)|المرحله|الدوره (الي|التاليه)/, api: ['POST /api/cycle/transition'], steps: ['Open [HR Cockpit] and choose the [Cycle] tab.', 'Choose [Advance] or [Back], one stage at a time.', 'Moving back clears all sign-offs.'] },
  signoff: { q: 'How do I sign off the review?', roles: [X, H, B], page: 'hr', re: /sign(ing)?[ -]?off|توقيع|التوقيع/, api: ['POST /api/cycle/signoff'], steps: ['Wait until the top-level worksheet is approved.', 'Open the page below and choose [Sign off].'] },
  publish: { q: 'How do I publish to Fusion?', roles: [H], page: 'fusion', on: ['finalized'], re: /publish|fusion|نشر|فيوجن/, api: ['POST /api/fusion/push'], steps: ['Open [Fusion] and check the totals.', 'Choose [Publish to Fusion].', 'If lines are rejected, correct the cause in Fusion, then choose [Send the remaining changes].'] },
  release: { q: 'How do I release the letters?', roles: [H], page: 'letters', on: ['finalized', 'published'], re: /(release|withdraw|send|issue) .*letters?|اصدار .*خطاب|اصدر .*خطاب/, api: ['POST /api/letters/release'], steps: ['Open [Letters] and choose [Release letters].', 'Fill in the company name and who signs.', 'Confirm. Everyone can then see their own letter.'] },
  myletter: { q: 'Where is my pay letter?', roles: [M, H, X, E], page: 'mine', re: /\bmy .*(letter|statement|rewards?)\b|خطابي|خطاب راتبي|مكافاتي/, steps: ['Open [My rewards]. Your statement and letter appear there after HR releases them.', 'Choose [Open the letter] to read or print it.'] },
  print: { q: 'How do I print my team’s letters?', roles: [M, H, X], page: 'letters', re: /print|letters?\b|طباعه|اطبع|خطابات/, steps: ['Open [Letters] and choose the language.', 'Choose [Print all], or [Statement] to open one person.'] },
  decide: { q: 'How do I decide an off-cycle request?', roles: TEAM, page: 'offcycle', re: /(decide|approve|refuse|reject) .*(off-?cycle|request)|(البت في|اعتماد|رفض) .*(طلب|خارج الدوره)/, api: ['POST /api/offcycle/:id/decide'], steps: ['Open [Off-cycle changes]. Requests for you are under [Waiting for you].', 'Choose [Approve] or [Refuse]. You cannot decide your own request.'] },
  request: { q: 'How do I request an off-cycle raise?', roles: [M, H, X], page: 'offcycle', on: ['draft', 'planning', 'calibration'], re: /off-?cycle|outside the (review|cycle)|خارج الدوره/, api: ['POST /api/offcycle', 'DELETE /api/offcycle/:id'], steps: ['Open [Off-cycle changes] and choose [Request a change].', 'Find the person, choose the change and give a reason.', 'Choose [Send for approval]. A manager above the person and HR both have to approve.', 'You can take back your own request with [Withdraw].'] },
  session: { q: 'How do I start a calibration session?', roles: [H], page: 'calibration', on: EDIT, re: /(start|create|new|open|close) .*(session|calibration)|جلسه/, api: ['POST /api/calibration', 'POST /api/calibration/:id/close'], steps: ['Open [Calibration] and choose [New session].', 'Choose the organization and the grades.', 'When everyone agrees, choose [Close session] to apply or discard the changes.'] },
  calibrate: { q: 'How do I change someone’s rating?', roles: [M, H], page: 'calibration', on: EDIT, re: /calibrat|ratings?\b|potential|معاير|تقييم/, api: ['POST /api/calibration/:id/move'], steps: ['Open [Calibration] and choose an open session.', 'Choose [Change] next to the person and propose a new rating or potential.', 'HR applies the changes when the session closes.'] },
  gap: { q: 'How do I close a pay gap?', roles: [H], page: 'equity', on: EDIT, re: /pay gap|equity|فجوه|المساواه/, api: ['POST /api/equity/fix', 'POST /api/equity/clear'], steps: ['Open [Pay equity] and select the groups with a gap.', 'Choose [Suggest a fix] and set the limits.', 'Check the people and the cost, then choose [Apply adjustments].'] },
  scenario: { q: 'How do I compare what-if costs?', roles: [M, H, X], page: 'scenario', re: /scenario|what[ -]if|simulat|سيناريو|ماذا لو/, steps: ['Open [Scenarios] and move the sliders for merit and promotion.', 'Compare the cost with the current plan. Nothing is saved.'] },
  exceptions: { q: 'How do I find policy exceptions?', roles: [H, X], page: 'hr/exceptions', re: /exception|استثناء/, steps: ['Open the page below. It lists every entry outside the policy.', 'Filter by severity, or choose the manager to open the worksheet.'] },
  audit: { q: 'How do I see who changed something?', roles: [H, B], page: 'audit', re: /audit|who (changed|did|edited)|history|تدقيق|من غير/, steps: ['Open [Audit]. It lists the latest 200 changes, newest first.', 'Type a name or an action in the search box to filter.'] },
  standin: { q: 'How do I choose a stand-in while I am away?', roles: [M], page: 'approvals', re: /stand-?in|delegat|\baway\b|vacation|holiday|on leave|بديل|تفويض|غياب|اجازه/, api: ['POST /api/delegations', 'DELETE /api/delegations/:id'], steps: ['Open [Approvals] and choose [Choose a stand-in].', 'Find a manager, set the dates and choose [Confirm].', 'You can end it early with [End].'] },
  remind: { q: 'How do I remind managers?', roles: [M, H, X], page: 'overview', on: ['planning', 'calibration'], re: /remind|chase|nudge|تذكير|اذكر/, api: ['POST /api/reminders'], steps: ['Open [Overview]. Under [Organizations], choose [Remind] next to a manager.', 'HR and executives can also remind everyone at once, on the [Progress] tab.'] },
  returning: { q: 'How do I send a worksheet back?', roles: TEAM, page: 'approvals', re: /(send|give) .*back|\breturn|reject|اعاده|ارجاع/, api: ['POST /api/nodes/:id/return'], steps: ['Open [Approvals] and choose [Return] next to the worksheet.', 'Write the reason. The manager sees it and can edit the worksheet again.'] },
  approve: { q: 'How do I approve worksheets?', roles: TEAM, page: 'approvals', re: /approv|اعتماد|اعتمد|الموافقه علي|اوافق/, api: ['POST /api/nodes/:id/approve', 'POST /api/approvals/approve'], steps: ['Open [Approvals] and choose a worksheet to check it.', 'Choose [Approve]. For several at once, select them and choose [Approve selected].', 'Sub-teams have to be approved first, and you cannot approve your own pay.'] },
  note: { q: 'How do I write a note for a raise?', roles: [M, H], page: 'worksheet', on: EDIT, re: /\bnotes?\b|justif|ملاحظه|مبرر/, api: ['PUT /api/worksheet/:id/:emp'], steps: ['Open [Worksheet] and choose the person’s name.', 'Choose [Draft a note]. CompFlow fills in the facts.', 'Add your own reason, then choose [Save note].'] },
  model: { q: 'How do I plan with a model?', roles: [M, H], page: 'worksheet', on: EDIT, re: /\bmodels?\b|نموذج/, api: ['POST /api/worksheet/:id/model', 'POST /api/models', 'DELETE /api/models/:id'], steps: ['Open [Worksheet] and choose [Models].', 'Set a merit % for each rating and check the result.', 'Apply it to the team. You can save the model to use it again.'] },
  upload: { q: 'How do I plan in a spreadsheet?', roles: [M, H], page: 'worksheet', on: EDIT, re: /spreadsheet|excel|\bcsv\b|upload|import|export|جدول بيانات|اكسل|رفع ملف/, api: ['POST /api/worksheet/:id/import'], steps: ['Open [Worksheet] and choose [Export] to download it.', 'Edit the file and save it as CSV UTF-8.', 'Choose [Upload]. The file is checked before anything changes.'] },
  comment: { q: 'How do I comment on a worksheet?', roles: TEAM, page: 'worksheet', re: /comment|attach|تعليق|اعلق|مرفق/, api: ['POST /api/worksheet/:id/comments'], steps: ['Open the worksheet and choose [Comments].', 'Write your comment. Everyone who can open the worksheet can read it.'] },
  split: { q: 'How do I split my budget?', roles: [M, H], page: 'budget', on: ['draft', 'planning', 'calibration'], re: /budget|allocat|الميزانيه/, api: ['PUT /api/budget/:id'], steps: ['Open [Budget]. Each sub-manager has a row.', 'Type the new amounts, then choose [Save allocation].', 'What you do not pass down stays with your direct reports.'] },
  promote: { q: 'How do I promote someone?', roles: [M, H], page: 'worksheet', on: EDIT, re: /promot|ترقيه|ارقي/, api: ['PUT /api/worksheet/:id/:emp'], steps: ['Open [Worksheet] and find the person.', 'Choose the new grade in [Promo →] and the raise in [Promo %].', 'Changes save by themselves.'] },
  score: { q: 'How do I enter a bonus score or a grant?', roles: [M, H], page: 'worksheet', on: EDIT, re: /bonus|\bgrants?\b|مكافاه|منحه/, api: ['PUT /api/worksheet/:id/:emp'], steps: ['Open [Worksheet] and find the person.', 'Type the score in [Bonus score %], or the grant in [Grant %].', 'These columns appear only when people on the team are in a plan.'] },
  payment: { q: 'How do I give a one-time payment?', roles: [M, H], page: 'worksheet', on: EDIT, re: /lump|one-?time|دفعه|مبلغ مقطوع/, api: ['PUT /api/worksheet/:id/:emp'], steps: ['Open [Worksheet] and find the person.', 'Type the amount in [Lump], in the person’s currency.', 'Changes save by themselves.'] },
  submit: { q: 'How do I submit my worksheet?', roles: [M, H], page: 'worksheet', on: EDIT, re: /submi|finish|send .*worksheet|ارسال|ارسل|تقديم/, api: ['POST /api/worksheet/:id/submit'], steps: ['Open [Worksheet] and choose [Review and submit].', 'Fix anything listed under [Fix before submitting].', 'Choose [Submit]. The worksheet is then locked unless it is returned.'] },
  raise: { q: 'How do I give someone a raise?', roles: [M, H], page: 'worksheet', on: EDIT, re: /raise|increase|merit|guideline|salary|\bgive\b|زياده|ارفع|اعط|امنح|زد /, api: ['PUT /api/worksheet/:id/:emp', 'POST /api/worksheet/:id/apply-guidelines'], steps: ['Open [Worksheet] and find the person.', 'Type the raise in [Merit %]. [Apply guidelines] fills in the suggested raise for everyone without one.', 'Changes save by themselves. Watch [Remaining] to stay within budget.'] },
  messages: { q: 'How do I clear my messages?', roles: TEAM, page: 'overview', re: /messages?|notif|رسايل/, api: ['POST /api/notices/:id/read'], steps: ['Open [Overview]. Messages are near the top when you have any.', 'Choose [Dismiss] or [Dismiss all].'] },
  look: { q: 'How do I switch to Arabic or dark mode?', roles: [...TEAM, E], page: null, re: /arabic|english|language|dark|light mode|theme|العربيه|الانجليزيه|اللغه|الداكن|الفاتح/, steps: ['Use [Language] and the [Light] or [Dark] switch at the top of the page.', 'On a phone, first open the options button at the top.'] },
};
/** Routes that change something but have nothing to explain, with the reason. */
export const NO_GUIDE = { 'POST /api/ask': 'the assistant itself', 'POST /api/reset': 'sample data only, no button', 'POST /api/fusion/pull': 'no button yet', 'POST /api/worksheet/:id/clear': 'no button yet', 'POST /api/nodes/:id/reopen-subtree': 'no button yet' };

/** Every screen: what it is for, and what the assistant offers there (figures first, then how-to). HR sections are hr/<tab>. */
export const SCREENS = {
  overview: { name: 'Overview', what: 'The whole picture for your organization: stage, budget, spending and progress.', asks: ['next', 'budget', 'over', 'status', 'deadline', 'average', 'remind', 'messages'] },
  worksheet: { name: 'Worksheet', what: 'Plan raises, promotions and payments for a team, then submit them.', asks: ['unplanned', 'flags', 'low', 'raise', 'promote', 'submit', 'note', 'model', 'upload', 'payment', 'score', 'comment', 'promotions'] },
  approvals: { name: 'Approvals', what: 'Worksheets that need your decision.', asks: ['waiting', 'unusual', 'approve', 'returning', 'standin'] },
  budget: { name: 'Budget', what: 'See the budget and split it between sub-managers.', asks: ['budget', 'over', 'split', 'settings'] },
  unusual: { name: 'Unusual entries', what: 'Entries that differ from similar ones and deserve a second look.', asks: ['unusual', 'flags', 'average', 'note', 'returning'] },
  calibration: { name: 'Calibration', what: 'Compare ratings across teams and agree changes together.', asks: ['sessions', 'calibrate', 'session'] },
  equity: { name: 'Pay equity', what: 'Check whether people in comparable jobs are paid the same.', asks: ['equity', 'gap', 'low'] },
  market: { name: 'Market and ranges', what: 'Compare pay with the market and rebuild pay ranges.', asks: ['low', 'survey', 'ranges'] },
  rewards: { name: 'Bonus and incentives', what: 'Bonus and long-term incentive plans, forecasts and grants.', asks: ['bonus', 'plans', 'leaver', 'awards'] },
  offcycle: { name: 'Off-cycle changes', what: 'Raises, promotions and payments that cannot wait for the annual review.', asks: ['offcycle', 'request', 'decide'] },
  scenario: { name: 'Scenarios', what: 'Try different merit and promotion pools before you commit.', asks: ['scenario', 'budget', 'average'] },
  letters: { name: 'Letters', what: 'Pay letters and statements for a team.', asks: ['letters', 'print', 'release'] },
  statement: { name: 'Statement', what: 'One person’s total rewards: pay, bonus and awards.', asks: ['letters', 'print'] },
  letter: { name: 'Letter', what: 'A pay letter, ready to print.', asks: ['print', 'myletter', 'look'] },
  mine: { name: 'My rewards', what: 'Your own pay letter and statement, once HR releases them.', asks: ['myletter', 'look'] },
  fusion: { name: 'Fusion', what: 'Send approved pay changes to Oracle Fusion and follow the result.', asks: ['fusion', 'publish'] },
  audit: { name: 'Audit', what: 'Who changed what, and when.', asks: ['audit', 'next'] },
  hr: { name: 'HR Cockpit', what: 'Move the review through its stages and sign it off.', asks: ['deadline', 'status', 'stage', 'signoff'] },
  'hr/progress': { name: 'Progress', what: 'Which managers have submitted, and who needs a reminder.', asks: ['status', 'over', 'remind'] },
  'hr/exceptions': { name: 'Exceptions', what: 'Every entry outside the policy.', asks: ['flags', 'unusual', 'exceptions'] },
  'hr/routes': { name: 'Approval routes', what: 'Decide when a worksheet needs more than one approval.', asks: ['routes', 'status'] },
  'hr/eligibility': { name: 'Eligibility', what: 'Decide who takes part in the review.', asks: ['eligible', 'eligibility', 'count'] },
  'hr/settings': { name: 'Settings', what: 'The budget pool, policy rules, merit matrix and exchange rates.', asks: ['settings', 'budget'] },
};
export const ROLE_NAMES = { manager: 'Managers', hr: 'HR', exec: 'Executives', board: 'The Compensation Committee', employee: 'Everyone' };
const item = (k) => QUESTIONS[k] || TASKS[k];
export const wording = (k) => item(k).q;
export const may = (k, role) => item(k).roles.includes(role);
/** 'worksheet/E123' -> 'worksheet', 'hr/routes' -> 'hr/routes'. */
export const screenOf = (path) => { const [a, b] = String(path || '').split('/'); return a === 'hr' && b && b !== 'cycle' ? `hr/${b}` : a; };
const LINKED = { worksheet: [M, H, X, B], statement: [M, H, X], letter: [M, H, X, E] };   // opened from another screen, not always in the menu
export const maySee = (key, role) => { const [a, b] = key.split('/'); return b ? HR_TABS.some(([k, , r]) => k === b && r.includes(role)) : MENU[role].some(([k]) => k === a) || !!LINKED[a]?.includes(role); };
/** What to offer someone on a screen. */
export const offers = (key, role) => SCREENS[key].asks.filter((k) => may(k, role));
export const pageName = (key, role) => (MENU[role].find(([k]) => k === key) || [0, SCREENS[key].name])[1];
