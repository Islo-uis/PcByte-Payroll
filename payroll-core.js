/* ============================================================
   PAYTRACK CRM — payroll-core.js
   Shared by the admin app (index.html) and the Employee Portal
   (employee.html): pay computation, payslip line items, finalized
   payroll lookups, and the payroll-dispute model.

   Load order: alerts.js → auth.js → payroll-core.js → app.js / employee.js
   ============================================================ */

/* =================================================================
   PAY COMPUTATION
   Deduction types and employee deductions are resolved by the
   employee's own branch, so the result is identical whether it is
   computed by an admin viewing "All branches", a branch manager, or
   the employee in the portal.
   ================================================================= */
function computePay(emp, period, entries) {
  var hrs = shiftHrs(emp.shiftIn, emp.shiftOut) || 8;
  var hourly = emp.dailyRate / hrs;
  var perMin = hourly / 60;

  var daysPresent = 0, daysAbsent = 0, daysLeave = 0, daysPaidLeave = 0, lateMins = 0, utMins = 0, otHrs = 0, holidayPay = 0;
  for (var i = 0; i < entries.length; i++) {
    var a = entries[i];
    if (a.dayStatus === 'absent') { daysAbsent++; continue; }
    if (a.dayStatus === 'leave') { daysLeave++; continue; }
    if (a.dayStatus === 'holiday') { holidayPay += emp.dailyRate * (a.holiday === 'regular' ? 1.0 : 0.3); continue; }
    daysPresent++;
    lateMins += a.late || 0;
    utMins += a.ut || 0;
    otHrs += a.ot || 0;
    if (a.holiday === 'regular') holidayPay += emp.dailyRate;
    else if (a.holiday === 'special') holidayPay += emp.dailyRate * 0.3;
  }

  var attendanceDates = {};
  for (var k = 0; k < entries.length; k++) attendanceDates[entries[k].date] = true;

  if (period) {
    var paidDates = getPaidLeaveDates(emp.id);
    var d = new Date(period.start + 'T00:00:00');
    var endD = new Date(period.end + 'T00:00:00');
    while (d <= endD) {
      var ds = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      if (paidDates[ds] && !attendanceDates[ds]) daysPaidLeave++;
      d.setDate(d.getDate() + 1);
    }
  }

  var payableDays = daysPresent + daysPaidLeave;
  var basePay = payableDays * emp.dailyRate;
  var otPay = otHrs * hourly * (emp.otRate || 1.25);

  var branchTypes = state.deductionTypes.filter(function (t) { return t.branchId === emp.branchId; });
  var lateType = null, utType = null, absentType = null;
  for (var t = 0; t < branchTypes.length; t++) {
    var dt = branchTypes[t];
    if (!dt.active) continue;
    if (dt.method === 'attendance_late' && !lateType) lateType = dt;
    if (dt.method === 'attendance_ut' && !utType) utType = dt;
    if (dt.method === 'attendance_absent' && !absentType) absentType = dt;
  }
  var lateRatePerMin = (lateType && lateType.rate > 0) ? lateType.rate : perMin;
  var utRatePerMin = (utType && utType.rate > 0) ? utType.rate : perMin;
  var absentRatePerDay = (absentType && absentType.rate > 0) ? absentType.rate : emp.dailyRate;

  var lateDed = lateMins * lateRatePerMin;
  var utDed = utMins * utRatePerMin;
  var absentDed = state.settings.absentRule === 'none' ? 0 : (daysAbsent * absentRatePerDay);

  var sssDed = (emp.sss || 0) / 2;
  var philHealthDed = (emp.philHealth || 0) / 2;
  var pagIbigDed = (emp.pagIbig || 0) / 2;
  var govtDed = sssDed + philHealthDed + pagIbigDed;

  var customDeds = [];
  for (var m = 0; m < state.employeeDeductions.length; m++) {
    var dd = state.employeeDeductions[m];
    if (dd.empId !== emp.id || !dd.active || dd.pending) continue;
    if (dd.startPeriodId && period && period.id < dd.startPeriodId) continue; // repayment not started yet
    var dt2 = getDeductionType(dd.typeId); if (!dt2) continue;
    if (dt2.method === 'attendance_late' || dt2.method === 'attendance_ut' || dt2.method === 'attendance_absent') continue;
    var amt = dd.amount || 0;
    if (dd.frequency === 'per_month') amt = amt / 2;
    if (dd.balance > 0) amt = Math.min(amt, dd.balance);
    if (amt > 0) customDeds.push({ name: dt2.name, amount: amt, id: dd.id });
  }
  var customDedTotal = 0;
  for (var c = 0; c < customDeds.length; c++) customDedTotal += customDeds[c].amount;

  // Payroll adjustments (e.g. credits from resolved disputes) booked into this period
  var adjustments = [], adjEarnTotal = 0, adjDedTotal = 0;
  if (period) {
    for (var x = 0; x < state.adjustments.length; x++) {
      var adj = state.adjustments[x];
      if (adj.empId !== emp.id || adj.periodId !== period.id || adj.status === 'void') continue;
      adjustments.push({ id: adj.id, label: adj.label, amount: adj.amount, disputeId: adj.disputeId || null });
      if (adj.amount >= 0) adjEarnTotal += adj.amount; else adjDedTotal += -adj.amount;
    }
  }

  var gross = basePay + otPay + holidayPay + adjEarnTotal;
  var attendanceDedTotal = lateDed + utDed + absentDed;
  var totalDed = attendanceDedTotal + govtDed + customDedTotal + adjDedTotal;
  var netPay = gross - totalDed;

  return {
    daysPresent: daysPresent, daysAbsent: daysAbsent, daysLeave: daysLeave, daysPaidLeave: daysPaidLeave,
    payableDays: payableDays, lateMins: lateMins, utMins: utMins, otHrs: otHrs,
    basePay: basePay, lateDed: lateDed, utDed: utDed, absentDed: absentDed,
    otPay: otPay, holidayPay: holidayPay,
    sssDed: sssDed, philHealthDed: philHealthDed, pagIbigDed: pagIbigDed, govtDed: govtDed,
    customDeds: customDeds, customDedTotal: customDedTotal,
    adjustments: adjustments, adjEarnTotal: adjEarnTotal, adjDedTotal: adjDedTotal,
    attendanceDedTotal: attendanceDedTotal, totalDed: totalDed,
    gross: gross, netPay: netPay, hourly: hourly, perMin: perMin, dailyRate: emp.dailyRate
  };
}

