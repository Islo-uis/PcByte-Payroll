/* =================================================================
   INTERNET — subscription management with SMS / email automation
   UI preview: subscribers, plans, billing, automation rules,
   message templates and an outbox. Nothing leaves the browser:
   "sending" writes to the outbox and marks it delivered. The gateway
   and scheduler come later with the backend. Data: state.isp.
   ================================================================= */
var ispFilter = { q: '', status: 'all', bill: 'unpaid', chan: 'all', msg: 'all', area: 'all', plan: 'all', sort: 'name', billQ: '', billSort: 'due', msgQ: '', msgSort: 'new' };
var ispTplId = null, ispPreviewSub = null;
var ISP_VARS = ['first_name', 'name', 'account', 'plan', 'amount', 'balance', 'due_date', 'period', 'days_late', 'suspend_date', 'reference', 'install_date', 'company', 'pay_link', 'area', 'total_due', 'soa_link'];
var ISP_TRIGGERS = {
  issued: { label: 'Bill is issued', offset: -10 },
  before_due: { label: 'Days before the due date' },
  on_due: { label: 'On the due date', offset: 0 },
  after_due: { label: 'Days after the due date (unpaid)' },
  payment: { label: 'Payment is recorded' },
  restored: { label: 'Service is restored' },
  installed: { label: 'New subscriber is added' }
};
var ISP_STATUS = {
  active: { label: 'Active', color: 'emerald' },
  overdue: { label: 'Overdue', color: 'red' },
  suspended: { label: 'Suspended', color: 'slate' },
  installing: { label: 'Installing', color: 'blue' },
  cancelled: { label: 'Cancelled', color: 'slate' }
};

