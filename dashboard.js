/* =================================================================
   ADMIN DASHBOARD: overview chart, feature cards, progress cards
   and the team panel. Loaded after app.js.
   ================================================================= */
var dashMetric = 'net';     // overview chart: 'net' pay or 'hours'
var dashTeamTab = null;     // 'today' | 'all' (null = pick automatically)

var AVATAR_TONES = [
  'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
];
function avatarTone(seed) {
  var h = 0; seed = String(seed || '');
  for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
function avatarHtml(name, seed, size) {
  size = size || 'w-10 h-10 text-[12px]';
  return '<div class="' + size + ' rounded-full grid place-items-center font-semibold shrink-0 ' + avatarTone(seed || name) + '">' + esc(initials(name || '?')) + '</div>';
}

/* Periods ending with the given one, oldest first */
function periodsUpTo(periodId, n) {
  var ps = getPeriods(), idx = -1;
  for (var i = 0; i < ps.length; i++) if (ps[i].id === periodId) { idx = i; break; }
  if (idx < 0) return [];
  return ps.slice(idx, idx + n).reverse();
}
function periodTick(p) {
  var d = new Date(p.start + 'T00:00:00');
  return d.getDate() === 1 ? MONTHS[d.getMonth()] : '16';
}
function periodShort(p) {
  var d = new Date(p.start + 'T00:00:00');
  return MONTHS[d.getMonth()] + ' ' + d.getDate();
}

/* Smooth line through points (Catmull-Rom → cubic Bézier), clamped to the plot */
function smoothPath(pts, minY, maxY) {
  if (!pts.length) return '';
  var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
  for (var i = 0; i < pts.length - 1; i++) {
    var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = Math.min(maxY, Math.max(minY, p1[1] + (p2[1] - p0[1]) / 6));
    var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = Math.min(maxY, Math.max(minY, p2[1] - (p3[1] - p1[1]) / 6));
    d += ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + p2[0].toFixed(1) + ',' + p2[1].toFixed(1);
  }
  return d;
}

function fmtCompact$(v) {
  var sym = (state.settings && state.settings.currency) || '₱';
  if (Math.abs(v) >= 1e6) return sym + (v / 1e6).toFixed(2) + 'M';
  if (Math.abs(v) >= 1e4) return sym + (v / 1e3).toFixed(1) + 'k';
  return fmt$(v);
}

function dashSeries(emps, periods) {
  var byEmp = {};
  scopedAttendance().forEach(function (a) { (byEmp[a.empId] = byEmp[a.empId] || []).push(a); });
  return periods.map(function (per) {
    var net = 0, gross = 0, ded = 0, mins = 0;
    emps.forEach(function (e) {
      var entries = (byEmp[e.id] || []).filter(function (a) { return a.date >= per.start && a.date <= per.end; });
      var p = computePay(e, per, entries);
      net += p.netPay; gross += p.gross; ded += p.totalDed;
      entries.forEach(function (a) { if (a.dayStatus === 'present') mins += workedMins(a); });
    });
    return { period: per, net: net, gross: gross, ded: ded, hours: Math.round(mins / 60) };
  });
}

function overviewCard(period, emps) {
  var periods = periodsUpTo(period.id, 10);
  var series = dashSeries(emps, periods);
  var cur = series[series.length - 1] || { net: 0, gross: 0, ded: 0, hours: 0 };
  var key = dashMetric === 'hours' ? 'hours' : 'net';
  var W = 640, H = 170, padX = 26, top = 30, bottom = 18;
  var max = 0, min = 0; series.forEach(function (s) { max = Math.max(max, s[key]); min = Math.min(min, s[key]); });
  if (max === min) max = min + 1;
  var pts = series.map(function (s, i) {
    var x = series.length > 1 ? padX + i * (W - padX * 2) / (series.length - 1) : W / 2;
    var y = top + (1 - (s[key] - min) / (max - min)) * (H - top - bottom);
    return [x, y];
  });
  var line = smoothPath(pts, top - 6, H - bottom + 6);
  var area = line ? line + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + H + ' L' + pts[0][0].toFixed(1) + ',' + H + ' Z' : '';
  var last = pts[pts.length - 1] || [W / 2, H / 2];

  var h = '<div class="card-violet rounded-3xl p-6 pb-0 shadow-lg relative overflow-hidden min-w-0">';
  h += '<div class="flex items-center justify-between gap-3"><div class="text-[16px] font-semibold">Overview</div>';
  h += '<div class="glass rounded-full p-1 flex text-[12px]">';
  [['net', 'Net pay'], ['hours', 'Hours']].forEach(function (m) {
    h += '<button onclick="dashMetric=\'' + m[0] + '\';renderDashboard()" class="px-3 py-1 rounded-full ' + (dashMetric === m[0] || (m[0] === 'net' && dashMetric !== 'hours') ? 'bg-white text-violet-700 font-medium' : 'text-white/80 hover:text-white') + '">' + m[1] + '</button>';
  });
  h += '</div></div>';

  // Chart
  h += '<div class="relative mt-2 -mx-2">';
  h += '<svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full h-auto block" aria-label="' + (key === 'net' ? 'Net pay' : 'Hours') + ' over the last ' + series.length + ' pay periods">';
  h += '<defs><linearGradient id="ovFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>';
  h += '<filter id="ovGlow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
  h += '<rect x="' + (last[0] - 20).toFixed(1) + '" y="4" width="40" height="' + (H - 4) + '" rx="16" fill="#fff" fill-opacity=".13"/>';
  if (area) h += '<path d="' + area + '" fill="url(#ovFill)"/>';
  if (line) h += '<path d="' + line + '" fill="none" stroke="#ffb3cd" stroke-width="3" stroke-linecap="round" filter="url(#ovGlow)"/>';
  h += '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="8" fill="#f07ea4" stroke="#fff" stroke-width="3"/>';
  h += '</svg>';
  var tipX = last[0] / W * 100, tipTop = Math.max(18, last[1] / H * 100);
  h += '<div class="absolute -translate-y-1/2 px-3 py-1.5 rounded-xl bg-[#3b2f8f]/85 backdrop-blur text-[12px] leading-tight whitespace-nowrap shadow-lg" style="right:calc(' + (100 - tipX) + '% + 18px);top:' + tipTop + '%"><div class="font-semibold">' + (key === 'net' ? fmtCompact$(cur.net) : cur.hours + ' h') + '</div><div class="text-white/70">' + (key === 'net' ? 'Net pay' : 'Hours') + '</div></div>';
  h += '</div>';

  // Period ticks
  h += '<div class="relative h-7 -mx-2 mt-1 text-[11px] text-white/60">';
  series.forEach(function (s, i) {
    var left = pts[i][0] / W * 100, sel = i === series.length - 1;
    h += '<span class="absolute -translate-x-1/2 whitespace-nowrap ' + (sel ? 'px-2.5 py-0.5 -mt-0.5 rounded-full bg-white text-violet-700 font-semibold' : '') + '" style="left:' + left + '%">' + (sel ? periodShort(s.period) : periodTick(s.period)) + '</span>';
  });
  h += '</div>';

  // Totals
  h += '<div class="grid grid-cols-3 items-end mt-3 -mx-6 text-center">';
  h += '<div class="py-5"><div class="text-[11px] text-white/70">Gross pay</div><div class="text-[15px] sm:text-[20px] font-semibold leading-tight mt-1">' + fmtCompact$(cur.gross) + '</div><div class="text-[11px] text-white/60">' + esc(periodShort(period)) + '</div></div>';
  h += '<div class="glass rounded-t-3xl py-6"><div class="text-[11px] text-white/75">Net payroll</div><div class="text-[19px] sm:text-[26px] font-semibold leading-tight mt-1">' + fmtCompact$(cur.net) + '</div><div class="text-[11px] text-white/60">' + emps.length + ' employee' + (emps.length !== 1 ? 's' : '') + '</div></div>';
  h += '<div class="py-5"><div class="text-[11px] text-white/70">Deductions</div><div class="text-[15px] sm:text-[20px] font-semibold leading-tight mt-1">' + fmtCompact$(cur.ded) + '</div><div class="text-[11px] text-white/60">' + (cur.gross ? Math.round(cur.ded / cur.gross * 100) : 0) + '% of gross</div></div>';
  h += '</div></div>';
  return { html: h, current: cur };
}

function approvalsCard() {
  var ds = scopedDisputes();
  var corr = ds.filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info' && d.corrections; }).length;
  var disp = ds.filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info' && !d.corrections; }).length;
  var leave = pendingLeaveRequests().length, cash = pendingCashAdvanceRequests().length;
  var total = corr + disp + leave + cash;
  var go = corr ? "goto('attendance')" : leave ? "leaveStatusFilter='pending';goto('leaves')" : cash ? "payrollTab='assignments';goto('payroll')" : "disputeFilter.status='open';goto('disputes')";
  var parts = [];
  if (corr) parts.push(corr + ' timesheet');
  if (leave) parts.push(leave + ' leave');
  if (cash) parts.push(cash + ' cash');
  if (disp) parts.push(disp + ' pay');
  return '<button onclick="' + go + '" class="card-violet-soft rounded-3xl p-5 shadow-lg flex items-center gap-4 text-left w-full hover:brightness-105 transition">' +
    '<span class="glass w-14 h-14 rounded-2xl grid place-items-center shrink-0">' + icon('check', 'w-6 h-6') + '</span>' +
    '<span class="min-w-0"><span class="block text-[16px] font-semibold leading-tight">' + (total ? total + ' to approve' : 'All caught up') + '</span>' +
    '<span class="block text-[12px] text-white/75 truncate mt-0.5">' + (total ? parts.join(' · ') : 'No requests waiting') + '</span></span></button>';
}

function hoursCard(period, emps, totalHours) {
  // Daily hours across the period for the sparkline
  var days = periodDates(period), ids = {};
  emps.forEach(function (e) { ids[e.id] = 1; });
  var perDay = days.map(function (ds) {
    var m = 0;
    scopedAttendance().forEach(function (a) { if (a.date === ds && ids[a.empId] && a.dayStatus === 'present') m += workedMins(a); });
    return m / 60;
  });
  var W = 240, H = 70, max = Math.max.apply(null, perDay.concat([1]));
  var pts = perDay.map(function (v, i) { return [i * W / Math.max(1, perDay.length - 1), 12 + (1 - v / max) * (H - 18)]; });
  var line = smoothPath(pts, 6, H);
  var area = line + ' L' + W + ',' + H + ' L0,' + H + ' Z';
  var month = new Date(period.start + 'T00:00:00').toLocaleDateString('en-PH', { month: 'long' });
  return '<div class="card-pink rounded-3xl p-5 shadow-lg relative overflow-hidden flex flex-col min-h-[200px]">' +
    '<div class="flex items-center gap-3"><span class="glass w-12 h-12 rounded-2xl grid place-items-center">' + icon('clock', 'w-6 h-6') + '</span><span class="text-[15px] font-semibold">Hours worked</span></div>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="absolute left-0 right-0 bottom-0 w-full h-[42%] pointer-events-none"><path d="' + area + '" fill="#fff" fill-opacity=".12"/><path d="' + line + '" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/></svg>' +
    '<div class="relative z-10 mt-auto pt-6"><div class="text-[11px] text-white/80">Total time</div><div class="text-[30px] font-semibold leading-none mt-1">' + totalHours + ' hr</div><div class="text-[12px] text-white/80 mt-1">' + esc(month) + '</div></div>' +
    '<button onclick="goto(\'attendance\')" class="absolute right-5 bottom-5 w-9 h-9 rounded-full border-2 border-white/80 grid place-items-center hover:bg-white/15" aria-label="Open timesheets">' + icon('arrow', 'w-4 h-4') + '</button>' +
  '</div>';
}

function progressCard(o) {
  var pct = Math.max(0, Math.min(100, Math.round(o.pct)));
  return '<div class="relative bg-white dark:bg-slate-900 rounded-3xl shadow-md px-5 pt-11 pb-5 mt-8">' +
    '<div class="icon-tile w-14 h-14 absolute -top-7 left-1/2 -translate-x-1/2">' + icon(o.icon) + '</div>' +
    (o.action ? '<button onclick="' + o.action + '" class="absolute top-3 right-3 w-8 h-8 grid place-items-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Open">' + icon('dots', 'w-4 h-4') + '</button>' : '') +
    '<div class="text-center"><div class="font-semibold text-[15px]">' + esc(o.title) + '</div><div class="text-[12px] text-slate-400 mt-0.5">' + esc(o.sub) + '</div></div>' +
    '<div class="flex justify-between text-[12px] mt-5"><span class="font-medium">Progress</span><span class="font-medium">' + pct + '%</span></div>' +
    '<div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden"><div class="h-full rounded-full ' + (o.bar || 'bg-emerald-500') + '" style="width:' + pct + '%"></div></div>' +
    '<div class="flex justify-between items-center gap-2 mt-4 text-[12px] text-slate-400"><span class="whitespace-nowrap truncate">' + esc(o.foot) + '</span><span class="whitespace-nowrap shrink-0 px-3 py-1 rounded-full ' + (o.pillTone || 'bg-pink-50 text-pink-500 dark:bg-pink-950/60 dark:text-pink-300') + ' font-medium">' + esc(o.pill) + '</span></div>' +
  '</div>';
}

function daysLeftIn(period) {
  var t = today();
  if (t > period.end) return 0;
  var from = t < period.start ? period.start : t;
  return Math.round((new Date(period.end + 'T00:00:00') - new Date(from + 'T00:00:00')) / 864e5) + 1;
}

function dashProgressCards(period, emps) {
  var t = today(), until = t < period.end ? t : period.end;
  // Attendance: present person-days vs scheduled person-days so far
  var scheduled = 0, present = 0, ids = {};
  emps.forEach(function (e) {
    ids[e.id] = 1;
    periodDates(period).forEach(function (ds) { if (ds <= until && !isRestDay(e, ds)) scheduled++; });
  });
  scopedAttendance().forEach(function (a) { if (ids[a.empId] && a.date >= period.start && a.date <= until && a.dayStatus === 'present') present++; });
  var left = daysLeftIn(period);

  // Payroll: branches finalized
  var ctx = getBranchContext();
  var branches = state.branches.filter(function (b) { return b.status !== 'archived' && (ctx === 'all' || b.id === ctx); });
  var fin = branches.filter(function (b) { return isPeriodFinalized(b.id, period.id); }).length;

  // Requests in this period: done vs all
  var reqAll = 0, reqDone = 0;
  scopedDisputes().forEach(function (d) { if (d.periodId === period.id) { reqAll++; if (!disputeIsOpen(d)) reqDone++; } });
  scopedLeaves().forEach(function (l) { if (l.startDate <= period.end && l.endDate >= period.start && l.createdBy && l.status !== 'cancelled') { reqAll++; if (l.status !== 'pending') reqDone++; } });
  var reqOpen = reqAll - reqDone;

  var h = '<div class="grid grid-cols-1 md:grid-cols-3 gap-x-6">';
  h += progressCard({ icon: 'people', title: 'Attendance', sub: 'Present days so far', pct: scheduled ? present / scheduled * 100 : 0,
    foot: present + ' / ' + scheduled + ' days', pill: left ? left + ' day' + (left > 1 ? 's' : '') + ' left' : 'Period closed', action: "goto('attendance')" });
  h += progressCard({ icon: 'cash', title: 'Payroll', sub: 'Branches finalized', pct: branches.length ? fin / branches.length * 100 : 0,
    foot: fin + ' / ' + branches.length + ' branch' + (branches.length !== 1 ? 'es' : ''), pill: fin === branches.length && branches.length ? 'Done' : 'Due ' + periodShort({ start: period.end }),
    pillTone: fin === branches.length && branches.length ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300' : null, bar: 'bg-violet-500', action: "goto('payroll')" });
  h += progressCard({ icon: 'chat', title: 'Requests', sub: 'Corrections, leave & disputes', pct: reqAll ? reqDone / reqAll * 100 : 100,
    foot: reqAll ? reqDone + ' / ' + reqAll + ' handled' : 'None filed', pill: reqOpen ? reqOpen + ' open' : 'All clear',
    pillTone: reqOpen ? null : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300', bar: reqOpen ? 'bg-pink-500' : 'bg-emerald-500', action: "disputeFilter.status='open';goto('disputes')" });
  return h + '</div>';
}

function teamPanel(emps) {
  var t = today(), todayRec = {};
  scopedAttendance().forEach(function (a) { if (a.date === t) todayRec[a.empId] = a; });
  var inToday = emps.filter(function (e) { return todayRec[e.id] && todayRec[e.id].dayStatus === 'present'; });
  var tab = dashTeamTab || (inToday.length ? 'today' : 'all');
  var list = tab === 'today' ? inToday : emps;

  var h = '<div class="bg-white dark:bg-slate-900 rounded-3xl shadow-md p-5">';
  h += '<div class="flex items-center justify-between"><div class="flex items-center gap-2 font-semibold">' + icon('people', 'text-violet-500') + 'Team</div><button onclick="goto(\'employees\')" class="text-[12px] text-violet-600 dark:text-violet-300 font-medium">View all</button></div>';
  h += '<div class="mt-4 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 grid grid-cols-2 text-[12px] font-medium">';
  [['today', 'In today' + (inToday.length ? ' · ' + inToday.length : '')], ['all', 'Everyone']].forEach(function (x) {
    h += '<button onclick="dashTeamTab=\'' + x[0] + '\';renderDashboard()" class="py-2 rounded-xl ' + (tab === x[0] ? 'bg-blue-600 text-white shadow-md' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200') + '">' + x[1] + '</button>';
  });
  h += '</div><div class="mt-3 divide-y divide-slate-100 dark:divide-slate-800">';
  if (!list.length) h += '<div class="py-8 text-center text-[13px] text-slate-400">No one has clocked in yet today.</div>';
  list.slice(0, 7).forEach(function (e) {
    var r = todayRec[e.id], sub;
    if (r && r.dayStatus === 'present') sub = 'In ' + (r.timeIn || '—') + (r.late ? ' · ' + r.late + 'm late' : '');
    else if (r && r.dayStatus === 'absent') sub = 'Absent today';
    else if (r && r.dayStatus === 'leave') sub = 'On leave';
    else if (isRestDay(e, t)) sub = 'Rest day';
    else sub = e.position || 'Not in yet';
    h += '<div class="flex items-center gap-3 py-3">' + avatarHtml(e.name, e.id) +
      '<div class="flex-1 min-w-0"><div class="text-[13px] font-medium truncate">' + esc(e.name) + '</div><div class="text-[11px] text-slate-400 truncate">' + esc(sub) + '</div></div>' +
      '<button onclick="goto(\'employeeProfile\',\'' + e.id + '\')" class="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 grid place-items-center text-slate-400 hover:text-violet-600 hover:border-violet-300" aria-label="Open ' + esc(e.name) + '">' + icon('arrow', 'w-4 h-4') + '</button></div>';
  });
  h += '</div></div>';
  return h;
}

function periodPanel(period) {
  var total = periodDates(period).length, left = daysLeftIn(period), done = total - left;
  var pct = total ? done / total : 0, R = 34, C = 2 * Math.PI * R;
  var h = '<div class="bg-white dark:bg-slate-900 rounded-3xl shadow-md p-5">';
  h += '<div class="flex items-center gap-2 font-semibold">' + icon('calendar', 'text-violet-500') + 'Pay period</div>';
  h += '<div class="flex items-center gap-4 mt-4">';
  h += '<svg viewBox="0 0 84 84" class="w-[84px] h-[84px] -rotate-90 shrink-0"><circle cx="42" cy="42" r="' + R + '" fill="none" stroke="currentColor" class="text-slate-100 dark:text-slate-800" stroke-width="9"/>' +
       '<circle cx="42" cy="42" r="' + R + '" fill="none" stroke="#e9618d" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (C * pct).toFixed(1) + ' ' + C.toFixed(1) + '"/></svg>';
  h += '<div class="min-w-0"><div class="text-[13px] text-slate-400">' + esc(period.label) + '</div><div class="text-[20px] font-semibold leading-tight">' + (left ? 'Day ' + done + ' of ' + total : 'Closed') + '</div><div class="text-[12px] text-slate-400">' + (left ? left + ' day' + (left > 1 ? 's' : '') + ' to pay day' : 'Ready to finalize') + '</div></div></div>';
  h += '<button onclick="goto(\'payroll\')" class="mt-4 w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-medium shadow-md">Open payroll</button>';
  return h + '</div>';
}

/* Top of the dashboard: chart + feature cards + progress cards, team panel on the right */
function dashboardTop(period, emps) {
  var ov = overviewCard(period, emps);
  var h = '<div class="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_300px] gap-6 mb-6">';
  h += '<div class="min-w-0">';
  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_270px] gap-6">' + ov.html;
  h += '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-6 content-start">' + approvalsCard() + hoursCard(period, emps, ov.current.hours) + '</div></div>';
  h += dashProgressCards(period, emps);
  h += '</div>';
  h += '<div class="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-1 gap-6 content-start">' + teamPanel(emps) + periodPanel(period) + '</div>';
  h += '</div>';
  return h;
}
