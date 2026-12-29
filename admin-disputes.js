/* ============================================================
   PAYTRACK CRM — admin-disputes.js
   Admin / branch-manager side of:
     • Pay Disputes (review queue, evidence, conversation, resolution)
     • Cash-advance requests filed from the Employee Portal
     • Settings page
     • Sidebar badges + dashboard "Needs attention" panel
   Requires: auth.js, payroll-core.js. Loaded before app.js.
   ============================================================ */

/* =================================================================
   BADGES + ATTENTION PANEL
   ================================================================= */
function pendingCashAdvanceRequests() { return scopedEmployeeDeductions().filter(function (d) { return d.pending; }); }
function pendingLeaveRequests() { return scopedLeaves().filter(function (l) { return l.status === 'pending'; }); }

function setBadge(id, n) {
  var b = document.getElementById(id); if (!b) return;
  b.textContent = n;
  b.classList.toggle('hidden', !n);
}
function refreshNavBadges() {
  var openAll = scopedDisputes().filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info'; });
  setBadge('disputeBadge', openAll.filter(function (d) { return !d.corrections; }).length);
  setBadge('timesheetBadge', openAll.filter(function (d) { return d.corrections; }).length);
  setBadge('leaveBadge', pendingLeaveRequests().length);
  setBadge('payrollBadge', pendingCashAdvanceRequests().length);
  var dot = document.getElementById('railDot-payroll');
  if (dot) dot.classList.toggle('hidden', !(openAll.length + pendingLeaveRequests().length + pendingCashAdvanceRequests().length));
  if (typeof refreshTicketBadges === 'function') refreshTicketBadges();
  if (typeof refreshIspBadges === 'function') refreshIspBadges();
  if (typeof refreshInvBadges === 'function') refreshInvBadges();
  if (typeof renderBottomNav === 'function') renderBottomNav();
}

