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
var TABS = ['home', 'timesheet', 'payslips', 'requests'];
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
  // Old links (#disputes, #leave, #cash) still land in the right place
  if (hash === 'disputes') hash = 'requests';
  if (hash === 'leave' || hash === 'cash') { switchTab('requests'); if (hash === 'leave') openLeaveSheet(); else openCashSheet(); return; }
  switchTab(TABS.indexOf(hash) >= 0 ? hash : 'home');
}
function switchTab(tab) {
  currentTab = tab;
  if (history.replaceState) history.replaceState(null, '', '#' + tab);
  document.querySelectorAll('.ptab').forEach(function (b) {
    var on = b.getAttribute('data-tab') === tab;
    b.classList.toggle('bg-blue-600', on);
    b.classList.toggle('text-white', on);
    b.classList.toggle('shadow-md', on);
    b.classList.toggle('font-medium', on);
    b.classList.toggle('text-slate-500', !on);
    b.classList.toggle('hover:text-slate-800', !on);
    b.classList.toggle('dark:hover:text-slate-200', !on);
  });
  document.querySelectorAll('.btab').forEach(function (b) {
    var on = b.getAttribute('data-tab') === tab;
    b.classList.toggle('bg-white/20', on);
    b.classList.toggle('text-white', on);
    b.classList.toggle('font-medium', on);
    b.classList.toggle('text-white/65', !on);
  });
  document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.add('hidden'); });
  document.getElementById('tab-' + tab).classList.remove('hidden');
  renderTab();
  window.scrollTo(0, 0);
}
function renderTab() {
  if (!me) return;
  if (currentTab === 'home') renderHome();
  else if (currentTab === 'timesheet') renderTimesheet();
  else if (currentTab === 'payslips') renderPayslips();
  else if (currentTab === 'requests') renderRequests();
  refreshBadges();
}
function setTabBadge(name, n) {
  document.querySelectorAll('[data-badge="' + name + '"]').forEach(function (b) { b.textContent = n; b.classList.toggle('hidden', !n); });
}
function refreshBadges() {
  var unread = 0;
  myDisputes().forEach(function (d) { unread += disputeUnreadFor(d, 'employee'); });
  var needsReply = myDisputes().filter(function (d) { return d.status === 'needs_info'; }).length;
  setTabBadge('requests', unread || needsReply);
  setTabBadge('timesheet', timesheetIssues().length);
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
function timesheetIssues() {
  // Days that still need the employee's attention, newest periods first
  var out = [];
  disputablePeriods().slice(0, 2).forEach(function (p) {
    periodDates(p).forEach(function (ds) { var r = timesheetDay(me, ds); if (r.issue) { r.periodId = p.id; out.push(r); } });
  });
  return out;
}

function renderHome() {
  var ps = latestPayslip();
  var ds = myDisputes();
  var openDs = ds.filter(disputeIsOpen);
  var pendingLeaves = state.leaves.filter(function (l) { return l.empId === me.id && l.status === 'pending'; }).length;
  var caBalance = 0;
  state.employeeDeductions.forEach(function (d) { if (d.empId === me.id && d.active && !d.pending && d.balance > 0) caBalance += d.balance; });
  var issues = timesheetIssues();

  var hour = new Date().getHours();
  var greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  var pendingCash = state.employeeDeductions.filter(function (d) { return d.empId === me.id && d.pending; }).length;
  var h = '<div class="flex flex-wrap items-end justify-between gap-4 mb-6"><div><div class="text-[13px] text-slate-400">' + new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' }) + '</div>' +
    '<h1 class="text-[26px] font-semibold leading-tight mt-0.5">' + greet + ', ' + esc(me.name.split(' ')[0]) + '</h1>' +
    '<div class="text-[13px] text-slate-400 mt-0.5">' + esc(me.position || '') + (me.position ? ' · ' : '') + esc(getBranchName(me.branchId)) + ' · Shift ' + esc(me.shiftIn || '') + '–' + esc(me.shiftOut || '') + '</div></div>' +
    '<div class="flex gap-2"><button onclick="openLeaveSheet()" class="h-10 px-4 rounded-full bg-white dark:bg-slate-900 shadow-sm text-[13px] font-medium hover:text-violet-600 flex items-center gap-2">' + icon('calendar', 'text-violet-500') + 'Request leave</button>' +
    '<button onclick="openCashSheet()" class="h-10 px-4 rounded-full bg-white dark:bg-slate-900 shadow-sm text-[13px] font-medium hover:text-violet-600 flex items-center gap-2">' + icon('cash', 'text-pink-500') + 'Cash advance</button></div></div>';

  // Payroll asked a question: one click to reply
  ds.filter(function (d) { return d.status === 'needs_info'; }).forEach(function (d) {
    h += '<button onclick="openDisputeView(\'' + d.id + '\')" class="w-full text-left mb-5 card-violet-soft rounded-3xl px-5 py-4 shadow-lg flex items-center gap-4">' +
      '<span class="glass w-11 h-11 rounded-2xl grid place-items-center shrink-0">' + icon('chat') + '</span><span class="flex-1 min-w-0"><span class="block font-semibold">Payroll has a question about ' + esc(d.ticketNo) + '</span><span class="block text-[12px] text-white/75">Reply so they can finish your request.</span></span><span class="text-[13px] font-medium shrink-0">Reply →</span></button>';
  });

  h += '<div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_270px] gap-6">';
  h += myOverviewCard(ps);
  h += '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6 content-start">' + myTimesheetCard(issues) + myHoursCard(ps) + '</div></div>';
  h += myProgressCards(ps, openDs.length + pendingLeaves + pendingCash);
  h += '<div class="h-6"></div>';

  // Updates feed
  var feed = [];
  ds.forEach(function (d) {
    (d.messages || []).forEach(function (m) {
      if (m.internal || m.from === 'employee') return;
      feed.push({ ts: m.ts, text: (m.from === 'system' ? m.text : 'Payroll replied') + ' · ' + d.ticketNo, sub: m.from === 'system' ? '' : m.text, action: "openDisputeView('" + d.id + "')", unread: m.from === 'staff' && (!d.employeeLastSeen || m.ts > d.employeeLastSeen) });
    });
  });
  var seen = getSeen();
  state.leaves.forEach(function (l) {
    if (l.empId !== me.id || l.status === 'pending' || l.createdBy !== me.id) return;
    feed.push({ ts: l.updatedAt, text: leaveTypeLabel(l.leaveType) + ' ' + fmtDate(l.startDate) + ' was ' + l.status, action: "switchTab('requests')", unread: l.updatedAt > seen && l.status !== 'cancelled' });
  });
  state.employeeDeductions.forEach(function (d) {
    if (d.empId !== me.id || d.source !== 'portal' || !d.decidedAt) return;
    feed.push({ ts: d.decidedAt, text: 'Cash advance of ' + fmt$(d.originalAmount || d.balance) + ' was ' + d.status, sub: d.decisionNote || '', action: "switchTab('requests')", unread: d.decidedAt > seen });
  });
  feed.sort(function (a, b) { return (b.ts || '').localeCompare(a.ts || ''); });

  h += '<div class="flex items-baseline justify-between mb-3"><h2 class="font-semibold text-[16px]">Recent updates</h2>' + (feed.some(function (f) { return f.unread; }) ? '<button onclick="markSeen();renderTab()" class="text-[13px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">Mark all as read</button>' : '') + '</div>';
  h += '<div class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden">';
  if (!feed.length) h += '<div class="px-5 py-10 text-center text-sm text-slate-500">You\'re all caught up. Updates on your requests appear here.</div>';
  feed.slice(0, 8).forEach(function (f) {
    h += '<button onclick="' + f.action + '" class="w-full text-left flex gap-3 px-5 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50">' +
      '<span class="w-1.5 h-1.5 rounded-full mt-2 shrink-0 ' + (f.unread ? 'bg-blue-600' : 'bg-transparent') + '"></span>' +
      '<div class="flex-1 min-w-0"><div class="' + (f.unread ? 'font-medium' : 'text-slate-700 dark:text-slate-300') + '">' + esc(f.text) + '</div>' + (f.sub ? '<div class="text-[13px] text-slate-500 truncate">' + esc(f.sub) + '</div>' : '') + '</div>' +
      '<div class="text-[12px] text-slate-400 shrink-0 pt-0.5">' + relTime(f.ts) + '</div></button>';
  });
  h += '</div>';
  document.getElementById('tab-home').innerHTML = h;
}
/* ---- Home cards (same family as the admin dashboard) ---- */
function myOverviewCard(ps) {
  if (!ps) return '<div class="card-violet rounded-3xl p-6 shadow-lg">No payslips yet.</div>';
  var series = periodsUpTo(ps.period.id, 8).map(function (per) { var x = getPayslip(me, per.id); return { period: per, p: x.p }; })
    .filter(function (x, i, arr) { return x.p.payableDays > 0 || i === arr.length - 1; });
  var W = 640, H = 160, padX = 26, top = 30, bottom = 16;
  var max = 0, min = 0; series.forEach(function (x) { max = Math.max(max, x.p.netPay); min = Math.min(min, x.p.netPay); });
  if (max === min) max = min + 1;
  var pts = series.map(function (x, i) {
    return [series.length > 1 ? padX + i * (W - padX * 2) / (series.length - 1) : W / 2, top + (1 - (x.p.netPay - min) / (max - min)) * (H - top - bottom)];
  });
  var line = smoothPath(pts, top - 6, H - bottom + 6), last = pts[pts.length - 1];
  var area = line + ' L' + last[0].toFixed(1) + ',' + H + ' L' + pts[0][0].toFixed(1) + ',' + H + ' Z';
  var p = ps.p;
  var h = '<div class="card-violet rounded-3xl p-6 pb-0 shadow-lg relative overflow-hidden min-w-0">';
  h += '<div class="flex items-center justify-between gap-3"><div><div class="text-[16px] font-semibold">' + (ps.final ? 'Latest payslip' : 'Pay so far') + '</div><div class="text-[12px] text-white/70">' + esc(ps.period.label) + '</div></div>';
  h += '<button onclick="selectedPayslipId=\'' + ps.period.id + '\';switchTab(\'payslips\')" class="glass rounded-full pl-4 pr-3 py-1.5 text-[12px] font-medium flex items-center gap-1.5 hover:bg-white/25">View payslip ' + icon('arrow', 'w-3.5 h-3.5') + '</button></div>';
  h += '<div class="relative mt-1 -mx-2"><svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full h-auto block" aria-label="Net pay over your last ' + series.length + ' pay periods">';
  h += '<defs><linearGradient id="myFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>';
  h += '<filter id="myGlow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
  h += '<rect x="' + (last[0] - 20).toFixed(1) + '" y="4" width="40" height="' + (H - 4) + '" rx="16" fill="#fff" fill-opacity=".13"/>';
  h += '<path d="' + area + '" fill="url(#myFill)"/><path d="' + line + '" fill="none" stroke="#ffb3cd" stroke-width="3" stroke-linecap="round" filter="url(#myGlow)"/>';
  h += '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="8" fill="#f07ea4" stroke="#fff" stroke-width="3"/></svg>';
  h += '<div class="absolute -translate-y-1/2 px-3 py-1.5 rounded-xl bg-[#3b2f8f]/85 backdrop-blur text-[12px] leading-tight whitespace-nowrap shadow-lg" style="right:calc(' + (100 - last[0] / W * 100) + '% + 18px);top:' + Math.max(18, last[1] / H * 100) + '%"><div class="font-semibold">' + fmtCompact$(p.netPay) + '</div><div class="text-white/70">Net pay</div></div></div>';
  h += '<div class="relative h-7 -mx-2 mt-1 text-[11px] text-white/60">';
  series.forEach(function (x, i) {
    var sel = i === series.length - 1;
    h += '<span class="absolute -translate-x-1/2 whitespace-nowrap ' + (sel ? 'px-2.5 py-0.5 -mt-0.5 rounded-full bg-white text-violet-700 font-semibold' : '') + '" style="left:' + (pts[i][0] / W * 100) + '%">' + (sel ? periodShort(x.period) : periodTick(x.period)) + '</span>';
  });
  h += '</div><div class="grid grid-cols-3 items-end mt-3 -mx-6 text-center">';
  h += '<div class="py-5"><div class="text-[11px] text-white/70">Gross</div><div class="text-[15px] sm:text-[19px] font-semibold leading-tight mt-1">' + fmtCompact$(p.gross) + '</div><div class="text-[11px] text-white/60">' + p.payableDays + ' paid day' + (p.payableDays !== 1 ? 's' : '') + '</div></div>';
  h += '<div class="glass rounded-t-3xl py-6"><div class="text-[11px] text-white/75">Net pay</div><div class="text-[19px] sm:text-[26px] font-semibold leading-tight mt-1">' + fmt$(p.netPay) + '</div><div class="text-[11px] text-white/60">' + (ps.final ? 'Paid' : 'Updates daily') + '</div></div>';
  h += '<div class="py-5"><div class="text-[11px] text-white/70">Deductions</div><div class="text-[15px] sm:text-[19px] font-semibold leading-tight mt-1">' + fmtCompact$(p.totalDed) + '</div><div class="text-[11px] text-white/60">' + (p.otHrs ? p.otHrs + ' h overtime' : 'SSS, PhilHealth…') + '</div></div>';
  return h + '</div></div>';
}
function myTimesheetCard(issues) {
  var go = issues.length ? "tsPeriodId='" + issues[0].periodId + "';tsFilter='issues';switchTab('timesheet')" : "tsFilter='all';switchTab('timesheet')";
  return '<button onclick="' + go + '" class="card-violet-soft rounded-3xl p-5 shadow-lg flex items-center gap-4 text-left w-full hover:brightness-105 transition">' +
    '<span class="glass w-14 h-14 rounded-2xl grid place-items-center shrink-0">' + icon(issues.length ? 'clock' : 'check', 'w-6 h-6') + '</span>' +
    '<span class="min-w-0"><span class="block text-[16px] font-semibold leading-tight">' + (issues.length ? issues.length + ' day' + (issues.length > 1 ? 's' : '') + ' to check' : 'Timesheet looks good') + '</span>' +
    '<span class="block text-[12px] text-white/75 truncate mt-0.5">' + (issues.length ? issues.slice(0, 2).map(function (r) { return weekdayOf(r.date) + ' ' + fmtDate(r.date).replace(/, \d{4}$/, ''); }).join(', ') + (issues.length > 2 ? ' …' : '') + ' · tap to fix' : 'Nothing missing this period') + '</span></span></button>';
}
function myHoursCard(ps) {
  var period = ps ? ps.period : getPeriodById(curPeriodId());
  var days = periodDates(period), mins = 0;
  var perDay = days.map(function (ds) {
    var m = 0;
    state.attendance.forEach(function (a) { if (a.empId === me.id && a.date === ds && a.dayStatus === 'present') m += workedMins(a); });
    mins += m; return m / 60;
  });
  var W = 240, H = 70, max = Math.max.apply(null, perDay.concat([1]));
  var pts = perDay.map(function (v, i) { return [i * W / Math.max(1, perDay.length - 1), 12 + (1 - v / max) * (H - 18)]; });
  var line = smoothPath(pts, 6, H), area = line + ' L' + W + ',' + H + ' L0,' + H + ' Z';
  return '<div class="card-pink rounded-3xl p-5 shadow-lg relative overflow-hidden flex flex-col min-h-[200px]">' +
    '<div class="flex items-center gap-3"><span class="glass w-12 h-12 rounded-2xl grid place-items-center">' + icon('clock', 'w-6 h-6') + '</span><span class="text-[15px] font-semibold">My hours</span></div>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="absolute left-0 right-0 bottom-0 w-full h-[42%] pointer-events-none"><path d="' + area + '" fill="#fff" fill-opacity=".12"/><path d="' + line + '" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/></svg>' +
    '<div class="relative z-10 mt-auto pt-6"><div class="text-[11px] text-white/80">Total time</div><div class="text-[30px] font-semibold leading-none mt-1">' + Math.round(mins / 60) + ' hr</div><div class="text-[12px] text-white/80 mt-1">' + esc(period.label) + '</div></div>' +
    '<button onclick="tsPeriodId=\'' + period.id + '\';tsFilter=\'all\';switchTab(\'timesheet\')" class="absolute z-10 right-5 bottom-5 w-9 h-9 rounded-full border-2 border-white/80 grid place-items-center hover:bg-white/15" aria-label="Open my timesheet">' + icon('arrow', 'w-4 h-4') + '</button></div>';
}
function myProgressCards(ps, openReqs) {
  var period = ps ? ps.period : getPeriodById(curPeriodId());
  var t = today(), until = t < period.end ? t : period.end, scheduled = 0, present = 0;
  periodDates(period).forEach(function (ds) { if (ds <= until && !isRestDay(me, ds)) scheduled++; });
  state.attendance.forEach(function (a) { if (a.empId === me.id && a.date >= period.start && a.date <= until && a.dayStatus === 'present') present++; });
  var left = daysLeftIn(period);
  var reqAll = myDisputes().length + state.leaves.filter(function (l) { return l.empId === me.id && l.status !== 'cancelled'; }).length + state.employeeDeductions.filter(function (d) { return d.empId === me.id && d.source === 'portal'; }).length;
  var ca = state.employeeDeductions.filter(function (d) { return d.empId === me.id && !d.pending && d.status !== 'rejected' && (d.originalAmount || d.balance); });
  var orig = 0, bal = 0; ca.forEach(function (d) { orig += d.originalAmount || d.balance || 0; bal += d.active ? (d.balance || 0) : 0; });
  var green = 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300';
  var h = '<div class="grid grid-cols-1 md:grid-cols-3 gap-x-6">';
  h += progressCard({ icon: 'people', title: 'Attendance', sub: 'Days present so far', pct: scheduled ? present / scheduled * 100 : 0, foot: present + ' / ' + scheduled + ' days',
    pill: left ? left + ' day' + (left > 1 ? 's' : '') + ' left' : 'Period closed', action: "tsFilter='all';switchTab('timesheet')" });
  h += progressCard({ icon: 'chat', title: 'Requests', sub: 'Fixes, leave, cash & pay', pct: reqAll ? (reqAll - openReqs) / reqAll * 100 : 100, foot: reqAll ? (reqAll - openReqs) + ' / ' + reqAll + ' handled' : 'None filed',
    pill: openReqs ? openReqs + ' open' : 'All clear', pillTone: openReqs ? null : green, bar: openReqs ? 'bg-pink-500' : 'bg-emerald-500', action: "switchTab('requests')" });
  h += progressCard({ icon: 'cash', title: 'Cash advance', sub: orig ? 'Repaid so far' : 'Repaid from payroll', pct: orig ? (orig - bal) / orig * 100 : 0, bar: 'bg-violet-500',
    foot: orig ? fmtCompact$(orig - bal) + ' / ' + fmtCompact$(orig) : 'No balance', pill: bal ? fmtCompact$(bal) + ' left' : 'Paid up', pillTone: bal ? null : green, action: 'openCashSheet()' });
  return h + '</div>';
}

function homeStat(label, value, action) {
  return '<button onclick="' + action + '" class="group w-full text-left flex items-baseline justify-between py-2 border-b border-slate-100 dark:border-slate-800">' +
    '<span class="text-[13px] text-slate-500">' + label + '</span><span class="font-medium group-hover:underline underline-offset-4">' + value + '</span></button>';
}

/* =================================================================
   TIMESHEET
   Every day of the period in one list. Anything wrong is fixed
   right on the row: open it, adjust the punches, pick a reason,
   submit. No separate forms or wizards.
   ================================================================= */
var tsPeriodId = null;
var tsFilter = 'all';     // all | issues
var tsOpen = null;        // date being fixed, or '__bulk__'
var tsSel = {};           // selected dates for a bulk fix
var tsForm = null;        // { mode, timeIn, timeOut, ot, reason, note, files, leaveType }

function tsPeriod() {
  var ps = myPeriods();
  if (!tsPeriodId || !ps.some(function (p) { return p.id === tsPeriodId; })) tsPeriodId = ps.length ? ps[0].id : curPeriodId();
  return getPeriodById(tsPeriodId);
}
function tsCanFix(row, period) { return canDisputePeriod(period) && row.kind !== 'upcoming' && !row.correction && !row.pendingLeave; }
function tsSelDates() { return Object.keys(tsSel).filter(function (k) { return tsSel[k]; }).sort(); }

function renderTimesheet() {
  var period = tsPeriod();
  var periods = myPeriods();
  var idx = periods.map(function (p) { return p.id; }).indexOf(period.id);
  var ps = getPayslip(me, period.id);
  var rows = periodDates(period).map(function (ds) { return timesheetDay(me, ds); });
  var fixable = canDisputePeriod(period);

  var worked = 0, mins = 0, late = 0, ut = 0, ot = 0, absent = 0, issues = 0;
  rows.forEach(function (r) {
    if (r.issue) issues++;
    if (!r.rec) return;
    if (r.rec.dayStatus === 'present') { worked++; mins += workedMins(r.rec); late += r.rec.late || 0; ut += r.rec.ut || 0; ot += r.rec.ot || 0; }
    if (r.rec.dayStatus === 'absent') absent++;
  });

  var h = '';
  // Header: period stepper + pay
  h += '<div class="flex flex-wrap items-center justify-between gap-3 mb-4">';
  h += '<div class="flex items-center gap-2">';
  h += '<button ' + (idx < periods.length - 1 ? 'onclick="tsGo(' + (idx + 1) + ')"' : 'disabled') + ' class="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-30" title="Earlier period">‹</button>';
  h += '<div class="px-1"><div class="text-lg font-bold leading-tight">' + esc(period.label) + '</div><div class="text-[11px] text-slate-500">' + (ps.final ? '✓ Payroll finalized' : (period.id === curPeriodId() ? 'Current period · updates daily' : 'Not yet finalized')) + '</div></div>';
  h += '<button ' + (idx > 0 ? 'onclick="tsGo(' + (idx - 1) + ')"' : 'disabled') + ' class="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-30" title="Later period">›</button>';
  h += '</div>';
  h += '<button onclick="selectedPayslipId=\'' + period.id + '\';switchTab(\'payslips\')" class="text-right"><div class="text-[11px] text-slate-500">' + (ps.final ? 'Net pay' : 'Net pay so far') + '</div><div class="text-xl font-bold text-blue-600 dark:text-blue-400">' + fmt$(ps.p.netPay) + ' <span class="text-xs font-normal">→</span></div></button>';
  h += '</div>';

  // Summary strip
  h += '<div class="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-4">';
  [['Days worked', worked, ''], ['Hours', (Math.round(mins / 6) / 10).toFixed(1), ''], ['Late', late + 'm', late ? 'text-amber-600' : ''], ['Undertime', ut + 'm', ut ? 'text-amber-600' : ''], ['Overtime', ot + 'h', ot ? 'text-emerald-600' : ''], ['Need a look', issues, issues ? 'text-orange-600' : '']].forEach(function (x) {
    h += '<div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">' + x[0] + '</div><div class="text-lg font-bold ' + x[2] + '">' + x[1] + '</div></div>';
  });
  h += '</div>';

  // Toolbar
  h += '<div class="flex flex-wrap items-center justify-between gap-2 mb-2">';
  h += '<div class="inline-flex p-1 rounded-lg bg-slate-200/60 dark:bg-slate-800 text-xs font-medium">';
  [['all', 'All days'], ['issues', 'Needs a look' + (issues ? ' · ' + issues : '')]].forEach(function (t) {
    h += '<button onclick="tsFilter=\'' + t[0] + '\';renderTimesheet()" class="px-3 py-1 rounded-md ' + (tsFilter === t[0] ? 'bg-white dark:bg-slate-900 ' : 'text-slate-600 dark:text-slate-400') + '">' + t[1] + '</button>';
  });
  h += '</div>';
  h += '<div class="text-[11px] text-slate-500">' + (fixable ? 'Something wrong? Click <strong>Fix</strong> on the day. Tick several days to fix them together.' : 'The correction window for this period has closed. Talk to your branch manager.') + '</div>';
  h += '</div>';

  var list = tsFilter === 'issues' ? rows.filter(function (r) { return r.issue || r.correction || r.pendingLeave; }) : rows;
  var sel = tsSelDates();

  h += '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800  overflow-hidden">';
  // Column header (desktop)
  h += '<div class="hidden md:flex items-center gap-3 px-4 py-2 bg-slate-50 dark:bg-slate-800/60 text-[10px] uppercase tracking-wider font-semibold text-slate-500">';
  h += '<span class="w-4"></span><span class="w-24">Day</span><span class="w-36">Status</span><span class="w-28">Clock in – out</span><span class="w-14 text-right">Hours</span><span class="w-24 text-right">Late / UT</span><span class="w-12 text-right">OT</span><span class="flex-1"></span></div>';

  if (tsOpen === '__bulk__' && sel.length) h += tsEditor(period, sel);
  if (!list.length) h += '<div class="px-5 py-10 text-center text-sm text-slate-500">' + (tsFilter === 'issues' ? 'Nothing needs your attention in this period.' : 'No days in this period.') + '</div>';
  list.forEach(function (r) {
    var can = tsCanFix(r, period), open = tsOpen === r.date, muted = r.kind === 'rest' || r.kind === 'upcoming';
    var rec = r.rec;
    h += '<div class="ts-row border-t border-slate-100 dark:border-slate-800 ' + (open ? 'is-open' : '') + (r.issue ? ' bg-orange-50/40 dark:bg-orange-950/10' : '') + '">';
    h += '<div class="flex items-center gap-2 md:gap-3 px-3 md:px-4 py-2.5 ' + (muted ? 'text-slate-400' : '') + '">';
    h += can ? '<input type="checkbox" class="rounded w-4 h-4 shrink-0" ' + (tsSel[r.date] ? 'checked' : '') + ' onchange="tsToggle(\'' + r.date + '\',this.checked)" aria-label="Select ' + fmtDate(r.date) + '">' : '<span class="w-4 shrink-0"></span>';
    h += '<div class="w-12 md:w-24 shrink-0"><div class="text-xs font-semibold">' + weekdayOf(r.date) + '</div><div class="text-[11px] text-slate-500">' + fmtDate(r.date).replace(/, \d{4}$/, '') + '</div></div>';
    h += '<div class="w-[6.5rem] md:w-36 shrink-0 flex flex-col items-start gap-1 min-w-0">' + tsKindBadge(r.kind);
    if (r.correction) h += '<button onclick="openDisputeView(\'' + r.correction.id + '\')" class="text-[12px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 decoration-blue-300 dark:decoration-blue-700">' + (DISPUTE_STATUS[r.correction.status] || {}).label + ' · ' + esc(r.correction.ticketNo) + '</button>';
    else if (r.pendingLeave) h += '<span class="text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">Leave request pending</span>';
    else if (r.leave && r.kind === 'leave') h += '<span class="text-[10px] text-slate-500">' + esc(leaveTypeLabel(r.leave.leaveType)) + '</span>';
    h += '</div>';
    h += '<div class="flex-1 min-w-0 md:flex-none md:w-28 font-mono text-[11px] md:text-xs whitespace-nowrap">' + (rec && rec.dayStatus === 'present' ? '<span class="' + (!rec.timeIn ? 'text-orange-600 font-semibold' : '') + '">' + (rec.timeIn || '--:--') + '</span><span class="hidden sm:inline"> </span>–<span class="hidden sm:inline"> </span><span class="' + (!rec.timeOut ? 'text-orange-600 font-semibold' : '') + '">' + (rec.timeOut || '--:--') + '</span>' : '<span class="text-slate-400">—</span>') + '</div>';
    h += '<div class="hidden md:block w-14 text-right text-xs tabular-nums">' + (rec && rec.dayStatus === 'present' ? fmtHrs(workedMins(rec)) : '') + '</div>';
    h += '<div class="hidden md:block w-24 text-right text-xs tabular-nums">' + (rec && (rec.late || rec.ut) ? '<span class="text-amber-600">' + (rec.late || 0) + 'm / ' + (rec.ut || 0) + 'm</span>' : '') + '</div>';
    h += '<div class="hidden md:block w-12 text-right text-xs tabular-nums">' + (rec && rec.ot ? '<span class="text-emerald-600">' + rec.ot + 'h</span>' : '') + '</div>';
    h += '<div class="shrink-0 md:flex-1 text-right">';
    if (can) h += '<button onclick="tsOpenFix(\'' + r.date + '\')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ' + (open ? 'bg-slate-200 dark:bg-slate-700' : (r.issue ? 'bg-orange-500 hover:bg-orange-600 text-white' : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-700')) + '">' + (open ? 'Close' : 'Fix') + '</button>';
    h += '</div></div>';
    if (open) h += tsEditor(period, [r.date]);
    h += '</div>';
  });
  h += '</div>';

  // Bulk bar
  if (sel.length && tsOpen !== '__bulk__') {
    h += '<div class="fixed left-1/2 -translate-x-1/2 bottom-20 sm:bottom-6 z-40 slide-up flex items-center gap-3 pl-4 pr-2 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white shadow-xl text-sm">';
    h += '<span><strong>' + sel.length + '</strong> day' + (sel.length > 1 ? 's' : '') + ' selected</span>';
    h += '<button onclick="tsSel={};renderTimesheet()" class="px-2 py-1 text-xs text-slate-300 hover:text-white">Clear</button>';
    h += '<button onclick="tsOpenBulk()" class="px-3.5 py-1.5 rounded-md bg-white text-slate-900 hover:bg-slate-100 text-xs font-medium">Fix ' + (sel.length > 1 ? 'together' : 'day') + ' →</button></div>';
  }
  document.getElementById('tab-timesheet').innerHTML = h;
  if (tsOpen) tsUpdateImpact();
}

function tsGo(i) { var p = myPeriods()[i]; if (!p) return; tsPeriodId = p.id; tsOpen = null; tsSel = {}; tsForm = null; renderTimesheet(); }
function tsToggle(ds, on) { tsSel[ds] = on; if (!tsSelDates().length && tsOpen === '__bulk__') tsOpen = null; renderTimesheet(); }

function tsDefaultForm(dates) {
  var r = timesheetDay(me, dates[0]), rec = r.rec;
  var useRec = dates.length === 1 && rec && rec.dayStatus === 'present';
  var reason = '';
  if (r.kind === 'missing_punch' || r.kind === 'no_record') reason = 'forgot';
  return {
    mode: 'worked',
    timeIn: useRec && rec.timeIn ? rec.timeIn : me.shiftIn,
    timeOut: useRec && rec.timeOut ? rec.timeOut : me.shiftOut,
    ot: useRec ? (rec.ot || 0) : 0,
    reason: reason, note: '', files: [], leaveType: 'paid'
  };
}
function tsOpenFix(ds) {
  if (tsOpen === ds) { tsOpen = null; tsForm = null; renderTimesheet(); return; }
  tsOpen = ds; tsForm = tsDefaultForm([ds]);
  renderTimesheet();
  var el = document.getElementById('tsEditor'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function tsOpenBulk() {
  var sel = tsSelDates(); if (!sel.length) return;
  tsOpen = '__bulk__'; tsForm = tsDefaultForm(sel);
  renderTimesheet();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function tsClose() { tsOpen = null; tsForm = null; renderTimesheet(); }

function tsEditor(period, dates) {
  var f = tsForm;
  var inp = 'w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  var title = dates.length === 1 ? weekdayOf(dates[0]) + ', ' + fmtDate(dates[0]) : dates.length + ' days: ' + dates.map(function (d) { return fmtDate(d).replace(/, \d{4}$/, ''); }).join(', ');
  var h = '<div id="tsEditor" class="mx-3 md:mx-4 mb-3 mt-1 p-4 rounded-xl border-2 border-blue-500/40 bg-white dark:bg-slate-900 ">';
  h += '<div class="flex items-start justify-between gap-2 mb-3"><div><div class="text-[10px] font-bold uppercase tracking-wider text-blue-600">Fix timesheet</div><div class="text-sm font-semibold">' + esc(title) + '</div></div><button onclick="tsClose()" class="text-slate-400 hover:text-slate-600 text-lg leading-none" aria-label="Close">✕</button></div>';

  // What happened?
  h += '<div class="inline-flex flex-wrap p-0.5 mb-4 rounded-md bg-slate-100 dark:bg-slate-800 text-[13px]">';
  [['worked', 'I worked: fix my hours'], ['leave', 'I was on leave'], ['other', 'Something else']].forEach(function (m) {
    h += '<button onclick="tsForm.mode=\'' + m[0] + '\';renderTimesheet()" class="px-3 py-1.5 rounded ' + (f.mode === m[0] ? 'bg-white dark:bg-slate-900 font-medium shadow-[0_0_0_1px_rgb(0_0_0/0.06)]' : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100') + '">' + m[1] + '</button>';
  });
  h += '</div>';

  if (f.mode === 'worked') {
    h += '<div class="grid grid-cols-3 gap-2 mb-1">';
    h += '<div><label class="block text-[11px] font-semibold text-slate-500 mb-1">Clock in</label><input type="time" value="' + esc(f.timeIn) + '" oninput="tsForm.timeIn=this.value;tsUpdateImpact()" class="' + inp + '"></div>';
    h += '<div><label class="block text-[11px] font-semibold text-slate-500 mb-1">Clock out</label><input type="time" value="' + esc(f.timeOut) + '" oninput="tsForm.timeOut=this.value;tsUpdateImpact()" class="' + inp + '"></div>';
    h += '<div><label class="block text-[11px] font-semibold text-slate-500 mb-1">Overtime (hrs)</label><input type="number" min="0" max="12" step="0.5" value="' + esc(f.ot) + '" oninput="tsForm.ot=this.value;tsUpdateImpact()" class="' + inp + '"></div>';
    h += '</div>';
    h += '<button onclick="tsForm.timeIn=me.shiftIn;tsForm.timeOut=me.shiftOut;renderTimesheet()" class="text-[11px] text-blue-600 dark:text-blue-400 mb-3">Use my schedule (' + esc(me.shiftIn) + '–' + esc(me.shiftOut) + ')</button>';
    h += '<div class="text-[11px] font-semibold text-slate-500 mb-1.5">Why was it wrong?</div><div class="flex flex-wrap gap-1.5 mb-3">';
    TS_REASONS.forEach(function (r) {
      h += '<button onclick="tsForm.reason=\'' + r.id + '\';renderTimesheet()" class="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-xs ' + (f.reason === r.id ? 'chip-on' : 'hover:border-slate-400') + '">' + esc(r.label) + '</button>';
    });
    h += '</div>';
  } else if (f.mode === 'leave') {
    h += '<label class="block text-[11px] font-semibold text-slate-500 mb-1">Leave type</label><select onchange="tsForm.leaveType=this.value" class="' + inp + ' mb-3">';
    LEAVE_TYPES.forEach(function (t) { h += '<option value="' + t.id + '"' + (f.leaveType === t.id ? ' selected' : '') + '>' + esc(t.label) + (t.paid ? '' : ' (unpaid)') + '</option>'; });
    h += '</select><div class="text-[11px] text-slate-500 mb-3">This sends a leave request to your manager for ' + (dates.length === 1 ? 'this day' : 'these days') + '. Approved paid or sick leave counts as a paid day.</div>';
  }

  var needNote = f.mode === 'other' || (f.mode === 'worked' && f.reason === 'other');
  h += '<textarea rows="2" oninput="tsForm.note=this.value" class="' + inp + ' mb-2" placeholder="' + (needNote ? 'Tell payroll what happened (required)' : 'Add a note for your manager (optional) — e.g. who can confirm') + '">' + esc(f.note) + '</textarea>';
  if (f.mode !== 'leave') {
    h += '<div class="flex flex-wrap items-center gap-2 mb-3"><label class="text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-4 decoration-blue-300 dark:decoration-blue-700">Attach proof (photo or PDF)<input type="file" multiple accept="image/*,application/pdf" class="hidden" onchange="tsAddFiles(this)"></label>';
    f.files.forEach(function (x, i) { h += '<span class="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">' + esc(x.name) + ' <button onclick="tsForm.files.splice(' + i + ',1);renderTimesheet()" class="text-red-500">✕</button></span>'; });
    h += '</div>';
  }

  h += '<div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">';
  h += '<div id="tsImpact" class="text-xs"></div>';
  h += '<div class="flex gap-2"><button onclick="tsClose()" class="px-3 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>';
  h += '<button onclick="tsSubmit()" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">' + (f.mode === 'leave' ? 'Request leave' : 'Send to manager') + '</button></div>';
  h += '</div></div>';
  return h;
}
async function tsAddFiles(input) {
  var files = Array.prototype.slice.call(input.files || []); input.value = '';
  for (var i = 0; i < files.length; i++) {
    if (tsForm.files.length >= DISPUTE_MAX_FILES) { toast('Up to ' + DISPUTE_MAX_FILES + ' files.', 'amber'); break; }
    try { tsForm.files.push(await readAttachment(files[i])); } catch (e) { toast(e.message, 'red'); }
  }
  renderTimesheet();
}
function tsDates() { return tsOpen === '__bulk__' ? tsSelDates() : (tsOpen ? [tsOpen] : []); }
function tsCorrections() {
  return tsDates().map(function (ds) {
    var r = timesheetDay(me, ds), rec = r.rec;
    return {
      date: ds, attId: rec ? rec.id : null,
      before: rec ? { dayStatus: rec.dayStatus, timeIn: rec.timeIn || '', timeOut: rec.timeOut || '', ot: rec.ot || 0, late: rec.late || 0, ut: rec.ut || 0 } : null,
      after: { dayStatus: 'present', timeIn: tsForm.timeIn, timeOut: tsForm.timeOut, ot: Math.max(0, parseFloat(tsForm.ot) || 0) }
    };
  });
}
function tsImpactInfo() {
  var period = tsPeriod(), ps = getPayslip(me, period.id);
  var imp = correctionImpact(me, period, tsCorrections());
  var base = ps.final ? ps.p.netPay : imp.before.netPay;
  return { base: base, after: imp.after.netPay, diff: Math.round((imp.after.netPay - base) * 100) / 100, final: ps.final };
}
function tsUpdateImpact() {
  var el = document.getElementById('tsImpact'); if (!el || !tsForm) return;
  if (tsForm.mode !== 'worked') { el.innerHTML = ''; return; }
  if (!tsForm.timeIn || !tsForm.timeOut || tsForm.timeOut <= tsForm.timeIn) { el.innerHTML = '<span class="text-red-600">Clock out must be after clock in.</span>'; return; }
  var x = tsImpactInfo();
  el.innerHTML = Math.abs(x.diff) < 0.005 ? '<span class="text-slate-500">No change to your pay.</span>'
    : (x.diff > 0 ? '<span class="text-emerald-700 dark:text-emerald-400 font-semibold">≈ +' + fmt$(x.diff) + ' to your pay</span>' + (x.final ? '<span class="text-slate-500"> · added to a coming payroll</span>' : '')
      : '<span class="text-amber-700 dark:text-amber-400">≈ −' + fmt$(-x.diff) + ' to your pay</span>');
}

function tsSubmit() {
  var f = tsForm, dates = tsDates(), period = tsPeriod();
  if (!f || !dates.length) return;
  var note = (f.note || '').trim();
  if (f.mode === 'leave') { tsSubmitLeave(dates, f.leaveType, note); return; }
  if (f.mode === 'other' || f.reason === 'other') { if (note.length < 10) { toast('Please describe what happened (10+ characters).', 'amber'); return; } }
  if (f.mode === 'worked') {
    if (!f.reason) { toast('Pick why it was wrong.', 'amber'); return; }
    if (!f.timeIn || !f.timeOut || f.timeOut <= f.timeIn) { toast('Clock out must be after clock in.', 'amber'); return; }
    var corr = tsCorrections();
    var changed = corr.filter(function (c) { var b = c.before; return !b || b.dayStatus !== 'present' || b.timeIn !== c.after.timeIn || b.timeOut !== c.after.timeOut || (b.ot || 0) !== c.after.ot; });
    if (!changed.length) { toast('Nothing changed — adjust the times first.', 'amber'); return; }
    var x = tsImpactInfo();
    var ps = getPayslip(me, period.id);
    var d = newDisputeBase(ps, 'timesheet');
    d.lineKey = 'netPay'; d.lineKind = 'total';
    d.lineLabel = 'Timesheet · ' + changed.map(function (c) { return fmtDate(c.date).replace(/, \d{4}$/, ''); }).join(', ');
    d.amountShown = Math.round(x.base * 100) / 100; d.amountExpected = Math.round(x.after * 100) / 100; d.claimAmount = x.diff;
    d.corrections = changed; d.reason = f.reason;
    d.affectedDates = changed.map(function (c) { return c.date; });
    d.description = tsReasonLabel(f.reason) + (note ? ' — ' + note : '');
    d.attachments = f.files.slice();
    if (!saveNewDispute(d)) return;
    tsOpen = null; tsForm = null; tsSel = {};
    toast('Sent to your manager · ' + d.ticketNo);
    renderTab();
    return;
  }
  // Something else
  var ps2 = getPayslip(me, period.id);
  var d2 = newDisputeBase(ps2, 'other');
  d2.lineKey = 'netPay'; d2.lineKind = 'total'; d2.lineLabel = 'Timesheet · ' + dates.map(function (x) { return fmtDate(x).replace(/, \d{4}$/, ''); }).join(', ');
  d2.amountShown = Math.round(ps2.p.netPay * 100) / 100;
  d2.affectedDates = dates.slice(); d2.description = note; d2.attachments = f.files.slice();
  if (!saveNewDispute(d2)) return;
  tsOpen = null; tsForm = null; tsSel = {};
  toast('Sent to payroll · ' + d2.ticketNo);
  renderTab();
}
function tsSubmitLeave(dates, type, note) {
  // One request per run of consecutive days
  var runs = [], cur = null;
  dates.forEach(function (ds) {
    if (cur) { var n = new Date(cur.end + 'T00:00:00'); n.setDate(n.getDate() + 1); if (isoDate(n) === ds) { cur.end = ds; return; } }
    cur = { start: ds, end: ds }; runs.push(cur);
  });
  var clash = runs.some(function (r) { return state.leaves.some(function (l) { return l.empId === me.id && (l.status === 'pending' || l.status === 'approved') && !(l.endDate < r.start || l.startDate > r.end); }); });
  if (clash) { errorDialog('Overlapping leave', 'You already have a leave request covering one of these days.'); return; }
  var now = new Date().toISOString();
  runs.forEach(function (r) {
    var days = calcLeaveDays(r.start, r.end);
    var l = { id: uid(), branchId: me.branchId, empId: me.id, leaveType: type, startDate: r.start, endDate: r.end, days: days, reason: 'Filed from timesheet' + (note ? ' — ' + note : ''), status: 'pending', createdBy: me.id, approvedBy: null, createdAt: now, updatedAt: now };
    state.leaves.push(l);
    empLog('CREATE', 'Leave', l.id, me.name + ' requested ' + leaveTypeLabel(type).toLowerCase() + ' (' + days + ' day' + (days !== 1 ? 's' : '') + ') from the timesheet', { type: type, days: days });
  });
  saveState();
  tsOpen = null; tsForm = null; tsSel = {};
  toast('Leave request sent.');
  renderTab();
}

/* Shared dispute constructor */
function newDisputeBase(ps, category) {
  var now = new Date().toISOString();
  return {
    id: uid(), ticketNo: nextDisputeTicketNo(), branchId: me.branchId, empId: me.id,
    periodId: ps.period.id, periodLabel: ps.period.label, payslipFinal: ps.final,
    payslipSnapshot: { gross: ps.p.gross, totalDed: ps.p.totalDed, netPay: ps.p.netPay },
    category: category, lineKey: '', lineLabel: '', lineKind: null,
    amountShown: null, amountExpected: null, claimAmount: null,
    affectedDates: [], description: '', attachments: [],
    priority: 'normal', status: 'submitted',
    createdAt: now, updatedAt: now, dueAt: disputeDueAt(now),
    assignedTo: null, messages: [], resolution: null, appealed: false, rating: null,
    employeeLastSeen: now, staffLastSeen: null
  };
}
function saveNewDispute(d) {
  state.disputes.push(d);
  if (!saveState()) { state.disputes.pop(); return false; }
  empLog('CREATE', 'Dispute', d.id, me.name + ' filed ' + getDisputeCategory(d.category).label.toLowerCase() + ' ' + d.ticketNo + ' (' + d.periodLabel + ')', { ticket: d.ticketNo, claim: d.claimAmount });
  return true;
}

/* =================================================================
   PAYSLIPS
   ================================================================= */
var TIME_LINES = { basePay: 1, absentDed: 1, lateDed: 1, utDed: 1, otPay: 1 };

function renderPayslips() {
  var periods = myPeriods();
  if (!selectedPayslipId || !periods.some(function (p) { return p.id === selectedPayslipId; })) {
    var lp = latestPayslip(); selectedPayslipId = lp ? lp.period.id : (periods[0] && periods[0].id);
  }
  var h = '<div class="grid grid-cols-1 lg:grid-cols-4 gap-4">';
  h += '<div class="lg:col-span-1"><div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800  overflow-hidden">';
  h += '<div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500">Pay periods</div>';
  h += '<div class="flex lg:block overflow-x-auto no-scrollbar">';
  periods.forEach(function (p) {
    var s = getPayslip(me, p.id), on = p.id === selectedPayslipId;
    var openCount = state.disputes.filter(function (d) { return d.empId === me.id && d.periodId === p.id && disputeIsOpen(d); }).length;
    h += '<button onclick="selectedPayslipId=\'' + p.id + '\';renderPayslips()" class="shrink-0 lg:w-full text-left px-4 py-3 border-r lg:border-r-0 lg:border-b border-slate-100 dark:border-slate-800 ' + (on ? 'bg-blue-50 dark:bg-blue-950/40 lg:border-l-4 lg:border-l-blue-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50') + '">' +
      '<div class="text-xs font-medium whitespace-nowrap">' + esc(p.label) + '</div>' +
      '<div class="flex items-center gap-2 mt-1"><span class="text-sm font-semibold">' + fmt$(s.p.netPay) + '</span>' +
      '<span class="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded ' + (s.final ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800') + '">' + (s.final ? 'Final' : 'Draft') + '</span>' +
      (openCount ? '<span class="text-[11px] text-slate-500" title="Open requests">' + openCount + ' open</span>' : '') + '</div></button>';
  });
  h += '</div></div></div>';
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
  periodDisputes.forEach(function (d) { if (disputeIsOpen(d) && d.lineKey) disputedKeys[d.lineKey] = d; });

  var h = '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800  overflow-hidden" id="payslipPrintable">';
  h += '<div class="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-4">';
  h += '<div><div class="text-xs text-slate-500">' + esc(state.settings.company || 'Payslip') + '</div><div class="text-lg font-bold">' + esc(period.label) + '</div>';
  h += '<div class="text-xs text-slate-500 mt-1">' + esc(me.name) + ' · ' + esc(me.empId) + ' · ' + esc(getBranchName(me.branchId)) + '</div></div>';
  h += '<div class="text-right"><span class="inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ' + (ps.final ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300') + '">' + (ps.final ? 'Final · ' + fmtDate(ps.finalizedAt.slice(0, 10)) : 'Preliminary') + '</span>';
  h += '<div class="text-xs text-slate-500 mt-2">Net pay</div><div class="text-3xl font-bold text-blue-600 dark:text-blue-400">' + fmt$(p.netPay) + '</div></div></div>';

  if (!ps.final) h += '<div class="px-5 py-2.5 text-xs bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 border-b border-amber-100 dark:border-amber-900/50">This period is still open. Figures update as your time is recorded.</div>';
  if (periodDisputes.some(disputeIsOpen)) h += '<div class="px-5 py-2.5 text-[13px] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 border-l-2 border-l-blue-500">You have an open request on this period. <button class="underline font-semibold no-print" onclick="switchTab(\'requests\')">Track it</button></div>';

  var lines = payslipLines(p);
  function section(title, kinds) {
    var rows = lines.filter(function (L) { return kinds.indexOf(L.kind) >= 0; });
    var s = '<div class="px-5 pt-4"><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">' + title + '</div>';
    rows.forEach(function (L) {
      var flagged = disputedKeys[L.key];
      var btn = '';
      if (allowDispute && !flagged && L.kind !== 'info') {
        btn = TIME_LINES[L.key]
          ? '<button onclick="tsPeriodId=\'' + period.id + '\';tsFilter=\'all\';switchTab(\'timesheet\')" class="dispute-btn no-print text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-blue-700 hover:border-blue-400 transition">Check hours</button>'
          : '<button onclick="openNewDispute({periodId:\'' + period.id + '\',lineKey:\'' + esc(L.key) + '\'})" class="dispute-btn no-print text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-violet-700 hover:border-violet-400 transition">Dispute</button>';
      }
      s += '<div class="line-row flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800 text-sm ' + (flagged ? 'bg-violet-50 dark:bg-violet-950/30 -mx-2 px-2 rounded' : '') + '">' +
        '<span class="' + (L.kind === 'info' ? 'text-slate-500 text-xs' : '') + '">' + (flagged ? '<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1.5 align-middle" title="Under review"></span>' : '') + esc(L.label) + '</span>' +
        '<span class="flex items-center gap-2">' + btn +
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
  h += '<div class="text-xs text-slate-500 max-w-md">' + (allowDispute ? 'Days, hours, late and overtime come from your <button class="text-blue-600 dark:text-blue-400 underline" onclick="tsPeriodId=\'' + period.id + '\';switchTab(\'timesheet\')">timesheet</button>; fix them there. For anything else, click <em>Dispute</em> on the line (open until ' + fmtDate(disputeDeadline(period).toISOString().slice(0, 10)) + ').' : 'The dispute window for this period has closed. Contact your branch manager directly.') + '</div>';
  h += '<div class="flex gap-2"><button onclick="printMyPayslip()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Print / PDF</button>';
  if (allowDispute) h += '<button onclick="openNewDispute({periodId:\'' + period.id + '\'})" class="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white shadow-md text-xs font-medium">Report a problem</button>';
  h += '</div></div></div>';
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
   PAY DISPUTE — one screen (for things the timesheet can't fix:
   government contributions, loans, rate, holiday pay…)
   ================================================================= */
var nd = null;

function openNewDispute(preset) {
  preset = preset || {};
  var periods = disputablePeriods();
  if (!periods.length) { errorDialog('Nothing to dispute', 'There are no payslips within the dispute window.'); return; }
  var pid = preset.periodId && periods.some(function (p) { return p.id === preset.periodId; }) ? preset.periodId : periods[0].id;
  nd = { periodId: pid, lineKey: preset.lineKey && !TIME_LINES[preset.lineKey] ? preset.lineKey : '', expected: '', description: '', files: [], urgent: false };
  renderDisputeForm();
  openPortalModal('modalNewDispute');
  setTimeout(function () { var t = document.getElementById(nd.lineKey ? 'ndExpected' : 'ndDesc'); if (t) t.focus(); }, 180);
}
function ndPayslip() { return getPayslip(me, nd.periodId); }
function ndLine() { var ps = ndPayslip(); return ps && nd.lineKey ? findLine(ps.p, nd.lineKey) : null; }
function ndCategory() {
  var k = nd.lineKey;
  if (!k || k === 'netPay') return 'other';
  if (k === 'basePay') return 'rate';
  if (k === 'holidayPay') return 'holiday';
  if (k === 'paidLeave') return 'leave';
  if (k === 'sssDed' || k === 'philHealthDed' || k === 'pagIbigDed') return 'govt';
  if (k.indexOf('ded:') === 0) return 'loan';
  return 'other';
}
function ndClaim() {
  var L = ndLine(); if (!L || nd.expected === '' || isNaN(parseFloat(nd.expected))) return null;
  return disputeClaimAmount(L.kind, L.amount, parseFloat(nd.expected));
}

function renderDisputeForm() {
  var inp = 'w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  var ps = ndPayslip();
  var b = '';
  b += '<label class="block text-[13px] font-medium mb-1.5">Payslip</label><select onchange="nd.periodId=this.value;nd.lineKey=\'\';renderDisputeForm()" class="' + inp + ' mb-4">';
  disputablePeriods().forEach(function (p) { var s = getPayslip(me, p.id); b += '<option value="' + p.id + '"' + (p.id === nd.periodId ? ' selected' : '') + '>' + esc(p.label) + ' — ' + fmt$(s.p.netPay) + (s.final ? '' : ' (preliminary)') + '</option>'; });
  b += '</select>';

  b += '<div class="text-xs font-semibold mb-1.5">Which line looks wrong?</div><div class="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 mb-2 max-h-60 overflow-y-auto">';
  payslipLines(ps.p).forEach(function (L) {
    if (L.kind === 'info' || TIME_LINES[L.key]) return;
    var on = nd.lineKey === L.key;
    b += '<button type="button" onclick="nd.lineKey=\'' + esc(L.key) + '\';renderDisputeForm()" class="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm text-left ' + (on ? 'bg-blue-50 dark:bg-blue-950/40 font-semibold' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60') + '"><span class="flex items-center gap-2"><span class="w-4 h-4 rounded-full border-2 ' + (on ? 'border-blue-600 bg-blue-600 shadow-[inset_0_0_0_2px_white]' : 'border-slate-300') + '"></span>' + esc(L.label) + '</span><span class="tabular-nums ' + (L.kind === 'deduction' ? 'text-red-600' : '') + '">' + (L.kind === 'deduction' ? '− ' : '') + fmt$(L.amount) + '</span></button>';
  });
  b += '</div>';
  b += '<div class="text-[11px] text-slate-500 mb-4">Days, hours, absences, late or overtime wrong? <button class="text-blue-600 dark:text-blue-400 underline" onclick="closePortalModal(\'modalNewDispute\');tsPeriodId=nd.periodId;switchTab(\'timesheet\')">Fix it on your timesheet</button>. It is faster and updates your pay automatically once approved.</div>';

  var L = ndLine();
  if (L && L.kind !== 'total') {
    b += '<div class="grid grid-cols-2 gap-3 mb-1"><div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[11px] text-slate-500">On your payslip</div><div class="text-lg font-semibold">' + (L.kind === 'deduction' ? '− ' : '') + fmt$(L.amount) + '</div></div>';
    b += '<div><label class="block text-[11px] text-slate-500 mb-1">What it should be (' + cur$() + ') · optional</label><input id="ndExpected" type="number" step="0.01" min="0" value="' + esc(nd.expected) + '" oninput="nd.expected=this.value;ndUpdateClaim()" class="' + inp + '" placeholder="Leave blank if not sure"></div></div>';
    b += '<div id="ndClaim" class="mb-4"></div>';
  }

  b += '<label class="block text-[13px] font-medium mb-1.5">What happened? *</label><textarea id="ndDesc" rows="3" oninput="nd.description=this.value;ndValidate()" class="' + inp + '" placeholder="e.g. SSS deduction is higher than my bracket; my rate went up to ₱650 on Mar 1.">' + esc(nd.description) + '</textarea>';
  b += '<div class="flex justify-between text-[11px] text-slate-500 mt-1 mb-3"><label class="cursor-pointer hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-4 decoration-blue-300 dark:decoration-blue-700">Attach proof<input type="file" multiple accept="image/*,application/pdf" class="hidden" onchange="ndAddFiles(this.files);this.value=\'\'"></label><span id="ndCount"></span></div>';
  if (nd.files.length) b += '<div class="flex flex-wrap gap-1.5 mb-3">' + nd.files.map(function (x, i) { return '<span class="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">' + esc(x.name) + ' <button onclick="nd.files.splice(' + i + ',1);renderDisputeForm()" class="text-red-500">✕</button></span>'; }).join('') + '</div>';
  b += '<label class="flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" ' + (nd.urgent ? 'checked' : '') + ' onchange="nd.urgent=this.checked" class="rounded"><span><strong>Urgent</strong> <span class="text-slate-500">— the shortfall means I can\'t cover essentials before next payday</span></span></label>';

  document.getElementById('ndBody').innerHTML = b;
  document.getElementById('ndFooter').innerHTML =
    '<div class="text-[11px] text-slate-500 self-center">Reply expected within ' + (state.settings.disputeSlaDays || 5) + ' business days</div>' +
    '<div class="flex gap-2"><button onclick="closePortalModal(\'modalNewDispute\')" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">Cancel</button>' +
    '<button id="ndSubmit" onclick="submitDispute()" class="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-50">Submit</button></div>';
  ndUpdateClaim(); ndValidate();
}
function ndUpdateClaim() {
  var el = document.getElementById('ndClaim'); if (!el) return;
  var c = ndClaim();
  if (c === null) { el.innerHTML = ''; return; }
  el.innerHTML = c > 0 ? '<div class="text-xs mt-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">You may be owed <strong>' + fmt$(c) + '</strong>.</div>'
    : (c < 0 ? '<div class="text-xs mt-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">That would mean an overpayment of ' + fmt$(-c) + '. Reporting that is fine too.</div>'
    : '<div class="text-xs mt-2 text-slate-500">That matches your payslip.</div>');
}
function ndValidate() {
  var n = nd.description.trim().length;
  var cnt = document.getElementById('ndCount'); if (cnt) { cnt.textContent = n < 10 ? (10 - n) + ' more characters' : '✓'; cnt.className = n >= 10 ? 'text-emerald-600' : ''; }
  var btn = document.getElementById('ndSubmit'); if (btn) btn.disabled = n < 10 || !nd.lineKey;
}
async function ndAddFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []);
  for (var i = 0; i < files.length; i++) {
    if (nd.files.length >= DISPUTE_MAX_FILES) { toast('Up to ' + DISPUTE_MAX_FILES + ' files.', 'amber'); break; }
    try { nd.files.push(await readAttachment(files[i])); } catch (e) { toast(e.message, 'red'); }
  }
  renderDisputeForm();
}
function submitDispute() {
  if (!nd.lineKey) { toast('Pick the line that looks wrong.', 'amber'); return; }
  if (nd.description.trim().length < 10) { toast('Tell payroll what happened (10+ characters).', 'amber'); return; }
  var ps = ndPayslip(), L = ndLine();
  var dup = state.disputes.filter(function (x) { return x.empId === me.id && x.periodId === nd.periodId && x.lineKey === nd.lineKey && disputeIsOpen(x); })[0];
  if (dup) { closePortalModal('modalNewDispute'); toast('You already have an open request on this line — add details there.', 'amber'); openDisputeView(dup.id); return; }
  var expected = nd.expected === '' || isNaN(parseFloat(nd.expected)) ? null : Math.round(parseFloat(nd.expected) * 100) / 100;
  var d = newDisputeBase(ps, ndCategory());
  d.lineKey = nd.lineKey; d.lineLabel = L ? L.label : ''; d.lineKind = L ? L.kind : null;
  d.amountShown = L ? Math.round(L.amount * 100) / 100 : null; d.amountExpected = expected;
  d.claimAmount = expected === null ? null : disputeClaimAmount(L ? L.kind : 'earning', L ? L.amount : 0, expected);
  d.description = nd.description.trim(); d.attachments = nd.files.slice();
  d.priority = nd.urgent ? 'urgent' : 'normal';
  if (!saveNewDispute(d)) return;
  closePortalModal('modalNewDispute');
  toast('Submitted · ' + d.ticketNo);
  renderTab();
  setTimeout(function () { openDisputeView(d.id); }, 170);
}

/* =================================================================
   MY DISPUTES
   ================================================================= */
function disputeCard(d) {
  var c = getDisputeCategory(d.category), unread = disputeUnreadFor(d, 'employee');
  var h = '<button onclick="openDisputeView(\'' + d.id + '\')" class="w-full text-left bg-white dark:bg-slate-900 rounded-lg border ' + (d.status === 'needs_info' ? 'border-violet-400 dark:border-violet-700' : 'border-slate-200 dark:border-slate-800') + ' -md transition p-4">';
  h += '<div class="flex flex-wrap items-start justify-between gap-2"><div class="min-w-0"><div class="flex items-center gap-2"><span class="font-mono text-xs font-semibold text-slate-500">' + esc(d.ticketNo) + '</span>' + disputeStatusBadge(d.status) + (unread ? '<span class="text-[10px] font-bold text-blue-600">● ' + unread + ' new</span>' : '') + '</div>';
  h += '<div class="font-semibold mt-1">' + esc(c.label) + '</div><div class="text-xs text-slate-500">' + esc(d.periodLabel) + ' · ' + esc(d.lineLabel || '') + '</div></div>';
  h += '<div class="text-right">';
  if (d.status === 'resolved' && d.resolution) h += '<div class="text-[11px] text-slate-500">' + (d.resolution.amount > 0 ? 'Credited' : 'Result') + '</div><div class="text-lg font-bold text-emerald-600">' + (d.resolution.amount > 0 ? fmt$(d.resolution.amount) : (d.corrections ? 'Timesheet fixed' : 'Corrected')) + '</div>';
  else if (d.claimAmount != null && d.claimAmount !== 0) h += '<div class="text-[11px] text-slate-500">' + (d.corrections ? 'Pay impact' : 'Claimed') + '</div><div class="text-lg font-bold">' + (d.claimAmount > 0 ? '+' : '−') + fmt$(Math.abs(d.claimAmount)) + '</div>';
  h += '<div class="text-[11px] text-slate-400">Updated ' + relTime(d.updatedAt) + '</div></div></div>';
  h += '<div class="mt-3">' + disputeStepper(d) + '</div></button>';
  return h;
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
    b += '<div class="mb-5 rounded-lg p-4 border ' + (good ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30' : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30') + '">';
    b += '<div class="text-[11px] font-bold uppercase tracking-wider ' + (good ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300') + '">' + (r.outcome === 'approved' ? 'Approved' : r.outcome === 'partial' ? 'Partially approved' : 'Not approved') + '</div>';
    if (good) b += '<div class="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">' + (r.amount > 0 ? fmt$(r.amount) : (d.corrections ? 'Timesheet corrected' : 'Records corrected')) + '</div>' + (r.amount > 0 ? '<div class="text-xs text-emerald-800/80 dark:text-emerald-300/80">will be added to your ' + esc(periodLabelById(r.targetPeriodId)) + ' pay</div>' : '');
    b += '<div class="text-sm mt-2 whitespace-pre-wrap">' + esc(r.note) + '</div><div class="text-[11px] text-slate-500 mt-2">' + esc(r.by) + ' · ' + fmtDateTime(r.at) + '</div>';
    if (!d.rating) {
      b += '<div class="mt-3 pt-3 border-t border-black/5 dark:border-white/10 flex items-center gap-2 text-xs"><span class="text-slate-600 dark:text-slate-400">Was this handled fairly?</span><button onclick="rateDispute(\'up\')" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400">Yes</button><button onclick="rateDispute(\'down\')" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400">No</button></div>';
    } else b += '<div class="mt-3 text-xs text-slate-500">Thanks for your feedback.</div>';
    b += '</div>';
  }

  // Summary
  if (d.corrections && d.corrections.length) {
    b += '<div class="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden mb-5"><table class="w-full text-xs"><thead class="bg-slate-50 dark:bg-slate-800/60 text-[10px] uppercase tracking-wider text-slate-500"><tr><th class="px-3 py-2 text-left">Day</th><th class="px-3 py-2 text-left">Recorded</th><th class="px-3 py-2 text-left">You asked for</th></tr></thead><tbody>';
    d.corrections.forEach(function (c) {
      var applied = d.resolution && d.resolution.appliedDates && d.resolution.appliedDates.indexOf(c.date) >= 0;
      b += '<tr class="border-t border-slate-100 dark:border-slate-800"><td class="px-3 py-2 font-medium">' + weekdayOf(c.date) + ' ' + fmtDate(c.date).replace(/, \d{4}$/, '') + '</td><td class="px-3 py-2 font-mono text-slate-500 line-through decoration-slate-300">' + fmtPunches(c.before) + '</td><td class="px-3 py-2 font-mono font-semibold">' + fmtPunches(c.after) + (applied ? ' <span class="text-emerald-600 font-sans">✓ applied</span>' : '') + '</td></tr>';
    });
    b += '</tbody></table>';
    if (d.claimAmount) b += '<div class="px-3 py-2 text-xs border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">Estimated pay impact: <strong class="' + (d.claimAmount > 0 ? 'text-emerald-600' : 'text-amber-600') + '">' + (d.claimAmount > 0 ? '+' : '−') + fmt$(Math.abs(d.claimAmount)) + '</strong></div>';
    b += '</div>';
  } else {
    b += '<div class="grid grid-cols-3 gap-2 mb-5 text-center">';
    b += '<div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[10px] text-slate-500">On payslip</div><div class="text-sm font-semibold">' + (d.amountShown != null ? fmt$(d.amountShown) : '—') + '</div></div>';
    b += '<div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="text-[10px] text-slate-500">You expected</div><div class="text-sm font-semibold">' + (d.amountExpected != null ? fmt$(d.amountExpected) : 'Not sure') + '</div></div>';
    b += '<div class="p-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30"><div class="text-[10px] text-violet-700 dark:text-violet-300">Claimed</div><div class="text-sm font-bold text-violet-700 dark:text-violet-300">' + (d.claimAmount != null ? fmt$(d.claimAmount) : '—') + '</div></div>';
    b += '</div>';
    if (d.affectedDates && d.affectedDates.length) b += '<div class="text-xs mb-5"><span class="text-slate-500">Dates:</span> ' + d.affectedDates.map(fmtDate).join(', ') + '</div>';
  }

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
    f += '<div class="flex items-center justify-between mt-2"><div class="flex items-center gap-3"><label class="text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-4 decoration-blue-300 dark:decoration-blue-700">Attach file<input type="file" multiple accept="image/*,application/pdf" class="hidden" onchange="dvAddFiles(this)"></label><button onclick="withdrawDispute()" class="text-xs text-slate-500 hover:text-red-600">Withdraw dispute</button></div>';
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
    '<div class="rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap ' + (mine ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800') + '">' + esc(m.text || '') + '</div>' + attachmentChips(m.attachments) + '</div></div>';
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
function openLeaveSheet(date) {
  var f = document.getElementById('leaveForm'); f.reset();
  var t = date || today();
  document.getElementById('leaveStart').value = t;
  document.getElementById('leaveEnd').value = t;
  updateDaysPreview();
  openPortalModal('modalLeave');
}
function openCashSheet() {
  document.getElementById('cashForm').reset(); updateCashPreview(); renderCashOutstanding();
  openPortalModal('modalCash');
  setTimeout(function () { document.getElementById('cashAmount').focus(); }, 180);
}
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
  var now = new Date().toISOString();
  var l = { id: uid(), branchId: me.branchId, empId: me.id, leaveType: type, startDate: start, endDate: end, days: days, reason: reason + (notes ? ' — ' + notes : ''), status: 'pending', createdBy: me.id, approvedBy: null, createdAt: now, updatedAt: now };
  state.leaves.push(l);
  saveState();
  empLog('CREATE', 'Leave', l.id, me.name + ' requested ' + leaveTypeLabel(type).toLowerCase() + ' (' + days + ' day' + (days !== 1 ? 's' : '') + ')', { type: type, days: days });
  toast('Leave request sent to your manager.');
  document.getElementById('leaveForm').reset(); updateDaysPreview();
  closePortalModal('modalLeave');
  renderTab();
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
  var d = { id: uid(), branchId: me.branchId, empId: me.id, typeId: null, amount: Math.round(amt / term * 100) / 100, frequency: 'per_cutoff', balance: amt, originalAmount: amt, notes: purpose + (notes ? ' — ' + notes : ''), active: false, pending: true, status: 'pending', source: 'portal', createdAt: new Date().toISOString() };
  state.employeeDeductions.push(d);
  saveState();
  empLog('CREATE', 'CashAdvance', d.id, me.name + ' requested a cash advance of ' + fmt$(amt), { amount: amt, term: term });
  toast('Cash advance request sent.');
  document.getElementById('cashForm').reset(); updateCashPreview();
  closePortalModal('modalCash');
  renderTab();
}

/* =================================================================
   MY REQUESTS
   ================================================================= */
function renderRequests() {
  markSeen();
  var myLeaves = state.leaves.filter(function (l) { return l.empId === me.id; }).sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
  var myCash = state.employeeDeductions.filter(function (d) { return d.empId === me.id && (d.source === 'portal' || d.pending); }).sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
  var pill = function (s) { var c = { approved: 'emerald', pending: 'amber', rejected: 'red', cancelled: 'slate' }[s] || 'slate'; return '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-' + c + '-100 dark:bg-' + c + '-950/40 text-' + c + '-700 dark:text-' + c + '-300">' + esc(s) + '</span>'; };
  var ds = myDisputes();
  var h = '<div class="space-y-5">';
  // One place to start anything
  h += '<div class="grid grid-cols-2 sm:grid-cols-4 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 divide-x divide-y sm:divide-y-0 divide-slate-200 dark:divide-slate-800 overflow-hidden">';
  [['Fix my timesheet', 'Missed punch, wrong hours, OT', "tsFilter='issues';switchTab('timesheet')"],
   ['Request leave', 'Vacation, sick, emergency', 'openLeaveSheet()'],
   ['Cash advance', 'Repaid from payroll', 'openCashSheet()'],
   ['Pay problem', 'SSS, loans, rate, holiday pay', 'openNewDispute()']].forEach(function (a) {
    h += '<button onclick="' + a[2] + '" class="group text-left px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"><div class="font-medium flex items-center justify-between">' + a[0] + '<span class="text-slate-300 dark:text-slate-600 group-hover:text-slate-900 dark:group-hover:text-slate-100">→</span></div><div class="text-[12px] text-slate-500 mt-0.5">' + a[1] + '</div></button>';
  });
  h += '</div>';

  // Corrections & disputes
  var openDs = ds.filter(disputeIsOpen), closedDs = ds.filter(function (d) { return !disputeIsOpen(d); });
  h += '<div><div class="flex items-baseline justify-between mb-2"><div class="font-semibold text-sm">Timesheet corrections & pay disputes</div><div class="text-[11px] text-slate-500">Reply expected within ' + (state.settings.disputeSlaDays || 5) + ' business days</div></div>';
  if (!ds.length) h += '<div class="bg-white dark:bg-slate-900 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-5 py-8 text-center text-sm text-slate-500">Nothing filed. If a day on your timesheet is wrong, click <strong>Fix</strong> on it; it takes a few seconds.</div>';
  else {
    h += '<div class="space-y-3">' + openDs.map(disputeCard).join('') + '</div>';
    if (closedDs.length) h += '<details class="mt-3"' + (openDs.length ? '' : ' open') + '><summary class="text-xs text-slate-500 cursor-pointer select-none">Closed · ' + closedDs.length + '</summary><div class="space-y-3 mt-3">' + closedDs.map(disputeCard).join('') + '</div></details>';
  }
  h += '</div>';

  h += '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800  overflow-hidden"><div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">Leave requests</div>';
  if (!myLeaves.length) h += '<div class="px-5 py-8 text-center text-sm text-slate-500">No leave requests yet.</div>';
  else {
    h += '<div class="overflow-x-auto"><table class="w-full min-w-[640px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-left">Type</th><th class="px-4 py-2 text-left">Dates</th><th class="px-4 py-2 text-right">Days</th><th class="px-4 py-2 text-left">Reason</th><th class="px-4 py-2 text-left">Status</th><th class="px-4 py-2"></th></tr></thead><tbody>';
    myLeaves.forEach(function (l) {
      h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="px-4 py-2.5">' + leaveTypeBadge(l.leaveType) + '</td><td class="px-4 py-2.5 text-xs font-mono">' + fmtDate(l.startDate) + (l.endDate !== l.startDate ? ' → ' + fmtDate(l.endDate) : '') + '</td><td class="px-4 py-2.5 text-right">' + l.days + '</td><td class="px-4 py-2.5 text-xs text-slate-500 max-w-[220px] truncate">' + esc(l.reason || '—') + '</td><td class="px-4 py-2.5">' + pill(l.status) + '</td><td class="px-4 py-2.5 text-right">' + (l.status === 'pending' ? '<button onclick="cancelMyLeave(\'' + l.id + '\')" class="text-xs text-red-600 hover:underline">Cancel</button>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  h += '</div>';
  h += '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800  overflow-hidden"><div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">Cash advance requests</div>';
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

  document.getElementById('leaveStart').addEventListener('change', function () { var e = document.getElementById('leaveEnd'); if (!e.value || e.value < this.value) e.value = this.value; updateDaysPreview(); });
  document.getElementById('leaveEnd').addEventListener('change', updateDaysPreview);
  document.getElementById('leaveType').addEventListener('change', updateDaysPreview);
  document.getElementById('cashAmount').addEventListener('input', updateCashPreview);
  document.getElementById('cashTerm').addEventListener('change', updateCashPreview);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('modalDisputeView').classList.contains('hidden')) { closeDisputeView(); return; }
    var open = ['modalNewDispute', 'modalLeave', 'modalCash'].filter(function (id) { return !document.getElementById(id).classList.contains('hidden'); });
    if (open.length) { closePortalModal(open[0]); return; }
    if (currentTab === 'timesheet' && tsOpen) tsClose();
  });
  ['modalNewDispute', 'modalDisputeView', 'modalLeave', 'modalCash'].forEach(function (id) {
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
