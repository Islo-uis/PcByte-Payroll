/* ============================================================
   PAYTRACK CRM — employee.js
   Employee Self-Service Portal: sign-in, payslips, pay disputes,
   leave & cash-advance requests.
   Requires: alerts.js, auth.js, payroll-core.js
   ============================================================ */

var EMP_SESSION_KEY = 'paytrack_emp_session';
var EMP_LOCK_KEY = 'paytrack_emp_lock';
var me = null;
var currentTab = 'home';
var selectedPayslipId = null;

/* =================================================================
   SESSION
   ================================================================= */
function getEmpSession() { try { return JSON.parse(sessionStorage.getItem(EMP_SESSION_KEY) || 'null'); } catch (e) { return null; } }
function resolveMe() {
  var s = getEmpSession(); if (!s) return null;
  var e = getEmployee(s.id);
  if (!e || e.status === 'archived' || e.status === 'inactive') return null;
  return e;
}
function getLocks() { try { return JSON.parse(localStorage.getItem(EMP_LOCK_KEY) || '{}'); } catch (e) { return {}; } }
function setLocks(l) { try { localStorage.setItem(EMP_LOCK_KEY, JSON.stringify(l)); } catch (e) {} }

function portalLogin() {
  var idIn = (document.getElementById('pEmpId').value || '').trim().toLowerCase();
  var pin = document.getElementById('pPin').value || '';
  var err = document.getElementById('pError');
  err.classList.add('hidden');
  function fail(msg) { err.textContent = msg; err.classList.remove('hidden'); document.getElementById('pPin').value = ''; }

  var locks = getLocks(), lk = locks[idIn];
  if (lk && lk.until && lk.until > Date.now()) {
    fail('Too many attempts. Try again in ' + Math.ceil((lk.until - Date.now()) / 60000) + ' minute(s).');
    return;
  }
  var emp = null;
  for (var i = 0; i < state.employees.length; i++) if ((state.employees[i].empId || '').toLowerCase() === idIn) { emp = state.employees[i]; break; }
  if (!emp || String(emp.pin || '') !== pin) {
    lk = lk && !(lk.until && lk.until <= Date.now()) ? lk : { count: 0 };
    lk.count++;
    if (lk.count >= 5) { lk.until = Date.now() + 5 * 60000; lk.count = 0; }
    locks[idIn] = lk; setLocks(locks);
    fail(lk.until ? 'Too many attempts. Portal locked for 5 minutes.' : 'Employee ID or PIN is incorrect.');
    return;
  }
  if (emp.status === 'archived' || emp.status === 'inactive') { fail('Your portal access is inactive. Please contact your branch manager.'); return; }
  delete locks[idIn]; setLocks(locks);
  sessionStorage.setItem(EMP_SESSION_KEY, JSON.stringify({ id: emp.id, at: new Date().toISOString() }));
  me = emp;
  empLog('LOGIN', 'Portal', emp.id, emp.name + ' signed in to the Employee Portal');
  showPortal();
}
function portalLogout() {
  if (me) empLog('LOGOUT', 'Portal', me.id, me.name + ' signed out of the Employee Portal');
  sessionStorage.removeItem(EMP_SESSION_KEY);
  me = null;
  location.reload();
}

/* Activity log entries attributed to the employee (not to a staff account) */
function empLog(action, entityType, entityId, description, metadata) {
  state.logs.unshift({
    id: uid(), ts: new Date().toISOString(), userId: me ? me.id : null, userName: me ? me.name : 'employee', userRole: 'employee',
    branchId: me ? me.branchId : null, action: action, entityType: entityType, entityId: entityId, description: description, metadata: metadata || null
  });
  if (state.logs.length > 1000) state.logs = state.logs.slice(0, 1000);
  saveState();
}

/* =================================================================
   SHELL
   ================================================================= */
function applyBranding() {
  var c = state.settings.company || 'PayTrack CRM';
  document.querySelectorAll('[data-company]').forEach(function (el) { el.textContent = c; });
  document.querySelectorAll('[data-cur]').forEach(function (el) { el.textContent = '(' + cur$() + ')'; });
}
function showPortal() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('portalView').classList.remove('hidden');
  document.getElementById('meAvatar').textContent = initials(me.name);
  document.getElementById('meName').textContent = me.name;
  document.getElementById('meSub').textContent = (me.empId || '') + ' · ' + getBranchName(me.branchId);
  var opts = '';
  LEAVE_TYPES.forEach(function (t) { opts += '<option value="' + t.id + '">' + t.label + (t.paid ? '' : ' (unpaid)') + '</option>'; });
  document.getElementById('leaveType').innerHTML = opts;
  var hash = (location.hash || '').replace('#', '');
  switchTab(['home', 'payslips', 'disputes', 'leave', 'cash', 'requests'].indexOf(hash) >= 0 ? hash : 'home');
}
function switchTab(tab) {
  currentTab = tab;
  if (history.replaceState) history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('.ptab').forEach(function (b) {
    var on = b.getAttribute('data-tab') === tab;
    b.classList.toggle('border-blue-600', on);
    b.classList.toggle('text-blue-700', on);
    b.classList.toggle('dark:text-blue-300', on);
    b.classList.toggle('border-transparent', !on);
    b.classList.toggle('text-slate-600', !on);
    b.classList.toggle('dark:text-slate-400', !on);
  });
  document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.add('hidden'); });
  document.getElementById('tab-' + tab).classList.remove('hidden');
  renderTab();
  window.scrollTo(0, 0);
}
function renderTab() {
  if (!me) return;
  if (currentTab === 'home') renderHome();
  else if (currentTab === 'payslips') renderPayslips();
  else if (currentTab === 'disputes') renderMyDisputes();
  else if (currentTab === 'cash') renderCashOutstanding();
  else if (currentTab === 'requests') renderRequests();
  refreshBadges();
}
function refreshBadges() {
  var unread = 0;
  myDisputes().forEach(function (d) { unread += disputeUnreadFor(d, 'employee'); });
  var needsReply = myDisputes().filter(function (d) { return d.status === 'needs_info'; }).length;
  var tb = document.getElementById('tabDisputeBadge');
  var n = unread || needsReply;
  tb.textContent = n; tb.classList.toggle('hidden', !n);
  var bell = document.getElementById('bellBadge');
  var total = unread + unseenDecisions().length;
  bell.textContent = total; bell.classList.toggle('hidden', !total);
  bell.style.display = total ? '' : 'none';
}

function openPortalModal(id) {
  var el = document.getElementById(id);
  el.classList.remove('hidden'); el.classList.add('flex');
  requestAnimationFrame(function () { el.classList.remove('hidden-fade'); });
  document.body.style.overflow = 'hidden';
}
function closePortalModal(id) {
  var el = document.getElementById(id);
  el.classList.add('hidden-fade');
  setTimeout(function () { el.classList.add('hidden'); el.classList.remove('flex'); }, 150);
  document.body.style.overflow = '';
}

/* =================================================================
   DATA HELPERS
   ================================================================= */
function myDisputes() {
  return state.disputes.filter(function (d) { return d.empId === me.id; })
    .sort(function (a, b) { return (b.updatedAt || '').localeCompare(a.updatedAt || ''); });
}
/* Periods the employee can see: the current cutoff plus up to 11 earlier
   ones that actually have pay data (finalized, time records, or credits). */
function myPeriods() {
  var out = [], cur = curPeriodId(), ps = getPeriods(), started = false;
  for (var i = 0; i < ps.length && out.length < 12; i++) {
    var p = ps[i];
    if (p.id === cur) { started = true; out.push(p); continue; }
    if (!started) continue;
    var hasData = isPeriodFinalized(me.branchId, p.id) ||
      state.attendance.some(function (a) { return a.empId === me.id && a.date >= p.start && a.date <= p.end; }) ||
      state.adjustments.some(function (a) { return a.empId === me.id && a.periodId === p.id; });
    if (hasData) out.push(p);
  }
  return out;
}
function latestPayslip() {
  var ps = myPeriods();
  for (var i = 0; i < ps.length; i++) if (isPeriodFinalized(me.branchId, ps[i].id)) return getPayslip(me, ps[i].id);
  return ps.length ? getPayslip(me, ps[0].id) : null;
}
function canDisputePeriod(period) { return new Date() <= disputeDeadline(period); }
function disputablePeriods() { return myPeriods().filter(canDisputePeriod); }

/* Leave / cash decisions the employee hasn't seen yet */
function seenKey() { return 'paytrack_emp_seen_' + me.id; }
function getSeen() { try { return localStorage.getItem(seenKey()) || ''; } catch (e) { return ''; } }
function markSeen() { try { localStorage.setItem(seenKey(), new Date().toISOString()); } catch (e) {} }
function unseenDecisions() {
  var seen = getSeen();
  var out = [];
  state.leaves.forEach(function (l) { if (l.empId === me.id && l.createdBy === me.id && l.status !== 'pending' && l.status !== 'cancelled' && l.updatedAt > seen) out.push(l); });
  state.employeeDeductions.forEach(function (d) { if (d.empId === me.id && d.source === 'portal' && d.decidedAt && d.decidedAt > seen) out.push(d); });
  return out;
}