function ispDays(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5); }
function ispAdd(iso, n) { var d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return isoDay(d); }
function ispPeso(n) { return fmt$(n).replace(/\.00$/, ''); }
function ispD() { if (!state.isp) ispSeed(); if (!state.isp.areas) ispMigrate(); return state.isp; }
var ISP_AREAS = ['Poblacion', 'San Isidro', 'Mabini', 'Rizal', 'Bonifacio', 'Sampaguita'];
/* Older saved data: add service areas, statement settings and SOA attachments */
function ispMigrate() {
  var D = state.isp;
  D.areas = ISP_AREAS.map(function (n, i) { return { id: 'ar' + (i + 1), name: n }; });
  D.subscribers.forEach(function (s, i) {
    if (s.areaId) return;
    s.areaId = ispGuessArea(s.address, i);
  });
  var S = D.settings;
  if (S.attachSoa == null) S.attachSoa = true;
  if (!S.soa) S.soa = { legalName: 'PcByte Computers Corp.', address: 'Main office, Poblacion', tin: '000-000-000-00000', hotline: '(02) 8123 4567', email: S.fromEmail || 'billing@example.com', reconnectFee: 150, cutAfter: 10 };
  // Bill-ready emails carry the statement of account
  D.outbox.forEach(function (m) {
    if (m.channel !== 'email' || m.soa || m.rule !== 'Bill ready') return;
    var v = D.invoices.filter(function (x) { return x.subId === m.subId && m.subject.indexOf(x.period) >= 0; })[0];
    if (v) m.soa = v.id;
  });
  saveState();
}
function ispGuessArea(address, i) {
  var a = String(address || '').toLowerCase(), match = { 'poblacion': 'ar1', 'san isidro': 'ar2', 'mabini': 'ar3', 'rizal': 'ar4', 'bonifacio': 'ar5', 'sampaguita': 'ar6' };
  for (var k in match) if (a.indexOf(k) >= 0) return match[k];
  return 'ar' + (1 + (i % 6));
}
function ispArea(id) { var a = ispD().areas; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return { id: '', name: 'No area' }; }
function ispAreaName(s) { return ispArea(s.areaId).name; }
function ispPlan(id) { var p = ispD().plans; for (var i = 0; i < p.length; i++) if (p[i].id === id) return p[i]; return { name: '—', price: 0, speed: 0 }; }
function ispSub(id) { var s = ispD().subscribers; for (var i = 0; i < s.length; i++) if (s[i].id === id) return s[i]; return null; }
function ispTpl(id) { var t = ispD().templates; for (var i = 0; i < t.length; i++) if (t[i].id === id) return t[i]; return null; }
function ispInv(id) { var v = ispD().invoices; for (var i = 0; i < v.length; i++) if (v[i].id === id) return v[i]; return null; }
/* Subscribers this user can see. The area dropdown narrows it further unless allAreas is set. */
function ispSubs(allAreas) {
  var u = currentUser(), ctx = getBranchContext(), area = allAreas ? 'all' : ispFilter.area;
  return ispD().subscribers.filter(function (s) {
    if (area !== 'all' && s.areaId !== area) return false;
    if (u && u.role !== 'admin') return !s.branchId || s.branchId === u.branchId;
    return !ctx || ctx === 'all' || !s.branchId || s.branchId === ctx;
  });
}
/* Area dropdown shown in the page header of every Internet list */
function ispAreaSelect() {
  var all = ispSubs(true), n = {};
  all.forEach(function (s) { n[s.areaId] = (n[s.areaId] || 0) + 1; });
  return '<label class="head-select" title="Service area">' + icon('pin', 'text-slate-400') +
    '<select onchange="ispFilter.area=this.value;renderIsp();refreshIspBadges()" aria-label="Service area">' +
    '<option value="all">All areas</option>' + ispD().areas.map(function (a) { return '<option value="' + a.id + '"' + (ispFilter.area === a.id ? ' selected' : '') + '>' + esc(a.name) + ' (' + (n[a.id] || 0) + ')</option>'; }).join('') + '</select></label>';
}
function ispActions(extra) { setTopbarActions(ispAreaSelect() + (extra || '')); }
function ispSel(key, opts, after) {
  return '<select onchange="ispFilter.' + key + '=this.value;' + (after || 'renderIsp()') + '" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px] shrink-0">' +
    opts.map(function (o) { return '<option value="' + o[0] + '"' + (ispFilter[key] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
}
function ispInvoicesOf(subId) { return ispD().invoices.filter(function (v) { return v.subId === subId; }).sort(function (a, b) { return b.due.localeCompare(a.due); }); }
function ispUnpaid(subId) { return ispD().invoices.filter(function (v) { return v.subId === subId && v.status !== 'paid'; }); }
function ispBalance(s) { return ispUnpaid(s.id).reduce(function (t, v) { return t + v.amount; }, 0); }
function ispDaysLate(s) {
  var late = ispUnpaid(s.id).filter(function (v) { return v.due < today(); }).sort(function (a, b) { return a.due.localeCompare(b.due); });
  return late.length ? ispDays(late[0].due, today()) : 0;
}
function ispStatusOf(s) {
  if (s.status === 'suspended' || s.status === 'installing' || s.status === 'cancelled') return s.status;
  return ispDaysLate(s) > 0 ? 'overdue' : 'active';
}
function ispNextDue(s) {
  var u = ispUnpaid(s.id).sort(function (a, b) { return a.due.localeCompare(b.due); });
  if (u.length) return u[0].due;
  var t = new Date(today() + 'T00:00:00'), d = new Date(t.getFullYear(), t.getMonth(), s.billDay);
  if (isoDay(d) <= today()) d = new Date(t.getFullYear(), t.getMonth() + 1, s.billDay);
  return isoDay(d);
}
function ispStatusDot(s) { var k = ispStatusOf(s), m = ISP_STATUS[k]; return statusDot(m.color, m.label + (k === 'overdue' ? ' · ' + ispDaysLate(s) + 'd' : ''), k === 'cancelled'); }
function ispCompany() { return (ispD().settings.senderName || state.settings.company || 'PcByte'); }

/* ---------- Demo data ---------- */
function ispSeed() {
  var rnd = seeded(11), t = today(), now = new Date(t + 'T00:00:00');
  var plans = [
    { id: 'pl1', name: 'Fiber 25', speed: 25, price: 999, kind: 'Fiber' },
    { id: 'pl2', name: 'Fiber 50', speed: 50, price: 1299, kind: 'Fiber' },
    { id: 'pl3', name: 'Fiber 100', speed: 100, price: 1699, kind: 'Fiber' },
    { id: 'pl4', name: 'Fiber 300', speed: 300, price: 2499, kind: 'Fiber' },
    { id: 'pl5', name: 'Wireless 10', speed: 10, price: 699, kind: 'Fixed wireless' }
  ];
  var names = ['Ramon Villanueva', 'Liza Mercado', 'Carlo Bautista', 'Grace Tan', 'Paolo Dizon', 'Andrea Lim', 'Miguel Ramos', 'Joy Navarro', 'Dennis Aquino', 'Kristine Flores',
    'Mark Gonzales', 'Rhea Castillo', 'Noel Garcia', 'Bea Fernandez', 'Allan Torres', 'Cecille Domingo', 'Jerome Pascual', 'Mae Santiago', 'Arnel De Leon', 'Trisha Manalo',
    'Rico Salazar', 'Hazel Ocampo', 'Benjie Soriano', 'Camille Reyes', 'Edgar Valdez', 'Faith Robles', 'Gino Medina', 'Irene Del Rosario'];
  var streets = ['Rizal St.', 'Mabini St.', 'Bonifacio Ave.', 'Purok 3, Brgy. San Isidro', 'Luna St.', 'Burgos St.', 'Purok 1, Brgy. Poblacion', 'Quezon Ave.', 'Sampaguita St.', 'Del Pilar St.'];
  var planPick = ['pl2', 'pl1', 'pl2', 'pl3', 'pl2', 'pl1', 'pl5', 'pl2', 'pl3', 'pl1', 'pl2', 'pl4', 'pl2', 'pl1', 'pl3', 'pl2', 'pl5', 'pl2', 'pl1', 'pl3', 'pl2', 'pl2', 'pl1', 'pl3', 'pl2', 'pl1', 'pl4', 'pl2'];
  var overdueIdx = { 3: 1, 9: 1, 14: 1, 20: 1 }, suspendedIdx = { 6: 1, 17: 1 }, installingIdx = { 24: 1, 25: 1 }, cancelledIdx = { 27: 1 };
  var subs = [], invoices = [], invSeq = {};
  names.forEach(function (n, i) {
    var parts = n.toLowerCase().split(' ');
    var status = suspendedIdx[i] ? 'suspended' : installingIdx[i] ? 'installing' : cancelledIdx[i] ? 'cancelled' : 'active';
    var installed = installingIdx[i] ? ispAdd(t, i === 24 ? 2 : 4) : ispAdd(t, -(90 + Math.floor(rnd() * 600)));
    var s = {
      id: 'sub' + (i + 1), acct: 'ACC-' + (10001 + i), name: n,
      phone: '+63 9' + (17 + i % 3) + ' ' + (100 + Math.floor(rnd() * 900)) + ' ' + (1000 + Math.floor(rnd() * 9000)),
      email: parts[0] + '.' + parts[parts.length - 1] + '@example.com',
      address: (10 + Math.floor(rnd() * 190)) + ' ' + streets[i % streets.length],
      planId: planPick[i], billDay: 1 + Math.floor(rnd() * 28), status: status, installedAt: installed,
      areaId: ispGuessArea((10 + i) + ' ' + streets[i % streets.length], i), notify: { sms: i % 7 !== 4, email: i % 5 !== 2 }, branchId: (state.branches[i % 2] || {}).id || null, createdAt: installed + 'T09:00:00'
    };
    subs.push(s);
    if (status === 'installing') return;
    for (var k = -3; k <= 1; k++) {
      var due = isoDay(new Date(now.getFullYear(), now.getMonth() + k, s.billDay));
      var issued = ispAdd(due, -10);
      if (issued > t || issued < s.installedAt) continue;
      if (status === 'cancelled' && k > -2) continue;
      var ym = due.slice(0, 7), seq = invSeq[ym] = (invSeq[ym] || 0) + 1;
      var amt = plans.filter(function (p) { return p.id === s.planId; })[0].price;
      var inv = { id: uid(), no: 'INV-' + ym + '-' + ('000' + seq).slice(-4), subId: s.id, period: MONTHS[+due.slice(5, 7) - 1] + ' ' + due.slice(0, 4), amount: amt, issued: issued, due: due, status: 'unpaid', paidAt: null, method: null, ref: null };
      var unpaidPast = (overdueIdx[i] && due < t && ispDays(due, t) <= 31) || (suspendedIdx[i] && due < t && ispDays(due, t) <= 62);
      if (due < t && !unpaidPast) { inv.status = 'paid'; inv.paidAt = ispAdd(due, -Math.floor(rnd() * 6)) + 'T' + pad2(9 + Math.floor(rnd() * 9)) + ':' + pad2(Math.floor(rnd() * 60)) + ':00'; }
      else if (due >= t && rnd() < 0.25) { inv.status = 'paid'; inv.paidAt = ispAdd(t, -Math.floor(rnd() * 3)) + 'T10:15:00'; }
      if (inv.status === 'paid') { inv.method = ['GCash', 'Cash', 'Maya', 'Bank transfer'][Math.floor(rnd() * 4)]; inv.ref = String(1e9 + Math.floor(rnd() * 8e9)).slice(0, 10); }
      invoices.push(inv);
    }
  });
  state.isp = {
    plans: plans, subscribers: subs, invoices: invoices, outbox: [], areas: ISP_AREAS.map(function (n, i) { return { id: 'ar' + (i + 1), name: n }; }),
    settings: { senderName: 'PcByte', smsProvider: '', emailProvider: '', fromEmail: 'billing@example.com', sendTime: '09:00', quietStart: '20:00', quietEnd: '08:00', attachSoa: true,
      soa: { legalName: 'PcByte Computers Corp.', address: 'Main office, Poblacion', tin: '000-000-000-00000', hotline: '(02) 8123 4567', email: 'billing@example.com', reconnectFee: 150, cutAfter: 10 } },
    templates: [
      { id: 'tBillSms', name: 'Bill ready', channel: 'sms', body: '{{company}}: Hi {{first_name}}, your {{period}} bill of {{amount}} for {{account}} is ready. Due {{due_date}}. Pay via GCash, Maya or at any branch.' },
      { id: 'tBillEmail', name: 'Bill ready', channel: 'email', subject: 'Your {{company}} bill for {{period}}', body: 'Hi {{first_name}},\n\nYour bill for {{period}} is ready.\n\nAccount: {{account}}\nPlan: {{plan}}\nAmount due: {{amount}}\nDue date: {{due_date}}\n\nPay online at {{pay_link}}, by GCash or Maya, or at any branch.\n\nThank you,\n{{company}}' },
      { id: 'tRemindSms', name: 'Due soon', channel: 'sms', body: '{{company}}: Reminder, your bill of {{amount}} is due on {{due_date}}. Pay early to avoid interruption. Ignore if already paid. Acct {{account}}' },
      { id: 'tDueSms', name: 'Due today', channel: 'sms', body: '{{company}}: Your bill of {{amount}} for {{account}} is due today. Thank you, {{first_name}}!' },
      { id: 'tDueEmail', name: 'Due today', channel: 'email', subject: 'Your bill is due today', body: 'Hi {{first_name}},\n\nThis is a reminder that {{amount}} for account {{account}} is due today, {{due_date}}.\n\nPay online: {{pay_link}}\n\n{{company}}' },
      { id: 'tLateSms', name: 'Overdue', channel: 'sms', body: '{{company}}: Account {{account}} is {{days_late}} days overdue. Balance {{balance}}. Please pay to keep your service active.' },
      { id: 'tLateEmail', name: 'Overdue', channel: 'email', subject: 'Your account is overdue', body: 'Hi {{first_name}},\n\nWe have not received payment for account {{account}}. Your balance is {{balance}}, {{days_late}} days past due.\n\nPlease pay as soon as you can to avoid interruption: {{pay_link}}\n\n{{company}}' },
      { id: 'tCutSms', name: 'Disconnection notice', channel: 'sms', body: '{{company}} FINAL NOTICE: Service for {{account}} will be suspended on {{suspend_date}} unless {{balance}} is paid.' },
      { id: 'tCutEmail', name: 'Disconnection notice', channel: 'email', subject: 'Final notice before suspension', body: 'Hi {{first_name}},\n\nYour account {{account}} is {{days_late}} days overdue with a balance of {{balance}}.\n\nService will be suspended on {{suspend_date}} unless payment is received. If you have already paid, please reply with your reference number.\n\n{{company}}' },
      { id: 'tPaidSms', name: 'Payment received', channel: 'sms', body: '{{company}}: We received {{amount}} for {{account}}. Ref {{reference}}. Thank you, {{first_name}}!' },
      { id: 'tRestoredSms', name: 'Service restored', channel: 'sms', body: '{{company}}: Your internet service for {{account}} is back on. Thank you for your payment.' },
      { id: 'tWelcomeSms', name: 'Welcome', channel: 'sms', body: 'Welcome to {{company}}, {{first_name}}! Your {{plan}} installation is set for {{install_date}}. Your account no. is {{account}}.' },
      { id: 'tWelcomeEmail', name: 'Welcome', channel: 'email', subject: 'Welcome to {{company}}', body: 'Hi {{first_name}},\n\nThanks for choosing {{company}}. Your {{plan}} installation is scheduled for {{install_date}}.\n\nAccount number: {{account}}\nBilling: every month, due on the same day as your installation.\n\nSee you soon,\n{{company}}' }
    ],
    rules: [
      { id: 'r1', name: 'Bill ready', trigger: 'issued', days: 10, sms: true, email: true, smsTpl: 'tBillSms', emailTpl: 'tBillEmail', enabled: true },
      { id: 'r2', name: 'Due soon reminder', trigger: 'before_due', days: 3, sms: true, email: false, smsTpl: 'tRemindSms', emailTpl: 'tDueEmail', enabled: true },
      { id: 'r3', name: 'Due today', trigger: 'on_due', days: 0, sms: true, email: true, smsTpl: 'tDueSms', emailTpl: 'tDueEmail', enabled: true },
      { id: 'r4', name: 'Overdue notice', trigger: 'after_due', days: 3, sms: true, email: true, smsTpl: 'tLateSms', emailTpl: 'tLateEmail', enabled: true },
      { id: 'r5', name: 'Disconnection notice', trigger: 'after_due', days: 7, sms: true, email: true, smsTpl: 'tCutSms', emailTpl: 'tCutEmail', enabled: true, suspendAfter: 3 },
      { id: 'r6', name: 'Payment receipt', trigger: 'payment', days: 0, sms: true, email: false, smsTpl: 'tPaidSms', emailTpl: null, enabled: true },
      { id: 'r7', name: 'Service restored', trigger: 'restored', days: 0, sms: true, email: false, smsTpl: 'tRestoredSms', emailTpl: null, enabled: true },
      { id: 'r8', name: 'Welcome', trigger: 'installed', days: 0, sms: true, email: true, smsTpl: 'tWelcomeSms', emailTpl: 'tWelcomeEmail', enabled: false }
    ]
  };
  ispSeedOutbox(rnd);
  saveState();
}
/* Back-fill two weeks of messages the rules would have sent */
function ispSeedOutbox(rnd) {
  var D = state.isp, t = today(), from = ispAdd(t, -14), out = [];
  D.invoices.forEach(function (v) {
    var s = null; for (var i = 0; i < D.subscribers.length; i++) if (D.subscribers[i].id === v.subId) s = D.subscribers[i];
    var paidDay = v.paidAt ? v.paidAt.slice(0, 10) : '9999';
    D.rules.forEach(function (r) {
      if (!r.enabled) return;
      var day = null;
      if (r.trigger === 'issued') day = v.issued;
      else if (r.trigger === 'before_due') day = ispAdd(v.due, -r.days);
      else if (r.trigger === 'on_due') day = v.due;
      else if (r.trigger === 'after_due') day = ispAdd(v.due, r.days);
      else if (r.trigger === 'payment' && v.paidAt) day = paidDay;
      if (!day || day < from || day > t) return;
      if (r.trigger !== 'payment' && r.trigger !== 'issued' && paidDay <= day) return;
      var at = day + 'T' + (r.trigger === 'payment' ? v.paidAt.slice(11, 19) : '09:0' + Math.floor(rnd() * 10) + ':00');
      ['sms', 'email'].forEach(function (ch) {
        if (!r[ch] || !s.notify[ch]) return;
        var tpl = ch === 'sms' ? r.smsTpl : r.emailTpl; if (!tpl) return;
        var x = rnd(), st = x < 0.04 ? 'failed' : ch === 'email' && x < 0.62 ? 'opened' : 'delivered';
        var mm = ispMakeMsg(s, tpl, ch, r.name, v, at, st);
        if (ch === 'email' && r.trigger === 'issued') mm.soa = v.id;
        out.push(mm);
      });
    });
  });
  out.sort(function (a, b) { return b.at.localeCompare(a.at); });
  D.outbox = out;
}

/* ---------- Messages ---------- */
function ispVars(s, inv) {
  var bal = ispBalance(s), late = ispDaysLate(s);
  return {
    first_name: s.name.split(' ')[0], name: s.name, account: s.acct, plan: ispPlan(s.planId).name,
    amount: ispPeso(inv ? inv.amount : ispPlan(s.planId).price), balance: ispPeso(bal || (inv ? inv.amount : 0)),
    due_date: shortDate(inv ? inv.due : ispNextDue(s)), period: inv ? inv.period : MONTHS[new Date().getMonth()] + ' ' + new Date().getFullYear(),
    days_late: String(late || 3), suspend_date: shortDate(ispAdd(today(), 3)), reference: (inv && inv.ref) || '4829104571',
    install_date: shortDate(s.installedAt), company: ispCompany(), pay_link: 'pay.example.com/' + s.acct,
    area: ispAreaName(s), total_due: ispPeso(inv && inv.id && typeof ispSoaData === 'function' ? ispSoaData(inv).totalDue : bal), soa_link: 'pay.example.com/soa/' + s.acct
  };
}
function ispFill(text, vars) { return String(text || '').replace(/\{\{(\w+)\}\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }); }
function ispMakeMsg(s, tplId, ch, ruleName, inv, at, status) {
  var tpl = ispTpl(tplId) || { body: '', subject: '' }, vars = ispVars(s, inv);
  return { id: uid(), at: at || new Date().toISOString(), subId: s.id, channel: ch, to: ch === 'sms' ? s.phone : s.email, tplId: tplId, rule: ruleName,
    subject: ch === 'email' ? ispFill(tpl.subject, vars) : '', body: ispFill(tpl.body, vars), status: status || 'queued',
    error: status === 'failed' ? (ch === 'sms' ? 'Number unreachable' : 'Mailbox full') : '' };
}
/* Queue a message for a subscriber. Demo: marks it delivered a moment later. */
function ispSend(s, tplId, ch, ruleName, inv, withSoa) {
  if (!tplId || !s.notify[ch]) return null;
  var m = ispMakeMsg(s, tplId, ch, ruleName, inv);
  if (withSoa && ch === 'email' && inv && inv.id && ispD().settings.attachSoa) m.soa = inv.id;
  ispD().outbox.unshift(m);
  setTimeout(function () {
    m.status = 'delivered'; saveState();
    if (currentPage === 'isp-outbox') renderIsp();
  }, 1200);
  return m;
}
function ispRunRule(trigger, s, inv) {
  var n = 0;
  ispD().rules.forEach(function (r) {
    if (!r.enabled || r.trigger !== trigger) return;
    if (r.sms && ispSend(s, r.smsTpl, 'sms', r.name, inv)) n++;
    if (r.email && ispSend(s, r.emailTpl, 'email', r.name, inv, trigger === 'issued')) n++;
  });
  return n;
}
function ispSegments(text) { var n = text.length; return n <= 160 ? 1 : Math.ceil(n / 153); }

/* ---------- Router ---------- */
function renderIsp() {
  ispD();
  var p = currentPage;
  if (p === 'isp-subscribers') return ispRenderSubscribers();
  if (p === 'isp-plans') return ispRenderPlans();
  if (p === 'isp-billing') return ispRenderBilling();
  if (p === 'isp-automation') return ispRenderAutomation();
  if (p === 'isp-templates') return ispRenderTemplates();
  if (p === 'isp-outbox') return ispRenderOutbox();
  if (p === 'isp-areas') return ispRenderAreas();
  if (p === 'isp-chat') return ispRenderChat();
  if (p === 'isp-map') return ispRenderMap();
  ispRenderOverview();
}
function ispAddBtn() { return '<button onclick="ispOpenNewSub()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'Add subscriber</button>'; }

/* ---------- Overview ---------- */
function ispRenderOverview() {
  ispActions(ispAddBtn());
  var subs = ispSubs(), ids = {}; subs.forEach(function (s) { ids[s.id] = 1; });
  var inv = ispD().invoices.filter(function (v) { return ids[v.subId]; });
  var t = today(), ym = t.slice(0, 7);
  var live = subs.filter(function (s) { var k = ispStatusOf(s); return k === 'active' || k === 'overdue'; });
  var mrr = live.reduce(function (a, s) { return a + ispPlan(s.planId).price; }, 0);
  var billed = inv.filter(function (v) { return v.due.slice(0, 7) === ym; });
  var billedAmt = billed.reduce(function (a, v) { return a + v.amount; }, 0);
  var collected = inv.filter(function (v) { return v.paidAt && v.paidAt.slice(0, 7) === ym; }).reduce(function (a, v) { return a + v.amount; }, 0);
  var overdue = subs.filter(function (s) { return ispStatusOf(s) === 'overdue' || (ispStatusOf(s) === 'suspended' && ispBalance(s)); });
  var overdueAmt = overdue.reduce(function (a, s) { return a + ispBalance(s); }, 0);
  var msgs = ispD().outbox.filter(function (m) { return ids[m.subId] && m.at.slice(0, 10) >= ispAdd(t, -30); });
  var h = (typeof ispOutageBanner === 'function' ? ispOutageBanner() : '') + metricStrip([
    { label: 'Active subscribers', value: live.length, note: subs.filter(function (s) { return s.status === 'installing'; }).length + ' installing · ' + subs.filter(function (s) { return s.status === 'suspended'; }).length + ' suspended', hero: true },
    { label: 'Monthly recurring', value: ispPeso(mrr), note: 'From active plans' },
    { label: 'Collected this month', value: ispPeso(collected), note: billedAmt ? Math.round(collected / billedAmt * 100) + '% of ' + ispPeso(billedAmt) + ' billed' : 'Nothing billed yet' },
    { label: 'Overdue', value: '<span class="' + (overdueAmt ? 'text-red-600 dark:text-red-400' : '') + '">' + ispPeso(overdueAmt) + '</span>', note: overdue.length + ' account' + (overdue.length === 1 ? '' : 's') },
    { label: 'Messages, 30 days', value: msgs.length, note: msgs.filter(function (m) { return m.channel === 'sms'; }).length + ' SMS · ' + msgs.filter(function (m) { return m.channel === 'email'; }).length + ' email' }
  ]);

  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 mb-4">';
  // Follow-up list
  overdue.sort(function (a, b) { return ispDaysLate(b) - ispDaysLate(a); });
  h += cardOpen('Needs follow-up', '<button onclick="ispFilter.status=\'overdue\';goto(\'isp-subscribers\')" class="' + UI.link + '">All overdue</button>');
  if (!overdue.length) h += '<div class="px-4 py-10 text-center text-[13.5px] text-slate-500">' + icon('check', 'text-emerald-600 inline') + ' Everyone is paid up.</div>';
  overdue.slice(0, 7).forEach(function (s) {
    var susp = s.status === 'suspended';
    h += '<div class="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800/70 last:border-0">' + avatar(s.name, 30) +
      '<button onclick="ispOpenSub(\'' + s.id + '\')" class="flex-1 min-w-0 text-left"><div class="text-[13.5px] font-medium truncate">' + esc(s.name) + '</div>' +
      '<div class="text-[12px] text-slate-500 truncate"><span class="font-mono">' + esc(s.acct) + '</span> · ' + esc(ispPlan(s.planId).name) + ' · <span class="' + (susp ? '' : 'text-red-600 dark:text-red-400') + '">' + (susp ? 'Suspended' : ispDaysLate(s) + ' days late') + '</span></div></button>' +
      '<div class="text-right text-[13px] font-medium tabular-nums mr-1 hidden sm:block">' + ispPeso(ispBalance(s)) + '</div>' +
      '<div class="flex gap-1.5 shrink-0">' +
      (susp ? '' : '<button onclick="ispQuickRemind(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('sms') + '<span class="hidden md:inline">Remind</span></button>') +
      '<button onclick="ispOpenPayment(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.primary + '">Record payment</button></div></div>';
  });
  h += '</div>';
  // Upcoming automation schedule
  h += cardOpen('Scheduled messages', '<button onclick="goto(\'isp-automation\')" class="' + UI.link + '">Rules</button>') + '<div class="py-1">';
  var sched = ispSchedule(7, subs);
  if (!sched.length) h += '<div class="px-4 py-10 text-center text-[13px] text-slate-500">Nothing scheduled this week.</div>';
  var lastDay = '';
  sched.slice(0, 9).forEach(function (x) {
    if (x.day !== lastDay) { lastDay = x.day; h += '<div class="px-4 pt-3 pb-1 text-[11.5px] font-medium text-slate-400">' + (x.day === t ? 'Today' : x.day === ispAdd(t, 1) ? 'Tomorrow' : weekdayOf(x.day) + ', ' + shortDate(x.day)) + ' · ' + esc(ispD().settings.sendTime) + '</div>'; }
    h += '<div class="flex items-center gap-2.5 px-4 py-1.5 text-[13px]"><span class="text-slate-400">' + icon('zap') + '</span><span class="flex-1 truncate">' + esc(x.rule.name) + '</span>' +
      '<span class="text-[12px] text-slate-500 tabular-nums whitespace-nowrap">' + x.count + ' ' + (x.count === 1 ? 'person' : 'people') + '</span>' +
      (x.rule.sms ? '<span class="text-slate-500" title="SMS">' + icon('sms') + '</span>' : '') + (x.rule.email ? '<span class="text-slate-500" title="Email">' + icon('mail') + '</span>' : '') + '</div>';
  });
  h += '</div></div></div>';

  h += '<div class="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">';
  h += ispAreaCard(subs);
  h += cardOpen('Plan mix', '<button onclick="goto(\'isp-plans\')" class="' + UI.link + '">Plans</button>') + '<div class="p-4">' + hBars(ispD().plans.map(function (p) {
    var n = live.filter(function (s) { return s.planId === p.id; }).length;
    return { label: p.name + ' · ' + ispPeso(p.price), value: n, display: n + ' · ' + ispPeso(n * p.price) };
  })) + '</div></div>';
  h += cardOpen('Recent messages', '<button onclick="goto(\'isp-outbox\')" class="' + UI.link + '">Outbox</button>');
  ispD().outbox.filter(function (m) { return ids[m.subId]; }).slice(0, 6).forEach(function (m) { h += ispMsgRow(m, true); });
  h += '</div></div>';
  document.getElementById('contentInner').innerHTML = h;
}
/* What the rules will send in the next n days */
function ispSchedule(n, subs) {
  var t = today(), out = [], ids = {};
  subs.forEach(function (s) { ids[s.id] = s; });
  for (var d = 0; d < n; d++) {
    var day = ispAdd(t, d);
    ispD().rules.forEach(function (r) {
      if (!r.enabled || (!r.sms && !r.email)) return;
      var c = 0;
      if (r.trigger === 'issued') {
        subs.forEach(function (s) { var k = ispStatusOf(s); if ((k === 'active' || k === 'overdue') && ispAdd(ispNextBillAfter(s, day), -10) === day) c++; });
      } else if (r.trigger === 'before_due' || r.trigger === 'on_due' || r.trigger === 'after_due') {
        var off = r.trigger === 'before_due' ? -r.days : r.trigger === 'after_due' ? r.days : 0;
        ispD().invoices.forEach(function (v) { if (v.status !== 'paid' && ids[v.subId] && ids[v.subId].status !== 'cancelled' && ispAdd(v.due, off) === day) c++; });
      }
      if (c) out.push({ day: day, rule: r, count: c });
    });
  }
  return out;
}
function ispNextBillAfter(s, day) {
  var b = new Date(day + 'T00:00:00'), d = new Date(b.getFullYear(), b.getMonth(), s.billDay);
  if (isoDay(d) < day) d = new Date(b.getFullYear(), b.getMonth() + 1, s.billDay);
  var iso = isoDay(d);
  if (ispAdd(iso, -10) < day) iso = isoDay(new Date(d.getFullYear(), d.getMonth() + 1, s.billDay));
  return iso;
}
function ispMsgRow(m, compact) {
  var s = ispSub(m.subId) || { name: '?' };
  var st = { delivered: ['emerald', 'Delivered'], opened: ['blue', 'Opened'], queued: ['amber', 'Sending'], failed: ['red', 'Failed'] }[m.status] || ['slate', m.status];
  return '<button onclick="ispOpenMsg(\'' + m.id + '\')" class="w-full text-left flex items-start gap-3 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40">' +
    '<span class="mt-0.5 text-slate-400">' + icon(m.channel === 'sms' ? 'sms' : 'mail') + '</span>' +
    '<span class="flex-1 min-w-0"><span class="flex items-baseline gap-2"><span class="text-[13px] font-medium truncate">' + esc(s.name) + '</span><span class="text-[12px] text-slate-400 truncate">' + esc(m.rule) + '</span></span>' +
    '<span class="block text-[12px] text-slate-500 truncate">' + (m.soa ? '<span class="text-slate-700 dark:text-slate-300">' + icon('file', '!w-3.5 !h-3.5 inline -mt-0.5') + ' SOA</span> · ' : '') + esc(m.subject || m.body) + '</span></span>' +
    '<span class="text-right shrink-0"><span class="block">' + statusDot(st[0], st[1]) + '</span><span class="block text-[11.5px] text-slate-400 mt-0.5">' + relTime(m.at) + '</span></span></button>';
}

/* ---------- Areas ---------- */
function ispAreaStats(subs) {
  return ispD().areas.map(function (a) {
    var mine = subs.filter(function (s) { return s.areaId === a.id; });
    var live = mine.filter(function (s) { var k = ispStatusOf(s); return k === 'active' || k === 'overdue'; });
    var od = mine.filter(function (s) { return ispStatusOf(s) === 'overdue'; });
    return { a: a, subs: mine, live: live.length, overdue: od.length, owed: mine.reduce(function (t, s) { return t + ispBalance(s); }, 0), mrr: live.reduce(function (t, s) { return t + ispPlan(s.planId).price; }, 0) };
  });
}
function ispAreaCard(subs) {
  var st = ispAreaStats(ispSubs(true)).filter(function (x) { return x.subs.length; }).sort(function (a, b) { return b.owed - a.owed || b.subs.length - a.subs.length; });
  var h = cardOpen('By area', '<button onclick="goto(\'isp-areas\')" class="' + UI.link + '">Areas</button>');
  st.slice(0, 6).forEach(function (x) {
    var on = ispFilter.area === x.a.id;
    h += '<button onclick="ispFilter.area=\'' + (on ? 'all' : x.a.id) + '\';renderIsp()" class="w-full flex items-center gap-3 px-4 py-2.5 text-left border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 ' + (on ? 'bg-blue-50/70 dark:bg-blue-950/30' : '') + '">' +
      '<span class="text-slate-400">' + icon('pin') + '</span><span class="flex-1 min-w-0"><span class="block text-[13.5px] font-medium truncate">' + esc(x.a.name) + '</span><span class="block text-[12px] text-slate-500">' + x.live + ' active · ' + x.subs.length + ' total</span></span>' +
      (x.overdue ? statusDot('red', x.overdue + ' overdue') : statusDot('emerald', 'Paid up')) + '</button>';
  });
  return h + '</div>';
}
function ispRenderAreas() {
  ispActions('<button onclick="ispOpenArea()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'New area</button>');
  var st = ispAreaStats(ispSubs(true));
  var key = ispFilter.areaSort || 'owed';
  st.sort(function (a, b) { return key === 'name' ? a.a.name.localeCompare(b.a.name) : key === 'subs' ? b.subs.length - a.subs.length : key === 'overdue' ? b.overdue - a.overdue : b.owed - a.owed; });
  var h = '<div class="flex flex-wrap items-center gap-2 mb-3"><span class="text-[12.5px] text-slate-500">' + icon('sort', 'inline -mt-0.5') + ' Sort</span>' +
    ispSel('areaSort', [['owed', 'Most owed'], ['overdue', 'Most overdue'], ['subs', 'Most subscribers'], ['name', 'Name A–Z']]) + '</div>';
  h += '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">';
  st.forEach(function (x) {
    h += '<div class="' + UI.card + ' p-4 flex flex-col">' +
      '<div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="flex items-center gap-2 text-[15px] font-semibold">' + icon('pin', 'text-orange-500') + '<span class="truncate">' + esc(x.a.name) + '</span></div>' +
      '<div class="text-[12.5px] text-slate-500 mt-0.5">' + x.subs.length + ' subscriber' + (x.subs.length === 1 ? '' : 's') + ' · ' + x.live + ' active</div></div>' +
      (x.overdue ? statusDot('red', x.overdue + ' overdue') : statusDot('emerald', 'Paid up')) + '</div>' +
      '<div class="grid grid-cols-2 gap-3 mt-4 text-[12.5px]"><div><div class="text-slate-500">Outstanding</div><div class="text-[16px] font-semibold tabular-nums ' + (x.owed ? 'text-red-600 dark:text-red-400' : '') + '">' + ispPeso(x.owed) + '</div></div>' +
      '<div><div class="text-slate-500">Monthly recurring</div><div class="text-[16px] font-semibold tabular-nums">' + ispPeso(x.mrr) + '</div></div></div>' +
      '<div class="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">' +
      '<button onclick="ispFilter.area=\'' + x.a.id + '\';ispFilter.status=\'all\';goto(\'isp-subscribers\')" class="' + UI.btn + ' ' + UI.ghost + ' flex-1 justify-center">' + icon('people') + 'Subscribers</button>' +
      '<button onclick="ispFilter.area=\'' + x.a.id + '\';ispFilter.bill=\'unpaid\';goto(\'isp-billing\')" class="' + UI.btn + ' ' + UI.ghost + ' flex-1 justify-center">' + icon('receipt') + 'Unpaid bills</button>' +
      '<button onclick="ispOpenArea(\'' + x.a.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '" aria-label="Rename area">' + icon('edit') + '</button></div></div>';
  });
  document.getElementById('contentInner').innerHTML = h + '</div>';
}
function ispOpenArea(id) {
  var a = id ? ispArea(id) : { name: '' };
  openDialog(id ? 'Rename area' : 'New area', '<label class="' + LABEL + '">Area name</label><input id="ispAName" value="' + esc(a.name) + '" class="' + FIELD + '" placeholder="e.g. Brgy. San Roque">' +
    '<div class="text-[12.5px] text-slate-500 mt-3">Areas group subscribers for billing runs, collections and field visits.</div>', dialogButtons('Save', "ispSaveArea('" + (id || '') + "')"));
}
function ispSaveArea(id) {
  var n = val('ispAName'); if (!n) { toast('Give the area a name.', 'amber'); return; }
  if (id) ispArea(id).name = n; else ispD().areas.push({ id: uid(), name: n });
  closeDialog(); ispSave(); toast('Area saved.', 'green');
}

/* ---------- Subscribers ---------- */
var ISP_SUB_SORTS = [['name', 'Name A–Z'], ['area', 'Area'], ['balance', 'Balance, highest'], ['late', 'Days late, most'], ['due', 'Next due, soonest'], ['newest', 'Newest first'], ['acct', 'Account no.']];
function ispRenderSubscribers() {
  ispActions(ispAddBtn());
  var subs = ispSubs(), counts = { all: subs.length };
  subs.forEach(function (s) { var k = ispStatusOf(s); counts[k] = (counts[k] || 0) + 1; });
  var tabs = [['all', 'All'], ['active', 'Active'], ['overdue', 'Overdue'], ['suspended', 'Suspended'], ['installing', 'Installing'], ['cancelled', 'Cancelled']];
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2">' +
    '<div class="flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">' + tabs.map(function (t) {
      var on = ispFilter.status === t[0];
      return '<button onclick="ispFilter.status=\'' + t[0] + '\';renderIsp()" class="h-9 md:h-8 px-3 md:px-2.5 rounded-md text-[13px] whitespace-nowrap ' + (on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + t[1] + ' <span class="' + (on ? 'opacity-70' : 'text-slate-400') + ' tabular-nums">' + (counts[t[0]] || 0) + '</span></button>';
    }).join('') + '</div>' +
    '<div class="flex flex-wrap items-center gap-2"><label class="relative flex-1 min-w-full sm:min-w-[200px]"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input type="search" value="' + esc(ispFilter.q) + '" oninput="ispFilter.q=this.value;ispPaintSubs()" placeholder="Name, account, phone, street" class="' + FIELD + ' !h-10 md:!h-8 !pl-8"></label>' +
    '<div class="flex gap-2 overflow-x-auto no-scrollbar w-full sm:w-auto">' +
    ispSel('plan', [['all', 'Any plan']].concat(ispD().plans.map(function (p) { return [p.id, p.name]; })), 'ispPaintSubs()') +
    ispSel('sort', ISP_SUB_SORTS.map(function (o) { return [o[0], 'Sort: ' + o[1]]; }), 'ispPaintSubs()') + '</div></div></div>' +
    '<div id="ispSubTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  ispPaintSubs();
}
function ispSortSubs(rows, key) {
  var due = function (s) { return s.status === 'cancelled' || s.status === 'installing' ? '9999' : ispNextDue(s); };
  return rows.sort(function (a, b) {
    if (key === 'area') return ispAreaName(a).localeCompare(ispAreaName(b)) || a.name.localeCompare(b.name);
    if (key === 'balance') return ispBalance(b) - ispBalance(a) || a.name.localeCompare(b.name);
    if (key === 'late') return ispDaysLate(b) - ispDaysLate(a) || ispBalance(b) - ispBalance(a);
    if (key === 'due') return due(a).localeCompare(due(b));
    if (key === 'newest') return String(b.createdAt).localeCompare(String(a.createdAt));
    if (key === 'acct') return a.acct.localeCompare(b.acct);
    return a.name.localeCompare(b.name);
  });
}
function ispPaintSubs() {
  var el = document.getElementById('ispSubTable'); if (!el) return;
  var w = ispFilter.q.toLowerCase().split(/\s+/).filter(Boolean);
  var rows = ispSortSubs(ispSubs().filter(function (s) {
    if (ispFilter.status !== 'all' && ispStatusOf(s) !== ispFilter.status) return false;
    if (ispFilter.plan !== 'all' && s.planId !== ispFilter.plan) return false;
    var hay = (s.name + ' ' + s.acct + ' ' + s.phone + ' ' + s.address + ' ' + s.email + ' ' + ispPlan(s.planId).name + ' ' + ispAreaName(s)).toLowerCase();
    return w.every(function (x) { return hay.indexOf(x) >= 0; });
  }), ispFilter.sort);
  if (!rows.length) { el.innerHTML = '<div class="px-4 py-14 text-center text-[13.5px] text-slate-500">No subscribers match.</div>'; return; }
  var grouped = ispFilter.sort === 'area', lastArea = null;
  var th = 'px-3 py-2 text-left text-[12px] font-medium text-slate-500 whitespace-nowrap';
  var h = '<div class="px-4 py-2 text-[12px] text-slate-500 border-b border-slate-100 dark:border-slate-800">' + rows.length + ' subscriber' + (rows.length === 1 ? '' : 's') + (ispFilter.area !== 'all' ? ' in ' + esc(ispArea(ispFilter.area).name) : '') + '</div>';
  // Phones: one card per subscriber
  h += '<div class="md:hidden divide-y divide-slate-100 dark:divide-slate-800">';
  rows.forEach(function (s) {
    if (grouped && ispAreaName(s) !== lastArea) { lastArea = ispAreaName(s); h += '<div class="px-4 py-1.5 bg-slate-50 dark:bg-slate-800/50 text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">' + esc(lastArea) + '</div>'; }
    var bal = ispBalance(s);
    h += '<div class="px-4 py-3 active:bg-slate-50 dark:active:bg-slate-800/60" onclick="ispOpenSub(\'' + s.id + '\')">' +
      '<div class="flex items-start gap-3">' + avatar(s.name, 36) + '<div class="flex-1 min-w-0"><div class="flex items-start justify-between gap-2"><div class="font-medium text-[14.5px] leading-snug truncate">' + esc(s.name) + '</div><div class="tabular-nums text-[14px] ' + (bal ? 'font-semibold' : 'text-slate-400') + '">' + ispPeso(bal) + '</div></div>' +
      '<div class="text-[12.5px] text-slate-500 truncate"><span class="font-mono">' + esc(s.acct) + '</span> · ' + esc(ispPlan(s.planId).name) + '</div>' +
      '<div class="text-[12.5px] text-slate-500 truncate">' + icon('pin', '!w-3.5 !h-3.5 inline -mt-0.5') + ' ' + esc(ispAreaName(s)) + ' · ' + esc(s.address) + '</div>' +
      '<div class="flex items-center justify-between gap-2 mt-2">' + ispStatusDot(s) +
      '<div class="flex gap-2" onclick="event.stopPropagation()"><a href="tel:' + esc(s.phone.replace(/\s/g, '')) + '" class="w-10 h-10 grid place-items-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300" aria-label="Call ' + esc(s.name) + '">' + icon('phone') + '</a>' +
      (bal ? '<button onclick="ispOpenPayment(\'' + s.id + '\')" class="h-10 px-3 rounded-md bg-blue-600 text-white text-[13px] font-medium">Pay</button>' : '') + '</div></div></div></div></div>';
  });
  h += '</div>';
  // Tablets and up: table
  lastArea = null;
  h += '<div class="hidden md:block overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr>' +
    '<th class="' + th + ' !pl-4">Subscriber</th><th class="' + th + '">Area</th><th class="' + th + ' hidden lg:table-cell">Plan</th><th class="' + th + '">Status</th><th class="' + th + ' hidden lg:table-cell">Next due</th><th class="' + th + ' text-right">Balance</th><th class="' + th + ' hidden xl:table-cell !pr-4 text-right">Notify</th></tr></thead><tbody>';
  rows.forEach(function (s) {
    if (grouped && ispAreaName(s) !== lastArea) { lastArea = ispAreaName(s); h += '<tr><td colspan="7" class="px-4 py-1.5 bg-slate-50 dark:bg-slate-800/50 text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">' + esc(lastArea) + '</td></tr>'; }
    var bal = ispBalance(s);
    h += '<tr onclick="ispOpenSub(\'' + s.id + '\')" class="border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer">' +
      '<td class="pl-4 pr-3 py-2.5"><div class="flex items-center gap-3">' + avatar(s.name, 28) + '<div class="min-w-0"><div class="font-medium truncate">' + esc(s.name) + '</div><div class="text-[12px] text-slate-500 truncate max-w-[280px]"><span class="font-mono">' + esc(s.acct) + '</span> · ' + esc(s.address) + '</div></div></div></td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(ispAreaName(s)) + '</td>' +
      '<td class="px-3 py-2.5 hidden lg:table-cell whitespace-nowrap">' + esc(ispPlan(s.planId).name) + ' <span class="text-slate-400">' + ispPeso(ispPlan(s.planId).price) + '</span></td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap">' + ispStatusDot(s) + '</td>' +
      '<td class="px-3 py-2.5 hidden lg:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + (s.status === 'cancelled' || s.status === 'installing' ? '<span class="text-slate-400">—</span>' : shortDate(ispNextDue(s))) + '</td>' +
      '<td class="px-3 py-2.5 text-right tabular-nums whitespace-nowrap ' + (bal ? 'font-medium' : 'text-slate-400') + '">' + ispPeso(bal) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 hidden xl:table-cell"><div class="flex justify-end gap-1.5">' +
      '<span class="' + (s.notify.sms ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-700') + '" title="SMS ' + (s.notify.sms ? 'on' : 'off') + '">' + icon('sms') + '</span>' +
      '<span class="' + (s.notify.email ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-700') + '" title="Email ' + (s.notify.email ? 'on' : 'off') + '">' + icon('mail') + '</span></div></td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

/* Subscriber drawer */
var ispOpenSubId = null;
function ispOpenSub(id) { ispOpenSubId = id; var s = ispSub(id); if (s) openDrawer.apply(null, ispSubParts(s)); }
function ispRepaintSub() { if (!ispOpenSubId || !drawerIsOpen()) return; var s = ispSub(ispOpenSubId); if (s) paintDrawer.apply(null, ispSubParts(s)); }
function ispSubParts(s) {
  var k = ispStatusOf(s), bal = ispBalance(s);
  var head = '<div class="flex items-center gap-3">' + avatar(s.name, 40) + '<div class="min-w-0"><div class="text-[17px] font-semibold truncate">' + esc(s.name) + '</div>' +
    '<div class="flex items-center gap-2 text-[12.5px] text-slate-500 mt-0.5"><span class="font-mono">' + esc(s.acct) + '</span>' + ispStatusDot(s) + '</div></div></div>' +
    '<div class="flex flex-wrap gap-2 mt-3">' +
    (bal ? '<button onclick="ispOpenPayment(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.primary + '">' + icon('cash') + 'Record payment</button>' : '') +
    (ispInvoicesOf(s.id).length ? '<button onclick="ispOpenSoa(ispInvoicesOf(\'' + s.id + '\')[0].id)" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('file') + 'Statement</button>' : '') +
    '<button onclick="ispOpenCompose(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('send') + 'Message</button>' +
    (k === 'suspended' ? '<button onclick="ispRestore(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('play') + 'Restore service</button>' :
     k === 'installing' ? '<button onclick="ispActivate(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('check') + 'Mark installed</button>' :
     k !== 'cancelled' ? '<button onclick="ispSuspend(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">' + icon('pause') + 'Suspend</button>' : '') +
    '</div>';
  var row = function (ic, text) { return '<div class="flex items-center gap-2.5 text-[13px] py-1"><span class="text-slate-400">' + icon(ic) + '</span><span class="truncate">' + text + '</span></div>'; };
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 px-5 py-4 border-b border-slate-200 dark:border-slate-800">' +
    '<div>' + row('phone', '<a href="tel:' + esc(s.phone.replace(/\s/g, '')) + '" class="text-blue-600 dark:text-blue-400">' + esc(s.phone) + '</a>') + row('mail', esc(s.email)) + row('home', esc(s.address)) +
    '<div class="mt-2"><div class="' + LABEL + '">Area</div><select onchange="ispSetArea(\'' + s.id + '\',this.value)" class="' + FIELD + ' !h-9 md:!h-8 !text-[13px]">' + ispD().areas.map(function (a) { return '<option value="' + a.id + '"' + (a.id === s.areaId ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="mt-3 sm:mt-0 space-y-3"><div><div class="' + LABEL + '">Plan</div><select onchange="ispSetPlan(\'' + s.id + '\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]">' +
    ispD().plans.map(function (p) { return '<option value="' + p.id + '"' + (p.id === s.planId ? ' selected' : '') + '>' + esc(p.name) + ' · ' + ispPeso(p.price) + '/mo</option>'; }).join('') + '</select></div>' +
    '<div class="text-[12.5px] text-slate-500">Bills on day ' + s.billDay + ' of each month · customer since ' + shortDate(s.installedAt) + '</div></div></div>';
  body += '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><div class="text-[13px] font-semibold mb-2">Notifications</div>' +
    ['sms', 'email'].map(function (ch) {
      return '<div class="flex items-center justify-between py-1.5"><div class="flex items-center gap-2.5 text-[13px]"><span class="text-slate-400">' + icon(ch === 'sms' ? 'sms' : 'mail') + '</span>' + (ch === 'sms' ? 'SMS to ' + esc(s.phone) : 'Email to ' + esc(s.email)) + '</div>' +
        switchBtn(s.notify[ch], 'ispToggleNotify(\'' + s.id + '\',\'' + ch + '\')', ch + ' notifications') + '</div>';
    }).join('') + '</div>';
  var inv = ispInvoicesOf(s.id).slice(0, 5);
  body += '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><div class="flex items-baseline justify-between mb-2"><div class="text-[13px] font-semibold">Bills</div><div class="text-[12.5px] text-slate-500">Balance <span class="font-medium text-slate-900 dark:text-slate-100">' + ispPeso(bal) + '</span></div></div>';
  if (!inv.length) body += '<div class="text-[13px] text-slate-500 py-2">No bills yet.</div>';
  inv.forEach(function (v) { body += ispInvoiceLine(v); });
  body += '</div>';
  var msgs = ispD().outbox.filter(function (m) { return m.subId === s.id; }).slice(0, 6);
  body += '<div class="py-3"><div class="px-5 text-[13px] font-semibold mb-1">Messages</div>';
  if (!msgs.length) body += '<div class="px-5 text-[13px] text-slate-500 py-2">No messages yet.</div>';
  msgs.forEach(function (m) { body += ispMsgRow(m, true); });
  body += '</div>';
  return [head, body, ''];
}
function ispInvoiceLine(v) {
  var late = v.status !== 'paid' && v.due < today();
  return '<div class="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 py-2 border-t border-slate-100 dark:border-slate-800/70 first:border-0 text-[13px]">' +
    '<span class="font-mono text-[11.5px] text-slate-400 sm:w-[118px] shrink-0">' + esc(v.no) + '</span><span class="flex-1 min-w-[8rem] truncate">' + esc(v.period) + ' · due ' + shortDate(v.due) + '</span>' +
    (v.status === 'paid' ? statusDot('emerald', 'Paid ' + shortDate(v.paidAt)) : statusDot(late ? 'red' : 'amber', late ? 'Overdue' : 'Unpaid')) +
    '<span class="tabular-nums font-medium w-20 text-right">' + ispPeso(v.amount) + '</span>' +
    '<button onclick="ispOpenSoa(\'' + v.id + '\')" class="w-9 h-9 sm:w-7 sm:h-7 grid place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Statement of account" aria-label="Statement of account">' + icon('file') + '</button></div>';
}
function ispSave(after) { saveState(); refreshIspBadges(); if (systemOf(currentPage) === 'isp') renderIsp(); ispRepaintSub(); if (after) after(); }
function ispSetArea(id, areaId) { var s = ispSub(id); s.areaId = areaId; addLog('UPDATE', 'Subscriber', s.id, s.acct + ' moved to ' + ispArea(areaId).name); ispSave(); toast('Moved to ' + ispArea(areaId).name + '.', 'green'); }
function ispToggleNotify(id, ch) { var s = ispSub(id); s.notify[ch] = !s.notify[ch]; ispSave(); }
function ispSetPlan(id, planId) {
  var s = ispSub(id), from = ispPlan(s.planId).name; s.planId = planId;
  addLog('UPDATE', 'Subscriber', s.id, s.acct + ' plan ' + from + ' → ' + ispPlan(planId).name);
  ispSave(); toast('Plan changed to ' + ispPlan(planId).name + ' from the next bill.', 'green');
}
async function ispSuspend(id) {
  var s = ispSub(id);
  var ok = await confirmDialog('Suspend ' + s.name + '?', 'Their connection is cut until you restore it. Balance: ' + ispPeso(ispBalance(s)) + '.', { danger: true, confirmText: 'Suspend' });
  if (!ok) return;
  s.status = 'suspended'; addLog('UPDATE', 'Subscriber', s.id, 'Suspended ' + s.acct);
  ispSave(); toast(s.acct + ' suspended.', 'green');
}
function ispRestore(id) {
  var s = ispSub(id); s.status = 'active';
  var n = ispRunRule('restored', s, null);
  addLog('UPDATE', 'Subscriber', s.id, 'Restored ' + s.acct);
  ispSave(); toast('Service restored' + (n ? ', ' + n + ' message' + (n > 1 ? 's' : '') + ' queued' : '') + '.', 'green');
}
function ispActivate(id) { var s = ispSub(id); s.status = 'active'; s.installedAt = today(); s.billDay = Math.min(28, new Date().getDate()); ispSave(); toast(s.name + ' is now active.', 'green'); }
function ispQuickRemind(id) {
  var s = ispSub(id), unpaid = ispUnpaid(id)[0];
  var r = ispD().rules.filter(function (x) { return x.id === 'r4'; })[0];
  var n = 0;
  if (ispSend(s, r ? r.smsTpl : 'tLateSms', 'sms', 'Manual reminder', unpaid)) n++;
  if (ispSend(s, r ? r.emailTpl : 'tLateEmail', 'email', 'Manual reminder', unpaid)) n++;
  ispSave();
  toast(n ? 'Reminder sent to ' + s.name + ' (demo).' : s.name + ' has SMS and email turned off.', n ? 'green' : 'amber');
}

/* Record payment */
function ispOpenPayment(id) {
  var s = ispSub(id), bal = ispBalance(s);
  var body = '<div class="text-[13px] text-slate-500 mb-4">' + esc(s.name) + ' · <span class="font-mono">' + esc(s.acct) + '</span> · balance ' + ispPeso(bal) + '</div>' +
    '<div class="grid grid-cols-2 gap-4"><div><label class="' + LABEL + '">Amount</label><input id="ispPayAmt" type="number" min="0" step="1" value="' + bal + '" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Method</label><select id="ispPayMethod" class="' + FIELD + '"><option>Cash</option><option>GCash</option><option>Maya</option><option>Bank transfer</option></select></div>' +
    '<div class="col-span-2"><label class="' + LABEL + '">Reference no. (optional)</label><input id="ispPayRef" class="' + FIELD + '" placeholder="e.g. GCash ref"></div></div>' +
    '<div class="text-[12.5px] text-slate-500 mt-4">Pays the oldest bills first.' + (ispD().rules.some(function (r) { return r.trigger === 'payment' && r.enabled; }) ? ' A receipt goes out by SMS (simulated).' : '') + (s.status === 'suspended' ? ' Service is restored once the balance is cleared.' : '') + '</div>';
  openDialog('Record payment', body, dialogButtons('Record payment', "ispSavePayment('" + id + "')"));
}
function ispSavePayment(id) {
  var s = ispSub(id), amt = parseFloat(val('ispPayAmt')) || 0;
  if (amt <= 0) { toast('Enter an amount.', 'amber'); return; }
  var left = amt, method = val('ispPayMethod'), ref = val('ispPayRef') || String(Date.now()).slice(-10), last = null;
  ispUnpaid(id).sort(function (a, b) { return a.due.localeCompare(b.due); }).forEach(function (v) {
    if (left + 0.001 < v.amount) return;
    left -= v.amount; v.status = 'paid'; v.paidAt = new Date().toISOString(); v.method = method; v.ref = ref; last = v;
  });
  if (!last) { toast('That is less than the oldest bill (' + ispPeso(ispUnpaid(id)[0].amount) + ').', 'amber'); return; }
  var paidInv = { amount: amt, due: last.due, period: last.period, ref: ref };
  var n = ispRunRule('payment', s, paidInv);
  if (s.status === 'suspended' && !ispBalance(s)) { s.status = 'active'; n += ispRunRule('restored', s, null); }
  addLog('CREATE', 'Payment', s.id, s.acct + ' paid ' + ispPeso(amt) + ' via ' + method);
  closeDialog();
  ispSave();
  toast('Payment recorded' + (n ? ', ' + n + ' message' + (n > 1 ? 's' : '') + ' queued' : '') + '.', 'green');
}

/* Manual message */
function ispOpenCompose(id) {
  var s = ispSub(id);
  var body = '<div class="text-[13px] text-slate-500 mb-4">To ' + esc(s.name) + '</div>' +
    '<div class="grid grid-cols-2 gap-4"><div><label class="' + LABEL + '">Channel</label><select id="ispCmpCh" onchange="ispCmpPreview(\'' + id + '\')" class="' + FIELD + '"><option value="sms">SMS · ' + esc(s.phone) + '</option><option value="email">Email · ' + esc(s.email) + '</option></select></div>' +
    '<div><label class="' + LABEL + '">Template</label><select id="ispCmpTpl" onchange="ispCmpPreview(\'' + id + '\')" class="' + FIELD + '"></select></div></div>' +
    '<div class="mt-4"><label class="' + LABEL + '">Message</label><textarea id="ispCmpBody" rows="5" class="' + FIELD_AREA + '"></textarea><div id="ispCmpCount" class="text-[12px] text-slate-400 mt-1"></div></div>';
  openDialog('Send message', body, dialogButtons('Send', "ispSendCompose('" + id + "')"));
  ispCmpPreview(id, true);
}
function ispCmpPreview(id, first) {
  var s = ispSub(id), ch = val('ispCmpCh') || 'sms', sel = document.getElementById('ispCmpTpl');
  var tpls = ispD().templates.filter(function (t) { return t.channel === ch; });
  if (first || !tpls.some(function (t) { return t.id === sel.value; })) sel.innerHTML = tpls.map(function (t) { return '<option value="' + t.id + '">' + esc(t.name) + '</option>'; }).join('');
  var tpl = ispTpl(sel.value), b = document.getElementById('ispCmpBody');
  b.value = tpl ? ispFill(tpl.body, ispVars(s, ispUnpaid(id)[0])) : '';
  b.oninput = function () { document.getElementById('ispCmpCount').textContent = ch === 'sms' ? b.value.length + ' characters · ' + ispSegments(b.value) + ' SMS' : ''; };
  b.oninput();
}
function ispSendCompose(id) {
  var s = ispSub(id), ch = val('ispCmpCh'), body = val('ispCmpBody');
  if (!body) { toast('The message is empty.', 'amber'); return; }
  var tpl = ispTpl(val('ispCmpTpl'));
  var m = { id: uid(), at: new Date().toISOString(), subId: s.id, channel: ch, to: ch === 'sms' ? s.phone : s.email, tplId: tpl && tpl.id, rule: 'Sent by hand',
    subject: ch === 'email' && tpl ? ispFill(tpl.subject, ispVars(s, ispUnpaid(id)[0])) : '', body: body, status: 'queued', error: '' };
  ispD().outbox.unshift(m);
  setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); ispRepaintSub(); }, 1200);
  closeDialog(); ispSave(); toast('Message queued (demo, nothing is sent).', 'green');
}

/* New subscriber */
function ispOpenNewSub() {
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
    '<div class="sm:col-span-2"><label class="' + LABEL + '">Full name</label><input id="ispNName" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Mobile number</label><input id="ispNPhone" class="' + FIELD + '" placeholder="+63 9xx xxx xxxx"></div>' +
    '<div><label class="' + LABEL + '">Email</label><input id="ispNEmail" type="email" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Installation address</label><input id="ispNAddr" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Area</label><select id="ispNArea" class="' + FIELD + '">' + ispD().areas.map(function (a) { return '<option value="' + a.id + '"' + (a.id === ispFilter.area ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Plan</label><select id="ispNPlan" class="' + FIELD + '">' + ispD().plans.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + ' · ' + ispPeso(p.price) + '/mo</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Installation date</label><input id="ispNDate" type="date" value="' + ispAdd(today(), 3) + '" class="' + FIELD + '"></div>' +
    '<label class="flex items-center gap-2 text-[13px]"><input id="ispNSms" type="checkbox" checked> Send SMS updates</label>' +
    '<label class="flex items-center gap-2 text-[13px]"><input id="ispNEmailOn" type="checkbox" checked> Send email updates</label></div>';
  openDialog('Add subscriber', body, dialogButtons('Add subscriber', 'ispSaveNewSub()'), true);
}
function ispSaveNewSub() {
  var name = val('ispNName');
  if (!name || !val('ispNPhone')) { toast('Name and mobile number are required.', 'amber'); return; }
  var D = ispD(), max = 10000;
  D.subscribers.forEach(function (s) { max = Math.max(max, parseInt(s.acct.replace(/\D/g, ''), 10)); });
  var date = val('ispNDate') || today(), u = currentUser() || {}, ctx = getBranchContext();
  var s = { id: uid(), acct: 'ACC-' + (max + 1), name: name, phone: val('ispNPhone'), email: val('ispNEmail'), address: val('ispNAddr'), areaId: val('ispNArea'), planId: val('ispNPlan'),
    billDay: Math.min(28, +date.slice(8, 10)), status: 'installing', installedAt: date, notify: { sms: document.getElementById('ispNSms').checked, email: document.getElementById('ispNEmailOn').checked && !!val('ispNEmail') },
    branchId: u.role === 'admin' ? (ctx && ctx !== 'all' ? ctx : null) : u.branchId, createdAt: new Date().toISOString() };
  D.subscribers.push(s);
  var n = ispRunRule('installed', s, null);
  addLog('CREATE', 'Subscriber', s.id, 'Added ' + s.acct + ' ' + name);
  closeDialog(); ispSave();
  toast(s.acct + ' added' + (n ? ', welcome message queued' : '') + '.', 'green');
}

/* ---------- Plans ---------- */
function ispRenderPlans() {
  setTopbarActions('<button onclick="ispOpenPlan()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'New plan</button>');
  var subs = ispSubs().filter(function (s) { var k = ispStatusOf(s); return k === 'active' || k === 'overdue'; });
  var total = subs.length || 1;
  var h = '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">';
  ispD().plans.forEach(function (p, i) {
    var n = subs.filter(function (s) { return s.planId === p.id; }).length;
    h += '<div class="' + UI.card + ' p-5 flex flex-col ' + (i === 1 ? '!bg-slate-900 !border-slate-900 text-white dark:!bg-slate-800' : '') + '">' +
      '<div class="flex items-center justify-between"><div class="text-[13px] ' + (i === 1 ? 'text-slate-300' : 'text-slate-500') + '">' + esc(p.kind) + '</div>' + (i === 1 ? chip('Most popular', 'blue') : '') + '</div>' +
      '<div class="text-[17px] font-semibold mt-1">' + esc(p.name) + '</div>' +
      '<div class="flex items-baseline gap-1 mt-4"><span class="text-[34px] font-semibold tracking-tight leading-none">' + p.speed + '</span><span class="' + (i === 1 ? 'text-slate-300' : 'text-slate-500') + '">Mbps</span></div>' +
      '<div class="mt-1 ' + (i === 1 ? 'text-slate-300' : 'text-slate-500') + '">' + ispPeso(p.price) + ' a month</div>' +
      '<div class="mt-5 pt-4 border-t ' + (i === 1 ? 'border-white/10' : 'border-slate-200 dark:border-slate-800') + ' grid grid-cols-2 gap-3 text-[12.5px]">' +
      '<div><div class="' + (i === 1 ? 'text-slate-400' : 'text-slate-500') + '">Subscribers</div><div class="text-[15px] font-semibold mt-0.5">' + n + ' <span class="text-[12px] font-normal ' + (i === 1 ? 'text-slate-400' : 'text-slate-400') + '">' + Math.round(n / total * 100) + '%</span></div></div>' +
      '<div><div class="' + (i === 1 ? 'text-slate-400' : 'text-slate-500') + '">Monthly revenue</div><div class="text-[15px] font-semibold mt-0.5">' + ispPeso(n * p.price) + '</div></div></div>' +
      '<button onclick="ispOpenPlan(\'' + p.id + '\')" class="mt-4 self-start ' + UI.btn + ' ' + (i === 1 ? 'border border-white/20 hover:bg-white/10 text-white' : UI.ghost) + '">' + icon('edit') + 'Edit</button></div>';
  });
  document.getElementById('contentInner').innerHTML = h + '</div>';
}
function ispOpenPlan(id) {
  var p = id ? ispPlan(id) : { name: '', speed: '', price: '', kind: 'Fiber' };
  var body = '<div class="grid grid-cols-2 gap-4"><div class="col-span-2"><label class="' + LABEL + '">Name</label><input id="ispPName" value="' + esc(p.name) + '" class="' + FIELD + '" placeholder="Fiber 200"></div>' +
    '<div><label class="' + LABEL + '">Speed (Mbps)</label><input id="ispPSpeed" type="number" min="1" value="' + esc(p.speed) + '" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Price a month</label><input id="ispPPrice" type="number" min="0" value="' + esc(p.price) + '" class="' + FIELD + '"></div>' +
    '<div class="col-span-2"><label class="' + LABEL + '">Type</label><select id="ispPKind" class="' + FIELD + '">' + ['Fiber', 'Fixed wireless', 'Business fiber'].map(function (k) { return '<option' + (k === p.kind ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></div></div>' +
    (id ? '<div class="text-[12.5px] text-slate-500 mt-4">Price changes apply from each subscriber’s next bill.</div>' : '');
  openDialog(id ? 'Edit plan' : 'New plan', body, dialogButtons(id ? 'Save plan' : 'Create plan', "ispSavePlan('" + (id || '') + "')"));
}
function ispSavePlan(id) {
  var name = val('ispPName'), speed = +val('ispPSpeed'), price = +val('ispPPrice');
  if (!name || !speed || !price) { toast('Name, speed and price are required.', 'amber'); return; }
  var p = id ? ispPlan(id) : { id: uid() };
  p.name = name; p.speed = speed; p.price = price; p.kind = val('ispPKind');
  if (!id) ispD().plans.push(p);
  closeDialog(); ispSave(); toast('Plan saved.', 'green');
}

/* ---------- Billing ---------- */
function ispRenderBilling() {
  ispActions('<button onclick="ispRunBilling()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('receipt') + '<span class="hidden sm:inline">Issue due bills</span><span class="sm:hidden">Bill</span></button>');
  var ids = {}; ispSubs().forEach(function (s) { ids[s.id] = s; });
  var inv = ispD().invoices.filter(function (v) { return ids[v.subId]; }), t = today(), ym = t.slice(0, 7);
  var month = inv.filter(function (v) { return v.due.slice(0, 7) === ym; });
  var unpaid = inv.filter(function (v) { return v.status !== 'paid'; });
  var late = unpaid.filter(function (v) { return v.due < t; });
  var sum = function (a) { return a.reduce(function (x, v) { return x + v.amount; }, 0); };
  var h = metricStrip([
    { label: 'Billed this month', value: ispPeso(sum(month)), note: month.length + ' bills', hero: true },
    { label: 'Collected this month', value: ispPeso(sum(inv.filter(function (v) { return v.paidAt && v.paidAt.slice(0, 7) === ym; }))), note: 'All bills' },
    { label: 'Outstanding', value: ispPeso(sum(unpaid)), note: unpaid.length + ' unpaid' },
    { label: 'Past due', value: '<span class="' + (late.length ? 'text-red-600 dark:text-red-400' : '') + '">' + ispPeso(sum(late)) + '</span>', note: late.length + ' bills' }
  ]);
  var tabs = [['unpaid', 'Unpaid'], ['overdue', 'Past due'], ['paid', 'Paid'], ['all', 'All']];
  h += '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2"><div class="flex gap-1 overflow-x-auto no-scrollbar">' + tabs.map(function (x) {
    var on = ispFilter.bill === x[0];
    return '<button onclick="ispFilter.bill=\'' + x[0] + '\';renderIsp()" class="h-9 md:h-8 px-3 md:px-2.5 rounded-md text-[13px] whitespace-nowrap ' + (on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + x[1] + '</button>';
  }).join('') + '</div>' +
    '<div class="flex flex-wrap items-center gap-2"><label class="relative flex-1 min-w-full sm:min-w-[200px]"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input type="search" value="' + esc(ispFilter.billQ) + '" oninput="ispFilter.billQ=this.value;ispPaintBills()" placeholder="Bill no., name, account" class="' + FIELD + ' !h-10 md:!h-8 !pl-8"></label>' +
    ispSel('billSort', [['due', 'Sort: due date, oldest'], ['due_desc', 'Sort: due date, newest'], ['amount', 'Sort: amount, highest'], ['name', 'Sort: name A–Z'], ['area', 'Sort: area']], 'ispPaintBills()') + '</div></div>' +
    '<div id="ispBillTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  ispPaintBills();
}
function ispPaintBills() {
  var el = document.getElementById('ispBillTable'); if (!el) return;
  var ids = {}; ispSubs().forEach(function (s) { ids[s.id] = s; });
  var t = today(), f = ispFilter.bill, w = ispFilter.billQ.toLowerCase().split(/\s+/).filter(Boolean), key = ispFilter.billSort;
  var rows = ispD().invoices.filter(function (v) {
    var s = ids[v.subId]; if (!s) return false;
    if (!(f === 'all' || (f === 'paid' ? v.status === 'paid' : f === 'overdue' ? v.status !== 'paid' && v.due < t : v.status !== 'paid'))) return false;
    var hay = (v.no + ' ' + s.name + ' ' + s.acct + ' ' + v.period + ' ' + ispAreaName(s)).toLowerCase();
    return w.every(function (x) { return hay.indexOf(x) >= 0; });
  }).sort(function (a, b) {
    var sa = ids[a.subId], sb = ids[b.subId];
    if (key === 'amount') return b.amount - a.amount;
    if (key === 'name') return sa.name.localeCompare(sb.name);
    if (key === 'area') return ispAreaName(sa).localeCompare(ispAreaName(sb)) || a.due.localeCompare(b.due);
    if (key === 'due_desc' || f === 'paid') return b.due.localeCompare(a.due);
    return a.due.localeCompare(b.due);
  });
  if (!rows.length) { el.innerHTML = '<div class="px-4 py-14 text-center text-[13.5px] text-slate-500">No bills here.</div>'; return; }
  var st = function (v) { var lateV = v.status !== 'paid' && v.due < t; return v.status === 'paid' ? statusDot('emerald', 'Paid · ' + (v.method || '')) : statusDot(lateV ? 'red' : 'amber', lateV ? ispDays(v.due, t) + ' days late' : 'Unpaid'); };
  var h = '<div class="px-4 py-2 text-[12px] text-slate-500 border-b border-slate-100 dark:border-slate-800">' + rows.length + ' bill' + (rows.length === 1 ? '' : 's') + ' · ' + ispPeso(rows.reduce(function (x, v) { return x + v.amount; }, 0)) + '</div>';
  h += '<div class="md:hidden divide-y divide-slate-100 dark:divide-slate-800">';
  rows.slice(0, 200).forEach(function (v) {
    var s = ids[v.subId];
    h += '<div class="px-4 py-3"><div class="flex items-start justify-between gap-3"><button onclick="ispOpenSub(\'' + s.id + '\')" class="text-left min-w-0"><div class="font-medium text-[14.5px] truncate">' + esc(s.name) + '</div>' +
      '<div class="text-[12.5px] text-slate-500"><span class="font-mono">' + esc(v.no) + '</span></div><div class="text-[12.5px] text-slate-500">' + esc(v.period) + ' · due ' + shortDate(v.due) + ' · ' + esc(ispAreaName(s)) + '</div></button>' +
      '<div class="text-right shrink-0"><div class="text-[15px] font-semibold tabular-nums">' + ispPeso(v.amount) + '</div></div></div>' +
      '<div class="flex items-center justify-between gap-2 mt-2">' + st(v) + '<div class="flex gap-2"><button onclick="ispOpenSoa(\'' + v.id + '\')" class="h-10 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-[13px] inline-flex items-center gap-1.5">' + icon('file') + 'SOA</button>' +
      (v.status !== 'paid' ? '<button onclick="ispOpenPayment(\'' + s.id + '\')" class="h-10 px-3 rounded-md bg-blue-600 text-white text-[13px] font-medium">Pay</button>' : '') + '</div></div></div>';
  });
  h += '</div>';
  var th = 'px-3 py-2 text-left text-[12px] font-medium text-slate-500 whitespace-nowrap';
  h += '<div class="hidden md:block overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + th + ' !pl-4">Bill</th><th class="' + th + '">Subscriber</th><th class="' + th + ' hidden lg:table-cell">Area</th><th class="' + th + ' hidden xl:table-cell">Period</th><th class="' + th + '">Due</th><th class="' + th + '">Status</th><th class="' + th + ' text-right">Amount</th><th class="' + th + ' !pr-4"></th></tr></thead><tbody>';
  rows.slice(0, 200).forEach(function (v) {
    var s = ids[v.subId];
    h += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><td class="pl-4 pr-3 py-2.5 font-mono text-[12px] text-slate-500 whitespace-nowrap">' + esc(v.no) + '</td>' +
      '<td class="px-3 py-2.5"><button onclick="ispOpenSub(\'' + s.id + '\')" class="text-left hover:underline underline-offset-4"><span class="font-medium">' + esc(s.name) + '</span></button><div class="text-[12px] text-slate-500 font-mono">' + esc(s.acct) + '</div></td>' +
      '<td class="px-3 py-2.5 hidden lg:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(ispAreaName(s)) + '</td>' +
      '<td class="px-3 py-2.5 hidden xl:table-cell whitespace-nowrap">' + esc(v.period) + '</td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap">' + shortDate(v.due) + '</td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap">' + st(v) + '</td>' +
      '<td class="px-3 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">' + ispPeso(v.amount) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 text-right whitespace-nowrap"><button onclick="ispOpenSoa(\'' + v.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '" title="Statement of account">' + icon('file') + 'SOA</button>' +
      (v.status !== 'paid' ? ' <button onclick="ispOpenPayment(\'' + s.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">Record payment</button>' : '') + '</td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}
function ispRunBilling() {
  var D = ispD(), t = today(), made = 0, msgs = 0;
  ispSubs().forEach(function (s) {
    var k = ispStatusOf(s); if (k !== 'active' && k !== 'overdue') return;
    var due = ispNextBillAfter(s, t);
    for (var g = 0; g < 2; g++) {
      if (ispAdd(due, -10) > t) break;
      if (!D.invoices.some(function (v) { return v.subId === s.id && v.due === due; })) {
        var ym = due.slice(0, 7), seq = D.invoices.filter(function (v) { return v.no.indexOf('INV-' + ym) === 0; }).length + 1;
        var v = { id: uid(), no: 'INV-' + ym + '-' + ('000' + seq).slice(-4), subId: s.id, period: MONTHS[+due.slice(5, 7) - 1] + ' ' + due.slice(0, 4), amount: ispPlan(s.planId).price, issued: t, due: due, status: 'unpaid', paidAt: null, method: null, ref: null };
        D.invoices.push(v); made++;
        msgs += ispRunRule('issued', s, v);
      }
      due = isoDay(new Date(+due.slice(0, 4), +due.slice(5, 7), s.billDay));
    }
  });
  ispSave();
  toast(made ? made + ' bill' + (made > 1 ? 's' : '') + ' issued, ' + msgs + ' message' + (msgs === 1 ? '' : 's') + ' queued' + (ispD().settings.attachSoa ? ', statements attached to the emails' : '') + '.' : 'No bills are due to be issued yet. Bills go out 10 days before the due date.', made ? 'green' : 'info');
}

/* ---------- Automations ---------- */
function ispRenderAutomation() {
  setTopbarActions('<button onclick="ispRunNow()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('play') + 'Run today’s sends</button>');
  var D = ispD(), S = D.settings;
  var h = demoNote('Preview only. Messages are written to the Outbox and nothing leaves this browser. Connecting an SMS gateway and an email service comes with the backend.');
  // Timeline
  var marks = D.rules.filter(function (r) { return r.trigger === 'issued' || r.trigger === 'before_due' || r.trigger === 'on_due' || r.trigger === 'after_due'; }).map(function (r) {
    return { r: r, off: r.trigger === 'issued' ? -r.days : r.trigger === 'before_due' ? -r.days : r.trigger === 'after_due' ? r.days : 0 };
  });
  var lo = -10, hi = 10, pos = function (o) { return (o - lo) / (hi - lo) * 100; };
  h += cardOpen('Billing timeline', '<span class="text-[12px] text-slate-400 hidden sm:inline">What goes out around each due date</span>', 'mb-4') + '<div class="px-16 pt-8 pb-6 overflow-x-auto"><div class="relative min-w-[520px] h-[92px]">' +
    '<div class="absolute left-0 right-0 top-[18px] h-[2px] bg-slate-200 dark:bg-slate-700"></div>' +
    '<div class="absolute top-[18px] h-[2px] bg-red-400/70" style="left:' + pos(0) + '%;right:0"></div>';
  marks.forEach(function (m) {
    var on = m.r.enabled;
    h += '<div class="absolute -translate-x-1/2 flex flex-col items-center w-28 text-center" style="left:' + pos(m.off) + '%;top:8px">' +
      '<span class="w-[22px] h-[22px] rounded-full grid place-items-center border-2 ' + (on ? (m.off === 0 ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-900' : 'bg-white dark:bg-slate-900 border-blue-600 text-blue-600') : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-300') + '">' + icon(m.off === 0 ? 'calendar' : 'zap', '!w-3 !h-3') + '</span>' +
      '<span class="text-[12px] font-medium mt-2 leading-tight ' + (on ? '' : 'text-slate-400 line-through') + '">' + esc(m.r.name) + '</span>' +
      '<span class="text-[11.5px] text-slate-500 mt-0.5">' + (m.off === 0 ? 'Due date' : Math.abs(m.off) + ' days ' + (m.off < 0 ? 'before' : 'after')) + '</span></div>';
  });
  h += '</div></div></div>';

  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">';
  h += cardOpen('Rules', '<span class="text-[12px] text-slate-400">' + D.rules.filter(function (r) { return r.enabled; }).length + ' of ' + D.rules.length + ' on</span>');
  D.rules.forEach(function (r) {
    var when = r.trigger === 'before_due' ? r.days + ' days before the due date' : r.trigger === 'after_due' ? r.days + ' days after the due date, if unpaid' : r.trigger === 'issued' ? 'When the bill is issued, ' + r.days + ' days before due' : ISP_TRIGGERS[r.trigger].label;
    h += '<div class="flex items-center gap-4 px-4 py-3.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0 ' + (r.enabled ? '' : 'opacity-60') + '">' +
      switchBtn(r.enabled, "ispToggleRule('" + r.id + "')", r.name) +
      '<div class="flex-1 min-w-0"><div class="text-[13.5px] font-medium">' + esc(r.name) + '</div><div class="text-[12.5px] text-slate-500">' + esc(when) + (r.suspendAfter ? ' · suspends ' + r.suspendAfter + ' days later' : '') + '</div></div>' +
      '<div class="flex gap-1.5 shrink-0">' +
      ['sms', 'email'].map(function (ch) {
        var has = ch === 'sms' ? r.smsTpl : r.emailTpl;
        if (!has) return '';
        return '<button onclick="ispToggleRuleCh(\'' + r.id + '\',\'' + ch + '\')" title="' + (r[ch] ? 'Turn off ' : 'Turn on ') + ch.toUpperCase() + '" class="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[12px] font-medium border ' + (r[ch] ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' : 'border-slate-200 dark:border-slate-700 text-slate-400') + '">' + icon(ch === 'sms' ? 'sms' : 'mail', '!w-3.5 !h-3.5') + (ch === 'sms' ? 'SMS' : 'Email') + '</button>';
      }).join('') +
      '<button onclick="ispOpenRule(\'' + r.id + '\')" class="w-7 h-7 grid place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Edit rule">' + icon('edit') + '</button></div></div>';
  });
  h += '</div>';

  // Settings column
  var connected = function (v) { return v ? chip('Connected (demo)', 'green') : chip('Not connected', 'slate'); };
  h += '<div class="space-y-4">';
  h += cardOpen('SMS gateway', connected(S.smsProvider)) + '<div class="p-4 space-y-3">' +
    '<div><label class="' + LABEL + '">Provider</label><select onchange="ispSetSetting(\'smsProvider\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]">' + [['', 'Choose later'], ['semaphore', 'Semaphore'], ['twilio', 'Twilio'], ['vonage', 'Vonage'], ['globe', 'Globe Labs']].map(function (o) { return '<option value="' + o[0] + '"' + (S.smsProvider === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Sender name</label><input value="' + esc(S.senderName) + '" maxlength="11" onchange="ispSetSetting(\'senderName\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]"><div class="text-[11.5px] text-slate-400 mt-1">Up to 11 characters. Shows as the SMS sender.</div></div></div></div>';
  h += cardOpen('Email', connected(S.emailProvider)) + '<div class="p-4 space-y-3">' +
    '<div><label class="' + LABEL + '">Service</label><select onchange="ispSetSetting(\'emailProvider\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]">' + [['', 'Choose later'], ['smtp', 'SMTP'], ['sendgrid', 'SendGrid'], ['ses', 'Amazon SES'], ['resend', 'Resend']].map(function (o) { return '<option value="' + o[0] + '"' + (S.emailProvider === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">From address</label><input value="' + esc(S.fromEmail) + '" onchange="ispSetSetting(\'fromEmail\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]"></div>' +
    '<div class="flex items-start justify-between gap-3 pt-1"><div><div class="text-[13px] font-medium">Attach statement of account</div><div class="text-[11.5px] text-slate-400">Every bill email carries the subscriber’s SOA, generated when the bill is issued.</div></div>' + switchBtn(S.attachSoa, "ispSetSetting('attachSoa'," + (!S.attachSoa) + ")", 'Attach statement of account') + '</div></div></div>';
  h += cardOpen('Statement of account', '<button onclick="ispOpenSoaSample()" class="' + UI.link + '">Preview</button>') + '<div class="p-4 space-y-3">' +
    [['legalName', 'Company name on the statement'], ['address', 'Address'], ['tin', 'TIN'], ['hotline', 'Hotline'], ['email', 'Billing email']].map(function (f) {
      return '<div><label class="' + LABEL + '">' + f[1] + '</label><input value="' + esc(S.soa[f[0]]) + '" onchange="ispSetSoa(\'' + f[0] + '\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]"></div>';
    }).join('') +
    '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">Cut-off after (days)</label><input type="number" min="1" value="' + S.soa.cutAfter + '" onchange="ispSetSoa(\'cutAfter\',+this.value)" class="' + FIELD + ' !h-8 !text-[13px]"></div>' +
    '<div><label class="' + LABEL + '">Reconnection fee</label><input type="number" min="0" value="' + S.soa.reconnectFee + '" onchange="ispSetSoa(\'reconnectFee\',+this.value)" class="' + FIELD + ' !h-8 !text-[13px]"></div></div></div></div>';
  h += cardOpen('Send window', '') + '<div class="p-4 grid grid-cols-3 gap-3">' +
    '<div><label class="' + LABEL + '">Daily run</label><input type="time" value="' + S.sendTime + '" onchange="ispSetSetting(\'sendTime\',this.value)" class="' + FIELD + ' !h-8 !text-[13px] !px-2"></div>' +
    '<div><label class="' + LABEL + '">Quiet from</label><input type="time" value="' + S.quietStart + '" onchange="ispSetSetting(\'quietStart\',this.value)" class="' + FIELD + ' !h-8 !text-[13px] !px-2"></div>' +
    '<div><label class="' + LABEL + '">Until</label><input type="time" value="' + S.quietEnd + '" onchange="ispSetSetting(\'quietEnd\',this.value)" class="' + FIELD + ' !h-8 !text-[13px] !px-2"></div>' +
    '<div class="col-span-3 text-[11.5px] text-slate-400">No SMS goes out during quiet hours. Payment receipts wait until morning.</div></div></div>';
  h += '</div></div>';
  document.getElementById('contentInner').innerHTML = h;
}
function ispSetSoa(k, v) { ispD().settings.soa[k] = v; saveState(); toast('Saved.', 'green'); }
function ispSetSetting(k, v) { ispD().settings[k] = v; saveState(); renderIsp(); toast('Saved.', 'green'); }
function ispToggleRule(id) { var r = ispD().rules.filter(function (x) { return x.id === id; })[0]; r.enabled = !r.enabled; ispSave(); }
function ispToggleRuleCh(id, ch) { var r = ispD().rules.filter(function (x) { return x.id === id; })[0]; r[ch] = !r[ch]; ispSave(); }
function ispOpenRule(id) {
  var r = ispD().rules.filter(function (x) { return x.id === id; })[0];
  var tplSel = function (idd, ch, cur) {
    return '<select id="' + idd + '" class="' + FIELD + '"><option value="">None</option>' + ispD().templates.filter(function (t) { return t.channel === ch; }).map(function (t) { return '<option value="' + t.id + '"' + (t.id === cur ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select>';
  };
  var hasDays = r.trigger === 'before_due' || r.trigger === 'after_due' || r.trigger === 'issued';
  var body = '<div class="grid grid-cols-2 gap-4"><div class="col-span-2"><label class="' + LABEL + '">Name</label><input id="ispRName" value="' + esc(r.name) + '" class="' + FIELD + '"></div>' +
    '<div class="' + (hasDays ? '' : 'col-span-2') + '"><label class="' + LABEL + '">When</label><div class="h-9 flex items-center text-[13.5px]">' + esc(ISP_TRIGGERS[r.trigger].label) + '</div></div>' +
    (hasDays ? '<div><label class="' + LABEL + '">Days</label><input id="ispRDays" type="number" min="0" max="30" value="' + r.days + '" class="' + FIELD + '"></div>' : '') +
    '<div><label class="' + LABEL + '">SMS template</label>' + tplSel('ispRSms', 'sms', r.smsTpl) + '</div>' +
    '<div><label class="' + LABEL + '">Email template</label>' + tplSel('ispREmail', 'email', r.emailTpl) + '</div>' +
    (r.trigger === 'after_due' ? '<div class="col-span-2"><label class="' + LABEL + '">Then suspend service after (days, 0 = never)</label><input id="ispRSusp" type="number" min="0" max="30" value="' + (r.suspendAfter || 0) + '" class="' + FIELD + '"></div>' : '') +
    '</div>';
  openDialog('Edit rule', body, dialogButtons('Save rule', "ispSaveRule('" + id + "')"));
}
function ispSaveRule(id) {
  var r = ispD().rules.filter(function (x) { return x.id === id; })[0];
  r.name = val('ispRName') || r.name;
  if (document.getElementById('ispRDays')) r.days = Math.max(0, parseInt(val('ispRDays'), 10) || 0);
  r.smsTpl = val('ispRSms') || null; r.emailTpl = val('ispREmail') || null;
  if (!r.smsTpl) r.sms = false; if (!r.emailTpl) r.email = false;
  if (document.getElementById('ispRSusp')) r.suspendAfter = parseInt(val('ispRSusp'), 10) || 0;
  closeDialog(); ispSave(); toast('Rule saved.', 'green');
}
/* Simulate today's run: send whatever the rules say is due today */
function ispRunNow() {
  var t = today(), n = 0, subs = ispSubs(), ids = {};
  subs.forEach(function (s) { ids[s.id] = s; });
  ispD().rules.forEach(function (r) {
    if (!r.enabled) return;
    if (r.trigger === 'before_due' || r.trigger === 'on_due' || r.trigger === 'after_due') {
      var off = r.trigger === 'before_due' ? -r.days : r.trigger === 'after_due' ? r.days : 0;
      ispD().invoices.forEach(function (v) {
        var s = ids[v.subId];
        if (!s || v.status === 'paid' || s.status === 'cancelled' || ispAdd(v.due, off) !== t) return;
        if (ispD().outbox.some(function (m) { return m.subId === s.id && m.rule === r.name && m.at.slice(0, 10) === t; })) return;
        if (r.sms && ispSend(s, r.smsTpl, 'sms', r.name, v)) n++;
        if (r.email && ispSend(s, r.emailTpl, 'email', r.name, v)) n++;
      });
    }
  });
  ispSave();
  toast(n ? n + ' message' + (n > 1 ? 's' : '') + ' queued (simulated).' : 'Nothing is scheduled for today. Everything due has already gone out.', n ? 'green' : 'info');
}

/* ---------- Templates ---------- */
function ispRenderTemplates() {
  var D = ispD();
  if (!ispTplId || !ispTpl(ispTplId)) ispTplId = D.templates[0].id;
  if (!ispPreviewSub || !ispSub(ispPreviewSub)) ispPreviewSub = (ispSubs()[0] || D.subscribers[0]).id;
  setTopbarActions('<button onclick="ispNewTpl()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'New template</button>');
  var tpl = ispTpl(ispTplId);
  var h = '<div class="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">';
  h += '<div class="' + UI.card + ' py-1.5 overflow-hidden">';
  ['sms', 'email'].forEach(function (ch) {
    h += '<div class="px-4 pt-2.5 pb-1 text-[11.5px] font-medium text-slate-400">' + (ch === 'sms' ? 'SMS' : 'Email') + '</div>';
    D.templates.filter(function (t) { return t.channel === ch; }).forEach(function (t) {
      var on = t.id === ispTplId;
      var used = D.rules.filter(function (r) { return r.smsTpl === t.id || r.emailTpl === t.id; }).length;
      h += '<button onclick="ispTplId=\'' + t.id + '\';renderIsp()" class="w-full flex items-center gap-2.5 px-4 py-2 text-left text-[13px] ' + (on ? 'bg-slate-100 dark:bg-slate-800 font-medium' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50') + '">' +
        '<span class="' + (on ? 'text-blue-600' : 'text-slate-400') + '">' + icon(ch === 'sms' ? 'sms' : 'mail') + '</span><span class="flex-1 truncate">' + esc(t.name) + '</span>' + (used ? '<span class="text-[11px] text-slate-400">' + used + ' rule' + (used > 1 ? 's' : '') + '</span>' : '') + '</button>';
    });
  });
  h += '</div>';
  // Editor + preview
  h += '<div class="' + UI.card + ' min-w-0"><div class="' + UI.head + '"><span class="' + UI.title + '">' + (tpl.channel === 'sms' ? 'SMS' : 'Email') + ' template</span>' +
    '<div class="flex gap-2"><button onclick="ispDeleteTpl()" class="' + UI.btn + ' ' + UI.ghost + '">Delete</button><button onclick="ispSaveTpl()" class="' + UI.btn + ' ' + UI.primary + '">Save</button></div></div>' +
    '<div class="grid grid-cols-1 xl:grid-cols-2">';
  h += '<div class="p-4 space-y-4 xl:border-r border-slate-200 dark:border-slate-800">' +
    '<div><label class="' + LABEL + '">Name</label><input id="ispTName" value="' + esc(tpl.name) + '" class="' + FIELD + '"></div>' +
    (tpl.channel === 'email' ? '<div><label class="' + LABEL + '">Subject</label><input id="ispTSubj" value="' + esc(tpl.subject || '') + '" oninput="ispTplPreview()" onfocus="ispLastField=this" class="' + FIELD + '"></div>' : '') +
    '<div><label class="' + LABEL + '">Message</label><textarea id="ispTBody" rows="' + (tpl.channel === 'sms' ? 5 : 11) + '" oninput="ispTplPreview()" onfocus="ispLastField=this" class="' + FIELD_AREA + ' font-mono !text-[12.5px] leading-relaxed">' + esc(tpl.body) + '</textarea>' +
    '<div id="ispTCount" class="text-[12px] text-slate-400 mt-1"></div></div>' +
    '<div><div class="' + LABEL + '">Insert a field</div><div class="flex flex-wrap gap-1.5">' + ISP_VARS.map(function (v) {
      return '<button onclick="ispInsertVar(\'' + v + '\')" class="h-6 px-2 rounded-[5px] border border-slate-200 dark:border-slate-700 font-mono text-[11.5px] text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600">' + v + '</button>';
    }).join('') + '</div></div></div>';
  h += '<div class="p-4 bg-slate-50 dark:bg-slate-950/40 rounded-br-lg"><div class="flex items-center justify-between gap-2 mb-3"><span class="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">Preview</span>' +
    '<select onchange="ispPreviewSub=this.value;ispTplPreview()" class="' + FIELD + ' !h-7 !w-auto !text-[12px] !pr-7">' + ispSubs().slice(0, 30).map(function (s) { return '<option value="' + s.id + '"' + (s.id === ispPreviewSub ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>' +
    '<div id="ispTPreview"></div></div>';
  h += '</div></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  ispTplPreview();
}
var ispLastField = null;
function ispInsertVar(v) {
  var el = ispLastField && document.body.contains(ispLastField) ? ispLastField : document.getElementById('ispTBody');
  var s = el.selectionStart != null ? el.selectionStart : el.value.length, e = el.selectionEnd != null ? el.selectionEnd : s, ins = '{{' + v + '}}';
  el.value = el.value.slice(0, s) + ins + el.value.slice(e);
  el.focus(); el.selectionStart = el.selectionEnd = s + ins.length;
  ispTplPreview();
}
function ispTplPreview() {
  var tpl = ispTpl(ispTplId), s = ispSub(ispPreviewSub); if (!tpl || !s) return;
  var vars = ispVars(s, ispInvoicesOf(s.id)[0]);
  var body = ispFill(val('ispTBody'), vars), el = document.getElementById('ispTPreview');
  if (tpl.channel === 'sms') {
    el.innerHTML = '<div class="mx-auto max-w-[300px] rounded-[22px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 pt-4">' +
      '<div class="text-center text-[11.5px] text-slate-500 mb-3">' + esc(ispCompany()) + '</div>' +
      '<div class="max-w-[88%] rounded-2xl rounded-bl-md bg-slate-100 dark:bg-slate-800 px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap">' + esc(body) + '</div>' +
      '<div class="text-[11px] text-slate-400 mt-1.5 ml-1">' + esc(ispD().settings.sendTime) + ' · to ' + esc(s.phone) + '</div></div>';
    var raw = val('ispTBody');
    document.getElementById('ispTCount').textContent = body.length + ' characters with real values · ' + ispSegments(body) + ' SMS per send' + (/[^\x00-\x7F₱]/.test(raw) ? ' · special characters may use more' : '');
  } else {
    el.innerHTML = '<div class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">' +
      '<div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-[12.5px] space-y-0.5"><div><span class="text-slate-400 w-14 inline-block">From</span>' + esc(ispCompany()) + ' &lt;' + esc(ispD().settings.fromEmail) + '&gt;</div>' +
      '<div><span class="text-slate-400 w-14 inline-block">To</span>' + esc(s.email) + '</div><div class="font-medium text-[13.5px] pt-1">' + esc(ispFill(val('ispTSubj'), vars)) + '</div></div>' +
      '<div class="px-4 py-4 text-[13px] leading-relaxed whitespace-pre-wrap">' + esc(body) + '</div></div>';
    document.getElementById('ispTCount').textContent = '';
  }
}
function ispSaveTpl() {
  var t = ispTpl(ispTplId); t.name = val('ispTName') || t.name; t.body = val('ispTBody');
  if (t.channel === 'email') t.subject = val('ispTSubj');
  ispSave(); toast('Template saved.', 'green');
}
async function ispDeleteTpl() {
  var D = ispD(), t = ispTpl(ispTplId);
  if (D.rules.some(function (r) { return r.smsTpl === t.id || r.emailTpl === t.id; })) { errorDialog('Template in use', 'A rule uses this template. Pick a different template for that rule first.'); return; }
  if (!(await confirmDialog('Delete "' + t.name + '"?', 'This cannot be undone.', { danger: true, confirmText: 'Delete' }))) return;
  D.templates = D.templates.filter(function (x) { return x.id !== t.id; }); ispTplId = null; ispSave();
}
function ispNewTpl() {
  openDialog('New template', '<div class="grid grid-cols-2 gap-4"><div class="col-span-2"><label class="' + LABEL + '">Name</label><input id="ispNTName" class="' + FIELD + '" placeholder="e.g. Maintenance notice"></div>' +
    '<div class="col-span-2"><label class="' + LABEL + '">Channel</label><select id="ispNTCh" class="' + FIELD + '"><option value="sms">SMS</option><option value="email">Email</option></select></div></div>',
    dialogButtons('Create', 'ispCreateTpl()'));
}
function ispCreateTpl() {
  var name = val('ispNTName'); if (!name) { toast('Give it a name.', 'amber'); return; }
  var ch = val('ispNTCh'), t = { id: uid(), name: name, channel: ch, subject: ch === 'email' ? '{{company}}: ' : '', body: ch === 'sms' ? '{{company}}: Hi {{first_name}}, ' : 'Hi {{first_name}},\n\n\n\n{{company}}' };
  ispD().templates.push(t); ispTplId = t.id; closeDialog(); ispSave();
}

/* ---------- Outbox ---------- */
function ispRenderOutbox() {
  ispActions('');
  var ids = {}; ispSubs().forEach(function (s) { ids[s.id] = s; });
  var all = ispD().outbox.filter(function (m) { return ids[m.subId]; });
  var wk = all.filter(function (m) { return m.at.slice(0, 10) >= ispAdd(today(), -7); });
  var sms = wk.filter(function (m) { return m.channel === 'sms'; });
  var emails = wk.filter(function (m) { return m.channel === 'email'; });
  var h = metricStrip([
    { label: 'Sent, last 7 days', value: wk.length, note: sms.length + ' SMS · ' + emails.length + ' email', hero: true },
    { label: 'Delivered', value: (wk.length ? Math.round(wk.filter(function (m) { return m.status === 'delivered' || m.status === 'opened'; }).length / wk.length * 100) : 0) + '%', note: 'Of all messages' },
    { label: 'Email opened', value: (emails.length ? Math.round(emails.filter(function (m) { return m.status === 'opened'; }).length / emails.length * 100) : 0) + '%', note: emails.length + ' emails' },
    { label: 'Failed', value: '<span class="' + (all.some(function (m) { return m.status === 'failed'; }) ? 'text-red-600 dark:text-red-400' : '') + '">' + all.filter(function (m) { return m.status === 'failed'; }).length + '</span>', note: 'Retry from the message' }
  ]);
  var w = ispFilter.msgQ.toLowerCase().split(/\s+/).filter(Boolean);
  var rows = all.filter(function (m) {
    if (!((ispFilter.chan === 'all' || m.channel === ispFilter.chan) && (ispFilter.msg === 'all' || m.status === ispFilter.msg))) return false;
    var hay = ((ids[m.subId] || {}).name + ' ' + m.to + ' ' + m.rule + ' ' + m.subject + ' ' + m.body).toLowerCase();
    return w.every(function (x) { return hay.indexOf(x) >= 0; });
  });
  if (ispFilter.msgSort === 'old') rows.reverse();
  h += '<div class="' + UI.card + ' overflow-hidden"><div class="card-head flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' +
    segmented([['all', 'All'], ['sms', 'SMS'], ['email', 'Email']], ispFilter.chan, function (k) { return 'ispFilter.chan=\'' + k + '\';renderIsp()'; }) +
    '<select onchange="ispFilter.msg=this.value;renderIsp()" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px]">' + [['all', 'Any status'], ['delivered', 'Delivered'], ['opened', 'Opened'], ['queued', 'Sending'], ['failed', 'Failed']].map(function (o) { return '<option value="' + o[0] + '"' + (ispFilter.msg === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
    ispSel('msgSort', [['new', 'Newest first'], ['old', 'Oldest first']]) +
    '<label class="relative flex-1 min-w-full sm:min-w-[180px]"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input type="search" value="' + esc(ispFilter.msgQ) + '" onchange="ispFilter.msgQ=this.value;renderIsp()" placeholder="Name, number, wording" class="' + FIELD + ' !h-10 md:!h-8 !pl-8"></label>' +
    '<span class="ml-auto text-[12px] text-slate-400">' + rows.length + ' messages</span></div>';
  if (!rows.length) h += '<div class="px-4 py-14 text-center text-[13.5px] text-slate-500">No messages.</div>';
  rows.slice(0, 150).forEach(function (m) { h += ispMsgRow(m); });
  document.getElementById('contentInner').innerHTML = h + '</div>';
}
function ispOpenMsg(id) {
  var m = ispD().outbox.filter(function (x) { return x.id === id; })[0]; if (!m) return;
  var s = ispSub(m.subId) || { name: '?' };
  var body = '<div class="grid grid-cols-[90px_1fr] gap-y-1.5 text-[13px] mb-4"><span class="text-slate-500">To</span><span>' + esc(s.name) + ' · ' + esc(m.to) + '</span>' +
    '<span class="text-slate-500">Channel</span><span>' + (m.channel === 'sms' ? 'SMS' : 'Email') + '</span><span class="text-slate-500">Rule</span><span>' + esc(m.rule) + '</span>' +
    '<span class="text-slate-500">Time</span><span>' + fmtDateTime(m.at) + '</span><span class="text-slate-500">Status</span><span>' + esc(m.status.charAt(0).toUpperCase() + m.status.slice(1)) + (m.error ? ' · ' + esc(m.error) : '') + '</span></div>' +
    (m.subject ? '<div class="font-medium text-[13.5px] mb-1">' + esc(m.subject) + '</div>' : '') +
    '<div class="rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-[13px] whitespace-pre-wrap leading-relaxed">' + esc(m.body) + '</div>' +
    (m.soa && ispInv(m.soa) ? '<button onclick="closeDialog();ispOpenSoa(\'' + m.soa + '\')" class="mt-3 w-full flex items-center gap-3 px-3 py-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-blue-400 text-left">' +
      '<span class="w-9 h-10 grid place-items-center rounded bg-red-50 dark:bg-red-950/40 text-red-600 text-[10px] font-bold">PDF</span><span class="flex-1 min-w-0"><span class="block text-[13px] font-medium truncate">' + esc(ispSoaNo(ispInv(m.soa))) + '.pdf</span><span class="block text-[12px] text-slate-500">Statement of account · tap to view</span></span>' + icon('external', 'text-slate-400') + '</button>' : '');
  openDialog('Message', body, (m.status === 'failed' ? '<button onclick="ispRetry(\'' + m.id + '\')" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">Retry</button>' : '') + '<button onclick="closeDialog()" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3">Close</button>');
}
function ispRetry(id) {
  var m = ispD().outbox.filter(function (x) { return x.id === id; })[0];
  m.status = 'queued'; m.error = ''; m.at = new Date().toISOString();
  closeDialog(); ispSave();
  setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); }, 1200);
  toast('Retrying (demo).', 'info');
}

/* ---------- Badges + search ---------- */
function refreshIspBadges() {
  if (!state.isp) return;
  var subs = ispSubs(true);
  var overdue = subs.filter(function (s) { return ispStatusOf(s) === 'overdue'; }).length;
  setBadge('ispBadgeOverdue', overdue);
  var ids = {}; subs.forEach(function (s) { ids[s.id] = 1; });
  setBadge('ispBadgeUnpaid', ispD().invoices.filter(function (v) { return ids[v.subId] && v.status !== 'paid'; }).length);
  var out = 0, need = 0;
  if (typeof ispSup === 'function') { out = ispSup().outages.filter(function (o) { return o.status !== 'restored'; }).length; need = ispSup().convos.filter(ispChatNeeds).length; }
  setBadge('ispBadgeOutage', out); setBadge('ispBadgeChat', need);
  var dot = document.getElementById('railDot-isp'); if (dot) dot.classList.toggle('hidden', !overdue && !out && !need);
  if (typeof renderBottomNav === 'function') renderBottomNav();
}
function ispPaletteItems() {
  var out = [{ icon: '+', label: 'Add subscriber', sub: 'Internet', run: ispOpenNewSub }];
  ispSubs(true).forEach(function (s) {
    out.push({ icon: initials(s.name), person: true, label: s.name, sub: s.acct + ' · ' + ispAreaName(s) + ' · ' + ispPlan(s.planId).name + ' · ' + ISP_STATUS[ispStatusOf(s)].label, run: function () { ispOpenSub(s.id); } });
  });
  return out;
}