function empAttendanceInPeriod(empId, period) {
  return state.attendance.filter(function (a) { return a.empId === empId && a.date >= period.start && a.date <= period.end; });
}

/* =================================================================
   FINALIZED PAYROLL
   ================================================================= */
function getFinalizedRecord(branchId, periodId) {
  for (var i = 0; i < state.payrollHistory.length; i++) {
    var r = state.payrollHistory[i];
    if (r.branchId === branchId && r.periodId === periodId) return r;
  }
  return null;
}
function isPeriodFinalized(branchId, periodId) { return !!getFinalizedRecord(branchId, periodId); }

/* Returns the employee's payslip for a period: the finalized snapshot
   when payroll has been finalized (what was actually paid), otherwise
   a live preliminary computation. */
function getPayslip(emp, periodId) {
  var period = getPeriodById(periodId); if (!period) return null;
  var rec = getFinalizedRecord(emp.branchId, periodId);
  if (rec) {
    for (var i = 0; i < rec.snapshot.length; i++) {
      var s = rec.snapshot[i];
      if (s.empId === emp.id && s.p) return { period: period, p: s.p, final: true, finalizedAt: rec.finalizedAt };
    }
  }
  return { period: period, p: computePay(emp, period, empAttendanceInPeriod(emp.id, period)), final: false, finalizedAt: null };
}

/* Period immediately after the given one */
function nextPeriodId(periodId) {
  var parts = periodId.split('-'); // YYYY-MM-H
  var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), h = parts[2];
  if (h === '1') return y + '-' + pad2(m) + '-2';
  m++; if (m > 12) { m = 1; y++; }
  return y + '-' + pad2(m) + '-1';
}
function periodLabelById(id) { var p = getPeriodById(id); if (p) return p.label; return id; }
/* Periods an adjustment can be booked into: current + next 2, not finalized for the branch */
function openPeriodsForBranch(branchId) {
  var out = [], id = curPeriodId();
  for (var i = 0; i < 4; i++) {
    if (!isPeriodFinalized(branchId, id)) {
      var parts = id.split('-'), y = parseInt(parts[0], 10), m = parseInt(parts[1], 10) - 1;
      var last = new Date(y, m + 1, 0).getDate();
      out.push({ id: id, label: parts[2] === '1' ? MONTHS[m] + ' 1–15, ' + y : MONTHS[m] + ' 16–' + last + ', ' + y });
    }
    id = nextPeriodId(id);
  }
  return out;
}