/* =================================================================
   HOME
   ================================================================= */
function renderHome() {
  var ps = latestPayslip();
  var ds = myDisputes();
  var openDs = ds.filter(disputeIsOpen);
  var pendingLeaves = state.leaves.filter(function (l) { return l.empId === me.id && l.status === 'pending'; }).length;
  var caBalance = 0;
  state.employeeDeductions.forEach(function (d) { if (d.empId === me.id && d.active && !d.pending && d.balance > 0) caBalance += d.balance; });

  var h = '<div class="mb-6"><h1 class="text-2xl font-bold">Hi, ' + esc(me.name.split(' ')[0]) + ' 👋</h1><p class="text-sm text-slate-500 dark:text-slate-400 mt-1">' + esc(me.position || '') + (me.position ? ' · ' : '') + esc(getBranchName(me.branchId)) + '</p></div>';

  // Needs-reply callout
  var needs = ds.filter(function (d) { return d.status === 'needs_info'; });
  needs.forEach(function (d) {
    h += '<button onclick="openDisputeView(\'' + d.id + '\')" class="w-full text-left mb-4 flex items-center gap-3 p-4 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 hover:shadow">' +
      '<span class="text-2xl">💬</span><div class="flex-1"><div class="text-sm font-semibold text-violet-800 dark:text-violet-200">Payroll needs more information on ' + esc(d.ticketNo) + '</div><div class="text-xs text-violet-700/80 dark:text-violet-300/80">Reply so they can finish reviewing your dispute.</div></div><span class="text-violet-700 dark:text-violet-300 text-sm font-medium">Reply →</span></button>';
  });

  h += '<div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">';
  // Latest pay
  h += '<div class="lg:col-span-2 rounded-2xl p-6 text-white bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 shadow-lg relative overflow-hidden">';
  h += '<div class="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10"></div>';
  if (ps) {
    h += '<div class="relative"><div class="flex items-center gap-2 text-xs text-white/80"><span>' + (ps.final ? 'Latest payslip' : 'Current period (preliminary)') + '</span><span class="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold">' + esc(ps.period.label) + '</span></div>';
    h += '<div class="text-4xl font-bold mt-2 tracking-tight">' + fmt$(ps.p.netPay) + '</div><div class="text-xs text-white/80 mt-1">Net pay · Gross ' + fmt$(ps.p.gross) + ' · Deductions ' + fmt$(ps.p.totalDed) + '</div>';
    h += '<div class="flex flex-wrap gap-2 mt-5"><button onclick="selectedPayslipId=\'' + ps.period.id + '\';switchTab(\'payslips\')" class="px-4 py-2 rounded-lg bg-white text-indigo-700 text-sm font-semibold hover:bg-indigo-50">View payslip</button>';
    if (canDisputePeriod(ps.period)) h += '<button onclick="openNewDispute({periodId:\'' + ps.period.id + '\'})" class="px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-sm font-medium">Something wrong? Report it</button>';
    h += '</div></div>';
  } else h += '<div class="relative text-sm">No payslips yet.</div>';
  h += '</div>';

  // Quick stats
  h += '<div class="grid grid-cols-1 gap-3">';
  h += homeStat('Open pay disputes', openDs.length, 'violet', "switchTab('disputes')");
  h += homeStat('Pending leave requests', pendingLeaves, 'amber', "switchTab('requests')");
  h += homeStat('Cash advance balance', fmt$(caBalance), 'emerald', "switchTab('requests')");
  h += '</div></div>';

  // Updates feed
  var feed = [];
  ds.forEach(function (d) {
    (d.messages || []).forEach(function (m) {
      if (m.internal || m.from === 'employee') return;
      feed.push({ ts: m.ts, icon: m.from === 'system' ? '⚑' : '💬', text: (m.from === 'system' ? m.text : 'Payroll replied') + ' — ' + d.ticketNo, sub: m.from === 'system' ? '' : m.text, action: "openDisputeView('" + d.id + "')", unread: m.from === 'staff' && (!d.employeeLastSeen || m.ts > d.employeeLastSeen) });
    });
  });
  var seen = getSeen();
  state.leaves.forEach(function (l) {
    if (l.empId !== me.id || l.status === 'pending' || l.createdBy !== me.id) return;
    feed.push({ ts: l.updatedAt, icon: l.status === 'approved' ? '✅' : '🗓', text: leaveTypeLabel(l.leaveType) + ' ' + fmtDate(l.startDate) + ' was ' + l.status, action: "switchTab('requests')", unread: l.updatedAt > seen && l.status !== 'cancelled' });
  });
  state.employeeDeductions.forEach(function (d) {
    if (d.empId !== me.id || d.source !== 'portal' || !d.decidedAt) return;
    feed.push({ ts: d.decidedAt, icon: d.status === 'approved' ? '✅' : '✕', text: 'Cash advance of ' + fmt$(d.balance) + ' was ' + d.status, sub: d.decisionNote || '', action: "switchTab('requests')", unread: d.decidedAt > seen });
  });
  feed.sort(function (a, b) { return (b.ts || '').localeCompare(a.ts || ''); });

  h += '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  h += '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between"><div class="font-semibold text-sm">Recent updates</div>' + (feed.some(function (f) { return f.unread; }) ? '<button onclick="markSeen();renderTab()" class="text-xs text-blue-600 dark:text-blue-400">Mark all as read</button>' : '') + '</div>';
  if (!feed.length) h += '<div class="px-5 py-10 text-center text-sm text-slate-500">You\'re all caught up. Updates on your requests and disputes appear here.</div>';
  feed.slice(0, 8).forEach(function (f) {
    h += '<button onclick="' + f.action + '" class="w-full text-left flex gap-3 px-5 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50">' +
      '<span class="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 grid place-items-center shrink-0">' + f.icon + '</span>' +
      '<div class="flex-1 min-w-0"><div class="text-sm ' + (f.unread ? 'font-semibold' : '') + '">' + esc(f.text) + '</div>' + (f.sub ? '<div class="text-xs text-slate-500 truncate">' + esc(f.sub) + '</div>' : '') + '<div class="text-[11px] text-slate-400 mt-0.5">' + relTime(f.ts) + '</div></div>' +
      (f.unread ? '<span class="w-2 h-2 rounded-full bg-blue-600 mt-2 shrink-0"></span>' : '') + '</button>';
  });
  h += '</div>';
  document.getElementById('tab-home').innerHTML = h;
}
function homeStat(label, value, color, action) {
  return '<button onclick="' + action + '" class="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow transition flex items-center justify-between">' +
    '<div><div class="text-[11px] text-slate-500 uppercase tracking-wider font-semibold">' + label + '</div><div class="text-xl font-bold mt-1 text-' + color + '-600 dark:text-' + color + '-400">' + value + '</div></div><span class="text-slate-400">→</span></button>';
}

/* =================================================================
   PAYSLIPS
   ================================================================= */
