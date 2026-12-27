/* =================================================================
   ADMIN DASHBOARD
   Function first: the numbers for the selected period, a queue of
   everything waiting on a decision (approve in place), a checklist
   for closing the pay period, then trends, today and the table.
   Flat: hairline cards, inline line icons, no gradients or shadows.
   Also holds small shared helpers used by the employee portal.
   Loaded before app.js.
   ================================================================= */
var dashMetric = 'net';   // trend chart: 'net' pay or 'hours'

/* ---------- Shared helpers (admin + portal) ---------- */
var UI = {
  card: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg',
  head: 'card-head flex items-center justify-between gap-3 px-4 h-12 border-b border-slate-200 dark:border-slate-800 rounded-t-lg',
  title: 'text-[13.5px] font-semibold',
  btn: 'ui-btn inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12.5px] font-medium whitespace-nowrap',
  primary: 'bg-blue-600 hover:bg-blue-700 text-white',
  ghost: 'border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200',
  link: 'text-[12.5px] font-medium text-blue-600 dark:text-blue-400 hover:underline underline-offset-4'
};

function periodsUpTo(periodId, n) {
  var ps = getPeriods(), idx = -1;
  for (var i = 0; i < ps.length; i++) if (ps[i].id === periodId) { idx = i; break; }
  if (idx < 0) return [];
  return ps.slice(idx, idx + n).reverse();
}
function periodShort(p) {
  var d = new Date(p.start + 'T00:00:00');
  return MONTHS[d.getMonth()] + ' ' + d.getDate();
}
function periodTick(p) {
  var d = new Date(p.start + 'T00:00:00');
  return d.getDate() === 1 ? MONTHS[d.getMonth()] + ' 1' : '16';
}
function fmtCompact$(v) {
  var sym = (state.settings && state.settings.currency) || '₱';
  if (Math.abs(v) >= 1e6) return sym + (v / 1e6).toFixed(2) + 'M';
  if (Math.abs(v) >= 1e4) return sym + (v / 1e3).toFixed(1) + 'k';
  return fmt$(v);
}
function daysLeftIn(period) {
  var t = today();
  if (t > period.end) return 0;
  var from = t < period.start ? period.start : t;
  return Math.round((new Date(period.end + 'T00:00:00') - new Date(from + 'T00:00:00')) / 864e5) + 1;
}
/* Change vs the previous value, as a small coloured line */
function deltaHtml(cur, prev, label, goodWhenUp) {
  if (!prev) return '<div class="text-[12px] text-slate-400 mt-1">' + esc(label || '') + '</div>';
  var pct = (cur - prev) / Math.abs(prev) * 100;
  if (Math.abs(pct) < 0.05) return '<div class="text-[12px] text-slate-400 mt-1">No change ' + esc(label || '') + '</div>';
  var up = pct > 0, good = goodWhenUp === null ? null : (up === !!goodWhenUp);
  var tone = good === null ? 'text-slate-500' : good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
  return '<div class="text-[12px] mt-1"><span class="' + tone + ' font-medium">' + (up ? '↑ ' : '↓ ') + Math.abs(pct).toFixed(1) + '%</span> <span class="text-slate-400">' + esc(label || '') + '</span></div>';
}
/* Flat bar chart from plain divs. items: [{label, value, display, current}] */
function barChart(items, height) {
  height = height || 140;
  var max = 0; items.forEach(function (it) { max = Math.max(max, it.value); });
  if (!max) max = 1;
  var h = '<div class="flex items-end gap-1.5 sm:gap-2" style="height:' + height + 'px" role="img" aria-label="' + esc(items.map(function (it) { return it.label + ' ' + it.display; }).join(', ')) + '">';
  items.forEach(function (it) {
    var pct = Math.max(2, Math.round(Math.max(0, it.value) / max * 100));
    h += '<div class="group flex-1 h-full flex flex-col justify-end items-center min-w-0" title="' + esc(it.label + ': ' + it.display) + '">' +
      '<div class="text-[11px] mb-1 tabular-nums whitespace-nowrap ' + (it.current ? 'text-slate-900 dark:text-slate-100 font-medium' : 'text-slate-400 opacity-0 group-hover:opacity-100') + '">' + esc(it.display) + '</div>' +
      '<div class="w-full max-w-[38px] rounded-[3px] ' + (it.current ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700 group-hover:bg-slate-300 dark:group-hover:bg-slate-600') + '" style="height:' + pct + '%"></div></div>';
  });
  h += '</div><div class="flex gap-1.5 sm:gap-2 mt-2">';
  items.forEach(function (it) {
    h += '<div class="flex-1 text-center text-[11px] truncate ' + (it.current ? 'text-slate-900 dark:text-slate-100 font-medium' : 'text-slate-400') + '">' + esc(it.label) + '</div>';
  });
  return h + '</div>';
}
function segmented(options, value, onclickFor) {
  var h = '<div class="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px]">';
  options.forEach(function (o) {
    var on = o[0] === value;
    h += '<button onclick="' + onclickFor(o[0]) + '" class="px-2.5 h-6 rounded-[5px] ' + (on ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium border border-slate-200 dark:border-slate-700' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200') + '">' + o[1] + '</button>';
  });
  return h + '</div>';
}
function personInitials(name) {
  return '<div class="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 grid place-items-center text-[10.5px] font-semibold shrink-0">' + esc(initials(name || '?')) + '</div>';
}

/* ---------- Data ---------- */
function dashSeries(emps, periods, maxDays) {
  var byEmp = {};
  scopedAttendance().forEach(function (a) { (byEmp[a.empId] = byEmp[a.empId] || []).push(a); });
  return periods.map(function (per) {
    var net = 0, gross = 0, ded = 0, mins = 0;
    emps.forEach(function (e) {
      var last = per.end;
      if (maxDays) { var c = new Date(per.start + 'T00:00:00'); c.setDate(c.getDate() + maxDays - 1); last = isoDate(c) < per.end ? isoDate(c) : per.end; }
      var entries = (byEmp[e.id] || []).filter(function (a) { return a.date >= per.start && a.date <= last; });
      var p = computePay(e, per, entries);
      net += p.netPay; gross += p.gross; ded += p.totalDed;
      entries.forEach(function (a) { if (a.dayStatus === 'present') mins += workedMins(a); });
    });
    return { period: per, net: net, gross: gross, ded: ded, hours: Math.round(mins / 60) };
  });
}
function categoryLabelOf(id) {
  for (var i = 0; i < DISPUTE_CATEGORIES.length; i++) if (DISPUTE_CATEGORIES[i].id === id) return DISPUTE_CATEGORIES[i].label;
  return 'Pay question';
}

/* Everything waiting on a decision, oldest first */
function actionQueue() {
  var q = [];
  scopedDisputes().forEach(function (d) {
    if (!disputeIsOpen(d) || d.status === 'needs_info') return;
    var e = getEmployee(d.empId) || { name: '?' };
    if (d.corrections) {
      var days = d.corrections.map(function (c) { return fmtDate(c.date).replace(/, \d{4}$/, ''); });
      q.push({ empId: d.empId, at: d.createdAt, icon: 'clock', who: e.name, what: 'Timesheet correction · ' + days.slice(0, 3).join(', ') + (days.length > 3 ? ' +' + (days.length - 3) : ''),
        actions: [['Review', "openDisputeDetail('" + d.id + "')", 'ghost'], ['Approve', "dashDo(dspApproveTimesheet,'" + d.id + "')", 'primary']] });
    } else {
      var late = disputeIsOverdue(d);
      q.push({ empId: d.empId, at: d.createdAt, icon: 'chat', who: e.name, what: d.ticketNo + ' · ' + categoryLabelOf(d.category), flag: late ? 'Past target' : '',
        actions: [['Open', "openDisputeDetail('" + d.id + "')", 'primary']] });
    }
  });
  pendingLeaveRequests().forEach(function (l) {
    var e = getEmployee(l.empId) || { name: '?' };
    q.push({ empId: l.empId, at: l.createdAt || l.startDate, icon: 'calendar', who: e.name,
      what: leaveTypeLabel(l.leaveType) + ' · ' + fmtDate(l.startDate).replace(/, \d{4}$/, '') + (l.endDate !== l.startDate ? '–' + fmtDate(l.endDate).replace(/, \d{4}$/, '') : '') + ' · ' + l.days + ' day' + (l.days !== 1 ? 's' : ''),
      actions: [['Decline', "dashDo(rejectLeave,'" + l.id + "')", 'ghost'], ['Approve', "dashDo(approveLeave,'" + l.id + "')", 'primary']] });
  });
  pendingCashAdvanceRequests().forEach(function (d) {
    var e = getEmployee(d.empId) || { name: '?' };
    q.push({ empId: d.empId, at: d.createdAt, icon: 'cash', who: e.name, what: 'Cash advance · ' + fmt$(d.balance) + ' at ' + fmt$(d.amount) + ' per cutoff',
      actions: [['Decline', "dashDo(rejectCashAdvance,'" + d.id + "')", 'ghost'], ['Approve', "dashDo(approveCashAdvance,'" + d.id + "')", 'primary']] });
  });
  q.sort(function (a, b) { return String(a.at || '').localeCompare(String(b.at || '')); });
  q.forEach(function (it) {
    if (!isOwnRecord(it.empId)) return;
    it.who += ' (you)'; it.flag = 'Another approver decides'; it.actions = [];
  });
  return q;
}
/* Run an approve/decline action, then stay on the dashboard */
async function dashDo(fn, id) {
  await fn(id);
  refreshNavBadges();
  if (currentPage !== 'dashboard') goto('dashboard'); else renderDashboard();
}

/* ---------- Sections ---------- */
function dashMetrics(series, period, emps) {
  var cur = series[series.length - 1] || { net: 0, gross: 0, ded: 0, hours: 0 };
  var prev = series[series.length - 2];
  var vs = prev ? 'vs ' + periodShort(prev.period) : '';
  // Mid-period: compare with the same number of days into the previous period
  var left = daysLeftIn(period), total = periodDates(period).length;
  if (prev && left && today() >= period.start) {
    var elapsed = total - left;
    if (elapsed > 0) {
      prev = dashSeries(emps, [prev.period], elapsed)[0];
      var cut = new Date(prev.period.start + 'T00:00:00'); cut.setDate(cut.getDate() + elapsed - 1);
      vs = 'vs ' + periodShort(prev.period) + '–' + cut.getDate();
    } else prev = null;
  }
  var t = today(), present = 0, scheduledToday = 0, ids = {};
  emps.forEach(function (e) { ids[e.id] = 1; if (!isRestDay(e, t)) scheduledToday++; });
  scopedAttendance().forEach(function (a) { if (a.date === t && ids[a.empId] && a.dayStatus === 'present') present++; });

  var cell = function (label, value, sub, hero) {
    return '<div class="min-w-0' + (hero ? ' metric-hero' : '') + '"><div class="text-[12px] text-slate-500">' + label + '</div><div class="text-[18px] xl:text-[22px] font-semibold tracking-tight leading-tight mt-1 whitespace-nowrap">' + value + '</div>' + sub + '</div>';
  };
  var h = '<div class="' + UI.card + ' metric-strip mb-4" style="--cols:5">';
  h += cell('Net payroll', fmt$(cur.net), deltaHtml(cur.net, prev && prev.net, vs, null), true);
  h += cell('Gross pay', fmt$(cur.gross), deltaHtml(cur.gross, prev && prev.gross, vs, null));
  h += cell('Deductions', fmt$(cur.ded), '<div class="text-[12px] text-slate-400 mt-1">' + (cur.gross ? (cur.ded / cur.gross * 100).toFixed(1) : '0') + '% of gross</div>');
  h += cell('Hours worked', cur.hours.toLocaleString() + ' h', deltaHtml(cur.hours, prev && prev.hours, vs, true));
  h += cell('In today', present + ' <span class="text-[14px] font-normal text-slate-400">/ ' + scheduledToday + '</span>',
    '<div class="text-[12px] text-slate-400 mt-1">' + (scheduledToday ? Math.round(present / scheduledToday * 100) + '% of scheduled' : 'No one scheduled') + '</div>');
  return h + '</div>';
}

function dashQueue() {
  var q = actionQueue();
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><div class="flex items-center gap-2"><span class="' + UI.title + '">Needs action</span>' +
    (q.length ? '<span class="nav-count urgent !ml-0">' + q.length + '</span>' : '') + '</div>' +
    '<span class="text-[12px] text-slate-400 hidden sm:inline">Oldest first</span></div>';
  if (!q.length) {
    h += '<div class="px-4 py-10 text-center"><div class="inline-flex items-center gap-2 text-[13.5px] text-slate-600 dark:text-slate-300">' + icon('check', 'text-emerald-600') + 'Nothing waiting on you.</div>' +
      '<div class="text-[12.5px] text-slate-400 mt-1">Corrections, leave, cash advances and pay questions from employees show up here.</div></div>';
    return h + '</div>';
  }
  h += '<div class="divide-y divide-slate-100 dark:divide-slate-800">';
  q.slice(0, 7).forEach(function (it) {
    h += '<div class="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-4 py-2.5">' +
      '<span class="text-slate-400">' + icon(it.icon) + '</span>' +
      '<div class="flex-1 min-w-0"><div class="text-[13.5px] font-medium truncate">' + esc(it.who) +
        (it.flag ? ' <span class="ml-1 text-[11px] font-medium text-red-600 dark:text-red-400">' + esc(it.flag) + '</span>' : '') + '</div>' +
      '<div class="text-[12.5px] text-slate-500 truncate">' + esc(it.what) + (it.at ? ' · ' + esc(relTime(it.at)) : '') + '</div></div>' +
      '<div class="flex gap-1.5 shrink-0 ml-7 sm:ml-0">' + it.actions.map(function (a) {
        return '<button onclick="' + a[1] + '" class="' + UI.btn + ' ' + UI[a[2]] + '">' + a[0] + '</button>';
      }).join('') + '</div></div>';
  });
  h += '</div>';
  if (q.length > 7) h += '<div class="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 text-[12.5px] text-slate-500">' + (q.length - 7) + ' more in Timesheets, Leaves, Payroll and Pay disputes.</div>';
  return h + '</div>';
}

function dashChecklist(period, emps) {
  var total = periodDates(period).length, left = daysLeftIn(period), done = total - left;
  var ctx = getBranchContext();
  var branches = state.branches.filter(function (b) { return b.status !== 'archived' && (ctx === 'all' || b.id === ctx); });
  var fin = branches.filter(function (b) { return isPeriodFinalized(b.id, period.id); }).length;

  var imports = scopedImportBatches().filter(function (b) { return (b.importedAt || '').slice(0, 10) >= period.start; });
  var ids = {}; emps.forEach(function (e) { ids[e.id] = 1; });
  var gaps = scopedAttendance().filter(function (a) { return ids[a.empId] && a.date >= period.start && a.date <= period.end && a.date < today() && a.dayStatus === 'present' && (!a.timeIn || !a.timeOut); }).length;
  var corrections = scopedDisputes().filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info' && d.corrections; }).length;
  var reqs = pendingLeaveRequests().length + pendingCashAdvanceRequests().length + scopedDisputes().filter(function (d) { return disputeIsOpen(d) && !d.corrections && d.periodId === period.id; }).length;

  var steps = [
    { ok: imports.length > 0, title: 'Attendance imported', sub: imports.length ? 'Last ' + relTime(imports[0].importedAt) : 'No import this period', go: "goto('import')", cta: 'Import' },
    { ok: !gaps && !corrections, title: 'Timesheets checked', sub: (gaps || corrections) ? [gaps ? gaps + ' missing punch' + (gaps > 1 ? 'es' : '') : '', corrections ? corrections + ' correction' + (corrections > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') : 'No gaps', go: "goto('attendance')", cta: 'Review' },
    { ok: !reqs, title: 'Requests decided', sub: reqs ? reqs + ' open' : 'All handled', go: reqs ? "leaveStatusFilter='pending';goto('leaves')" : '', cta: 'Open' },
    { ok: branches.length > 0 && fin === branches.length, title: 'Payroll finalized', sub: fin + ' of ' + branches.length + ' branch' + (branches.length !== 1 ? 'es' : ''), go: "payrollTab='summary';goto('payroll')", cta: 'Payroll' }
  ];
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">Close the pay period</span><span class="text-[12px] text-slate-500">' + esc(period.label) + '</span></div>';
  h += '<div class="px-4 pt-3.5 pb-1"><div class="flex justify-between text-[12px] text-slate-500"><span>' + (left ? 'Day ' + done + ' of ' + total : 'Period ended') + '</span><span>' + (left ? left + ' day' + (left > 1 ? 's' : '') + ' to pay day' : 'Pay day ' + periodShort({ start: period.end })) + '</span></div>' +
    '<div class="h-1 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden"><div class="h-full bg-blue-600" style="width:' + Math.round(done / total * 100) + '%"></div></div></div>';
  h += '<ol class="px-4 py-2">';
  steps.forEach(function (s, i) {
    h += '<li class="flex items-center gap-3 py-2.5 ' + (i ? 'border-t border-slate-100 dark:border-slate-800' : '') + '">' +
      (s.ok ? '<span class="w-5 h-5 rounded-full bg-emerald-600 text-white grid place-items-center shrink-0">' + icon('check', '!w-3 !h-3 !stroke-[2.4]') + '</span>'
            : '<span class="w-5 h-5 rounded-full border-[1.5px] border-slate-300 dark:border-slate-600 grid place-items-center text-[10.5px] text-slate-500 shrink-0">' + (i + 1) + '</span>') +
      '<div class="flex-1 min-w-0"><div class="text-[13.5px] ' + (s.ok ? 'text-slate-500' : 'font-medium') + '">' + s.title + '</div><div class="text-[12px] text-slate-400 truncate">' + esc(s.sub) + '</div></div>' +
      (!s.ok && s.go ? '<button onclick="' + s.go + '" class="' + UI.btn + ' ' + UI.ghost + '">' + s.cta + '</button>' : '') + '</li>';
  });
  h += '</ol></div>';
  return h;
}

function dashTrend(series) {
  var key = dashMetric === 'hours' ? 'hours' : 'net';
  var items = series.map(function (s, i) {
    return { label: periodTick(s.period), value: s[key], display: key === 'net' ? fmtCompact$(s.net) : s.hours + ' h', current: i === series.length - 1 };
  });
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">' + (key === 'net' ? 'Net payroll' : 'Hours worked') + ' by pay period</span>' +
    segmented([['net', 'Net pay'], ['hours', 'Hours']], key, function (v) { return "dashMetric='" + v + "';renderDashboard()"; }) + '</div>';
  h += '<div class="px-4 pt-4 pb-3">' + barChart(items, 150) + '</div>';
  return h + '</div>';
}

function dashToday(emps) {
  var t = today(), rec = {};
  scopedAttendance().forEach(function (a) { if (a.date === t) rec[a.empId] = a; });
  var rows = emps.map(function (e) {
    var r = rec[e.id], st, tone, order;
    if (r && r.dayStatus === 'present') { st = 'In ' + (r.timeIn || '—') + (r.timeOut ? ' – ' + r.timeOut : ''); tone = r.late ? 'amber' : 'emerald'; order = 1; if (r.late) st += ' · ' + r.late + 'm late'; }
    else if (r && r.dayStatus === 'leave') { st = 'On leave'; tone = 'cyan'; order = 2; }
    else if (r && r.dayStatus === 'absent') { st = 'Absent'; tone = 'red'; order = 0; }
    else if (isRestDay(e, t)) { st = 'Rest day'; tone = 'slate'; order = 4; }
    else { st = 'Not in yet'; tone = 'slate'; order = 3; }
    return { e: e, st: st, tone: tone, order: order };
  }).sort(function (a, b) { return a.order - b.order || a.e.name.localeCompare(b.e.name); });
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">Today</span><button onclick="goto(\'attendance\')" class="' + UI.link + '">Timesheets</button></div>';
  h += '<div class="divide-y divide-slate-100 dark:divide-slate-800 max-h-[248px] overflow-y-auto">';
  if (!rows.length) h += '<div class="px-4 py-8 text-center text-[13px] text-slate-400">No active employees.</div>';
  rows.forEach(function (r) {
    h += '<button onclick="goto(\'employeeProfile\',\'' + r.e.id + '\')" class="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">' + personInitials(r.e.name) +
      '<span class="flex-1 min-w-0 text-[13px] font-medium truncate">' + esc(r.e.name) + '</span>' + statusDot(r.tone, r.st, r.tone === 'slate') + '</button>';
  });
  return h + '</div></div>';
}

function dashPayrollTable(period, emps) {
  var showBranchCol = isAdmin() && getBranchContext() === 'all';
  var th = 'px-4 h-9 font-medium text-[12px] text-slate-500 whitespace-nowrap';
  var td = 'px-4 py-2.5 whitespace-nowrap';
  var rows = emps.map(function (e) {
    var entries = scopedAttendance().filter(function (a) { return a.empId === e.id && a.date >= period.start && a.date <= period.end; });
    return { e: e, p: computePay(e, period, entries) };
  });
  var h = '<div class="' + UI.card + ' overflow-hidden">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">Payroll · ' + esc(period.label) + '</span><button onclick="payrollTab=\'summary\';goto(\'payroll\')" class="' + UI.link + '">Open payroll</button></div>';
  h += '<div class="overflow-x-auto"><table class="w-full min-w-[760px] text-[13px]"><thead class="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800"><tr>';
  h += '<th class="' + th + ' text-left">Employee</th>' + (showBranchCol ? '<th class="' + th + ' text-left">Branch</th>' : '') +
    '<th class="' + th + ' text-right">Days</th><th class="' + th + ' text-right">Leave</th><th class="' + th + ' text-right">Late + UT</th><th class="' + th + ' text-right">OT</th><th class="' + th + ' text-right">Gross</th><th class="' + th + ' text-right">Deductions</th><th class="' + th + ' text-right">Net pay</th></tr></thead><tbody class="divide-y divide-slate-100 dark:divide-slate-800">';
  rows.slice(0, 10).forEach(function (r) {
    var p = r.p;
    h += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer" onclick="goto(\'employeeProfile\',\'' + r.e.id + '\')">' +
      '<td class="' + td + '"><div class="flex items-center gap-2.5">' + personInitials(r.e.name) + '<div class="leading-tight"><div class="font-medium">' + esc(r.e.name) + '</div><div class="text-[11.5px] text-slate-400 font-mono">' + esc(r.e.empId) + '</div></div></div></td>' +
      (showBranchCol ? '<td class="' + td + ' text-slate-500">' + esc(getBranchName(r.e.branchId)) + '</td>' : '') +
      '<td class="' + td + ' text-right">' + p.daysPresent + '</td>' +
      '<td class="' + td + ' text-right ' + (p.daysPaidLeave ? '' : 'text-slate-300 dark:text-slate-600') + '">' + p.daysPaidLeave + '</td>' +
      '<td class="' + td + ' text-right ' + (p.lateMins + p.utMins ? 'text-amber-600' : 'text-slate-300 dark:text-slate-600') + '">' + (p.lateMins + p.utMins) + 'm</td>' +
      '<td class="' + td + ' text-right ' + (p.otHrs ? '' : 'text-slate-300 dark:text-slate-600') + '">' + p.otHrs + 'h</td>' +
      '<td class="' + td + ' text-right">' + fmt$(p.gross) + '</td>' +
      '<td class="' + td + ' text-right text-slate-500">−' + fmt$(p.totalDed) + '</td>' +
      '<td class="' + td + ' text-right font-semibold">' + fmt$(p.netPay) + '</td></tr>';
  });
  h += '</tbody></table></div>';
  if (rows.length > 10) h += '<div class="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 text-[12.5px] text-slate-500">Showing 10 of ' + rows.length + '. <button onclick="payrollTab=\'summary\';goto(\'payroll\')" class="' + UI.link + '">See everyone</button></div>';
  return h + '</div>';
}

function dashActivity() {
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">Recent activity</span><button onclick="goto(\'activity\')" class="' + UI.link + '">View all</button></div>';
  var logs = scopedLogs().slice(0, 6);
  if (!logs.length) return h + '<div class="px-4 py-8 text-center text-[13px] text-slate-400">No activity yet.</div></div>';
  h += '<div class="divide-y divide-slate-100 dark:divide-slate-800">';
  logs.forEach(function (l) {
    h += '<div class="px-4 py-2.5"><div class="text-[13px] truncate">' + esc(l.description) + '</div><div class="text-[12px] text-slate-400">' + esc(relTime(l.ts)) + (l.userName ? ' · ' + esc(l.userName) : '') + '</div></div>';
  });
  return h + '</div></div>';
}
function dashImports() {
  var h = '<div class="' + UI.card + ' min-w-0">';
  h += '<div class="' + UI.head + '"><span class="' + UI.title + '">Recent imports</span><button onclick="goto(\'import\')" class="' + UI.link + '">Import file</button></div>';
  var batches = scopedImportBatches().slice(0, 6);
  if (!batches.length) return h + '<div class="px-4 py-8 text-center text-[13px] text-slate-400">No biometric files imported yet.</div></div>';
  h += '<div class="divide-y divide-slate-100 dark:divide-slate-800">';
  batches.forEach(function (b) {
    h += '<div class="flex items-center gap-3 px-4 py-2.5"><span class="text-slate-400">' + icon('file') + '</span><div class="flex-1 min-w-0"><div class="text-[13px] truncate">' + esc(b.fileName) + '</div><div class="text-[12px] text-slate-400">' + b.recordsImported + ' records · ' + esc(relTime(b.importedAt)) + '</div></div></div>';
  });
  return h + '</div></div>';
}

/* ---------- Page ---------- */
function renderDashboard() {
  var period = selectedPeriod(); if (!period) return;
  var el = document.getElementById('contentInner');
  var emps = scopedEmployees().filter(function (e) { return e.status === 'active'; });

  if (!scopedEmployees().length) {
    el.innerHTML = '<div class="' + UI.card + ' px-6 py-14 text-center"><div class="text-[16px] font-semibold">Set up payroll</div>' +
      '<p class="text-[13.5px] text-slate-500 mt-1 max-w-sm mx-auto">Add your employees, then import a biometric file or log time by hand. The dashboard fills in from there.</p>' +
      '<div class="flex justify-center gap-2 mt-5"><button onclick="openAddEmployee()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'Add employee</button>' +
      '<button onclick="goto(\'import\')" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3">' + icon('upload') + 'Import attendance</button></div></div>';
    return;
  }

  var series = dashSeries(emps, periodsUpTo(period.id, 10));
  var h = dashMetrics(series, period, emps);
  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 mb-4">' + dashQueue() + dashChecklist(period, emps) + '</div>';
  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 mb-4">' + dashTrend(series) + dashToday(emps) + '</div>';
  h += '<div class="mb-4">' + dashPayrollTable(period, emps) + '</div>';
  h += '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">' + dashActivity() + dashImports() + '</div>';
  el.innerHTML = h;
}