/* =================================================================
   PAYSLIP LINE ITEMS — the things an employee can dispute
   kind: earning | deduction | total
   ================================================================= */
function payslipLines(p) {
  var L = [];
  L.push({ key: 'basePay', label: 'Base Pay (' + p.payableDays + ' day' + (p.payableDays !== 1 ? 's' : '') + ')', amount: p.basePay, kind: 'earning' });
  if (p.daysPaidLeave > 0) L.push({ key: 'paidLeave', label: 'Paid Leave (' + p.daysPaidLeave + ' day' + (p.daysPaidLeave !== 1 ? 's' : '') + ', included in base)', amount: p.daysPaidLeave * (p.dailyRate || 0), kind: 'info' });
  L.push({ key: 'otPay', label: 'Overtime (' + p.otHrs + ' hrs)', amount: p.otPay, kind: 'earning' });
  L.push({ key: 'holidayPay', label: 'Holiday Pay', amount: p.holidayPay, kind: 'earning' });
  (p.adjustments || []).forEach(function (a) {
    L.push({ key: 'adj:' + a.id, label: a.label, amount: Math.abs(a.amount), kind: a.amount >= 0 ? 'earning' : 'deduction', adjustment: true });
  });
  L.push({ key: 'absentDed', label: 'Absent (' + p.daysAbsent + ' day' + (p.daysAbsent !== 1 ? 's' : '') + ')', amount: p.absentDed, kind: 'deduction' });
  L.push({ key: 'lateDed', label: 'Late (' + p.lateMins + ' min)', amount: p.lateDed, kind: 'deduction' });
  L.push({ key: 'utDed', label: 'Undertime (' + p.utMins + ' min)', amount: p.utDed, kind: 'deduction' });
  L.push({ key: 'sssDed', label: 'SSS', amount: p.sssDed, kind: 'deduction' });
  L.push({ key: 'philHealthDed', label: 'PhilHealth', amount: p.philHealthDed, kind: 'deduction' });
  L.push({ key: 'pagIbigDed', label: 'Pag-IBIG (HDMF)', amount: p.pagIbigDed, kind: 'deduction' });
  (p.customDeds || []).forEach(function (c) { L.push({ key: 'ded:' + c.id, label: c.name, amount: c.amount, kind: 'deduction' }); });
  L.push({ key: 'netPay', label: 'Net Pay (total)', amount: p.netPay, kind: 'total' });
  return L;
}
function findLine(p, key) {
  var L = payslipLines(p);
  for (var i = 0; i < L.length; i++) if (L[i].key === key) return L[i];
  return null;
}

/* =================================================================
   DISPUTES
   ================================================================= */
var DISPUTE_CATEGORIES = [
  { id: 'timesheet',  label: 'Timesheet correction',            icon: '', lines: [] },
  { id: 'attendance', label: 'Missing work days / attendance', icon: '', lines: ['basePay'] },
  { id: 'absence',    label: 'Wrongly marked absent',           icon: '', lines: ['absentDed', 'basePay'] },
  { id: 'late_ut',    label: 'Incorrect late / undertime',      icon: '', lines: ['lateDed', 'utDed'] },
  { id: 'overtime',   label: 'Overtime not paid / incorrect',   icon: '', lines: ['otPay'] },
  { id: 'holiday',    label: 'Holiday pay',                     icon: '', lines: ['holidayPay'] },
  { id: 'leave',      label: 'Leave not credited',              icon: '', lines: ['paidLeave', 'basePay'] },
  { id: 'govt',       label: 'SSS / PhilHealth / Pag-IBIG',     icon: '', lines: ['sssDed', 'philHealthDed', 'pagIbigDed'] },
  { id: 'loan',       label: 'Cash advance / loan deduction',   icon: '', lines: ['ded:'] },
  { id: 'rate',       label: 'Wrong daily rate',                icon: '',  lines: ['basePay'] },
  { id: 'other',      label: 'Something else',                  icon: '', lines: [] }
];
function getDisputeCategory(id) { for (var i = 0; i < DISPUTE_CATEGORIES.length; i++) if (DISPUTE_CATEGORIES[i].id === id) return DISPUTE_CATEGORIES[i]; return DISPUTE_CATEGORIES[DISPUTE_CATEGORIES.length - 1]; }