function renderPayslips() {
  var periods = myPeriods();
  if (!selectedPayslipId || !periods.some(function (p) { return p.id === selectedPayslipId; })) {
    var lp = latestPayslip(); selectedPayslipId = lp ? lp.period.id : (periods[0] && periods[0].id);
  }
  var h = '<div class="grid grid-cols-1 lg:grid-cols-4 gap-4">';
  // Period list
  h += '<div class="lg:col-span-1"><div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  h += '<div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500">Pay periods</div>';
  h += '<div class="flex lg:block overflow-x-auto no-scrollbar">';
  periods.forEach(function (p) {
    var s = getPayslip(me, p.id), on = p.id === selectedPayslipId;
    var openCount = state.disputes.filter(function (d) { return d.empId === me.id && d.periodId === p.id && disputeIsOpen(d); }).length;
    h += '<button onclick="selectedPayslipId=\'' + p.id + '\';renderPayslips()" class="shrink-0 lg:w-full text-left px-4 py-3 border-r lg:border-r-0 lg:border-b border-slate-100 dark:border-slate-800 ' + (on ? 'bg-blue-50 dark:bg-blue-950/40 lg:border-l-4 lg:border-l-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50') + '">' +
      '<div class="text-xs font-medium whitespace-nowrap">' + esc(p.label) + '</div>' +
      '<div class="flex items-center gap-2 mt-1"><span class="text-sm font-semibold">' + fmt$(s.p.netPay) + '</span>' +
      '<span class="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded ' + (s.final ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800') + '">' + (s.final ? 'Final' : 'Draft') + '</span>' +
      (openCount ? '<span class="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">⚑ ' + openCount + '</span>' : '') + '</div></button>';
  });
  h += '</div></div></div>';

  // Payslip
  h += '<div class="lg:col-span-3 space-y-4">';
  var ps = getPayslip(me, selectedPayslipId);
  if (ps) h += payslipCard(ps);
  h += '</div></div>';
  document.getElementById('tab-payslips').innerHTML = h;
}

function payslipCard(ps) {
  var p = ps.p, period = ps.period;
  var allowDispute = canDisputePeriod(period);
  var periodDisputes = state.disputes.filter(function (d) { return d.empId === me.id && d.periodId === period.id; });
  var disputedKeys = {};
  periodDisputes.forEach(function (d) { if (disputeIsOpen(d)) disputedKeys[d.lineKey] = d; });

  var h = '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden" id="payslipPrintable">';
  h += '<div class="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-4">';
  h += '<div><div class="text-xs text-slate-500">' + esc(state.settings.company || 'Payslip') + '</div><div class="text-lg font-bold">' + esc(period.label) + '</div>';
  h += '<div class="text-xs text-slate-500 mt-1">' + esc(me.name) + ' · ' + esc(me.empId) + ' · ' + esc(getBranchName(me.branchId)) + '</div></div>';
  h += '<div class="text-right"><span class="inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ' + (ps.final ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300') + '">' + (ps.final ? 'Final · ' + fmtDate(ps.finalizedAt.slice(0, 10)) : 'Preliminary') + '</span>';
  h += '<div class="text-xs text-slate-500 mt-2">Net pay</div><div class="text-3xl font-bold text-blue-600 dark:text-blue-400">' + fmt$(p.netPay) + '</div></div></div>';

  if (!ps.final) h += '<div class="px-5 py-2.5 text-xs bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 border-b border-amber-100 dark:border-amber-900/50">This period is still open — figures update as your attendance is recorded and may change before payroll is finalized.</div>';
  if (periodDisputes.some(disputeIsOpen)) h += '<div class="px-5 py-2.5 text-xs bg-violet-50 dark:bg-violet-950/20 text-violet-800 dark:text-violet-300 border-b border-violet-100 dark:border-violet-900/50">⚑ You have an open dispute on this payslip. Flagged lines are being reviewed.</div>';

  var lines = payslipLines(p);
  function section(title, kinds) {
    var rows = lines.filter(function (L) { return kinds.indexOf(L.kind) >= 0; });
    var s = '<div class="px-5 pt-4"><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">' + title + '</div>';
    rows.forEach(function (L) {
      var flagged = disputedKeys[L.key];
      s += '<div class="line-row flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800 text-sm ' + (flagged ? 'bg-violet-50 dark:bg-violet-950/30 -mx-2 px-2 rounded' : '') + '">' +
        '<span class="' + (L.kind === 'info' ? 'text-slate-500 text-xs' : '') + '">' + (flagged ? '<span class="text-violet-600" title="Under review">⚑</span> ' : '') + esc(L.label) + '</span>' +
        '<span class="flex items-center gap-2">' +
        (allowDispute && !flagged && L.kind !== 'info' ? '<button onclick="openNewDispute({periodId:\'' + period.id + '\',lineKey:\'' + esc(L.key) + '\'})" class="dispute-btn no-print text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-violet-700 hover:border-violet-400 transition">Dispute</button>' : '') +
        (flagged ? '<button onclick="openDisputeView(\'' + flagged.id + '\')" class="no-print text-[11px] text-violet-700 dark:text-violet-300 underline">' + esc(flagged.ticketNo) + '</button>' : '') +
        '<span class="tabular-nums ' + (L.kind === 'deduction' ? 'text-red-600' : (L.kind === 'earning' ? 'text-emerald-700 dark:text-emerald-400' : '')) + '">' + (L.kind === 'deduction' ? '− ' : '') + fmt$(L.amount) + '</span></span></div>';
    });
    return s + '</div>';
  }
  h += '<div class="grid grid-cols-1 md:grid-cols-2">' + section('Earnings', ['earning', 'info']) + section('Deductions', ['deduction']) + '</div>';
  h += '<div class="px-5 py-4 mt-3 bg-slate-50 dark:bg-slate-800/40 grid grid-cols-3 text-center text-sm">';
  h += '<div><div class="text-[11px] text-slate-500">Gross</div><div class="font-semibold">' + fmt$(p.gross) + '</div></div>';
  h += '<div><div class="text-[11px] text-slate-500">Deductions</div><div class="font-semibold text-red-600">− ' + fmt$(p.totalDed) + '</div></div>';
  h += '<div><div class="text-[11px] text-slate-500">Net pay</div><div class="font-bold text-blue-600 dark:text-blue-400">' + fmt$(p.netPay) + '</div></div></div>';

  h += '<div class="no-print px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">';
  h += '<div class="text-xs text-slate-500">' + (allowDispute ? 'You can raise a concern about this payslip until <strong>' + fmtDate(disputeDeadline(period).toISOString().slice(0, 10)) + '</strong>. Hover any line and click <em>Dispute</em>.' : 'The dispute window for this period has closed. Contact your branch manager directly.') + '</div>';
  h += '<div class="flex gap-2"><button onclick="printMyPayslip()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">🖨 Print / PDF</button>';
  if (allowDispute) h += '<button onclick="openNewDispute({periodId:\'' + period.id + '\'})" class="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold">⚑ Report a problem</button>';
  h += '</div></div></div>';

  // Time records — employees verify their own attendance
  var att = empAttendanceInPeriod(me.id, period).sort(function (a, b) { return a.date.localeCompare(b.date); });
  h += '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  h += '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Your time records</div><div class="text-xs text-slate-500 mt-0.5">This is what your pay is calculated from. Missing a day or wrong time? Report it from the row.</div></div>';
  if (!att.length) {
    h += '<div class="px-5 py-8 text-center text-sm text-slate-500">No time records for this period yet.' + (allowDispute ? ' <button onclick="openNewDispute({periodId:\'' + period.id + '\',category:\'attendance\'})" class="text-violet-700 dark:text-violet-300 underline">Report missing days</button>' : '') + '</div>';
  } else {
    h += '<div class="overflow-x-auto"><table class="w-full min-w-[620px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-left">Date</th><th class="px-4 py-2 text-left">Status</th><th class="px-4 py-2 text-left">In</th><th class="px-4 py-2 text-left">Out</th><th class="px-4 py-2 text-right">Late</th><th class="px-4 py-2 text-right">Undertime</th><th class="px-4 py-2 text-right">OT</th><th class="px-4 py-2"></th></tr></thead><tbody>';
    att.forEach(function (a) {
      var cat = a.dayStatus === 'absent' ? 'absence' : (a.late || a.ut ? 'late_ut' : 'attendance');
      var sc = { present: 'emerald', absent: 'red', leave: 'violet', holiday: 'blue' }[a.dayStatus] || 'slate';
      h += '<tr class="line-row border-b border-slate-100 dark:border-slate-800">' +
        '<td class="px-4 py-2 font-mono text-xs">' + fmtDate(a.date) + '</td>' +
        '<td class="px-4 py-2"><span class="text-[10px] px-2 py-0.5 rounded-full bg-' + sc + '-100 dark:bg-' + sc + '-950/40 text-' + sc + '-700 dark:text-' + sc + '-300">' + esc(a.dayStatus) + '</span></td>' +
        '<td class="px-4 py-2 font-mono text-xs">' + (a.timeIn || '—') + '</td><td class="px-4 py-2 font-mono text-xs">' + (a.timeOut || '—') + '</td>' +
        '<td class="px-4 py-2 text-right text-xs ' + (a.late ? 'text-amber-600' : 'text-slate-400') + '">' + (a.late || 0) + 'm</td>' +
        '<td class="px-4 py-2 text-right text-xs ' + (a.ut ? 'text-amber-600' : 'text-slate-400') + '">' + (a.ut || 0) + 'm</td>' +
        '<td class="px-4 py-2 text-right text-xs ' + (a.ot ? 'text-emerald-600' : 'text-slate-400') + '">' + (a.ot || 0) + 'h</td>' +
        '<td class="px-4 py-2 text-right">' + (allowDispute ? '<button onclick="openNewDispute({periodId:\'' + period.id + '\',category:\'' + cat + '\',dates:[\'' + a.date + '\']})" class="dispute-btn text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-violet-700 hover:border-violet-400">Report issue</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '</div>';
  return h;
}

function printMyPayslip() {
  var el = document.getElementById('payslipPrintable'); if (!el) return;
  var clone = el.cloneNode(true);
  clone.querySelectorAll('.no-print, .dispute-btn').forEach(function (n) { n.remove(); });
  var w = window.open('', '', 'width=820,height=900');
  if (!w) { toast('Allow pop-ups to print.', 'red'); return; }
  w.document.write('<html><head><title>Payslip — ' + esc(me.name) + '</title><script src="https://cdn.tailwindcss.com"><\/script><style>body{font-family:system-ui,sans-serif;padding:24px}</style></head><body>' + clone.outerHTML + '<script>setTimeout(function(){window.print();},600)<\/script></body></html>');
  w.document.close();
}

/* =================================================================
   NEW DISPUTE WIZARD
   ================================================================= */
var nd = null; // wizard state

function openNewDispute(preset) {
  preset = preset || {};
  var periods = disputablePeriods();
  if (!periods.length) { errorDialog('Nothing to dispute', 'There are no payslips within the dispute window.'); return; }
  nd = {
    step: 1,
    periodId: preset.periodId && periods.some(function (p) { return p.id === preset.periodId; }) ? preset.periodId : periods[0].id,
    category: preset.category || '',
    lineKey: preset.lineKey || '',
    expected: '',
    notSure: false,
    dates: preset.dates ? preset.dates.slice() : [],
    description: '',
    files: [],
    urgent: false,
    confirm: false
  };
  if (nd.lineKey && !nd.category) nd.category = guessCategory(nd.lineKey);
  if (nd.category && !nd.lineKey) nd.lineKey = suggestedLine(nd.category);
  if (preset.lineKey || preset.category) nd.step = 2;
  renderWizard();
  openPortalModal('modalNewDispute');
}
function guessCategory(key) {
  for (var i = 0; i < DISPUTE_CATEGORIES.length; i++) {
    var c = DISPUTE_CATEGORIES[i];
    for (var j = 0; j < c.lines.length; j++) if (key === c.lines[j] || (c.lines[j].slice(-1) === ':' && key.indexOf(c.lines[j]) === 0)) return c.id;
  }
  return key === 'netPay' ? 'other' : 'other';
}
function suggestedLine(catId) {
  var c = getDisputeCategory(catId);
  var ps = getPayslip(me, nd.periodId); if (!ps) return '';
  var lines = payslipLines(ps.p);
  for (var j = 0; j < c.lines.length; j++) {
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].key === c.lines[j] || (c.lines[j].slice(-1) === ':' && lines[i].key.indexOf(c.lines[j]) === 0)) return lines[i].key;
    }
  }
  return 'netPay';
}
function ndPayslip() { return getPayslip(me, nd.periodId); }
function ndLine() { var ps = ndPayslip(); return ps ? findLine(ps.p, nd.lineKey) : null; }
function ndClaim() {
  var L = ndLine(); if (!L || nd.notSure || nd.expected === '') return null;
  return disputeClaimAmount(L.kind, L.amount, parseFloat(nd.expected));
}

var PLACEHOLDERS = {
  attendance: 'e.g. I worked on Mar 3 and Mar 4 but they are not on my time records. I forgot to clock in on Mar 3; my supervisor (Mr. Cruz) can confirm.',
  absence: 'e.g. I was marked absent on Mar 5 but I was sent to the Makati branch for inventory that day.',
  late_ut: 'e.g. I arrived at 8:00 but the biometric was down until 8:40. Other staff had the same problem.',
  overtime: 'e.g. I rendered 3 hours OT on Mar 7 (approved by Ms. Reyes) but it shows 0 hours.',
  holiday: 'e.g. I worked on the regular holiday (Apr 9) but was not paid holiday premium.',
  leave: 'e.g. My sick leave on Mar 10 was approved but it was not credited.',
  govt: 'e.g. SSS deduction is higher than my contribution bracket.',
  loan: 'e.g. My cash advance was fully paid last cutoff but it is still being deducted.',
  rate: 'e.g. My daily rate was increased to ₱650 effective Mar 1 but I am still paid ₱620.',
  other: 'Describe what looks wrong and what you expected instead.'
};

function renderWizard() {
  var stepsLbl = ['What\'s wrong', 'Details', 'Review'];
  document.getElementById('ndSteps').innerHTML = stepsLbl.map(function (s, i) {
    return '<span class="' + (i + 1 === nd.step ? 'text-blue-600 dark:text-blue-400 font-semibold' : (i + 1 < nd.step ? 'text-slate-700 dark:text-slate-300' : '')) + '">' + (i + 1 < nd.step ? '✓ ' : (i + 1) + '. ') + s + '</span>';
  }).join(' <span class="text-slate-300">›</span> ');
  var b = '', f = '';
  var inp = 'w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

  if (nd.step === 1) {
    b += '<label class="block text-xs font-semibold mb-1.5">Which payslip?</label><select onchange="nd.periodId=this.value;nd.lineKey=nd.category?suggestedLine(nd.category):\'\'" class="' + inp + ' mb-5">';
    disputablePeriods().forEach(function (p) { var s = getPayslip(me, p.id); b += '<option value="' + p.id + '"' + (p.id === nd.periodId ? ' selected' : '') + '>' + esc(p.label) + ' — ' + fmt$(s.p.netPay) + (s.final ? '' : ' (preliminary)') + '</option>'; });
    b += '</select>';
    b += '<div class="text-xs font-semibold mb-2">What seems to be wrong?</div><div class="grid grid-cols-2 sm:grid-cols-2 gap-2">';
    DISPUTE_CATEGORIES.forEach(function (c) {
      var on = nd.category === c.id;
      b += '<button type="button" onclick="nd.category=\'' + c.id + '\';nd.lineKey=suggestedLine(\'' + c.id + '\');renderWizard()" class="flex items-center gap-2.5 text-left p-3 rounded-xl border text-sm transition ' + (on ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 ring-2 ring-blue-600/20' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400') + '"><span class="text-lg w-6 text-center">' + c.icon + '</span><span class="' + (on ? 'font-semibold' : '') + '">' + esc(c.label) + '</span></button>';
    });
    b += '</div>';
    f = '<button onclick="closePortalModal(\'modalNewDispute\')" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">Cancel</button>' +
      '<button onclick="ndNext()" class="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50"' + (nd.category ? '' : ' disabled') + '>Continue →</button>';
  }

  else if (nd.step === 2) {
    var ps = ndPayslip(), L = ndLine();
    var cat = getDisputeCategory(nd.category);
    b += '<div class="flex items-center justify-between mb-4 text-xs"><span class="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800">' + cat.icon + ' ' + esc(cat.label) + ' · ' + esc(ps.period.label) + '</span><button onclick="nd.step=1;renderWizard()" class="text-blue-600 dark:text-blue-400">Change</button></div>';
    b += '<label class="block text-xs font-semibold mb-1.5">Which line on your payslip?</label><select onchange="nd.lineKey=this.value;renderWizard()" class="' + inp + '">';
    payslipLines(ps.p).forEach(function (x) { b += '<option value="' + esc(x.key) + '"' + (x.key === nd.lineKey ? ' selected' : '') + '>' + esc(x.label) + ' — ' + (x.kind === 'deduction' ? '−' : '') + fmt$(x.amount) + '</option>'; });
    b += '</select>';

    b += '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">';
    b += '<div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[11px] text-slate-500">Amount on your payslip</div><div class="text-lg font-semibold">' + (L ? (L.kind === 'deduction' ? '− ' : '') + fmt$(L.amount) : '—') + '</div></div>';
    b += '<div><label class="block text-[11px] text-slate-500 mb-1">What it should be (' + cur$() + ')</label><input id="ndExpected" type="number" step="0.01" min="0" value="' + esc(nd.expected) + '" ' + (nd.notSure ? 'disabled' : '') + ' oninput="nd.expected=this.value;ndUpdateClaim()" class="' + inp + ' disabled:opacity-50" placeholder="0.00">';
    b += '<label class="flex items-center gap-1.5 text-xs text-slate-500 mt-1.5 cursor-pointer"><input type="checkbox" ' + (nd.notSure ? 'checked' : '') + ' onchange="nd.notSure=this.checked;renderWizard()" class="rounded"> I\'m not sure of the exact amount</label></div>';
    b += '</div><div id="ndClaim" class="mt-2"></div>';

    // Affected dates
    b += '<div class="mt-5"><label class="block text-xs font-semibold mb-1.5">Which dates are affected? <span class="font-normal text-slate-500">(optional, helps a lot)</span></label>';
    b += '<div class="flex flex-wrap items-center gap-2">';
    nd.dates.forEach(function (d, i) { b += '<span class="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-mono">' + fmtDate(d) + '<button onclick="nd.dates.splice(' + i + ',1);renderWizard()" class="ml-1 hover:text-red-600">✕</button></span>'; });
    b += '<input type="date" min="' + ps.period.start + '" max="' + ps.period.end + '" onchange="if(this.value&&nd.dates.indexOf(this.value)<0){nd.dates.push(this.value);nd.dates.sort();renderWizard()}" class="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">';
    b += '</div></div>';

    b += '<div class="mt-5"><label class="block text-xs font-semibold mb-1.5">Explain what happened *</label><textarea id="ndDesc" rows="4" oninput="nd.description=this.value;ndValidate()" class="' + inp + '" placeholder="' + esc(PLACEHOLDERS[nd.category] || PLACEHOLDERS.other) + '">' + esc(nd.description) + '</textarea>';
    b += '<div class="flex justify-between text-[11px] text-slate-500 mt-1"><span>Mention who can confirm (supervisor, coworker) if possible.</span><span id="ndCount">' + nd.description.trim().length + ' / 20 min</span></div></div>';

    b += '<div class="mt-5"><label class="block text-xs font-semibold mb-1.5">Supporting proof <span class="font-normal text-slate-500">(photos of logbook, OT slip, approved leave form… up to ' + DISPUTE_MAX_FILES + ')</span></label>';
    b += '<label id="ndDrop" class="flex flex-col items-center justify-center gap-1 p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/20"><span class="text-xl">📎</span><span>Click or drop images / PDF here</span><input type="file" multiple accept="image/*,application/pdf" class="hidden" onchange="ndAddFiles(this.files);this.value=\'\'"></label>';
    b += attachmentChips(nd.files).replace(/<a /g, '<span ').replace(/<\/a>/g, '</span>');
    if (nd.files.length) b += '<button onclick="nd.files=[];renderWizard()" class="text-[11px] text-red-600 mt-1">Remove all files</button>';
    b += '</div>';

    b += '<label class="flex items-start gap-2 mt-5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"><input type="checkbox" ' + (nd.urgent ? 'checked' : '') + ' onchange="nd.urgent=this.checked" class="rounded mt-0.5"><span class="text-xs"><span class="font-semibold">Mark as urgent</span><br><span class="text-slate-500">Only if the shortfall means you can\'t cover essentials (rent, food, medicine) before next payday.</span></span></label>';

    f = '<button onclick="nd.step=1;renderWizard()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">← Back</button>' +
      '<button id="ndNextBtn" onclick="ndNext()" class="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50">Review →</button>';
  }

  else if (nd.step === 3) {
    var ps3 = ndPayslip(), L3 = ndLine(), claim = ndClaim(), cat3 = getDisputeCategory(nd.category);
    var dup = state.disputes.filter(function (d) { return d.empId === me.id && d.periodId === nd.periodId && d.lineKey === nd.lineKey && disputeIsOpen(d); })[0];
    if (dup) b += '<div class="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">You already have an open dispute on this line (<button class="underline font-semibold" onclick="closePortalModal(\'modalNewDispute\');openDisputeView(\'' + dup.id + '\')">' + esc(dup.ticketNo) + '</button>). Add details there instead of filing a new one, unless this is a different problem.</div>';
    b += '<div class="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-700 text-sm">';
    b += reviewRow('Payslip', esc(ps3.period.label) + (ps3.final ? '' : ' <span class="text-[10px] text-amber-600">(preliminary)</span>'));
    b += reviewRow('Issue', cat3.icon + ' ' + esc(cat3.label));
    b += reviewRow('Line item', esc(L3 ? L3.label : '—') + ' · ' + (L3 ? fmt$(L3.amount) : ''));
    b += reviewRow('You expect', nd.notSure || nd.expected === '' ? '<span class="text-slate-500">Not sure — payroll will calculate</span>' : fmt$(parseFloat(nd.expected)));
    if (claim !== null) b += reviewRow('Difference', '<span class="font-semibold ' + (claim > 0 ? 'text-emerald-600' : 'text-slate-700') + '">' + (claim > 0 ? 'You may be owed ' + fmt$(claim) : (claim < 0 ? 'You may have been overpaid ' + fmt$(-claim) : 'No difference')) + '</span>');
    if (nd.dates.length) b += reviewRow('Dates', nd.dates.map(fmtDate).join(', '));
    b += reviewRow('Explanation', '<span class="whitespace-pre-wrap">' + esc(nd.description.trim()) + '</span>');
    b += reviewRow('Attachments', nd.files.length ? nd.files.map(function (x) { return esc(x.name); }).join(', ') : '<span class="text-slate-500">None</span>');
    if (nd.urgent) b += reviewRow('Priority', '<span class="text-red-600 font-semibold">Urgent</span>');
    b += '</div>';
    var due = addBusinessDays(new Date(), parseInt(state.settings.disputeSlaDays, 10) || 5);
    b += '<div class="mt-4 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-300">⏱ Payroll aims to respond within <strong>' + (state.settings.disputeSlaDays || 5) + ' business days</strong> (by ' + due.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }) + '). You\'ll see every update here and can chat with them on the dispute. If approved, the correction is credited on a coming payroll.</div>';
    b += '<label class="flex items-start gap-2 mt-4 text-xs cursor-pointer"><input type="checkbox" ' + (nd.confirm ? 'checked' : '') + ' onchange="nd.confirm=this.checked;document.getElementById(\'ndSubmit\').disabled=!this.checked" class="rounded mt-0.5"><span>I confirm this information is true and accurate to the best of my knowledge.</span></label>';
    f = '<button onclick="nd.step=2;renderWizard()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">← Edit</button>' +
      '<button id="ndSubmit" onclick="submitDispute()" ' + (nd.confirm ? '' : 'disabled') + ' class="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-50">Submit dispute</button>';
  }

  else if (nd.step === 4) {
    var dn = state.disputes.filter(function (d) { return d.id === nd.createdId; })[0];
    b += '<div class="text-center py-6"><div class="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/40 grid place-items-center text-3xl mb-4">✓</div>';
    b += '<div class="text-lg font-bold">Dispute submitted</div><div class="text-sm text-slate-500 mt-1">Your reference number is</div>';
    b += '<div class="inline-block mt-2 px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-lg font-bold tracking-wide">' + esc(dn ? dn.ticketNo : '') + '</div>';
    b += '<div class="text-xs text-slate-500 mt-4 max-w-sm mx-auto">Expect a response by <strong>' + (dn ? fmtDateTime(dn.dueAt) : '') + '</strong>. We\'ll show updates on your Home page and in Pay Disputes.</div></div>';
    f = '<button onclick="closePortalModal(\'modalNewDispute\')" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">Close</button>' +
      '<button onclick="closePortalModal(\'modalNewDispute\');openDisputeView(\'' + (dn ? dn.id : '') + '\')" class="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">View dispute</button>';
  }

  document.getElementById('ndBody').innerHTML = b;
  document.getElementById('ndFooter').innerHTML = f;
  if (nd.step === 2) { ndUpdateClaim(); ndValidate(); ndBindDrop(); }
}
function reviewRow(k, v) { return '<div class="flex gap-4 px-4 py-2.5"><div class="w-28 shrink-0 text-xs text-slate-500 pt-0.5">' + k + '</div><div class="flex-1 min-w-0">' + v + '</div></div>'; }
function ndUpdateClaim() {
  var el = document.getElementById('ndClaim'); if (!el) return;
  var c = ndClaim();
  if (c === null) { el.innerHTML = ''; return; }
  el.innerHTML = c > 0 ? '<div class="text-xs px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">You may be owed <strong>' + fmt$(c) + '</strong>.</div>'
    : (c < 0 ? '<div class="text-xs px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">That would mean you were overpaid by ' + fmt$(-c) + '. Double-check the amount — reporting an overpayment is fine too.</div>'
    : '<div class="text-xs text-slate-500">That matches what\'s on your payslip.</div>');
}
function ndValidate() {
  var n = nd.description.trim().length;
  var cnt = document.getElementById('ndCount'); if (cnt) { cnt.textContent = n + ' / 20 min'; cnt.className = n >= 20 ? 'text-emerald-600' : ''; }
  var btn = document.getElementById('ndNextBtn'); if (btn) btn.disabled = n < 20;
}
function ndBindDrop() {
  var z = document.getElementById('ndDrop'); if (!z) return;
  z.addEventListener('dragover', function (e) { e.preventDefault(); z.classList.add('border-blue-500'); });
  z.addEventListener('dragleave', function () { z.classList.remove('border-blue-500'); });
  z.addEventListener('drop', function (e) { e.preventDefault(); ndAddFiles(e.dataTransfer.files); });
}
async function ndAddFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []);
  for (var i = 0; i < files.length; i++) {
    if (nd.files.length >= DISPUTE_MAX_FILES) { toast('Up to ' + DISPUTE_MAX_FILES + ' files.', 'amber'); break; }
    try { nd.files.push(await readAttachment(files[i])); } catch (e) { toast(e.message, 'red'); }
  }
  renderWizard();
}
function ndNext() {
  if (nd.step === 1 && !nd.category) return;
  if (nd.step === 2) {
    if (nd.description.trim().length < 20) { toast('Please explain what happened (at least 20 characters).', 'amber'); return; }
    if (!nd.notSure && nd.expected !== '' && isNaN(parseFloat(nd.expected))) { toast('Enter a valid amount.', 'amber'); return; }
  }
  nd.step++;
  renderWizard();
}