function renderAttentionPanel() {
  var ds = scopedDisputes();
  var items = [
    { n: ds.filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info' && d.corrections; }).length, label: 'Timesheet corrections', color: 'orange', action: "goto('attendance')" },
    { n: ds.filter(function (d) { return d.status === 'submitted' && !d.corrections; }).length, label: 'New pay disputes', color: 'violet', action: "disputeFilter.status='open';goto('disputes')" },
    { n: ds.filter(disputeIsOverdue).length, label: 'Disputes past response target', color: 'red', action: "disputeFilter.status='overdue';goto('disputes')" },
    { n: pendingLeaveRequests().length, label: 'Leave requests to approve', color: 'amber', action: "leaveStatusFilter='pending';goto('leaves')" },
    { n: pendingCashAdvanceRequests().length, label: 'Cash advance requests', color: 'emerald', action: "payrollTab='assignments';goto('payroll')" }
  ];
  var total = 0; items.forEach(function (i) { total += i.n; });
  if (!total) return '';
  var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 mb-5">';
  h += '<div class="flex items-center gap-2 mb-3"><span class="relative flex h-2.5 w-2.5"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span></span><div class="font-semibold text-sm">Needs your attention</div></div>';
  h += '<div class="grid grid-cols-2 md:grid-cols-5 gap-3">';
  items.forEach(function (i) {
    h += '<button onclick="' + i.action + '" class="text-left p-3 rounded-lg border ' + (i.n ? 'border-' + i.color + '-200 dark:border-' + i.color + '-900 bg-' + i.color + '-50 dark:bg-' + i.color + '-950/30 hover:shadow-sm' : 'border-slate-200 dark:border-slate-800 opacity-60') + ' transition">';
    h += '<div class="text-2xl font-bold ' + (i.n ? 'text-' + i.color + '-700 dark:text-' + i.color + '-300' : 'text-slate-400') + '">' + i.n + '</div>';
    h += '<div class="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">' + i.label + ' →</div></button>';
  });
  return h + '</div></div>';
}

/* =================================================================
   CASH ADVANCE REQUESTS (from Employee Portal)
   ================================================================= */
function renderCashAdvanceRequests(list) {
  if (!list.length) return '';
  var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-amber-300 dark:border-amber-800 shadow-sm overflow-hidden mb-5">';
  h += '<div class="p-4 border-b border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30"><div class="font-semibold text-sm">Cash advance requests awaiting approval</div><div class="text-xs text-slate-500 mt-0.5">Filed by employees from the portal. Approving starts the repayment deduction next payroll.</div></div>';
  h += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[800px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2.5 text-left">Employee</th><th class="px-4 py-2.5 text-right">Amount</th><th class="px-4 py-2.5 text-right">Per cutoff</th><th class="px-4 py-2.5 text-left">Purpose / details</th><th class="px-4 py-2.5 text-left">Filed</th><th class="px-4 py-2.5"></th></tr></thead><tbody>';
  list.forEach(function (d) {
    var e = getEmployee(d.empId) || { name: '?', empId: '' };
    h += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="text-xs font-medium">' + esc(e.name) + '</div><div class="text-[10px] text-slate-500">' + esc(e.empId) + ' · ' + esc(getBranchName(d.branchId)) + '</div></td>';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right font-semibold">' + fmt$(d.balance) + '</td>';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + fmt$(d.amount) + '</td>';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 max-w-[280px]">' + esc(d.notes || '—') + '</td>';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + relTime(d.createdAt) + '</td>';
    h += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1 justify-end"><button onclick="approveCashAdvance(\'' + d.id + '\')" class="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs">Approve</button><button onclick="rejectCashAdvance(\'' + d.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Reject</button></div></td></tr>';
  });
  return h + '</tbody></table></div></div>';
}
function findEmpDed(id) { for (var i = 0; i < state.employeeDeductions.length; i++) if (state.employeeDeductions[i].id === id) return state.employeeDeductions[i]; return null; }

async function approveCashAdvance(id) {
  var d = findEmpDed(id); if (!d || !canAccessBranch(d.branchId)) return;
  if (blockOwn(d.empId)) return;
  var emp = getEmployee(d.empId);
  var types = state.deductionTypes.filter(function (t) { return t.branchId === d.branchId && t.method === 'fixed' && t.active; });
  var type = types.filter(function (t) { return /cash\s*advance/i.test(t.name); })[0] || types[0];
  if (!type) { errorDialog('No deduction type', 'Create an active "Cash Advance" fixed deduction type for this branch first (Payroll → Deduction Types).'); return; }
  var ok = await confirmDialog('Approve cash advance?', fmt$(d.balance) + ' for ' + (emp ? emp.name : '?') + ', repaid at ' + fmt$(d.amount) + ' per cutoff as "' + type.name + '".', { icon: 'question', confirmText: 'Approve' });
  if (!ok) return;
  var u = currentUser();
  d.typeId = type.id; d.pending = false; d.active = true; d.status = 'approved';
  d.startPeriodId = nextPeriodId(curPeriodId()); // money is released now; repayment starts next cutoff
  d.decidedBy = u ? u.name : null; d.decidedAt = new Date().toISOString();
  saveState();
  addLog('APPROVE', 'CashAdvance', d.id, 'Approved cash advance ' + fmt$(d.balance) + ' for ' + (emp ? emp.name : '?'), { amount: d.balance });
  toast('Cash advance approved.');
  refreshNavBadges(); renderCurrentPage();
}
async function rejectCashAdvance(id) {
  var d = findEmpDed(id); if (!d || !canAccessBranch(d.branchId)) return;
  if (blockOwn(d.empId)) return;
  var emp = getEmployee(d.empId);
  var reason = await promptDialog('Reject cash advance?', { inputType: 'textarea', label: 'Reason (shown to ' + (emp ? emp.name.split(' ')[0] : 'employee') + ')', placeholder: 'e.g. Outstanding balance must be settled first', confirmText: 'Reject request', validator: function (v) { return v && v.trim() ? null : 'Please give a reason.'; } });
  if (reason === null) return;
  var u = currentUser();
  d.pending = false; d.active = false; d.status = 'rejected'; d.decisionNote = reason.trim();
  d.decidedBy = u ? u.name : null; d.decidedAt = new Date().toISOString();
  saveState();
  addLog('REJECT', 'CashAdvance', d.id, 'Rejected cash advance for ' + (emp ? emp.name : '?'), { reason: reason });
  toast('Request rejected.', 'red');
  refreshNavBadges(); renderCurrentPage();
}

/* =================================================================
   PAY DISPUTES — queue
   ================================================================= */
var disputeFilter = { status: 'open', category: '', search: '' };

function getDispute(id) { for (var i = 0; i < state.disputes.length; i++) if (state.disputes[i].id === id) return state.disputes[i]; return null; }

function renderDisputes() {
  document.getElementById('topbarActions').innerHTML = '<button onclick="exportDisputesCSV()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Export CSV</button>';
  var all = scopedDisputes();
  var now = Date.now(), d30 = 30 * 86400000, d90 = 90 * 86400000;
  var open = all.filter(disputeIsOpen);
  var overdue = all.filter(disputeIsOverdue);
  var awaiting = all.filter(function (d) { return d.status === 'needs_info'; });
  var closed30 = all.filter(function (d) { return (d.status === 'resolved' || d.status === 'rejected') && d.resolution && now - new Date(d.resolution.at).getTime() < d30; });
  var credited30 = 0, totalHrs = 0;
  closed30.forEach(function (d) { credited30 += (d.resolution.amount || 0); totalHrs += (new Date(d.resolution.at) - new Date(d.createdAt)) / 3600000; });
  var avgRes = closed30.length ? totalHrs / closed30.length : 0;

  var html = '<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">';
  html += statCard('Open', open.length, 'violet');
  html += statCard('Past target', overdue.length, 'red');
  html += statCard('Awaiting employee', awaiting.length, 'amber');
  html += statCard('Closed (30d)', closed30.length, 'emerald');
  html += statCard('Credited (30d)', fmt$(credited30), 'blue');
  html += statCard('Avg. resolution', closed30.length ? (avgRes < 24 ? Math.round(avgRes) + ' hrs' : (avgRes / 24).toFixed(1) + ' days') : '—', 'cyan');
  html += '</div>';

  // Root-cause insight: what are people disputing?
  var recent = all.filter(function (d) { return now - new Date(d.createdAt).getTime() < d90; });
  if (recent.length) {
    var counts = {};
    recent.forEach(function (d) { counts[d.category] = (counts[d.category] || 0) + 1; });
    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 4);
    html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 mb-5">';
    html += '<div class="flex items-baseline justify-between mb-3"><div class="font-semibold text-sm">Top dispute reasons <span class="text-xs font-normal text-slate-500">· last 90 days</span></div><div class="text-[11px] text-slate-500">Recurring reasons usually point to a process fix (e.g. biometric device, OT approvals).</div></div>';
    html += '<div class="space-y-2">';
    keys.forEach(function (k) {
      var c = getDisputeCategory(k), pct = Math.round(counts[k] / recent.length * 100);
      html += '<div class="flex items-center gap-3 text-xs"><div class="w-56 truncate">' + esc(c.label) + '</div><div class="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div class="h-full bg-violet-500 rounded-full" style="width:' + pct + '%"></div></div><div class="w-16 text-right text-slate-500">' + counts[k] + ' · ' + pct + '%</div></div>';
    });
    html += '</div></div>';
  }

  // Filters
  var list = all.slice();
  var st = disputeFilter.status;
  if (st === 'open') list = list.filter(disputeIsOpen);
  else if (st === 'overdue') list = list.filter(disputeIsOverdue);
  else if (st === 'needs_info') list = list.filter(function (d) { return d.status === 'needs_info'; });
  else if (st === 'closed') list = list.filter(function (d) { return !disputeIsOpen(d); });
  if (disputeFilter.category) list = list.filter(function (d) { return d.category === disputeFilter.category; });
  if (disputeFilter.search) {
    var s = disputeFilter.search.toLowerCase();
    list = list.filter(function (d) { var e = getEmployee(d.empId) || {}; return (d.ticketNo + ' ' + (e.name || '') + ' ' + (e.empId || '') + ' ' + (d.periodLabel || '')).toLowerCase().indexOf(s) >= 0; });
  }
  // Overdue first, then urgent, then unread, then oldest open first
  list.sort(function (a, b) {
    var ka = (disputeIsOverdue(a) ? 0 : 1) + (a.priority === 'urgent' ? 0 : 0.5), kb = (disputeIsOverdue(b) ? 0 : 1) + (b.priority === 'urgent' ? 0 : 0.5);
    if (disputeIsOpen(a) !== disputeIsOpen(b)) return disputeIsOpen(a) ? -1 : 1;
    if (ka !== kb) return ka - kb;
    return disputeIsOpen(a) ? a.createdAt.localeCompare(b.createdAt) : (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });

  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="flex flex-wrap gap-2 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<div class="inline-flex gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-800">';
  [['open', 'Open', open.length], ['overdue', 'Past target', overdue.length], ['needs_info', 'Awaiting employee', awaiting.length], ['closed', 'Closed', all.length - open.length], ['all', 'All', all.length]].forEach(function (t) {
    var on = st === t[0];
    html += '<button onclick="disputeFilter.status=\'' + t[0] + '\';renderDisputes()" class="px-3 py-1 rounded-md text-xs font-medium ' + (on ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400') + '">' + t[1] + ' <span class="text-slate-400">' + t[2] + '</span></button>';
  });
  html += '</div>';
  html += '<div class="relative flex-1 min-w-[180px] max-w-xs"><input id="dspSearch" type="text" placeholder="Ticket, employee, period…" value="' + esc(disputeFilter.search) + '" oninput="disputeFilter.search=this.value;renderDisputes();var el=document.getElementById(\'dspSearch\');el.focus();el.setSelectionRange(el.value.length,el.value.length)" class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"><svg class="ico absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></div>';
  html += '<select onchange="disputeFilter.category=this.value;renderDisputes()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All reasons</option>';
  DISPUTE_CATEGORIES.forEach(function (c) { html += '<option value="' + c.id + '"' + (disputeFilter.category === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>'; });
  html += '</select></div>';

  if (!list.length) {
    html += emptyState('⚑', all.length ? 'No disputes match these filters' : 'No pay disputes yet — employees file them from the Employee Portal');
  } else {
    var showBranch = isAdmin() && getBranchContext() === 'all';
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[1050px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
    html += '<th class="px-4 py-2.5 text-left">Ticket</th><th class="px-4 py-2.5 text-left">Employee</th>' + (showBranch ? '<th class="px-4 py-2.5 text-left">Branch</th>' : '') + '<th class="px-4 py-2.5 text-left">Period</th><th class="px-4 py-2.5 text-left">Issue</th><th class="px-4 py-2.5 text-right">Claimed</th><th class="px-4 py-2.5 text-left">Status</th><th class="px-4 py-2.5 text-left">Response target</th><th class="px-4 py-2.5 text-left">Updated</th><th class="px-4 py-2.5"></th></tr></thead><tbody>';
    list.forEach(function (d) {
      var e = getEmployee(d.empId) || { name: '?', empId: '' };
      var c = getDisputeCategory(d.category);
      var unread = disputeUnreadFor(d, 'staff');
      var sla;
      if (!disputeIsOpen(d)) sla = '<span class="text-slate-400">—</span>';
      else if (d.status === 'needs_info') sla = '<span class="text-violet-600 text-xs">Paused</span>';
      else if (disputeIsOverdue(d)) sla = '<span class="text-red-600 font-semibold text-xs">Overdue ' + relTime(d.dueAt).replace(' ago', '') + '</span>';
      else sla = '<span class="text-xs text-slate-600 dark:text-slate-400">Due ' + relTime(d.dueAt) + '</span>';
      html += '<tr onclick="openDisputeDetail(\'' + d.id + '\')" class="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex items-center gap-2">' + (unread ? '<span class="w-2 h-2 rounded-full bg-blue-600" title="' + unread + ' new"></span>' : '<span class="w-2"></span>') + '<span class="font-mono text-xs font-medium whitespace-nowrap">' + esc(d.ticketNo) + '</span>' + (d.priority === 'urgent' ? '<span class="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300">Urgent</span>' : '') + (d.appealed ? '<span class="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Appeal</span>' : '') + '</div></td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="text-xs font-medium">' + esc(e.name) + '</div><div class="text-[10px] text-slate-500">' + esc(e.empId) + '</div></td>';
      if (showBranch) html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + esc(getBranchName(d.branchId)) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + esc(d.periodLabel) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="text-xs">' + esc(c.label) + '</div><div class="text-[10px] text-slate-500 truncate max-w-[220px]">' + esc(d.lineLabel || '') + '</div></td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right font-semibold">' + (d.claimAmount != null ? fmt$(d.claimAmount) : '<span class="text-slate-400 font-normal">—</span>') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">' + disputeStatusBadge(d.status, true) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">' + sla + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + relTime(d.updatedAt) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (d.corrections && disputeIsOpen(d) ? '<button onclick="event.stopPropagation();dspApproveTimesheet(\'' + d.id + '\')" class="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap" title="Apply the requested punches to the timesheet">Approve</button>' : '') + '</td></tr>';
    });
    html += '</tbody></table></div>';
  }
  html += '</div>';
  document.getElementById('contentInner').innerHTML = html;
}

/* =================================================================
   PAY DISPUTES — review workspace
   ================================================================= */
var openDisputeId = null;
var staffDraftFiles = [];
var dspPicked = {}; // timesheet days un-ticked by the reviewer (date → false)

function openDisputeDetail(id) {
  var d = getDispute(id);
  if (!d || !canAccessBranch(d.branchId)) { toast('Access denied.', 'red'); return; }
  openDisputeId = id;
  staffDraftFiles = [];
  dspPicked = {};
  d.staffLastSeen = new Date().toISOString();
  saveState();
  renderDisputeDetail();
  openModal('modalDispute');
  refreshNavBadges();
}
function closeDisputeDetail() {
  openDisputeId = null;
  closeModal('modalDispute');
  if (currentPage === 'disputes') renderDisputes();
}
function refreshOpenDisputeModal() {
  if (!openDisputeId) return;
  var el = document.getElementById('modalDispute');
  if (!el || el.classList.contains('hidden')) { openDisputeId = null; return; }
  var draft = document.getElementById('dspReply');
  var keep = draft ? draft.value : '';
  renderDisputeDetail();
  var nd = document.getElementById('dspReply'); if (nd) nd.value = keep;
}

function renderDisputeDetail() {
  var d = getDispute(openDisputeId); if (!d) return;
  var emp = getEmployee(d.empId) || { name: '?', empId: '', branchId: d.branchId };
  var c = getDisputeCategory(d.category);
  var isOpen = disputeIsOpen(d);

  // Header
  var hh = '<div class="flex flex-wrap items-center gap-2"><span class="font-mono text-sm font-bold">' + esc(d.ticketNo) + '</span>' + disputeStatusBadge(d.status, true);
  if (d.priority === 'urgent') hh += '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300">Urgent</span>';
  if (d.appealed) hh += '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Appeal</span>';
  if (disputeIsOverdue(d)) hh += '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-600 text-white">Past target</span>';
  hh += '</div><div class="text-xs text-slate-500 mt-1 truncate">' + esc(emp.name) + ' · ' + esc(emp.empId) + ' · ' + esc(getBranchName(d.branchId)) + ' · ' + esc(d.periodLabel) + '</div>';
  document.getElementById('dspHeader').innerHTML = hh;

  var h = '<div class="grid grid-cols-1 lg:grid-cols-5 gap-0">';

  /* ---------- LEFT: claim + conversation ---------- */
  h += '<div class="lg:col-span-3 p-5 lg:border-r border-slate-200 dark:border-slate-800">';
  h += '<div class="mb-4">' + disputeStepper(d) + '</div>';

  if (d.corrections && d.corrections.length) h += dspCorrectionsBlock(d, emp, isOpen);
  else {
    h += '<div class="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden mb-4">';
    h += '<div class="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between"><div class="text-sm font-semibold">' + esc(c.label) + '</div><div class="text-[11px] text-slate-500">Filed ' + fmtDateTime(d.createdAt) + '</div></div>';
    h += '<div class="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 text-center">';
    h += '<div class="p-3"><div class="text-[10px] uppercase tracking-wider text-slate-500">On payslip</div><div class="text-base font-semibold mt-0.5">' + (d.amountShown != null ? fmt$(d.amountShown) : '—') + '</div><div class="text-[10px] text-slate-500 truncate">' + esc(d.lineLabel || '—') + '</div></div>';
    h += '<div class="p-3"><div class="text-[10px] uppercase tracking-wider text-slate-500">Employee expects</div><div class="text-base font-semibold mt-0.5">' + (d.amountExpected != null ? fmt$(d.amountExpected) : '<span class="text-slate-400">Not sure</span>') + '</div></div>';
    h += '<div class="p-3 bg-violet-50 dark:bg-violet-950/30"><div class="text-[10px] uppercase tracking-wider text-violet-700 dark:text-violet-300">Claimed owed</div><div class="text-base font-bold text-violet-700 dark:text-violet-300 mt-0.5">' + (d.claimAmount != null ? fmt$(d.claimAmount) : '—') + '</div></div>';
    h += '</div>';
    if (d.affectedDates && d.affectedDates.length) {
      h += '<div class="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs"><span class="text-slate-500">Affected dates:</span> ' + d.affectedDates.map(function (x) { return '<span class="inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-mono text-[11px] mr-1">' + fmtDate(x) + '</span>'; }).join('') + '</div>';
    }
    h += '</div>';
  }
  // Conversation
  h += '<div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Conversation & history</div>';
  h += '<div class="space-y-3 mb-4">';
  h += dspBubble({ from: 'employee', authorName: emp.name, text: d.description, ts: d.createdAt, attachments: d.attachments }, emp);
  (d.messages || []).forEach(function (m) { h += dspBubble(m, emp); });
  h += '</div>';

  // Composer
  if (d.status !== 'withdrawn') {
    h += '<div class="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-3">';
    h += '<textarea id="dspReply" rows="3" placeholder="Reply to ' + esc(emp.name.split(' ')[0]) + ', or write an internal note…" class="w-full bg-transparent text-sm focus:outline-none resize-y"></textarea>';
    h += '<div id="dspFiles" class="flex flex-wrap gap-1.5 mb-2">' + staffDraftFiles.map(function (f, i) { return '<span class="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">' + esc(f.name) + ' <button onclick="staffDraftFiles.splice(' + i + ',1);refreshOpenDisputeModal()" class="text-red-500">✕</button></span>'; }).join('') + '</div>';
    h += '<div class="flex flex-wrap items-center gap-2 justify-between">';
    h += '<div class="flex items-center gap-3"><label class="text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-4 decoration-slate-300">Attach file<input type="file" accept="image/*,application/pdf" multiple class="hidden" onchange="dspAddFiles(this)"></label>';
    h += '<label class="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 cursor-pointer"><input type="checkbox" id="dspInternal" class="rounded"> Internal note (employee won\'t see)</label></div>';
    h += '<div class="flex gap-2">';
    if (isOpen) h += '<button onclick="dspSend(\'needs_info\')" class="px-3 py-1.5 rounded-lg border border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300 text-xs font-medium hover:bg-violet-50 dark:hover:bg-violet-950/30" title="Send and pause the clock until the employee replies">Ask for info</button>';
    h += '<button onclick="dspSend()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Send</button>';
    h += '</div></div></div>';
  }
  h += '</div>';

  /* ---------- RIGHT: decision + evidence ---------- */
  h += '<div class="lg:col-span-2 p-5 bg-slate-50/60 dark:bg-slate-900">';

  // Decision panel
  h += '<div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 mb-4">';
  if (isOpen) {
    h += '<div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Decision</div>';
    h += '<div class="text-xs text-slate-500 mb-3">' + (d.assignedTo ? 'Handled by <strong class="text-slate-800 dark:text-slate-200">' + esc(d.assignedTo.name) + '</strong>' : 'Not yet assigned') + ' · ' + (d.status === 'needs_info' ? 'clock paused — waiting on employee' : 'respond ' + (disputeIsOverdue(d) ? '<span class="text-red-600 font-semibold">overdue since ' + fmtDateTime(d.dueAt) + '</span>' : 'by ' + fmtDateTime(d.dueAt))) + '</div>';
    if (d.status === 'submitted' || !d.assignedTo) h += '<button onclick="dspStartReview()" class="w-full mb-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Take ownership & start review</button>';
    if (d.corrections) h += '<button onclick="dspApproveTimesheet()" class="w-full mb-2 px-3 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">Approve & update timesheet</button><button onclick="dspReject()" class="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-red-300 dark:border-red-900 text-red-600 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30">Not approved</button>';
    else h += '<div class="grid grid-cols-2 gap-2"><button onclick="dspApprove()" class="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">Approve & correct</button><button onclick="dspReject()" class="px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-red-300 dark:border-red-900 text-red-600 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30">Not approved</button></div>';
  } else {
    var r = d.resolution;
    if (d.status === 'withdrawn') h += '<div class="text-sm">Withdrawn by the employee on ' + fmtDateTime(d.updatedAt) + '.</div>';
    else if (r) {
      var good = r.outcome !== 'rejected';
      h += '<div class="text-[10px] font-bold uppercase tracking-wider ' + (good ? 'text-emerald-600' : 'text-red-600') + ' mb-1">' + (r.outcome === 'approved' ? 'Approved in full' : r.outcome === 'partial' ? 'Partially approved' : 'Not approved') + '</div>';
      if (good) h += '<div class="text-2xl font-bold text-emerald-600">' + (r.amount > 0 ? fmt$(r.amount) : (r.appliedDates ? r.appliedDates.length + ' day' + (r.appliedDates.length > 1 ? 's' : '') + ' updated' : fmt$(0))) + '</div><div class="text-xs text-slate-500 mb-2">' + (r.amount > 0 ? 'credited on ' + esc(periodLabelById(r.targetPeriodId)) + ' payroll' : (r.appliedDates ? 'timesheet corrected · payslip recalculates' : 'records corrected, no separate credit')) + '</div>';
      h += '<div class="text-xs bg-slate-50 dark:bg-slate-800 rounded-lg p-2.5 whitespace-pre-wrap">' + esc(r.note) + '</div>';
      h += '<div class="text-[11px] text-slate-500 mt-2">' + esc(r.by) + ' · ' + fmtDateTime(r.at) + '</div>';
      if (d.rating) h += '<div class="text-xs mt-2">Employee feedback: ' + (d.rating === 'up' ? 'satisfied' : 'not satisfied') + '</div>';
    }
    if (d.status !== 'withdrawn') h += '<button onclick="dspReopen()" class="w-full mt-3 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Reopen</button>';
  }
  h += '</div>';

  // Payslip evidence
  var ps = getPayslip(emp, d.periodId);
  if (ps) {
    var live = computePay(emp, ps.period, empAttendanceInPeriod(emp.id, ps.period));
    h += '<div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 mb-4">';
    h += '<div class="flex items-center justify-between mb-2"><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payslip · ' + esc(ps.period.label) + '</div><span class="text-[10px] px-2 py-0.5 rounded-full ' + (ps.final ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300') + '">' + (ps.final ? 'Finalized' : 'Preliminary') + '</span></div>';
    payslipLines(ps.p).forEach(function (L) {
      var hit = L.key === d.lineKey;
      h += '<div class="flex justify-between gap-2 py-1 text-xs ' + (L.kind === 'total' ? 'font-bold border-t border-slate-200 dark:border-slate-800 mt-1 pt-2' : '') + (hit ? ' bg-violet-100 dark:bg-violet-950/50 -mx-2 px-2 rounded font-semibold' : '') + '"><span class="truncate">' + (hit ? '<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1.5 align-middle"></span>' : '') + esc(L.label) + '</span><span class="' + (L.kind === 'deduction' ? 'text-red-600' : '') + '">' + (L.kind === 'deduction' ? '− ' : '') + fmt$(L.amount) + '</span></div>';
    });
    if (ps.final && Math.abs(live.netPay - ps.p.netPay) > 0.005) {
      var diff = live.netPay - ps.p.netPay;
      h += '<div class="mt-3 text-[11px] rounded-lg p-2.5 ' + (diff > 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300') + '">Recomputed with today\'s records, net pay would be <strong>' + fmt$(live.netPay) + '</strong> (' + (diff > 0 ? '+' : '−') + fmt$(Math.abs(diff)) + ' vs. what was paid). Use this difference as the credit if you corrected the records.</div>';
    }
    h += '<button onclick="showPayslipForDispute()" class="mt-3 text-xs text-blue-600 dark:text-blue-400">Open full payslip →</button>';
    h += '</div>';

    // Attendance evidence
    var att = empAttendanceInPeriod(emp.id, ps.period).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var affected = {}; (d.affectedDates || []).forEach(function (x) { affected[x] = 1; });
    h += '<div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">';
    h += '<div class="flex items-center justify-between mb-2"><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Time records · ' + att.length + '</div><button onclick="dspAddAttendance()" class="text-[11px] text-blue-600 dark:text-blue-400">+ Add record</button></div>';
    if (!att.length) h += '<div class="text-xs text-slate-500">No attendance logged for this period.</div>';
    else {
      h += '<div class="max-h-64 overflow-y-auto -mx-1"><table class="w-full text-[11px]"><tbody>';
      att.forEach(function (a) {
        h += '<tr class="' + (affected[a.date] ? 'bg-amber-50 dark:bg-amber-950/30' : '') + '"><td class="px-1 py-1 font-mono">' + fmtDate(a.date) + '</td><td class="px-1 py-1">' + dayBadge(a.dayStatus) + '</td><td class="px-1 py-1 font-mono text-slate-500">' + (a.timeIn || '—') + '–' + (a.timeOut || '—') + '</td><td class="px-1 py-1 text-right">' + (a.late ? '<span class="text-amber-600">' + a.late + 'm late</span>' : '') + (a.ot ? ' <span class="text-emerald-600">' + a.ot + 'h OT</span>' : '') + '</td><td class="px-1 py-1 text-right"><button onclick="editAttendance(\'' + a.id + '\')" class="text-blue-600 dark:text-blue-400">Edit</button></td></tr>';
      });
      h += '</tbody></table></div>';
    }
    var missing = (d.affectedDates || []).filter(function (x) { return !att.some(function (a) { return a.date === x; }); });
    if (missing.length) h += '<div class="mt-2 text-[11px] text-amber-700 dark:text-amber-400">No record for: ' + missing.map(fmtDate).join(', ') + '</div>';
    h += '</div>';
  }
  h += '</div></div>';
  document.getElementById('dspBody').innerHTML = h;
}

function dspBubble(m, emp) {
  if (m.from === 'system') {
    return '<div class="flex items-center gap-2 text-[11px] text-slate-500"><div class="flex-1 h-px bg-slate-200 dark:bg-slate-800"></div><span>' + esc(m.text) + ' · ' + esc(m.authorName || '') + ' · ' + fmtDateTime(m.ts) + '</span><div class="flex-1 h-px bg-slate-200 dark:bg-slate-800"></div></div>';
  }
  var mine = m.from === 'staff';
  var cls = m.internal ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900' : (mine ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800');
  return '<div class="flex ' + (mine ? 'justify-end' : '') + '"><div class="max-w-[85%]">' +
    '<div class="text-[10px] text-slate-500 mb-1 ' + (mine ? 'text-right' : '') + '">' + esc(m.authorName || (mine ? 'Payroll' : emp.name)) + (m.internal ? ' · <span class="text-amber-600 font-semibold">internal note</span>' : '') + ' · ' + fmtDateTime(m.ts) + '</div>' +
    '<div class="rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ' + cls + '">' + esc(m.text || '') + '</div>' + attachmentChips(m.attachments) + '</div></div>';
}

async function dspAddFiles(input) {
  var files = Array.prototype.slice.call(input.files || []);
  input.value = '';
  for (var i = 0; i < files.length; i++) {
    if (staffDraftFiles.length >= DISPUTE_MAX_FILES) { toast('Up to ' + DISPUTE_MAX_FILES + ' files per message.', 'amber'); break; }
    try { staffDraftFiles.push(await readAttachment(files[i])); } catch (e) { toast(e.message, 'red'); }
  }
  refreshOpenDisputeModal();
}

function staffName() { var u = currentUser(); return u ? u.name : 'Payroll'; }

function dspSend(nextStatus) {
  var d = getDispute(openDisputeId); if (!d) return;
  var ta = document.getElementById('dspReply');
  var text = (ta ? ta.value : '').trim();
  var internal = document.getElementById('dspInternal') && document.getElementById('dspInternal').checked;
  if (!text && !staffDraftFiles.length) { toast('Write a message first.', 'amber'); return; }
  if (nextStatus === 'needs_info' && internal) { toast('An information request must be visible to the employee — untick "Internal note".', 'amber'); return; }
  var u = currentUser();
  d.messages.push({ id: uid(), from: 'staff', authorId: u ? u.id : null, authorName: staffName(), text: text, internal: !!internal, ts: new Date().toISOString(), attachments: staffDraftFiles.slice() });
  if (!d.assignedTo && u) d.assignedTo = { id: u.id, name: u.name };
  if (nextStatus === 'needs_info') {
    d.status = 'needs_info';
    disputePushEvent(d, 'Information requested from employee', staffName());
  } else if (!internal && d.status === 'submitted') {
    d.status = 'in_review';
  }
  d.updatedAt = new Date().toISOString();
  d.staffLastSeen = d.updatedAt;
  staffDraftFiles = [];
  if (!saveState()) { d.messages.pop(); return; }
  addLog('UPDATE', 'Dispute', d.id, (internal ? 'Internal note on ' : (nextStatus === 'needs_info' ? 'Requested info on ' : 'Replied to ')) + d.ticketNo, { ticket: d.ticketNo });
  if (ta) ta.value = '';
  toast(internal ? 'Note saved.' : (nextStatus === 'needs_info' ? 'Sent — waiting on employee.' : 'Reply sent.'));
  renderDisputeDetail(); refreshNavBadges();
}

function dspStartReview() {
  var d = getDispute(openDisputeId); if (!d) return;
  var u = currentUser();
  d.assignedTo = u ? { id: u.id, name: u.name } : null;
  if (d.status === 'submitted') d.status = 'in_review';
  disputePushEvent(d, 'Review started', staffName());
  saveState();
  addLog('UPDATE', 'Dispute', d.id, 'Started review of ' + d.ticketNo, { ticket: d.ticketNo });
  renderDisputeDetail(); refreshNavBadges();
}

async function dspApprove() {
  var d = getDispute(openDisputeId); if (!d) return;
  if (blockOwn(d.empId)) return;
  var emp = getEmployee(d.empId);
  var periods = openPeriodsForBranch(d.branchId);
  if (!periods.length) { errorDialog('No open payroll period', 'The next payroll periods are already finalized for this branch.'); return; }
  var ps = getPayslip(emp, d.periodId);
  var suggested = d.claimAmount > 0 ? d.claimAmount : 0;
  if (ps && ps.final) {
    var live = computePay(emp, ps.period, empAttendanceInPeriod(emp.id, ps.period));
    var diff = Math.round((live.netPay - ps.p.netPay) * 100) / 100;
    if (diff > 0) suggested = diff;
  }
  var periodOpts = periods.map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + '</option>'; }).join('');
  var inputCls = 'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900';
  var r = await Swal.fire({
    title: 'Approve ' + d.ticketNo,
    html:
      '<div class="text-left text-sm space-y-3">' +
      '<div class="text-xs text-slate-500">Claimed: <strong>' + (d.claimAmount != null ? fmt$(d.claimAmount) : 'not specified') + '</strong>' + (ps && ps.final ? ' · Payroll for ' + esc(ps.period.label) + ' is finalized, so any amount owed is paid as a credit on a later payroll.' : '') + '</div>' +
      '<div><label class="block text-[13px] font-medium mb-1">Amount to credit (' + cur$() + ')</label><input id="swAmt" type="number" min="0" step="0.01" value="' + suggested.toFixed(2) + '" class="' + inputCls + '"><div class="text-[11px] text-slate-500 mt-1">Use 0 if you corrected the records directly on a payroll that is not yet finalized.</div></div>' +
      '<div><label class="block text-[13px] font-medium mb-1">Credit on payroll</label><select id="swPer" class="' + inputCls + '">' + periodOpts + '</select></div>' +
      '<div><label class="block text-[13px] font-medium mb-1">Message to ' + esc(emp ? emp.name.split(' ')[0] : 'employee') + ' *</label><textarea id="swNote" rows="3" class="' + inputCls + '" placeholder="What you found and what was corrected"></textarea></div>' +
      '</div>',
    showCancelButton: true, confirmButtonText: 'Approve', confirmButtonColor: '#26ad69', reverseButtons: true, focusConfirm: false,
    preConfirm: function () {
      var amt = parseFloat(document.getElementById('swAmt').value);
      var note = document.getElementById('swNote').value.trim();
      if (isNaN(amt) || amt < 0) { Swal.showValidationMessage('Enter an amount of 0 or more.'); return false; }
      if (!note) { Swal.showValidationMessage('Tell the employee what was decided.'); return false; }
      return { amount: Math.round(amt * 100) / 100, periodId: document.getElementById('swPer').value, note: note };
    }
  });
  if (!r.isConfirmed) return;
  var v = r.value, u = currentUser(), now = new Date().toISOString();
  var outcome = (d.claimAmount != null && d.claimAmount > 0 && v.amount + 0.005 < d.claimAmount) ? 'partial' : 'approved';
  var adjId = null;
  if (v.amount > 0) {
    adjId = uid();
    state.adjustments.push({ id: adjId, empId: d.empId, branchId: d.branchId, periodId: v.periodId, amount: v.amount, label: 'Pay correction ' + d.ticketNo, disputeId: d.id, status: 'scheduled', createdAt: now, createdBy: u ? u.name : null });
  }
  d.status = 'resolved';
  d.resolution = { outcome: outcome, amount: v.amount, targetPeriodId: v.periodId, note: v.note, by: staffName(), at: now, adjustmentId: adjId };
  d.messages.push({ id: uid(), from: 'staff', authorName: staffName(), text: v.note, internal: false, ts: now });
  disputePushEvent(d, (outcome === 'partial' ? 'Partially approved' : 'Approved') + (v.amount > 0 ? ' — ' + fmt$(v.amount) + ' credit on ' + periodLabelById(v.periodId) : ''), staffName());
  d.staffLastSeen = now;
  saveState();
  addLog('APPROVE', 'Dispute', d.id, 'Approved ' + d.ticketNo + ' for ' + (emp ? emp.name : '?') + (v.amount > 0 ? ' (' + fmt$(v.amount) + ' credit)' : ''), { ticket: d.ticketNo, amount: v.amount, period: periodLabelById(v.periodId) });
  toast('Dispute approved.');
  renderDisputeDetail(); refreshNavBadges();
}

async function dspReject() {
  var d = getDispute(openDisputeId); if (!d) return;
  if (blockOwn(d.empId)) return;
  var emp = getEmployee(d.empId);
  var reason = await promptDialog('Not approve ' + d.ticketNo + '?', { inputType: 'textarea', label: 'Explain to ' + (emp ? emp.name.split(' ')[0] : 'the employee') + ' why the payslip is correct', placeholder: 'e.g. Biometric logs show time-in at 08:42; 42 minutes late is correct.', confirmText: 'Send decision', validator: function (v) { return v && v.trim().length >= 10 ? null : 'Please give a clear explanation (10+ characters).'; } });
  if (reason === null) return;
  var now = new Date().toISOString();
  d.status = 'rejected';
  d.resolution = { outcome: 'rejected', amount: 0, targetPeriodId: null, note: reason.trim(), by: staffName(), at: now };
  d.messages.push({ id: uid(), from: 'staff', authorName: staffName(), text: reason.trim(), internal: false, ts: now });
  disputePushEvent(d, 'Not approved', staffName());
  d.staffLastSeen = now;
  saveState();
  addLog('REJECT', 'Dispute', d.id, 'Did not approve ' + d.ticketNo + ' for ' + (emp ? emp.name : '?'), { ticket: d.ticketNo });
  toast('Decision sent.', 'amber');
  renderDisputeDetail(); refreshNavBadges();
}

async function dspReopen() {
  var d = getDispute(openDisputeId); if (!d) return;
  var adj = d.resolution && d.resolution.adjustmentId ? state.adjustments.filter(function (a) { return a.id === d.resolution.adjustmentId; })[0] : null;
  var msg = 'The dispute goes back to "In review".';
  if (adj && adj.status === 'scheduled') msg += ' The scheduled ' + fmt$(adj.amount) + ' credit will be cancelled.';
  if (adj && adj.status === 'paid') msg += ' The ' + fmt$(adj.amount) + ' credit was already paid and stays on record.';
  if (d.resolution && d.resolution.appliedDates) msg += ' Timesheet changes already applied stay as they are; edit them on the Timesheets page if needed.';
  var ok = await confirmDialog('Reopen ' + d.ticketNo + '?', msg, { confirmText: 'Reopen' });
  if (!ok) return;
  if (adj && adj.status === 'scheduled') adj.status = 'void';
  d.status = 'in_review';
  d.dueAt = disputeDueAt(new Date().toISOString());
  disputePushEvent(d, 'Reopened', staffName());
  saveState();
  addLog('UPDATE', 'Dispute', d.id, 'Reopened ' + d.ticketNo, { ticket: d.ticketNo });
  renderDisputeDetail(); refreshNavBadges();
}

/* =================================================================
   TIMESHEET CORRECTIONS
   ================================================================= */
function findAttendance(empId, date, attId) {
  for (var i = 0; i < state.attendance.length; i++) { var a = state.attendance[i]; if (attId && a.id === attId) return a; }
  for (var j = 0; j < state.attendance.length; j++) { var b = state.attendance[j]; if (b.empId === empId && b.date === date) return b; }
  return null;
}
function dspCorrectionsBlock(d, emp, isOpen) {
  var period = getPeriodById(d.periodId);
  var applied = (d.resolution && d.resolution.appliedDates) || [];
  var h = '<div class="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden mb-4">';
  h += '<div class="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2"><div class="text-sm font-semibold">Timesheet correction' + (d.reason ? ' <span class="font-normal text-slate-500">· ' + esc(tsReasonLabel(d.reason)) + '</span>' : '') + '</div><div class="text-[11px] text-slate-500">Filed ' + fmtDateTime(d.createdAt) + '</div></div>';
  h += '<table class="w-full text-xs"><thead class="text-[10px] uppercase tracking-wider text-slate-500"><tr>' + (isOpen ? '<th class="pl-4 py-2 w-6"></th>' : '') + '<th class="px-3 py-2 text-left">Day</th><th class="px-3 py-2 text-left">On timesheet now</th><th class="px-3 py-2 text-left">Requested</th><th class="px-3 py-2 text-right">Late / UT</th></tr></thead><tbody>';
  d.corrections.forEach(function (c) {
    var rec = findAttendance(d.empId, c.date, c.attId);
    var next = correctedEntry(emp, rec, c.after, c.date);
    var on = dspPicked[c.date] !== false;
    h += '<tr class="border-t border-slate-100 dark:border-slate-800 ' + (isOpen && !on ? 'opacity-40' : '') + '">';
    if (isOpen) h += '<td class="pl-4 py-2"><input type="checkbox" class="rounded" ' + (on ? 'checked' : '') + ' onchange="dspPicked[\'' + c.date + '\']=this.checked;refreshOpenDisputeModal()" title="Include this day"></td>';
    h += '<td class="px-3 py-2 font-medium whitespace-nowrap">' + weekdayOf(c.date) + ' ' + fmtDate(c.date).replace(/, \d{4}$/, '') + '</td>';
    h += '<td class="px-3 py-2 font-mono text-slate-500">' + fmtPunches(rec) + '</td>';
    h += '<td class="px-3 py-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">' + fmtPunches(c.after) + (applied.indexOf(c.date) >= 0 ? ' <span class="font-sans text-[10px]">✓ applied</span>' : '') + '</td>';
    h += '<td class="px-3 py-2 text-right whitespace-nowrap">' + ((rec && (rec.late || rec.ut)) || next.late || next.ut ? '<span class="text-slate-400 line-through">' + (rec ? (rec.late || 0) + 'm/' + (rec.ut || 0) + 'm' : '—') + '</span> → ' + next.late + 'm/' + next.ut + 'm' : '—') + '</td></tr>';
  });
  h += '</tbody></table>';
  if (isOpen && period) {
    var picked = d.corrections.filter(function (c) { return dspPicked[c.date] !== false; });
    var info = dspTimesheetCredit(d, emp, picked);
    h += '<div class="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs bg-white dark:bg-slate-900">';
    if (info.final) h += 'Payroll for ' + esc(period.label) + ' is finalized. Approving adds <strong class="text-emerald-600">' + fmt$(info.credit) + '</strong> as a credit on the next open payroll.';
    else h += 'Payroll for ' + esc(period.label) + ' is still open. Approving updates the timesheet and the payslip recalculates (<strong class="' + (info.diff >= 0 ? 'text-emerald-600' : 'text-amber-600') + '">' + (info.diff >= 0 ? '+' : '−') + fmt$(Math.abs(info.diff)) + '</strong> net).';
    h += '</div>';
  }
  return h + '</div>';
}
function dspTimesheetCredit(d, emp, picked) {
  var period = getPeriodById(d.periodId);
  var final = isPeriodFinalized(d.branchId, d.periodId);
  var imp = correctionImpact(emp, period, picked);
  if (!final) return { final: false, credit: 0, diff: imp.diff };
  var ps = getPayslip(emp, d.periodId);
  var credit = Math.round((imp.after.netPay - ps.p.netPay) * 100) / 100;
  return { final: true, credit: credit > 0 ? credit : 0, diff: credit };
}

/* Approve a timesheet correction: write the punches, credit any
   difference on a finalized payroll, and tell the employee. */
async function dspApproveTimesheet(id) {
  var d = getDispute(id || openDisputeId);
  if (!d || !d.corrections || !disputeIsOpen(d)) return;
  if (!canAccessBranch(d.branchId)) { toast('Access denied.', 'red'); return; }
  if (blockOwn(d.empId)) return;
  var emp = getEmployee(d.empId); if (!emp) return;
  var fromModal = !id || id === openDisputeId;
  var picked = d.corrections.filter(function (c) { return !fromModal || dspPicked[c.date] !== false; });
  if (!picked.length) { toast('Tick at least one day to approve.', 'amber'); return; }
  var info = dspTimesheetCredit(d, emp, picked);
  var targets = openPeriodsForBranch(d.branchId);
  if (info.credit > 0 && !targets.length) { errorDialog('No open payroll period', 'The next payroll periods are already finalized for this branch, so the credit has nowhere to go.'); return; }
  var dayTxt = picked.map(function (c) { return fmtDate(c.date).replace(/, \d{4}$/, ''); }).join(', ');
  var msg = 'Approved. Your timesheet for ' + dayTxt + ' is updated.' + (info.credit > 0 ? ' ' + fmt$(info.credit) + ' will be added to your ' + targets[0].label + ' pay.' : '');
  var inputCls = 'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900';
  var r = await Swal.fire({
    title: 'Approve ' + d.ticketNo + '?',
    html: '<div class="text-left text-sm space-y-3"><div class="text-xs text-slate-600">' + esc(emp.name) + ' · ' + picked.length + ' day' + (picked.length > 1 ? 's' : '') + ': ' + picked.map(function (c) { return esc(fmtDate(c.date).replace(/, \d{4}$/, '')) + ' → ' + esc(c.after.timeIn + '–' + c.after.timeOut) + (c.after.ot ? ' +' + c.after.ot + 'h OT' : ''); }).join('; ') + '</div>' +
      (info.final ? '<div class="text-xs text-emerald-700">Credit on ' + esc(targets[0] ? targets[0].label : '') + ': <strong>' + fmt$(info.credit) + '</strong></div>' : '') +
      '<div><label class="block text-[13px] font-medium mb-1">Message to ' + esc(emp.name.split(' ')[0]) + '</label><textarea id="swNote" rows="3" class="' + inputCls + '">' + esc(msg) + '</textarea></div></div>',
    showCancelButton: true, confirmButtonText: 'Approve & update', confirmButtonColor: '#26ad69', reverseButtons: true, focusConfirm: true,
    preConfirm: function () { var n = document.getElementById('swNote').value.trim(); if (!n) { Swal.showValidationMessage('Add a short message for the employee.'); return false; } return n; }
  });
  if (!r.isConfirmed) return;
  var note = r.value, u = currentUser(), now = new Date().toISOString();

  picked.forEach(function (c) {
    var rec = findAttendance(d.empId, c.date, c.attId);
    var entry = correctedEntry(emp, rec, c.after, c.date);
    entry.notes = ((rec && rec.notes) ? rec.notes + ' · ' : '') + 'Corrected via ' + d.ticketNo;
    entry.updatedAt = now;
    if (rec) {
      for (var i = 0; i < state.attendance.length; i++) if (state.attendance[i].id === rec.id) state.attendance[i] = entry;
    } else {
      entry.id = uid(); entry.createdAt = now; entry.source = 'correction';
      state.attendance.push(entry);
    }
  });
  var adjId = null;
  if (info.credit > 0) {
    adjId = uid();
    state.adjustments.push({ id: adjId, empId: d.empId, branchId: d.branchId, periodId: targets[0].id, amount: info.credit, label: 'Timesheet correction ' + d.ticketNo, disputeId: d.id, status: 'scheduled', createdAt: now, createdBy: u ? u.name : null });
  }
  if (!d.assignedTo && u) d.assignedTo = { id: u.id, name: u.name };
  d.status = 'resolved';
  d.resolution = { outcome: picked.length < d.corrections.length ? 'partial' : 'approved', amount: info.credit, targetPeriodId: info.credit > 0 ? targets[0].id : null, note: note, by: staffName(), at: now, adjustmentId: adjId, appliedDates: picked.map(function (c) { return c.date; }) };
  d.messages.push({ id: uid(), from: 'staff', authorName: staffName(), text: note, internal: false, ts: now });
  disputePushEvent(d, 'Approved — timesheet updated (' + picked.length + ' day' + (picked.length > 1 ? 's' : '') + ')' + (info.credit > 0 ? ', ' + fmt$(info.credit) + ' credit' : ''), staffName());
  d.staffLastSeen = now;
  if (!saveState()) return;
  addLog('APPROVE', 'Dispute', d.id, 'Approved timesheet correction ' + d.ticketNo + ' for ' + emp.name + ' (' + dayTxt + ')', { ticket: d.ticketNo, days: picked.length, credit: info.credit });
  toast('Timesheet updated · ' + d.ticketNo);
  if (openDisputeId === d.id) renderDisputeDetail();
  renderCurrentPage();
}

/* Inbox shown on the Timesheets page: approve without leaving it */
function renderCorrectionInbox() {
  var list = scopedDisputes().filter(function (d) { return d.corrections && disputeIsOpen(d); })
    .sort(function (a, b) { return a.createdAt.localeCompare(b.createdAt); });
  if (!list.length) return '';
  var h = '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden mb-6">';
  h += '<div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"><div><div class="font-semibold text-sm flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>' + list.length + ' timesheet correction' + (list.length > 1 ? 's' : '') + ' from employees</div><div class="text-[11px] text-slate-500">Approving writes the requested punches to the timesheet. Pay recalculates automatically.</div></div></div>';
  list.forEach(function (d) {
    var e = getEmployee(d.empId) || { name: '?', empId: '' };
    h += '<div class="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0">';
    h += '<div class="w-44 min-w-0"><div class="text-xs font-semibold truncate">' + esc(e.name) + '</div><div class="text-[10px] text-slate-500"><span class="font-mono">' + esc(d.ticketNo) + '</span> · ' + relTime(d.createdAt) + (d.status === 'needs_info' ? ' · <span class="text-violet-600">awaiting reply</span>' : '') + '</div></div>';
    h += '<div class="flex-1 min-w-[220px] text-xs space-y-0.5">';
    d.corrections.forEach(function (c) {
      var rec = findAttendance(d.empId, c.date, c.attId);
      h += '<div><span class="inline-block w-24 font-medium">' + weekdayOf(c.date) + ' ' + fmtDate(c.date).replace(/, \d{4}$/, '') + '</span><span class="font-mono text-slate-400">' + fmtPunches(rec) + '</span> <span class="text-slate-400">→</span> <span class="font-mono font-medium text-slate-900 dark:text-slate-100">' + fmtPunches(c.after) + '</span></div>';
    });
    h += '<div class="text-[11px] text-slate-500 truncate">' + esc(d.description || '') + (d.attachments && d.attachments.length ? ' · ' + d.attachments.length + ' file' + (d.attachments.length > 1 ? 's' : '') : '') + '</div></div>';
    h += '<div class="flex gap-1.5 shrink-0"><button onclick="openDisputeDetail(\'' + d.id + '\')" class="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Review</button>' +
      '<button onclick="dspApproveTimesheet(\'' + d.id + '\')" class="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Approve</button></div>';
    h += '</div>';
  });
  return h + '</div>';
}

function showPayslipForDispute() {
  var d = getDispute(openDisputeId); if (!d) return;
  var sel = document.getElementById('globalPeriod');
  if (sel && getPeriodById(d.periodId)) sel.value = d.periodId;
  showPayslip(d.empId);
}
function dspAddAttendance() {
  var d = getDispute(openDisputeId); if (!d) return;
  openAddAttendance(d.empId);
  var dates = d.affectedDates || [];
  if (dates.length) document.getElementById('attDate').value = dates[0];
}

/* =================================================================
   EXPORT
   ================================================================= */
function exportDisputesCSV() {
  var rows = [['Ticket', 'Employee ID', 'Employee', 'Branch', 'Period', 'Category', 'Line item', 'On payslip', 'Expected', 'Claimed', 'Priority', 'Status', 'Outcome', 'Credited', 'Credit period', 'Filed', 'Resolved', 'Hours to resolve', 'Assigned to', 'Employee rating']];
  scopedDisputes().forEach(function (d) {
    var e = getEmployee(d.empId) || {};
    var r = d.resolution || {};
    var hrs = r.at ? ((new Date(r.at) - new Date(d.createdAt)) / 3600000).toFixed(1) : '';
    rows.push([d.ticketNo, e.empId || '', e.name || '', getBranchName(d.branchId), d.periodLabel, getDisputeCategory(d.category).label, d.lineLabel || '', d.amountShown, d.amountExpected, d.claimAmount, d.priority, d.status, r.outcome || '', r.amount || '', r.targetPeriodId ? periodLabelById(r.targetPeriodId) : '', d.createdAt, r.at || '', hrs, d.assignedTo ? d.assignedTo.name : '', d.rating || '']);
  });
  downloadFile('pay_disputes_' + today() + '.csv', 'text/csv', rows.map(function (r) { return r.map(csvEsc).join(','); }).join('\n'));
  addLog('EXPORT', 'Dispute', null, 'Exported pay disputes register', { rows: rows.length - 1 });
}

/* =================================================================
   SETTINGS (admin)
   ================================================================= */
function renderSettings() {
  if (!requireAdmin()) { goto('dashboard'); return; }
  var s = state.settings;
  var inp = 'w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  var portalUrl = location.href.replace(/[^/]*$/, '') + 'employee.html';
  var h = '<div class="max-w-3xl space-y-5">';
  h += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">';
  h += '<div class="font-semibold text-sm mb-4">Company</div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">';
  h += '<div class="sm:col-span-2"><label class="block text-[13px] font-medium mb-1">Company name (shown on payslips)</label><input id="setCompany" class="' + inp + '" value="' + esc(s.company || '') + '" placeholder="e.g. PcByte Computer Solutions"></div>';
  h += '<div><label class="block text-[13px] font-medium mb-1">Currency symbol</label><input id="setCurrency" maxlength="3" class="' + inp + '" value="' + esc(s.currency || '₱') + '"></div>';
  h += '</div></div>';

  h += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">';
  h += '<div class="font-semibold text-sm mb-4">Attendance & pay rules</div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">';
  h += '<div><label class="block text-[13px] font-medium mb-1">Late grace period (minutes)</label><input id="setGrace" type="number" min="0" max="60" class="' + inp + '" value="' + (parseInt(s.grace, 10) || 0) + '"><div class="text-[11px] text-slate-500 mt-1">Arrivals within the grace period are not counted as late.</div></div>';
  h += '<div><label class="block text-[13px] font-medium mb-1">Absence handling</label><select id="setAbsent" class="' + inp + '"><option value="full_day"' + (s.absentRule !== 'none' ? ' selected' : '') + '>Deduct one day\'s rate per absence</option><option value="none"' + (s.absentRule === 'none' ? ' selected' : '') + '>No deduction (unpaid day only)</option></select></div>';
  h += '</div></div>';

  h += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">';
  h += '<div class="font-semibold text-sm mb-1">Pay disputes</div><div class="text-xs text-slate-500 mb-4">Employees file disputes from the Employee Portal. These targets are shown to them, so keep them realistic.</div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4">';
  h += '<div><label class="block text-[13px] font-medium mb-1">Response target (business days)</label><input id="setSla" type="number" min="1" max="30" class="' + inp + '" value="' + (s.disputeSlaDays || 5) + '"></div>';
  h += '<div><label class="block text-[13px] font-medium mb-1">Filing window after period ends (days)</label><input id="setWindow" type="number" min="7" max="365" class="' + inp + '" value="' + (s.disputeWindowDays || 60) + '"></div>';
  h += '</div></div>';

  h += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">';
  h += '<div class="font-semibold text-sm mb-1">Employee Portal</div><div class="text-xs text-slate-500 mb-3">Employees sign in with their Employee ID and the Portal PIN set on their profile (People → Edit).</div>';
  h += '<div class="flex gap-2"><input readonly class="' + inp + ' font-mono text-xs" value="' + esc(portalUrl) + '"><button onclick="navigator.clipboard.writeText(\'' + esc(portalUrl).replace(/'/g, "\\'") + '\').then(function(){toast(\'Link copied.\')})" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium shrink-0">Copy</button><a href="employee.html" target="_blank" rel="noopener" class="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium shrink-0">Open ↗</a></div>';
  h += '</div>';

  h += '<div class="flex justify-end"><button onclick="saveSettings()" class="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">Save settings</button></div>';
  h += '</div>';
  document.getElementById('contentInner').innerHTML = h;
}
function saveSettings() {
  if (!requireAdmin()) return;
  var s = state.settings;
  var sla = parseInt(document.getElementById('setSla').value, 10);
  var win = parseInt(document.getElementById('setWindow').value, 10);
  if (!(sla >= 1 && sla <= 30)) { toast('Response target must be 1–30 business days.', 'red'); return; }
  if (!(win >= 7 && win <= 365)) { toast('Filing window must be 7–365 days.', 'red'); return; }
  s.company = document.getElementById('setCompany').value.trim();
  s.currency = document.getElementById('setCurrency').value.trim() || '₱';
  s.grace = Math.max(0, parseInt(document.getElementById('setGrace').value, 10) || 0);
  s.absentRule = document.getElementById('setAbsent').value;
  s.disputeSlaDays = sla;
  s.disputeWindowDays = win;
  saveState();
  addLog('UPDATE', 'Settings', null, 'Updated company & payroll settings', { company: s.company, grace: s.grace, absentRule: s.absentRule, disputeSlaDays: sla, disputeWindowDays: win });
  toast('Settings saved.');
  renderSettings();
}