/* Status model
   submitted  → new, waiting for payroll team
   in_review  → payroll team is investigating
   needs_info → waiting on the employee to reply
   resolved   → closed; resolution.outcome = approved | partial
   rejected   → closed; no change
   withdrawn  → employee cancelled it                              */
var DISPUTE_STATUS = {
  submitted:  { label: 'Submitted',          color: 'blue',    open: true },
  in_review:  { label: 'In review',          color: 'amber',   open: true },
  needs_info: { label: 'Needs your reply',   color: 'violet',  open: true, staffLabel: 'Awaiting employee' },
  resolved:   { label: 'Resolved',           color: 'emerald', open: false },
  rejected:   { label: 'Not approved',       color: 'red',     open: false, staffLabel: 'Rejected' },
  withdrawn:  { label: 'Withdrawn',          color: 'slate',   open: false }
};
function disputeIsOpen(d) { return !!(DISPUTE_STATUS[d.status] && DISPUTE_STATUS[d.status].open); }
function disputeStatusBadge(status, forStaff) {
  var s = DISPUTE_STATUS[status] || { label: status, color: 'slate' };
  var label = forStaff && s.staffLabel ? s.staffLabel : s.label;
  return statusDot(s.color, label);
}
/* Status pill: a soft tinted highlight with a coloured dot, so state reads at a glance.
   Colour names from the status maps are folded onto a small set of tones. */
var STATUS_TONE = { emerald: 'green', green: 'green', amber: 'amber', yellow: 'amber', orange: 'orange', red: 'red', rose: 'red',
  blue: 'blue', sky: 'blue', violet: 'purple', purple: 'purple', indigo: 'purple', cyan: 'teal', teal: 'teal', slate: 'slate', muted: 'muted' };
function statusTone(color) { return STATUS_TONE[color] || 'slate'; }
function statusDot(color, label, muted) {
  var tone = muted ? 'muted' : statusTone(color);
  if (!label) return '<span class="st-dot st-' + tone + '"></span>';
  return '<span class="st st-' + tone + '" title="' + esc(label) + '"><i></i><b>' + esc(label) + '</b></span>';
}
/* Same pill without the dot, for labels that are categories rather than states */
function statusTag(color, label) {
  return '<span class="st st-' + statusTone(color) + '"><b>' + esc(label) + '</b></span>';
}

function nextDisputeTicketNo() {
  var y = new Date().getFullYear(), max = 0, prefix = 'DSP-' + y + '-';
  for (var i = 0; i < state.disputes.length; i++) {
    var t = state.disputes[i].ticketNo || '';
    if (t.indexOf(prefix) === 0) { var n = parseInt(t.slice(prefix.length), 10); if (n > max) max = n; }
  }
  return prefix + String(max + 1).padStart(4, '0');
}