function submitDispute() {
  if (!nd.confirm) return;
  var ps = ndPayslip(), L = ndLine();
  var now = new Date().toISOString();
  var expected = (nd.notSure || nd.expected === '') ? null : Math.round(parseFloat(nd.expected) * 100) / 100;
  var d = {
    id: uid(), ticketNo: nextDisputeTicketNo(), branchId: me.branchId, empId: me.id,
    periodId: ps.period.id, periodLabel: ps.period.label, payslipFinal: ps.final,
    payslipSnapshot: { gross: ps.p.gross, totalDed: ps.p.totalDed, netPay: ps.p.netPay },
    category: nd.category, lineKey: nd.lineKey, lineLabel: L ? L.label : '', lineKind: L ? L.kind : null,
    amountShown: L ? Math.round(L.amount * 100) / 100 : null, amountExpected: expected,
    claimAmount: expected === null ? null : disputeClaimAmount(L ? L.kind : 'earning', L ? L.amount : 0, expected),
    affectedDates: nd.dates.slice(), description: nd.description.trim(), attachments: nd.files.slice(),
    priority: nd.urgent ? 'urgent' : 'normal', status: 'submitted',
    createdAt: now, updatedAt: now, dueAt: disputeDueAt(now),
    assignedTo: null, messages: [], resolution: null, appealed: false, rating: null,
    employeeLastSeen: now, staffLastSeen: null
  };
  state.disputes.push(d);
  if (!saveState()) { state.disputes.pop(); return; }
  empLog('CREATE', 'Dispute', d.id, me.name + ' filed pay dispute ' + d.ticketNo + ' (' + getDisputeCategory(d.category).label + ', ' + d.periodLabel + ')', { ticket: d.ticketNo, claim: d.claimAmount });
  nd.createdId = d.id;
  nd.step = 4;
  renderWizard();
  renderTab();
}

/* =================================================================
   MY DISPUTES
   ================================================================= */
function renderMyDisputes() {
  var ds = myDisputes();
  var h = '<div class="flex flex-wrap items-end justify-between gap-3 mb-5"><div><h2 class="text-xl font-bold">Pay disputes</h2><p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Something on your payslip doesn\'t look right? Tell payroll and track it here.</p></div>';
  h += '<button onclick="openNewDispute()" class="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold shadow-sm">⚑ New dispute</button></div>';

  if (!ds.length) {
    h += '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">';
    h += '<div class="text-center mb-8"><div class="text-4xl mb-2">🧾</div><div class="font-semibold">No disputes — great!</div><div class="text-sm text-slate-500">Here\'s how it works if you ever need it:</div></div>';
    h += '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">';
    [['1', 'Point to the problem', 'Open a payslip and click Dispute next to the line that\'s wrong, or report a specific day from your time records.'],
     ['2', 'Add the details', 'Say what you expected, which dates, and attach proof like an OT slip or logbook photo.'],
     ['3', 'Get a decision', 'Payroll replies within ' + (state.settings.disputeSlaDays || 5) + ' business days. If approved, the correction is credited on a coming payroll.']].forEach(function (s) {
      h += '<div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50"><div class="w-7 h-7 rounded-full bg-violet-600 text-white grid place-items-center text-xs font-bold mb-2">' + s[0] + '</div><div class="font-semibold mb-1">' + s[1] + '</div><div class="text-xs text-slate-500">' + s[2] + '</div></div>';
    });
    h += '</div></div>';
    document.getElementById('tab-disputes').innerHTML = h;
    return;
  }

  var groups = [['Open', ds.filter(disputeIsOpen)], ['Closed', ds.filter(function (d) { return !disputeIsOpen(d); })]];
  groups.forEach(function (g) {
    if (!g[1].length) return;
    h += '<div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2 mt-4">' + g[0] + ' · ' + g[1].length + '</div><div class="space-y-3">';
    g[1].forEach(function (d) {
      var c = getDisputeCategory(d.category), unread = disputeUnreadFor(d, 'employee');
      h += '<button onclick="openDisputeView(\'' + d.id + '\')" class="w-full text-left bg-white dark:bg-slate-900 rounded-2xl border ' + (d.status === 'needs_info' ? 'border-violet-400 dark:border-violet-700' : 'border-slate-200 dark:border-slate-800') + ' shadow-sm hover:shadow-md transition p-4">';
      h += '<div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><div class="flex items-center gap-2"><span class="font-mono text-xs font-semibold text-slate-500">' + esc(d.ticketNo) + '</span>' + disputeStatusBadge(d.status) + (unread ? '<span class="text-[10px] font-bold text-blue-600">● ' + unread + ' new</span>' : '') + '</div>';
      h += '<div class="font-semibold mt-1">' + c.icon + ' ' + esc(c.label) + '</div><div class="text-xs text-slate-500">' + esc(d.periodLabel) + ' · ' + esc(d.lineLabel) + '</div></div>';
      h += '<div class="text-right">';
      if (d.status === 'resolved' && d.resolution) h += '<div class="text-[11px] text-slate-500">Credited</div><div class="text-lg font-bold text-emerald-600">' + fmt$(d.resolution.amount || 0) + '</div>';
      else if (d.claimAmount != null) h += '<div class="text-[11px] text-slate-500">Claimed</div><div class="text-lg font-bold">' + fmt$(d.claimAmount) + '</div>';
      h += '<div class="text-[11px] text-slate-400">Updated ' + relTime(d.updatedAt) + '</div></div></div>';
      h += '<div class="mt-3">' + disputeStepper(d) + '</div>';
      h += '</button>';
    });
    h += '</div>';
  });
  document.getElementById('tab-disputes').innerHTML = h;
}