function addBusinessDays(date, n) {
  var d = new Date(date.getTime());
  while (n > 0) { d.setDate(d.getDate() + 1); var w = d.getDay(); if (w !== 0 && w !== 6) n--; }
  return d;
}
function disputeDueAt(fromIso) { return addBusinessDays(new Date(fromIso), parseInt(state.settings.disputeSlaDays, 10) || 5).toISOString(); }
function disputeIsOverdue(d) { return disputeIsOpen(d) && d.status !== 'needs_info' && d.dueAt && new Date(d.dueAt) < new Date(); }
function relTime(iso) {
  if (!iso) return '—';
  var diff = (Date.now() - new Date(iso).getTime()) / 1000;
  var fut = diff < 0; diff = Math.abs(diff);
  var out;
  if (diff < 60) out = 'just now';
  else if (diff < 3600) out = Math.floor(diff / 60) + 'm';
  else if (diff < 86400) out = Math.floor(diff / 3600) + 'h';
  else out = Math.floor(diff / 86400) + 'd';
  if (out === 'just now') return out;
  return fut ? 'in ' + out : out + ' ago';
}
function fmtDateTime(iso) { return iso ? new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'; }

/* How much the employee says they are owed, from the employee's perspective.
   Earnings: expected − shown. Deductions: shown − expected. */
function disputeClaimAmount(kind, shown, expected) {
  if (expected === null || expected === undefined || expected === '' || isNaN(expected)) return null;
  if (kind === 'deduction') return Math.round((shown - expected) * 100) / 100;
  return Math.round((expected - shown) * 100) / 100;
}

/* Last date a dispute can be filed for a period */
function disputeDeadline(period) {
  var d = new Date(period.end + 'T23:59:59');
  d.setDate(d.getDate() + (parseInt(state.settings.disputeWindowDays, 10) || 60));
  return d;
}

/* Messages the other side has not seen yet */
function disputeUnreadFor(d, side) {
  var seen = side === 'employee' ? d.employeeLastSeen : d.staffLastSeen;
  var n = 0;
  for (var i = 0; i < (d.messages || []).length; i++) {
    var m = d.messages[i];
    if (side === 'employee' && (m.from !== 'staff' || m.internal)) continue;
    if (side === 'staff' && m.from !== 'employee') continue;
    if (!seen || m.ts > seen) n++;
  }
  return n;
}

function disputePushEvent(d, text, by) {
  d.messages = d.messages || [];
  d.messages.push({ id: uid(), from: 'system', authorName: by || 'System', text: text, ts: new Date().toISOString() });
  d.updatedAt = new Date().toISOString();
}

/* Attachments: images are downscaled to keep localStorage small */
var DISPUTE_MAX_FILES = 3;
function readAttachment(file) {
  return new Promise(function (resolve, reject) {
    var isImg = /^image\//.test(file.type);
    if (!isImg && file.type !== 'application/pdf') { reject(new Error(file.name + ': only images or PDF files are allowed.')); return; }
    if (!isImg && file.size > 700 * 1024) { reject(new Error(file.name + ': PDFs must be under 700 KB.')); return; }
    var r = new FileReader();
    r.onerror = function () { reject(new Error('Could not read ' + file.name)); };
    r.onload = function () {
      if (!isImg) { resolve({ id: uid(), name: file.name, type: file.type, size: file.size, dataUrl: r.result }); return; }
      var img = new Image();
      img.onload = function () {
        var max = 1400, w = img.width, h = img.height;
        if (w > max || h > max) { var k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        var url = c.toDataURL('image/jpeg', 0.72);
        resolve({ id: uid(), name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', size: Math.round(url.length * 0.75), dataUrl: url });
      };
      img.onerror = function () { reject(new Error('Could not read image ' + file.name)); };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}
function attachmentChips(list) {
  if (!list || !list.length) return '';
  var h = '<div class="flex flex-wrap gap-2 mt-2">';
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    var isImg = /^image\//.test(a.type);
    var safeUrl = /^data:(image\/(jpeg|png|gif|webp)|application\/pdf);base64,/.test(a.dataUrl || '') ? a.dataUrl : '#';
    h += '<a href="' + esc(safeUrl) + '" download="' + esc(a.name) + '" target="_blank" rel="noopener" class="group flex items-center gap-2 pl-1 pr-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 text-xs max-w-[220px]">' +
      (isImg ? '<img src="' + esc(safeUrl) + '" class="w-8 h-8 rounded object-cover" alt="">' : '<span class="w-8 h-8 rounded bg-red-50 dark:bg-red-950/40 text-red-600 grid place-items-center text-[10px] font-bold">PDF</span>') +
      '<span class="truncate">' + esc(a.name) + '</span></a>';
  }
  return h + '</div>';
}

/* Progress stepper shown to employees and staff */
function disputeStepper(d) {
  var steps = ['Submitted', 'In review', d.status === 'rejected' ? 'Not approved' : (d.status === 'withdrawn' ? 'Withdrawn' : 'Resolved')];
  var idx = { submitted: 0, in_review: 1, needs_info: 1, resolved: 2, rejected: 2, withdrawn: 2 }[d.status] || 0;
  var endColor = d.status === 'rejected' ? 'red' : (d.status === 'withdrawn' ? 'slate' : 'emerald');
  var h = '<div class="flex items-center gap-2 text-[11px]">';
  for (var i = 0; i < steps.length; i++) {
    var done = i <= idx;
    var color = i === 2 && done ? endColor : 'blue';
    h += '<div class="flex items-center gap-1.5 ' + (done ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-400') + '">' +
      '<span class="w-5 h-5 rounded-full grid place-items-center text-[10px] ' + (done ? 'bg-' + color + '-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500') + '">' + (done && i < idx ? '✓' : (i + 1)) + '</span>' +
      esc(steps[i]) + (i === 1 && d.status === 'needs_info' ? ' <span class="text-violet-600 dark:text-violet-400">(info requested)</span>' : '') + '</div>';
    if (i < steps.length - 1) h += '<div class="flex-1 h-0.5 min-w-[16px] ' + (i < idx ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700') + '"></div>';
  }
  return h + '</div>';
}

/* =================================================================
   TIMESHEET
   Every calendar day of a pay period, with what was recorded and
   anything that needs the employee's attention. Corrections are
   filed against a day (not a payslip line), the way Deputy, Homebase
   and ADP handle timesheet edit requests: the employee proposes the
   right punches, the manager approves, and the record is updated.
   ================================================================= */
var TS_REASONS = [
  { id: 'forgot',   label: 'Forgot to clock in/out' },
  { id: 'device',   label: 'Biometric / device problem' },
  { id: 'ot',       label: 'Approved overtime' },
  { id: 'field',    label: 'Field work / official business' },
  { id: 'schedule', label: 'Wrong schedule applied' },
  { id: 'other',    label: 'Other' }
];
function tsReasonLabel(id) { for (var i = 0; i < TS_REASONS.length; i++) if (TS_REASONS[i].id === id) return TS_REASONS[i].label; return id || ''; }

/* Late / undertime from punches (shared by admin + portal) */
function autoLateUT(emp, tIn, tOut, bioStatus) {
  var g = grace();
  var si = timeToMins(emp.shiftIn), so = timeToMins(emp.shiftOut);
  var late = 0, ut = 0;
  if (bioStatus === 'no_bio') return { late: 0, ut: 0 };
  if (tIn && bioStatus !== 'out_only') { var im = timeToMins(tIn); if (im > si + g) late = im - si; }
  if (tOut && bioStatus !== 'in_only') { var om = timeToMins(tOut); if (om < so) ut = so - om; }
  return { late: late, ut: ut };
}

function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function periodDates(period) {
  var out = [], d = new Date(period.start + 'T00:00:00'), end = new Date(period.end + 'T00:00:00');
  while (d <= end) { out.push(isoDate(d)); d.setDate(d.getDate() + 1); }
  return out;
}
var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function weekdayOf(ds) { return WEEKDAYS[new Date(ds + 'T00:00:00').getDay()]; }
function isRestDay(emp, ds) {
  var rest = emp.restDays || [0]; // Sunday by default
  return rest.indexOf(new Date(ds + 'T00:00:00').getDay()) >= 0;
}
function workedMins(rec) {
  if (!rec || !rec.timeIn || !rec.timeOut) return 0;
  var m = timeToMins(rec.timeOut) - timeToMins(rec.timeIn);
  return m > 0 ? m : 0;
}
function fmtHrs(mins) { return mins ? (Math.round(mins / 6) / 10).toFixed(1) + 'h' : '—'; }

function approvedLeaveOn(empId, ds) {
  for (var i = 0; i < state.leaves.length; i++) {
    var l = state.leaves[i];
    if (l.empId === empId && l.status === 'approved' && l.startDate <= ds && l.endDate >= ds) return l;
  }
  return null;
}
function pendingLeaveOn(empId, ds) {
  for (var i = 0; i < state.leaves.length; i++) {
    var l = state.leaves[i];
    if (l.empId === empId && l.status === 'pending' && l.startDate <= ds && l.endDate >= ds) return l;
  }
  return null;
}
function openCorrectionOn(empId, ds) {
  for (var i = 0; i < state.disputes.length; i++) {
    var d = state.disputes[i];
    if (d.empId !== empId || !disputeIsOpen(d)) continue;
    if (d.corrections && d.corrections.some(function (c) { return c.date === ds; })) return d;
    if (!d.corrections && (d.affectedDates || []).indexOf(ds) >= 0) return d;
  }
  return null;
}

/* One row of the timesheet.
   kind: ok | late | missing_punch | absent | leave | holiday | no_record | rest | upcoming */
function timesheetDay(emp, ds) {
  var rec = null;
  for (var i = 0; i < state.attendance.length; i++) { var a = state.attendance[i]; if (a.empId === emp.id && a.date === ds) { rec = a; break; } }
  var t = today();
  var row = { date: ds, rec: rec, leave: approvedLeaveOn(emp.id, ds), pendingLeave: pendingLeaveOn(emp.id, ds), correction: openCorrectionOn(emp.id, ds), issue: false };
  if (rec) {
    if (rec.dayStatus === 'absent') { row.kind = 'absent'; row.issue = true; }
    else if (rec.dayStatus === 'leave') row.kind = 'leave';
    else if (rec.dayStatus === 'holiday') row.kind = 'holiday';
    else if (rec.bioStatus === 'in_only' || rec.bioStatus === 'out_only' || (!rec.timeIn || !rec.timeOut)) { row.kind = 'missing_punch'; row.issue = true; }
    else if ((rec.late || 0) + (rec.ut || 0) > 0) row.kind = 'late'; // shown, but not an error by itself
    else row.kind = 'ok';
  } else if (row.leave) row.kind = 'leave';
  else if (ds > t) row.kind = 'upcoming';
  else if (ds === t) row.kind = 'today'; // the day isn't over yet
  else if (isRestDay(emp, ds)) row.kind = 'rest';
  else { row.kind = 'no_record'; row.issue = true; }
  if (row.correction || row.pendingLeave) row.issue = false; // already being handled
  return row;
}
var TS_KIND = {
  ok:            { label: 'On time',        color: 'emerald' },
  late:          { label: 'Late / undertime', color: 'amber' },
  missing_punch: { label: 'Missing punch',  color: 'orange' },
  absent:        { label: 'Absent',         color: 'red' },
  leave:         { label: 'On leave',       color: 'cyan' },
  holiday:       { label: 'Holiday',        color: 'violet' },
  no_record:     { label: 'No record',      color: 'slate' },
  rest:          { label: 'Rest day',       color: 'slate' },
  upcoming:      { label: 'Upcoming',       color: 'slate' },
  today:         { label: 'Today',          color: 'blue' }
};
function tsKindBadge(kind) {
  var k = TS_KIND[kind] || TS_KIND.no_record;
  return statusDot(k.color, k.label, kind === 'rest' || kind === 'upcoming');
}

/* The attendance entry a correction would produce */
function correctedEntry(emp, rec, after, ds) {
  var base = rec ? JSON.parse(JSON.stringify(rec)) : { id: null, branchId: emp.branchId, empId: emp.id, date: ds, holiday: 'none', notes: '', source: 'correction', importBatchId: null };
  base.dayStatus = 'present';
  base.timeIn = after.timeIn || '';
  base.timeOut = after.timeOut || '';
  base.bioStatus = base.timeIn && base.timeOut ? 'complete' : (base.timeIn ? 'in_only' : 'out_only');
  var lu = autoLateUT(emp, base.timeIn, base.timeOut, base.bioStatus);
  base.late = lu.late; base.ut = lu.ut;
  base.ot = Math.max(0, parseFloat(after.ot) || 0);
  return base;
}

/* Net-pay effect of a set of corrections on a period, using live records */
function correctionImpact(emp, period, corrections) {
  var entries = empAttendanceInPeriod(emp.id, period);
  var before = computePay(emp, period, entries);
  var map = {}; corrections.forEach(function (c) { map[c.date] = c; });
  var after = entries.filter(function (a) { return !map[a.date]; });
  corrections.forEach(function (c) {
    var rec = null; for (var i = 0; i < entries.length; i++) if (entries[i].date === c.date) { rec = entries[i]; break; }
    after.push(correctedEntry(emp, rec, c.after, c.date));
  });
  var a2 = computePay(emp, period, after);
  return { before: before, after: a2, diff: Math.round((a2.netPay - before.netPay) * 100) / 100 };
}
function fmtPunches(x) {
  if (!x) return '<span class="text-slate-400">No record</span>';
  if (x.dayStatus && x.dayStatus !== 'present') return esc(x.dayStatus);
  return esc((x.timeIn || '—') + ' – ' + (x.timeOut || '—')) + (x.ot ? ' · ' + x.ot + 'h OT' : '');
}

/* Admin/branch scoping */
function scopedDisputes() { return q(state.disputes); }
function scopedOpenDisputeCount() { return scopedDisputes().filter(disputeIsOpen).length; }