/* =================================================================
   DISPUTE VIEW (conversation)
   ================================================================= */
var viewDisputeId = null;
var replyFiles = [];

function getMyDispute(id) { var d = state.disputes.filter(function (x) { return x.id === id; })[0]; return d && d.empId === me.id ? d : null; }

function openDisputeView(id) {
  var d = getMyDispute(id); if (!d) return;
  viewDisputeId = id; replyFiles = [];
  d.employeeLastSeen = new Date().toISOString();
  saveState();
  renderDisputeView();
  openPortalModal('modalDisputeView');
  refreshBadges();
}
function closeDisputeView() { viewDisputeId = null; closePortalModal('modalDisputeView'); renderTab(); }

function renderDisputeView(keepDraft) {
  var d = getMyDispute(viewDisputeId); if (!d) return;
  var draft = keepDraft && document.getElementById('dvReply') ? document.getElementById('dvReply').value : '';
  var c = getDisputeCategory(d.category);
  document.getElementById('dvHeader').innerHTML = '<div class="flex items-center gap-2"><span class="font-mono text-sm font-bold">' + esc(d.ticketNo) + '</span>' + disputeStatusBadge(d.status) + (d.priority === 'urgent' ? '<span class="text-[10px] font-bold uppercase text-red-600">Urgent</span>' : '') + '</div><div class="text-xs text-slate-500 mt-0.5 truncate">' + c.icon + ' ' + esc(c.label) + ' · ' + esc(d.periodLabel) + '</div>';

  var b = '<div class="mb-5">' + disputeStepper(d) + '</div>';

  // Status explainer
  var expl = {
    submitted: 'Payroll has received your dispute. Expected response by <strong>' + fmtDateTime(d.dueAt) + '</strong>.',
    in_review: 'Payroll is checking your records' + (d.assignedTo ? ' (' + esc(d.assignedTo.name) + ')' : '') + '. Expected response by <strong>' + fmtDateTime(d.dueAt) + '</strong>.',
    needs_info: '<strong>Payroll needs more information from you.</strong> Reply below so they can continue.',
    withdrawn: 'You withdrew this dispute.'
  }[d.status];
  if (expl) b += '<div class="mb-4 text-xs p-3 rounded-xl ' + (d.status === 'needs_info' ? 'bg-violet-50 dark:bg-violet-950/30 text-violet-800 dark:text-violet-300' : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300') + '">' + expl + '</div>';

  // Resolution card
  if (d.resolution && (d.status === 'resolved' || d.status === 'rejected')) {
    var r = d.resolution, good = r.outcome !== 'rejected';
    b += '<div class="mb-5 rounded-2xl p-4 border ' + (good ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30' : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30') + '">';
    b += '<div class="text-[11px] font-bold uppercase tracking-wider ' + (good ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300') + '">' + (r.outcome === 'approved' ? 'Approved' : r.outcome === 'partial' ? 'Partially approved' : 'Not approved') + '</div>';
    if (good) b += '<div class="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">' + (r.amount > 0 ? fmt$(r.amount) : 'Records corrected') + '</div>' + (r.amount > 0 ? '<div class="text-xs text-emerald-800/80 dark:text-emerald-300/80">will be added to your ' + esc(periodLabelById(r.targetPeriodId)) + ' pay</div>' : '');
    b += '<div class="text-sm mt-2 whitespace-pre-wrap">' + esc(r.note) + '</div><div class="text-[11px] text-slate-500 mt-2">' + esc(r.by) + ' · ' + fmtDateTime(r.at) + '</div>';
    if (!d.rating) {
      b += '<div class="mt-3 pt-3 border-t border-black/5 dark:border-white/10 flex items-center gap-2 text-xs"><span class="text-slate-600 dark:text-slate-400">Was this handled fairly?</span><button onclick="rateDispute(\'up\')" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-400">👍 Yes</button><button onclick="rateDispute(\'down\')" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-red-400">👎 No</button></div>';
    } else b += '<div class="mt-3 text-xs text-slate-500">Thanks for your feedback ' + (d.rating === 'up' ? '👍' : '👎') + '</div>';
    b += '</div>';
  }

  // Summary
  b += '<div class="grid grid-cols-3 gap-2 mb-5 text-center">';
  b += '<div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[10px] text-slate-500">On payslip</div><div class="text-sm font-semibold">' + (d.amountShown != null ? fmt$(d.amountShown) : '—') + '</div></div>';
  b += '<div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[10px] text-slate-500">You expected</div><div class="text-sm font-semibold">' + (d.amountExpected != null ? fmt$(d.amountExpected) : 'Not sure') + '</div></div>';
  b += '<div class="p-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30"><div class="text-[10px] text-violet-700 dark:text-violet-300">Claimed</div><div class="text-sm font-bold text-violet-700 dark:text-violet-300">' + (d.claimAmount != null ? fmt$(d.claimAmount) : '—') + '</div></div>';
  b += '</div>';
  if (d.affectedDates && d.affectedDates.length) b += '<div class="text-xs mb-5"><span class="text-slate-500">Dates:</span> ' + d.affectedDates.map(fmtDate).join(', ') + '</div>';

  // Thread
  b += '<div class="space-y-3">';
  b += empBubble({ from: 'employee', authorName: 'You', text: d.description, ts: d.createdAt, attachments: d.attachments });
  (d.messages || []).forEach(function (m) { if (!m.internal) b += empBubble(m); });
  b += '</div>';
  document.getElementById('dvBody').innerHTML = b;

  // Footer: composer + actions
  var f = '';
  var isOpen = disputeIsOpen(d);
  var canAppeal = (d.status === 'rejected' || (d.status === 'resolved' && d.resolution && d.resolution.outcome === 'partial')) && !d.appealed && d.resolution && (Date.now() - new Date(d.resolution.at).getTime() < 14 * 86400000);
  if (isOpen) {
    f += '<div class="p-3">';
    f += '<textarea id="dvReply" rows="2" placeholder="' + (d.status === 'needs_info' ? 'Answer payroll\'s question…' : 'Add a message or more details…') + '" class="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none">' + esc(draft) + '</textarea>';
    if (replyFiles.length) f += '<div class="flex flex-wrap gap-1.5 mt-1.5">' + replyFiles.map(function (x, i) { return '<span class="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">' + esc(x.name) + ' <button onclick="replyFiles.splice(' + i + ',1);renderDisputeView(true)" class="text-red-500">✕</button></span>'; }).join('') + '</div>';
    f += '<div class="flex items-center justify-between mt-2"><div class="flex items-center gap-3"><label class="text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:text-blue-600">📎 Attach<input type="file" multiple accept="image/*,application/pdf" class="hidden" onchange="dvAddFiles(this)"></label><button onclick="withdrawDispute()" class="text-xs text-slate-500 hover:text-red-600">Withdraw dispute</button></div>';
    f += '<button onclick="sendDisputeReply()" class="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">Send</button></div></div>';
  } else if (canAppeal) {
    f += '<div class="p-3 flex items-center justify-between gap-3"><div class="text-xs text-slate-500">Disagree with the decision? You can appeal once within 14 days.</div><button onclick="appealDispute()" class="px-4 py-1.5 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-300 text-sm font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30 shrink-0">Appeal decision</button></div>';
  }
  document.getElementById('dvFooter').innerHTML = f;
  document.getElementById('dvFooter').classList.toggle('hidden', !f);
  var body = document.getElementById('dvBody'); body.scrollTop = body.scrollHeight;
}
function empBubble(m) {
  if (m.from === 'system') return '<div class="flex items-center gap-2 text-[11px] text-slate-500"><div class="flex-1 h-px bg-slate-200 dark:bg-slate-800"></div><span>' + esc(m.text) + ' · ' + fmtDateTime(m.ts) + '</span><div class="flex-1 h-px bg-slate-200 dark:bg-slate-800"></div></div>';
  var mine = m.from === 'employee';
  return '<div class="flex ' + (mine ? 'justify-end' : '') + '"><div class="max-w-[85%]"><div class="text-[10px] text-slate-500 mb-1 ' + (mine ? 'text-right' : '') + '">' + (mine ? 'You' : esc(m.authorName || 'Payroll') + ' · Payroll') + ' · ' + fmtDateTime(m.ts) + '</div>' +
    '<div class="rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ' + (mine ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800') + '">' + esc(m.text || '') + '</div>' + attachmentChips(m.attachments) + '</div></div>';
}
async function dvAddFiles(input) {
  var files = Array.prototype.slice.call(input.files || []); input.value = '';
  for (var i = 0; i < files.length; i++) {
    if (replyFiles.length >= DISPUTE_MAX_FILES) { toast('Up to ' + DISPUTE_MAX_FILES + ' files per message.', 'amber'); break; }
    try { replyFiles.push(await readAttachment(files[i])); } catch (e) { toast(e.message, 'red'); }
  }
  renderDisputeView(true);
}
function sendDisputeReply() {
  var d = getMyDispute(viewDisputeId); if (!d) return;
  var text = (document.getElementById('dvReply').value || '').trim();
  if (!text && !replyFiles.length) { toast('Write a message first.', 'amber'); return; }
  var now = new Date().toISOString();
  d.messages.push({ id: uid(), from: 'employee', authorName: me.name, text: text, ts: now, attachments: replyFiles.slice() });
  if (d.status === 'needs_info') {
    d.status = 'in_review';
    d.dueAt = disputeDueAt(now); // response clock restarts once the employee answers
    disputePushEvent(d, 'Employee replied — back in review', me.name);
  }
  d.updatedAt = now; d.employeeLastSeen = now;
  if (!saveState()) { d.messages.pop(); return; }
  empLog('UPDATE', 'Dispute', d.id, me.name + ' replied on ' + d.ticketNo, { ticket: d.ticketNo });
  replyFiles = [];
  toast('Message sent.');
  renderDisputeView();
}
async function withdrawDispute() {
  var d = getMyDispute(viewDisputeId); if (!d) return;
  var ok = await confirmDialog('Withdraw ' + d.ticketNo + '?', 'Payroll will stop reviewing it. You can file a new dispute later if the period is still within the dispute window.', { danger: true, confirmText: 'Withdraw' });
  if (!ok) return;
  d.status = 'withdrawn';
  disputePushEvent(d, 'Withdrawn by employee', me.name);
  saveState();
  empLog('CANCEL', 'Dispute', d.id, me.name + ' withdrew ' + d.ticketNo, { ticket: d.ticketNo });
  toast('Dispute withdrawn.', 'info');
  renderDisputeView();
}
async function appealDispute() {
  var d = getMyDispute(viewDisputeId); if (!d) return;
  var reason = await promptDialog('Appeal ' + d.ticketNo, { inputType: 'textarea', label: 'Why do you disagree with the decision? Add anything new payroll should consider.', confirmText: 'Submit appeal', validator: function (v) { return v && v.trim().length >= 20 ? null : 'Please explain in at least 20 characters.'; } });
  if (reason === null) return;
  var now = new Date().toISOString();
  d.appealed = true;
  d.status = 'in_review';
  d.dueAt = disputeDueAt(now);
  d.messages.push({ id: uid(), from: 'employee', authorName: me.name, text: reason.trim(), ts: now });
  disputePushEvent(d, 'Appeal filed — back in review', me.name);
  d.employeeLastSeen = now;
  saveState();
  empLog('UPDATE', 'Dispute', d.id, me.name + ' appealed ' + d.ticketNo, { ticket: d.ticketNo });
  toast('Appeal submitted.');
  renderDisputeView();
}
function rateDispute(v) {
  var d = getMyDispute(viewDisputeId); if (!d) return;
  d.rating = v; saveState();
  renderDisputeView();
}

/* =================================================================
   LEAVE
   ================================================================= */
function updateDaysPreview() {
  var s = document.getElementById('leaveStart').value, e = document.getElementById('leaveEnd').value;
  var el = document.getElementById('leaveDaysPreview');
  if (s && e && calcLeaveDays(s, e) > 0) {
    var d = calcLeaveDays(s, e), t = document.getElementById('leaveType').value;
    el.textContent = d + ' day' + (d !== 1 ? 's' : '') + ' of ' + leaveTypeLabel(t).toLowerCase() + (isPaidLeaveType(t) ? ' — credited as paid days once approved.' : ' — unpaid.');
    el.classList.remove('hidden'); return;
  }
  el.classList.add('hidden');
}
async function submitLeave() {
  var type = document.getElementById('leaveType').value;
  var reason = document.getElementById('leaveReason').value;
  var start = document.getElementById('leaveStart').value;
  var end = document.getElementById('leaveEnd').value;
  var notes = document.getElementById('leaveNotes').value.trim();
  if (!start || !end) { toast('Please select both dates.', 'red'); return; }
  if (end < start) { toast('End date must be on or after the start date.', 'red'); return; }
  var days = calcLeaveDays(start, end);
  var overlap = state.leaves.filter(function (l) { return l.empId === me.id && (l.status === 'pending' || l.status === 'approved') && !(l.endDate < start || l.startDate > end); })[0];
  if (overlap) { errorDialog('Overlapping leave', 'You already have a ' + overlap.status + ' ' + leaveTypeLabel(overlap.leaveType).toLowerCase() + ' from ' + fmtDate(overlap.startDate) + ' to ' + fmtDate(overlap.endDate) + '.'); return; }
  var ok = await confirmDialog('Submit leave request?', leaveTypeLabel(type) + ' · ' + days + ' day' + (days !== 1 ? 's' : '') + '\n' + fmtDate(start) + ' → ' + fmtDate(end), { confirmText: 'Submit request' });
  if (!ok) return;
  var now = new Date().toISOString();
  var l = { id: uid(), branchId: me.branchId, empId: me.id, leaveType: type, startDate: start, endDate: end, days: days, reason: reason + (notes ? ' — ' + notes : ''), status: 'pending', createdBy: me.id, approvedBy: null, createdAt: now, updatedAt: now };
  state.leaves.push(l);
  saveState();
  empLog('CREATE', 'Leave', l.id, me.name + ' requested ' + leaveTypeLabel(type).toLowerCase() + ' (' + days + ' day' + (days !== 1 ? 's' : '') + ')', { type: type, days: days });
  toast('Leave request submitted!');
  document.getElementById('leaveForm').reset(); updateDaysPreview();
}
async function cancelMyLeave(id) {
  var l = state.leaves.filter(function (x) { return x.id === id && x.empId === me.id; })[0];
  if (!l || l.status !== 'pending') return;
  var ok = await confirmDialog('Cancel this leave request?', fmtDate(l.startDate) + ' → ' + fmtDate(l.endDate), { danger: true, confirmText: 'Cancel request', cancelText: 'Keep it' });
  if (!ok) return;
  l.status = 'cancelled'; l.updatedAt = new Date().toISOString();
  saveState();
  empLog('CANCEL', 'Leave', l.id, me.name + ' cancelled a pending leave request', {});
  renderRequests();
}

/* =================================================================
   CASH ADVANCE
   ================================================================= */
function renderCashOutstanding() {
  var active = state.employeeDeductions.filter(function (d) { return d.empId === me.id && d.active && !d.pending && d.balance > 0; });
  var pend = state.employeeDeductions.filter(function (d) { return d.empId === me.id && d.pending; });
  var h = '';
  if (active.length) {
    var tot = 0; active.forEach(function (d) { tot += d.balance; });
    h += '<div class="mb-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">Outstanding balance: <strong>' + fmt$(tot) + '</strong> across ' + active.length + ' active deduction' + (active.length > 1 ? 's' : '') + '.</div>';
  }
  if (pend.length) h += '<div class="mb-5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">You have a pending request for ' + fmt$(pend[0].balance) + '. You can file a new one after it is decided.</div>';
  document.getElementById('cashOutstanding').innerHTML = h;
}
function updateCashPreview() {
  var amt = parseFloat(document.getElementById('cashAmount').value) || 0;
  var term = parseInt(document.getElementById('cashTerm').value, 10) || 1;
  var el = document.getElementById('cashPreview');
  if (amt > 0) { el.textContent = 'Repayment: ' + fmt$(amt / term) + ' per payroll × ' + term + ' = ' + fmt$(amt); el.classList.remove('hidden'); return; }
  el.classList.add('hidden');
}
async function submitCash() {
  var amt = parseFloat(document.getElementById('cashAmount').value);
  var term = parseInt(document.getElementById('cashTerm').value, 10);
  var purpose = document.getElementById('cashPurpose').value;
  var notes = document.getElementById('cashNotes').value.trim();
  if (!amt || amt <= 0) { toast('Please enter a valid amount.', 'red'); return; }
  if (state.employeeDeductions.some(function (d) { return d.empId === me.id && d.pending; })) { errorDialog('Request already pending', 'Wait for your current request to be decided before filing another.'); return; }
  var ok = await confirmDialog('Submit cash advance request?', fmt$(amt) + ' repaid over ' + term + ' payroll' + (term !== 1 ? 's' : '') + '\nPurpose: ' + purpose, { confirmText: 'Submit request' });
  if (!ok) return;
  var d = { id: uid(), branchId: me.branchId, empId: me.id, typeId: null, amount: Math.round(amt / term * 100) / 100, frequency: 'per_cutoff', balance: amt, originalAmount: amt, notes: purpose + (notes ? ' — ' + notes : ''), active: false, pending: true, status: 'pending', source: 'portal', createdAt: new Date().toISOString() };
  state.employeeDeductions.push(d);
  saveState();
  empLog('CREATE', 'CashAdvance', d.id, me.name + ' requested a cash advance of ' + fmt$(amt), { amount: amt, term: term });
  toast('Cash advance request submitted!');
  document.getElementById('cashForm').reset(); updateCashPreview(); renderCashOutstanding();
}

/* =================================================================
   MY REQUESTS
   ================================================================= */
function renderRequests() {
  markSeen();
  var myLeaves = state.leaves.filter(function (l) { return l.empId === me.id; }).sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
  var myCash = state.employeeDeductions.filter(function (d) { return d.empId === me.id && (d.source === 'portal' || d.pending); }).sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
  var pill = function (s) { var c = { approved: 'emerald', pending: 'amber', rejected: 'red', cancelled: 'slate' }[s] || 'slate'; return '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-' + c + '-100 dark:bg-' + c + '-950/40 text-' + c + '-700 dark:text-' + c + '-300">' + esc(s) + '</span>'; };
  var h = '<div class="space-y-5">';
  h += '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"><div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">Leave requests</div>';
  if (!myLeaves.length) h += '<div class="px-5 py-8 text-center text-sm text-slate-500">No leave requests yet.</div>';
  else {
    h += '<div class="overflow-x-auto"><table class="w-full min-w-[640px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-left">Type</th><th class="px-4 py-2 text-left">Dates</th><th class="px-4 py-2 text-right">Days</th><th class="px-4 py-2 text-left">Reason</th><th class="px-4 py-2 text-left">Status</th><th class="px-4 py-2"></th></tr></thead><tbody>';
    myLeaves.forEach(function (l) {
      h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="px-4 py-2.5">' + leaveTypeBadge(l.leaveType) + '</td><td class="px-4 py-2.5 text-xs font-mono">' + fmtDate(l.startDate) + (l.endDate !== l.startDate ? ' → ' + fmtDate(l.endDate) : '') + '</td><td class="px-4 py-2.5 text-right">' + l.days + '</td><td class="px-4 py-2.5 text-xs text-slate-500 max-w-[220px] truncate">' + esc(l.reason || '—') + '</td><td class="px-4 py-2.5">' + pill(l.status) + '</td><td class="px-4 py-2.5 text-right">' + (l.status === 'pending' ? '<button onclick="cancelMyLeave(\'' + l.id + '\')" class="text-xs text-red-600 hover:underline">Cancel</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '</div>';
  h += '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"><div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">Cash advance requests</div>';
  if (!myCash.length) h += '<div class="px-5 py-8 text-center text-sm text-slate-500">No cash advance requests yet.</div>';
  else {
    h += '<div class="overflow-x-auto"><table class="w-full min-w-[640px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-right">Amount</th><th class="px-4 py-2 text-right">Per payroll</th><th class="px-4 py-2 text-right">Balance left</th><th class="px-4 py-2 text-left">Purpose</th><th class="px-4 py-2 text-left">Status</th></tr></thead><tbody>';
    myCash.forEach(function (c) {
      var st = c.pending ? 'pending' : (c.status || (c.active ? 'approved' : 'pending'));
      var orig = c.originalAmount || c.balance;
      h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="px-4 py-2.5 text-right font-semibold">' + fmt$(orig) + '</td><td class="px-4 py-2.5 text-right">' + fmt$(c.amount) + '</td><td class="px-4 py-2.5 text-right">' + (st === 'approved' ? fmt$(c.balance) : '—') + '</td><td class="px-4 py-2.5 text-xs text-slate-500 max-w-[240px]">' + esc(c.notes || '—') + (c.decisionNote ? '<div class="text-red-600 mt-0.5">Reason: ' + esc(c.decisionNote) + '</div>' : '') + '</td><td class="px-4 py-2.5">' + pill(st) + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '</div></div>';
  document.getElementById('tab-requests').innerHTML = h;
}

/* =================================================================
   INIT
   ================================================================= */
(function () {
  loadState();
  applyTheme();
  applyBranding();
  me = resolveMe();
  if (me) showPortal();
  else { sessionStorage.removeItem(EMP_SESSION_KEY); document.getElementById('loginView').classList.remove('hidden'); }

  document.getElementById('leaveStart').addEventListener('change', updateDaysPreview);
  document.getElementById('leaveEnd').addEventListener('change', updateDaysPreview);
  document.getElementById('leaveType').addEventListener('change', updateDaysPreview);
  document.getElementById('cashAmount').addEventListener('input', updateCashPreview);
  document.getElementById('cashTerm').addEventListener('change', updateCashPreview);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('modalDisputeView').classList.contains('hidden')) closeDisputeView();
    else if (!document.getElementById('modalNewDispute').classList.contains('hidden')) closePortalModal('modalNewDispute');
  });
  ['modalNewDispute', 'modalDisputeView'].forEach(function (id) {
    document.getElementById(id).addEventListener('click', function (e) { if (e.target.id === id) { if (id === 'modalDisputeView') closeDisputeView(); else closePortalModal(id); } });
  });

  // Live updates when payroll staff respond in another tab
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY) return;
    loadState(); applyBranding();
    if (!me) return;
    me = resolveMe();
    if (!me) { location.reload(); return; }
    renderTab();
    if (viewDisputeId && !document.getElementById('modalDisputeView').classList.contains('hidden')) {
      var d = getMyDispute(viewDisputeId);
      if (d) { d.employeeLastSeen = new Date().toISOString(); saveState(); }
      renderDisputeView(true);
    }
  });
})();
