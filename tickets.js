/* =================================================================
   TICKETS — task ticketing system
   Queues (all open, mine, unassigned, overdue, resolved), a ticket
   drawer with the conversation and internal notes, a board you can
   drag tickets across, and insights. Data lives in state.tickets.
   Demo data is seeded once.
   ================================================================= */
var TK_STATUS = {
  open: { label: 'Open', color: 'blue' },
  in_progress: { label: 'In progress', color: 'amber' },
  waiting: { label: 'Waiting on requester', color: 'slate' },
  resolved: { label: 'Resolved', color: 'emerald' },
  closed: { label: 'Closed', color: 'slate' }
};
var TK_STAGES = ['open', 'in_progress', 'waiting', 'resolved'];
var TK_PRIORITY = {
  urgent: { label: 'Urgent', rank: 0, hours: 4 },
  high: { label: 'High', rank: 1, hours: 24 },
  normal: { label: 'Normal', rank: 2, hours: 72 },
  low: { label: 'Low', rank: 3, hours: 168 }
};
var TK_CATEGORIES = [
  { id: 'it', label: 'IT & devices' },
  { id: 'network', label: 'Network & internet' },
  { id: 'customer', label: 'Customer request' },
  { id: 'facilities', label: 'Facilities' },
  { id: 'hr', label: 'HR & people' },
  { id: 'payroll', label: 'Payroll' },
  { id: 'other', label: 'Other' }
];
var tkFilter = { q: '', pri: 'all', cat: 'all', sort: 'due', status: 'all', owner: 'all', tech: 'all' };
var tkOpenId = null, tkComposeMode = 'reply';

function tkCategoryLabel(id) { for (var i = 0; i < TK_CATEGORIES.length; i++) if (TK_CATEGORIES[i].id === id) return TK_CATEGORIES[i].label; return 'Other'; }
function tkUserName(id) { for (var i = 0; i < state.users.length; i++) if (state.users[i].id === id) return state.users[i].name; return ''; }
function tkAgents() { return state.users.filter(function (u) { return u.status !== 'inactive' && userCan('tickets', u); }); }
function tkMsgCount(t) { var n = t.thread.filter(function (x) { return x.kind !== 'event'; }).length; return n + (n === 1 ? ' message' : ' messages'); }
function tkIsDone(t) { return t.status === 'resolved' || t.status === 'closed'; }
function tkIsOverdue(t) { return !tkIsDone(t) && t.dueAt && new Date(t.dueAt).getTime() < Date.now(); }
function tkGet(id) { for (var i = 0; i < state.tickets.length; i++) if (state.tickets[i].id === id) return state.tickets[i]; return null; }
function tkScoped() {
  tkEnsureSeed();
  var ctx = getBranchContext();
  var u = currentUser();
  return state.tickets.filter(function (t) {
    if (u && u.role !== 'admin') return !t.branchId || t.branchId === u.branchId;
    return !ctx || ctx === 'all' || !t.branchId || t.branchId === ctx;
  });
}
function tkNextNo() {
  var max = 1000;
  state.tickets.forEach(function (t) { var n = parseInt(String(t.no).replace(/\D/g, ''), 10); if (n > max) max = n; });
  return 'TK-' + (max + 1);
}

/* ---------- Demo data ---------- */
function tkEnsureSeed() {
  if (!state.tickets) state.tickets = [];
  if (state.settings.tkSeeded) return;
  state.settings.tkSeeded = true;
  var rnd = seeded(7);
  var agents = tkAgents();
  var emps = state.employees.filter(function (e) { return e.status !== 'archived'; }).map(function (e) { return e.name; });
  var people = emps.length ? emps : ['Maria Santos', 'Jose Reyes', 'Ana Cruz'];
  var customers = ['Ramon Villanueva', 'Liza Mercado', 'Carlo Bautista', 'Grace Tan', 'Paolo Dizon'];
  var items = [
    ['Fiber drop at Purok 3: six subscribers offline', 'network', 'urgent', 'in_progress', 'customer', 0.2],
    ['POS terminal 2 not reading barcodes', 'it', 'high', 'open', 'staff', 0.4],
    ['Router keeps rebooting at Branch A', 'network', 'high', 'open', 'staff', 1.1],
    ['Customer wants to upgrade to Fiber 100', 'customer', 'normal', 'waiting', 'customer', 2.3],
    ['Biometric scanner not reading thumbprints', 'it', 'high', 'in_progress', 'staff', 1.6],
    ['Replace UPS battery in the server rack', 'facilities', 'normal', 'open', 'staff', 3.2],
    ['Payslip shows the wrong SSS deduction', 'payroll', 'normal', 'open', 'staff', 0.9],
    ['Install modem for new subscriber on Mabini St.', 'network', 'normal', 'in_progress', 'customer', 2.0],
    ['Set up email and POS login for the new cashier', 'it', 'low', 'open', 'staff', 4.5],
    ['Reconnect account after payment was posted', 'customer', 'urgent', 'open', 'customer', 0.1],
    ['CCTV camera 3 offline since the brownout', 'facilities', 'normal', 'waiting', 'staff', 5.0],
    ['Slow internet in the evening: ACC-10017', 'customer', 'high', 'open', 'customer', 3.8],
    ['Update the leave policy in the handbook', 'hr', 'low', 'open', 'staff', 6.2],
    ['Order thermal paper rolls for both branches', 'facilities', 'low', 'resolved', 'staff', 7.5],
    ['Website contact form not sending messages', 'it', 'normal', 'resolved', 'staff', 9.0],
    ['Aircon in the server room is leaking', 'facilities', 'high', 'resolved', 'staff', 4.0],
    ['Wrong plan on invoice INV-2026-11-0042', 'customer', 'normal', 'resolved', 'customer', 11.0],
    ['Laptop for the new technician', 'it', 'normal', 'closed', 'staff', 13.0],
    ['Move the billing printer to the front desk', 'facilities', 'low', 'resolved', 'staff', 2.6],
    ['Overtime not reflected for Dec 1–15', 'payroll', 'high', 'resolved', 'staff', 8.0]
  ];
  var now = Date.now();
  items.forEach(function (it, i) {
    var created = new Date(now - it[5] * 864e5 - rnd() * 4 * 36e5);
    var agent = (it[3] === 'open' && i % 3 === 0) ? null : agents[Math.floor(rnd() * agents.length)];
    if (i % 4 === 1 && agents[0]) agent = agents[0];
    var requester = it[4] === 'customer' ? customers[i % customers.length] : people[i % people.length];
    var due = new Date(created.getTime() + TK_PRIORITY[it[2]].hours * 36e5);
    var by = agent ? agent.name : 'System';
    var thread = [{ id: uid(), kind: 'comment', by: requester, at: created.toISOString(), text: tkSeedText(it[0]) }];
    if (agent) thread.push({ id: uid(), kind: 'event', by: by, at: new Date(created.getTime() + 15 * 6e4).toISOString(), text: 'assigned this to ' + agent.name });
    if (it[3] !== 'open' && agent) {
      thread.push({ id: uid(), kind: 'comment', by: by, at: new Date(created.getTime() + 50 * 6e4).toISOString(), text: 'Thanks, looking into it now. I will update this ticket once I know more.' });
      thread.push({ id: uid(), kind: 'event', by: by, at: new Date(created.getTime() + 55 * 6e4).toISOString(), text: 'changed status to In progress' });
    }
    if (it[3] === 'waiting') thread.push({ id: uid(), kind: 'note', by: by, at: new Date(created.getTime() + 3 * 36e5).toISOString(), text: 'Asked them for a photo and a good time to visit. Holding until they reply.' });
    var resolvedAt = null;
    if (it[3] === 'resolved' || it[3] === 'closed') {
      resolvedAt = new Date(Math.min(now - 36e5, created.getTime() + (6 + rnd() * 40) * 36e5)).toISOString();
      thread.push({ id: uid(), kind: 'comment', by: by, at: resolvedAt, text: 'Done. Please reopen this ticket if it happens again.' });
      thread.push({ id: uid(), kind: 'event', by: by, at: resolvedAt, text: 'changed status to Resolved' });
    }
    state.tickets.push({
      id: uid(), no: 'TK-' + (1001 + i), subject: it[0], description: tkSeedText(it[0]), category: it[1], priority: it[2], status: it[3],
      assigneeId: agent ? agent.id : null, requester: requester, requesterType: it[4], branchId: (state.branches[i % 2] || {}).id || null,
      createdAt: created.toISOString(), updatedAt: thread[thread.length - 1].at, dueAt: due.toISOString(), resolvedAt: resolvedAt,
      firstResponseAt: thread.length > 1 ? thread[1].at : null, thread: thread
    });
  });
  saveState();
}
function tkSeedText(subject) {
  var s = subject.toLowerCase();
  if (s.indexOf('offline') >= 0 || s.indexOf('fiber') >= 0) return 'Several subscribers in the area reported no connection since this morning. The LOS light is red on their modems.';
  if (s.indexOf('pos') >= 0) return 'The scanner beeps but nothing shows in the POS. We are typing SKUs by hand and the line is getting long.';
  if (s.indexOf('slow') >= 0) return 'Customer says speed drops below 5 Mbps every night from 7 to 11 PM. They are on Fiber 50.';
  if (s.indexOf('payslip') >= 0 || s.indexOf('overtime') >= 0) return 'The amount on my payslip does not match what I expected. Please check.';
  return 'Details: ' + subject + '. Please take a look when you can.';
}

/* ---------- Small renderers ---------- */
function tkPriorityIcon(p) {
  if (p === 'urgent') return '<span class="inline-grid place-items-center w-4 h-4 rounded-[4px] bg-red-600 text-white text-[10px] font-bold leading-none" title="Urgent">!</span>';
  var n = p === 'high' ? 3 : p === 'normal' ? 2 : 1, h = '<span class="inline-flex items-end gap-[2px] h-3.5" title="' + TK_PRIORITY[p].label + '">';
  for (var i = 1; i <= 3; i++) h += '<span class="w-[3px] rounded-[1px] ' + (i <= n ? 'bg-slate-700 dark:bg-slate-200' : 'bg-slate-300 dark:bg-slate-600') + '" style="height:' + (4 + i * 3) + 'px"></span>';
  return h + '</span>';
}
function tkStatus(t) { var s = TK_STATUS[t.status] || TK_STATUS.open; return statusDot(s.color, s.label, t.status === 'closed'); }
function tkDue(t) {
  if (tkIsDone(t)) return '<span class="text-slate-400">' + (t.resolvedAt ? shortDate(t.resolvedAt) : '—') + '</span>';
  if (!t.dueAt) return '<span class="text-slate-400">—</span>';
  var ms = new Date(t.dueAt).getTime() - Date.now(), hrs = Math.abs(ms) / 36e5;
  var txt = hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + 'm' : hrs < 48 ? Math.round(hrs) + 'h' : Math.round(hrs / 24) + 'd';
  if (ms < 0) return '<span class="text-red-600 dark:text-red-400 font-medium">' + txt + ' late</span>';
  return '<span class="' + (hrs < 8 ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-slate-600 dark:text-slate-300') + '">in ' + txt + '</span>';
}

/* ---------- Router ---------- */
function renderTickets() {
  tkEnsureSeed(); tkEnsureDispatch();
  if (currentPage === 'tk-dispatch') return renderDispatch();
  if (currentPage === 'tk-board') return renderTicketBoard();
  if (currentPage === 'tk-insights') return renderTicketInsights();
  renderTicketList();
}
function tkViewFilter(page) {
  var me = (currentUser() || {}).id;
  if (page === 'tk-mine') return function (t) { return !tkIsDone(t) && t.assigneeId === me; };
  if (page === 'tk-unassigned') return function (t) { return !tkIsDone(t) && !t.assigneeId; };
  if (page === 'tk-overdue') return tkIsOverdue;
  if (page === 'tk-closed') return tkIsDone;
  return function (t) { return !tkIsDone(t); };
}
function tkNewBtn() {
  return '<button onclick="openNewTicket()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'New ticket</button>';
}

/* ---------- Queue list ---------- */
function renderTicketList() {
  setTopbarActions(tkNewBtn());
  var all = tkScoped(), now = Date.now(), wk = now - 7 * 864e5;
  var open = all.filter(function (t) { return !tkIsDone(t); });
  var h = '';
  if (currentPage === 'tk-inbox') {
    var dueToday = open.filter(function (t) { return t.dueAt && !tkIsOverdue(t) && isoDay(t.dueAt) === today(); }).length;
    h += metricStrip([
      { label: 'Open tickets', value: open.length, note: open.filter(function (t) { return t.status === 'in_progress'; }).length + ' in progress', hero: true },
      { label: 'Unassigned', value: open.filter(function (t) { return !t.assigneeId; }).length, note: 'Waiting for an owner' },
      { label: 'Overdue', value: '<span class="' + (open.some(tkIsOverdue) ? 'text-red-600 dark:text-red-400' : '') + '">' + open.filter(tkIsOverdue).length + '</span>', note: dueToday + ' more due today' },
      { label: 'Resolved this week', value: all.filter(function (t) { return t.resolvedAt && new Date(t.resolvedAt).getTime() > wk; }).length, note: 'Last 7 days' }
    ]);
  }
  h += '<div class="' + UI.card + ' overflow-hidden">';
  h += '<div class="card-head flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' +
    '<label class="relative flex-1 min-w-[180px]"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span>' +
    '<input id="tkSearch" value="' + esc(tkFilter.q) + '" oninput="tkFilter.q=this.value;tkPaintTable()" placeholder="Search tickets, people, IDs" class="' + FIELD + ' !h-8 !pl-8"></label>' +
    '<div class="flex gap-2 overflow-x-auto no-scrollbar w-full lg:w-auto">' + tkFilterSelects(currentPage !== 'tk-closed') +
    tkSelect('sort', [['due', 'Sort: due first'], ['priority', 'Sort: priority'], ['updated', 'Sort: last updated'], ['created', 'Sort: newest'], ['tech', 'Sort: technician']]) +
    '</div></div><div id="tkTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  tkPaintTable();
}
function tkFilterSelects(withStatus) {
  return (withStatus ? tkSelect('status', [['all', 'Any status'], ['open', 'Open'], ['in_progress', 'In progress'], ['waiting', 'Waiting on requester']]) : '') +
    tkSelect('pri', [['all', 'Any priority']].concat(Object.keys(TK_PRIORITY).map(function (k) { return [k, TK_PRIORITY[k].label]; }))) +
    tkSelect('cat', [['all', 'Any category']].concat(TK_CATEGORIES.map(function (c) { return [c.id, c.label]; }))) +
    tkSelect('owner', [['all', 'Any owner'], ['none', 'Unassigned']].concat(tkAgents().map(function (u) { return [u.id, u.name]; }))) +
    tkSelect('tech', [['all', 'Any technician'], ['none', 'No technician']].concat(tkDisp().techs.map(function (x) { return [x.id, x.name]; })));
}
function tkPassFilters(t) {
  if (tkFilter.pri !== 'all' && t.priority !== tkFilter.pri) return false;
  if (tkFilter.cat !== 'all' && t.category !== tkFilter.cat) return false;
  if (tkFilter.status !== 'all' && t.status !== tkFilter.status) return false;
  if (tkFilter.owner !== 'all' && (tkFilter.owner === 'none' ? !!t.assigneeId : t.assigneeId !== tkFilter.owner)) return false;
  if (tkFilter.tech !== 'all' && (tkFilter.tech === 'none' ? !!t.techId : t.techId !== tkFilter.tech)) return false;
  return true;
}
function tkFiltersOn() { return ['pri', 'cat', 'status', 'owner', 'tech'].some(function (k) { return tkFilter[k] !== 'all'; }); }
function tkSelect(key, opts, after) {
  return '<select onchange="tkFilter.' + key + '=this.value;' + (after || 'tkPaintTable()') + '" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px] shrink-0">' +
    opts.map(function (o) { return '<option value="' + o[0] + '"' + (tkFilter[key] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
}
function tkPaintTable() {
  var el = document.getElementById('tkTable'); if (!el) return;
  var words = tkFilter.q.toLowerCase().split(/\s+/).filter(Boolean);
  var rows = tkScoped().filter(tkViewFilter(currentPage)).filter(function (t) {
    if (!tkPassFilters(t)) return false;
    if (!words.length) return true;
    var hay = (t.no + ' ' + t.subject + ' ' + t.requester + ' ' + tkUserName(t.assigneeId) + ' ' + tkCategoryLabel(t.category) + ' ' + (t.site || '') + ' ' + ((tkTech(t.techId) || {}).name || '')).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  });
  var s = tkFilter.sort;
  rows.sort(function (a, b) {
    if (s === 'priority') return TK_PRIORITY[a.priority].rank - TK_PRIORITY[b.priority].rank || String(a.dueAt).localeCompare(String(b.dueAt));
    if (s === 'updated') return String(b.updatedAt).localeCompare(String(a.updatedAt));
    if (s === 'created') return String(b.createdAt).localeCompare(String(a.createdAt));
    if (s === 'tech') return ((tkTech(a.techId) || {}).name || '~').localeCompare((tkTech(b.techId) || {}).name || '~') || String(a.dueAt).localeCompare(String(b.dueAt));
    if (currentPage === 'tk-closed') return String(b.resolvedAt).localeCompare(String(a.resolvedAt));
    return String(a.dueAt || '9').localeCompare(String(b.dueAt || '9'));
  });
  if (!rows.length) {
    el.innerHTML = '<div class="px-4 py-14 text-center"><div class="inline-flex items-center gap-2 text-[13.5px] text-slate-600 dark:text-slate-300">' + icon('check', 'text-emerald-600') +
      (words.length || tkFiltersOn() ? 'No tickets match these filters.' : 'Nothing here. Nice work.') + '</div></div>';
    return;
  }
  var th = 'px-3 py-2 text-left text-[12px] font-medium text-slate-500 whitespace-nowrap';
  var jobLine = function (t) { var x = tkTech(t.techId); if (!x) return ''; var st = tkJobState(t); return '<span class="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">' + icon('wrench', '!w-3.5 !h-3.5 text-orange-500') + esc(x.name.split(' ')[0]) + '</span> · ' + (tkAckLate(t) ? '<span class="text-red-600 dark:text-red-400">no reply</span>' : esc(st.label.toLowerCase())); };
  var h = '<div class="px-4 py-2 text-[12px] text-slate-500 border-b border-slate-100 dark:border-slate-800">' + rows.length + ' ticket' + (rows.length === 1 ? '' : 's') + '</div>';
  h += '<div class="md:hidden divide-y divide-slate-100 dark:divide-slate-800">';
  rows.forEach(function (t) {
    var who = tkUserName(t.assigneeId);
    h += '<div onclick="openTicket(\'' + t.id + '\')" class="px-4 py-3 active:bg-slate-50 dark:active:bg-slate-800/60">' +
      '<div class="flex items-center justify-between gap-2"><span class="flex items-center gap-2">' + tkPriorityIcon(t.priority) + '<span class="font-mono text-[11.5px] text-slate-400">' + esc(t.no) + '</span></span><span class="text-[12.5px] tabular-nums">' + (currentPage === 'tk-closed' ? '' : tkDue(t)) + '</span></div>' +
      '<div class="text-[14.5px] font-medium leading-snug mt-1">' + esc(t.subject) + '</div>' +
      '<div class="text-[12.5px] text-slate-500 mt-0.5 truncate">' + esc(t.requester) + (t.site ? ' · ' + esc(t.site) : '') + '</div>' +
      '<div class="flex flex-wrap items-center gap-2 mt-2">' + tkStatus(t) + '<span class="flex items-center gap-1.5 text-[12px] text-slate-500">' + avatar(who, 20) + esc(who ? who.split(' ')[0] : 'Unassigned') + '</span>' + (t.techId ? '<span class="text-[12px]">' + jobLine(t) + '</span>' : '') + '</div></div>';
  });
  h += '</div><div class="hidden md:block overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr>' +
    '<th class="' + th + ' w-8 !pl-4"></th><th class="' + th + '">Ticket</th><th class="' + th + '">Status</th><th class="' + th + ' hidden xl:table-cell">Category</th>' +
    '<th class="' + th + '">Owner</th><th class="' + th + ' text-right">' + (currentPage === 'tk-closed' ? 'Resolved' : 'Due') + '</th><th class="' + th + ' text-right hidden sm:table-cell !pr-4">Updated</th></tr></thead><tbody>';
  rows.forEach(function (t) {
    var who = tkUserName(t.assigneeId);
    h += '<tr onclick="openTicket(\'' + t.id + '\')" class="border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer">' +
      '<td class="pl-4 pr-1 py-2.5 align-top pt-3.5">' + tkPriorityIcon(t.priority) + '</td>' +
      '<td class="px-3 py-2.5 min-w-[220px]"><div class="flex items-baseline gap-2"><span class="font-mono text-[11.5px] text-slate-400 shrink-0">' + esc(t.no) + '</span><span class="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[440px]">' + esc(t.subject) + '</span></div>' +
      '<div class="text-[12px] text-slate-500 mt-0.5 truncate">' + esc(t.requester) + (t.requesterType === 'customer' ? ' · customer' : '') + ' · ' + tkMsgCount(t) + (t.techId ? ' · ' + jobLine(t) : '') + '</div></td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap">' + tkStatus(t) + '</td>' +
      '<td class="px-3 py-2.5 hidden xl:table-cell text-slate-600 dark:text-slate-300 whitespace-nowrap">' + esc(tkCategoryLabel(t.category)) + '</td>' +
      '<td class="px-3 py-2.5"><div class="flex items-center gap-2">' + avatar(who, 24) + '<span class="hidden xl:inline truncate max-w-[130px] text-slate-600 dark:text-slate-300">' + esc(who || 'Unassigned') + '</span></div></td>' +
      '<td class="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">' + tkDue(t) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 text-right whitespace-nowrap text-slate-400 hidden sm:table-cell">' + relTime(t.updatedAt) + '</td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

/* ---------- Board ---------- */
function renderTicketBoard() {
  setTopbarActions(tkNewBtn());
  var all = tkScoped().filter(tkPassFilters), wk = Date.now() - 7 * 864e5;
  var h = '<div class="flex gap-2 overflow-x-auto no-scrollbar mb-3">' + tkSelect('pri', [['all', 'Any priority']].concat(Object.keys(TK_PRIORITY).map(function (k) { return [k, TK_PRIORITY[k].label]; })), 'renderTicketBoard()') +
    tkSelect('owner', [['all', 'Any owner'], ['none', 'Unassigned']].concat(tkAgents().map(function (u) { return [u.id, u.name]; })), 'renderTicketBoard()') +
    tkSelect('tech', [['all', 'Any technician'], ['none', 'No technician']].concat(tkDisp().techs.map(function (x) { return [x.id, x.name]; })), 'renderTicketBoard()') +
    tkSelect('cat', [['all', 'Any category']].concat(TK_CATEGORIES.map(function (c) { return [c.id, c.label]; })), 'renderTicketBoard()') + '</div>';
  h += '<div class="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 items-start snap-x snap-mandatory md:snap-none">';
  TK_STAGES.forEach(function (st) {
    var col = all.filter(function (t) { return t.status === st && (st !== 'resolved' || new Date(t.resolvedAt || 0).getTime() > wk); });
    col.sort(function (a, b) { return TK_PRIORITY[a.priority].rank - TK_PRIORITY[b.priority].rank || String(a.dueAt).localeCompare(String(b.dueAt)); });
    h += '<div class="flex-1 min-w-[85%] sm:min-w-[260px] snap-start rounded-lg bg-slate-200/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800" ondragover="event.preventDefault();this.classList.add(\'ring-2\',\'ring-blue-400\')" ondragleave="this.classList.remove(\'ring-2\',\'ring-blue-400\')" ondrop="tkDrop(event,\'' + st + '\')">' +
      '<div class="flex items-center justify-between px-3 h-11"><div class="flex items-center gap-2 text-[13px] font-semibold">' + statusDot(TK_STATUS[st].color, TK_STATUS[st].label) + '</div><span class="text-[12px] text-slate-500 tabular-nums">' + col.length + '</span></div>' +
      '<div class="px-2 pb-2 space-y-2 min-h-[80px]">';
    col.forEach(function (t) {
      var who = tkUserName(t.assigneeId);
      h += '<div draggable="true" ondragstart="event.dataTransfer.setData(\'text/plain\',\'' + t.id + '\')" onclick="openTicket(\'' + t.id + '\')" class="bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-800 p-3 cursor-pointer hover:border-slate-400 dark:hover:border-slate-600">' +
        '<div class="flex items-center justify-between gap-2"><span class="font-mono text-[11px] text-slate-400">' + esc(t.no) + '</span>' + tkPriorityIcon(t.priority) + '</div>' +
        '<div class="text-[13px] font-medium leading-snug mt-1.5 line-clamp-2">' + esc(t.subject) + '</div>' +
        (t.techId ? '<div class="flex items-center gap-1 text-[11.5px] text-slate-500 mt-1.5">' + icon('wrench', '!w-3.5 !h-3.5 text-orange-500') + esc((tkTech(t.techId) || {}).name || '') + (tkAckLate(t) ? ' · <span class="text-red-600">no reply</span>' : '') + '</div>' : '') +
        '<div class="flex items-center justify-between gap-2 mt-3"><span class="text-[11.5px] text-slate-500 truncate">' + esc(tkCategoryLabel(t.category)) + '</span>' +
        '<div class="flex items-center gap-2 text-[11.5px] tabular-nums shrink-0">' + tkDue(t) + avatar(who, 22) + '</div></div></div>';
    });
    if (!col.length) h += '<div class="text-[12px] text-slate-400 text-center py-6 border border-dashed border-slate-300 dark:border-slate-700 rounded-md">Drop tickets here</div>';
    h += '</div></div>';
  });
  h += '</div><div class="text-[12px] text-slate-500 mt-2"><span class="hidden md:inline">Drag a card to another column to change its status. </span><span class="md:hidden">Swipe across for the other stages. Open a card to change its status. </span>Resolved shows the last 7 days.</div>';
  document.getElementById('contentInner').innerHTML = h;
}
function tkDrop(ev, status) {
  ev.preventDefault();
  var id = ev.dataTransfer.getData('text/plain');
  var t = tkGet(id); if (!t || t.status === status) { renderTicketBoard(); return; }
  tkSetField(id, 'status', status);
}

/* ---------- Insights ---------- */
function renderTicketInsights() {
  setTopbarActions('');
  var all = tkScoped(), now = Date.now(), from = now - 14 * 864e5;
  var created = all.filter(function (t) { return new Date(t.createdAt).getTime() > from; });
  var resolved = all.filter(function (t) { return t.resolvedAt && new Date(t.resolvedAt).getTime() > from; });
  var durs = resolved.map(function (t) { return (new Date(t.resolvedAt) - new Date(t.createdAt)) / 36e5; }).sort(function (a, b) { return a - b; });
  var med = durs.length ? durs[Math.floor(durs.length / 2)] : 0;
  var onTime = resolved.filter(function (t) { return !t.dueAt || t.resolvedAt <= t.dueAt; }).length;
  var resp = all.filter(function (t) { return t.firstResponseAt; }).map(function (t) { return (new Date(t.firstResponseAt) - new Date(t.createdAt)) / 6e4; }).sort(function (a, b) { return a - b; });
  var h = metricStrip([
    { label: 'Open now', value: all.filter(function (t) { return !tkIsDone(t); }).length, note: all.filter(tkIsOverdue).length + ' overdue', hero: true },
    { label: 'Created', value: created.length, note: 'Last 14 days' },
    { label: 'Resolved', value: resolved.length, note: 'Last 14 days' },
    { label: 'Median time to resolve', value: med < 24 ? Math.round(med) + ' h' : (med / 24).toFixed(1) + ' d', note: 'Created to resolved' },
    { label: 'Resolved on time', value: (resolved.length ? Math.round(onTime / resolved.length * 100) : 0) + '%', note: 'First reply in ' + (resp.length ? Math.round(resp[Math.floor(resp.length / 2)]) : 0) + ' min (median)' }
  ]);
  var days = [];
  for (var i = 13; i >= 0; i--) {
    var d = isoDay(now - i * 864e5), n = all.filter(function (t) { return isoDay(t.createdAt) === d; }).length;
    days.push({ label: i % 2 ? '' : shortDate(d).replace(/^\w+ /, ''), value: n, display: String(n), current: i === 0 });
  }
  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 mb-4">';
  h += cardOpen('New tickets per day', '<span class="text-[12px] text-slate-400">Last 14 days</span>') + '<div class="p-4">' + barChart(days, 150) + '</div></div>';
  h += cardOpen('By category', '') + '<div class="p-4">' + hBars(TK_CATEGORIES.map(function (c) {
    return { label: c.label, value: all.filter(function (t) { return t.category === c.id && !tkIsDone(t); }).length };
  }).filter(function (x) { return x.value; }).sort(function (a, b) { return b.value - a.value; })) + '<div class="text-[12px] text-slate-400 mt-3">Open tickets only</div></div></div>';
  h += '</div>';
  var th = 'px-4 py-2 text-left text-[12px] font-medium text-slate-500';
  h += cardOpen('Workload by owner', '') + '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + th + '">Owner</th><th class="' + th + ' text-right">Open</th><th class="' + th + ' text-right">Overdue</th><th class="' + th + ' text-right">Resolved, 14 days</th><th class="' + th + ' w-[30%] hidden md:table-cell">Share of open</th></tr></thead><tbody>';
  var openAll = all.filter(function (t) { return !tkIsDone(t); }).length || 1;
  tkAgents().concat([{ id: null, name: 'Unassigned' }]).forEach(function (a) {
    var mine = all.filter(function (t) { return (t.assigneeId || null) === a.id; });
    var o = mine.filter(function (t) { return !tkIsDone(t); }).length;
    h += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><td class="px-4 py-2.5"><div class="flex items-center gap-2">' + avatar(a.id ? a.name : '', 24) + esc(a.name) + '</div></td>' +
      '<td class="px-4 py-2.5 text-right tabular-nums font-medium">' + o + '</td>' +
      '<td class="px-4 py-2.5 text-right tabular-nums ' + (mine.filter(tkIsOverdue).length ? 'text-red-600 dark:text-red-400' : 'text-slate-400') + '">' + mine.filter(tkIsOverdue).length + '</td>' +
      '<td class="px-4 py-2.5 text-right tabular-nums">' + mine.filter(function (t) { return t.resolvedAt && new Date(t.resolvedAt).getTime() > from; }).length + '</td>' +
      '<td class="px-4 py-2.5 hidden md:table-cell"><div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div class="h-full rounded-full bg-blue-600" style="width:' + Math.round(o / openAll * 100) + '%"></div></div></td></tr>';
  });
  h += '</tbody></table></div></div>';
  document.getElementById('contentInner').innerHTML = h;
}

/* ---------- Ticket drawer ---------- */
function openTicket(id) {
  tkOpenId = id; tkComposeMode = 'reply';
  var t = tkGet(id); if (!t) return;
  openDrawer.apply(null, tkDrawerParts(t));
}
function tkRepaintDrawer() {
  if (!tkOpenId || !drawerIsOpen()) return;
  var t = tkGet(tkOpenId); if (!t) return;
  var draft = document.getElementById('tkReply'), text = draft ? draft.value : '';
  paintDrawer.apply(null, tkDrawerParts(t));
  var d2 = document.getElementById('tkReply'); if (d2) d2.value = text;
}
function tkDrawerParts(t) {
  var done = tkIsDone(t), me = currentUser() || {};
  var head = '<div class="flex items-center gap-2 flex-wrap"><span class="font-mono text-[12px] text-slate-500">' + esc(t.no) + '</span>' + tkStatus(t) +
    (tkIsOverdue(t) ? chip('Overdue', 'red') : '') + '</div>' +
    '<div class="text-[17px] font-semibold leading-snug mt-1.5">' + esc(t.subject) + '</div>' +
    '<div class="flex flex-wrap gap-2 mt-3">' +
    (done ? '<button onclick="tkSetField(\'' + t.id + '\',\'status\',\'open\')" class="' + UI.btn + ' ' + UI.ghost + '">Reopen</button>'
          : '<button onclick="tkSetField(\'' + t.id + '\',\'status\',\'resolved\')" class="' + UI.btn + ' ' + UI.primary + '">' + icon('check') + 'Resolve</button>') +
    (t.assigneeId !== me.id && !done ? '<button onclick="tkSetField(\'' + t.id + '\',\'assigneeId\',\'' + me.id + '\')" class="' + UI.btn + ' ' + UI.ghost + '">Assign to me</button>' : '') +
    (t.status === 'resolved' ? '<button onclick="tkSetField(\'' + t.id + '\',\'status\',\'closed\')" class="' + UI.btn + ' ' + UI.ghost + '">Close</button>' : '') +
    '</div>';

  var sel = function (field, opts, value) {
    return '<select onchange="tkSetField(\'' + t.id + '\',\'' + field + '\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]">' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(value || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  };
  var prop = function (label, control) { return '<div><div class="' + LABEL + '">' + label + '</div>' + control + '</div>'; };
  var body = '<div class="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-slate-200 dark:border-slate-800">' +
    prop('Status', sel('status', Object.keys(TK_STATUS).map(function (k) { return [k, TK_STATUS[k].label]; }), t.status)) +
    prop('Priority', sel('priority', Object.keys(TK_PRIORITY).map(function (k) { return [k, TK_PRIORITY[k].label]; }), t.priority)) +
    prop('Owner', sel('assigneeId', [['', 'Unassigned']].concat(tkAgents().map(function (u) { return [u.id, u.name]; })), t.assigneeId)) +
    prop('Category', sel('category', TK_CATEGORIES.map(function (c) { return [c.id, c.label]; }), t.category)) +
    prop('Due', '<input type="date" value="' + (t.dueAt ? isoDay(t.dueAt) : '') + '" onchange="tkSetField(\'' + t.id + '\',\'dueAt\',this.value)" class="' + FIELD + ' !h-8 !text-[13px]">') +
    prop('Requester', '<div class="h-8 flex items-center gap-2 text-[13px]">' + avatar(t.requester, 22) + '<span class="truncate">' + esc(t.requester) + '</span>' + (t.requesterType === 'customer' ? chip('Customer', 'slate') : '') + '</div>') +
    '</div>';
  body += tkJobSection(t);
  body += '<div class="px-5 py-4 space-y-4">';
  t.thread.forEach(function (m) {
    if (m.kind === 'sms') { body += tkSmsBubble(m); return; }
    if (m.kind === 'event') {
      body += '<div class="flex items-center gap-2 text-[12px] text-slate-500 pl-1"><span class="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-[9px]"></span><span><span class="font-medium text-slate-700 dark:text-slate-300">' + esc(m.by) + '</span> ' + esc(m.text) + ' · ' + relTime(m.at) + '</span></div>';
      return;
    }
    var note = m.kind === 'note';
    body += '<div class="flex gap-3">' + avatar(m.by, 28) + '<div class="flex-1 min-w-0"><div class="flex items-baseline gap-2 text-[12.5px]"><span class="font-medium">' + esc(m.by) + '</span><span class="text-slate-400">' + relTime(m.at) + '</span>' + (note ? chip('Internal note', 'amber') : '') + '</div>' +
      '<div class="mt-1 text-[13.5px] leading-relaxed whitespace-pre-wrap rounded-md ' + (note ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-3 py-2' : '') + '">' + esc(m.text) + '</div></div></div>';
  });
  body += '</div>';

  var foot = '<div class="flex items-center justify-between mb-2">' +
    segmented([['reply', 'Reply'], ['note', 'Internal note']], tkComposeMode, function (k) { return 'tkComposeMode=\'' + k + '\';tkRepaintDrawer()'; }) +
    '<span class="text-[11.5px] text-slate-400 hidden sm:inline">' + (tkComposeMode === 'note' ? 'Only your team sees notes' : 'Requester gets this by email (demo)') + '</span></div>' +
    '<textarea id="tkReply" rows="3" placeholder="' + (tkComposeMode === 'note' ? 'Write a note for the team…' : 'Write a reply…') + '" class="' + FIELD_AREA + (tkComposeMode === 'note' ? ' !bg-amber-50 dark:!bg-amber-950/20' : '') + '" onkeydown="if((event.metaKey||event.ctrlKey)&&event.key===\'Enter\')tkSend(false)"></textarea>' +
    '<div class="flex justify-end gap-2 mt-2">' +
    (!done && tkComposeMode === 'reply' ? '<button onclick="tkSend(true)" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3">Send and resolve</button>' : '') +
    '<button onclick="tkSend(false)" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('send') + (tkComposeMode === 'note' ? 'Add note' : 'Send') + '</button></div>';
  return [head, body, foot];
}
function tkSend(resolve) {
  var t = tkGet(tkOpenId); if (!t) return;
  var text = val('tkReply');
  if (!text) { toast('Write something first.', 'amber'); return; }
  var me = currentUser() || { name: 'You' }, at = new Date().toISOString();
  t.thread.push({ id: uid(), kind: tkComposeMode === 'note' ? 'note' : 'comment', by: me.name, at: at, text: text });
  if (!t.firstResponseAt && tkComposeMode === 'reply') t.firstResponseAt = at;
  t.updatedAt = at;
  document.getElementById('tkReply').value = '';
  if (resolve) { tkSetField(t.id, 'status', 'resolved'); return; }
  if (t.status === 'open' && tkComposeMode === 'reply') { tkSetField(t.id, 'status', 'in_progress'); return; }
  saveState(); tkAfterChange();
}
function tkSetField(id, field, value) {
  var t = tkGet(id); if (!t) return;
  var me = currentUser() || { name: 'You' }, at = new Date().toISOString(), text = '';
  if (field === 'dueAt') { value = value ? new Date(value + 'T17:00:00').toISOString() : null; text = 'set the due date to ' + (value ? shortDate(value) : 'none'); }
  if (field === 'assigneeId') { value = value || null; text = value ? 'assigned this to ' + tkUserName(value) : 'removed the owner'; }
  if (field === 'status') {
    text = 'changed status to ' + TK_STATUS[value].label;
    if ((value === 'resolved' || value === 'closed') && !t.resolvedAt) t.resolvedAt = at;
    if (value !== 'resolved' && value !== 'closed') { t.resolvedAt = null; if (value === 'open') t.otwAt = null; }
  }
  if (field === 'priority') text = 'changed priority to ' + TK_PRIORITY[value].label;
  if (field === 'category') text = 'moved this to ' + tkCategoryLabel(value);
  if (field === 'techId') { value = value || null; text = value ? 'dispatched a job order to ' + tkTech(value).name : 'took the job order off ' + ((tkTech(t.techId) || {}).name || 'the technician'); }
  if (field === 'site') text = 'set the site to ' + (value || 'none');
  if (field === 'contact') text = 'set the contact to ' + (value || 'none');
  if (t[field] === value) return;
  t[field] = value; t.updatedAt = at;
  t.thread.push({ id: uid(), kind: 'event', by: me.name, at: at, text: text });
  addLog('UPDATE', 'Ticket', t.id, t.no + ': ' + text);
  if (field === 'techId') {
    t.joAckAt = null; t.joSentAt = null;
    if (value) { var how = tkDispatchJob(t); toast(how === 'sms' ? 'Job order texted to ' + tkTech(value).name + '. It works without mobile data.' : tkTech(value).name + ' was notified in the app.', 'green'); }
  }
  saveState();
  if (field === 'status' && value === 'resolved') { toast(t.no + ' resolved.', 'green'); if (typeof ispOnJobUpdate === 'function') ispOnJobUpdate(t, 'RESOLVED'); }
  tkAfterChange();
}
function tkAfterChange() {
  refreshTicketBadges();
  if (systemOf(currentPage) === 'tickets') renderTickets();
  tkRepaintDrawer();
}

/* ---------- New ticket ---------- */
function openNewTicket() {
  var dueDefault = isoDay(Date.now() + TK_PRIORITY.normal.hours * 36e5);
  var people = state.employees.filter(function (e) { return e.status !== 'archived'; }).map(function (e) { return e.name; });
  if (state.isp && state.isp.subscribers) people = people.concat(state.isp.subscribers.map(function (s) { return s.name; }));
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
    '<div class="sm:col-span-2"><label class="' + LABEL + '">Subject</label><input id="tkNewSubject" class="' + FIELD + '" placeholder="What needs doing?"></div>' +
    '<div class="sm:col-span-2"><label class="' + LABEL + '">Details</label><textarea id="tkNewDesc" rows="4" class="' + FIELD_AREA + '" placeholder="Steps, location, account number…"></textarea></div>' +
    '<div><label class="' + LABEL + '">Requester</label><input id="tkNewReq" list="tkPeople" onchange="tkPrefillSite(this.value)" class="' + FIELD + '" placeholder="Name"><datalist id="tkPeople">' + people.map(function (p) { return '<option value="' + esc(p) + '">'; }).join('') + '</datalist></div>' +
    '<div><label class="' + LABEL + '">Category</label><select id="tkNewCat" class="' + FIELD + '">' + TK_CATEGORIES.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Priority</label><select id="tkNewPri" onchange="document.getElementById(\'tkNewDue\').value=isoDay(Date.now()+TK_PRIORITY[this.value].hours*36e5)" class="' + FIELD + '">' +
    Object.keys(TK_PRIORITY).map(function (k) { return '<option value="' + k + '"' + (k === 'normal' ? ' selected' : '') + '>' + TK_PRIORITY[k].label + ' (due in ' + (TK_PRIORITY[k].hours < 24 ? TK_PRIORITY[k].hours + ' h' : TK_PRIORITY[k].hours / 24 + ' d') + ')</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Due</label><input id="tkNewDue" type="date" value="' + dueDefault + '" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Owner</label><select id="tkNewOwner" class="' + FIELD + '"><option value="">Unassigned</option>' + tkAgents().map(function (u) { return '<option value="' + u.id + '"' + (u.id === (currentUser() || {}).id ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Field technician</label><select id="tkNewTech" class="' + FIELD + '"><option value="">Not a field job</option>' + tkDisp().techs.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + ' · ' + esc(x.area) + (tkTechOnline(x) ? '' : ' · offline') + '</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Site address</label><input id="tkNewSite" class="' + FIELD + '" placeholder="Street, barangay, landmark"></div>' +
    '<div><label class="' + LABEL + '">Contact on site</label><input id="tkNewContact" class="' + FIELD + '" placeholder="Name · mobile number"></div>' +
    '<div class="sm:col-span-2 text-[12px] text-slate-500">' + icon('sms', '!w-3.5 !h-3.5 inline -mt-0.5') + ' Picking a technician texts them the job order. Plain SMS, so it reaches them without mobile data.</div>' +
    '</div>';
  openDialog('New ticket', body, dialogButtons('Create ticket', 'saveNewTicket()'), true);
}
/* A subscriber as requester: fill in where to go and who to call */
function tkPrefillSite(name) {
  var s = state.isp && (state.isp.subscribers || []).filter(function (x) { return x.name === name; })[0]; if (!s) return;
  var site = document.getElementById('tkNewSite'), c = document.getElementById('tkNewContact');
  if (site && !site.value) site.value = s.address + (typeof ispAreaName === 'function' ? ', ' + ispAreaName(s) : '');
  if (c && !c.value) c.value = s.name + ' · ' + s.phone;
  var cat = document.getElementById('tkNewCat'); if (cat && cat.value === 'it') cat.value = 'customer';
}
function saveNewTicket() {
  var subject = val('tkNewSubject');
  if (!subject) { toast('Add a subject.', 'amber'); return; }
  var me = currentUser() || { name: 'You' }, at = new Date().toISOString(), pri = val('tkNewPri') || 'normal';
  var due = val('tkNewDue'), owner = val('tkNewOwner') || null, req = val('tkNewReq') || me.name;
  var ctx = getBranchContext();
  var t = {
    id: uid(), no: tkNextNo(), subject: subject, description: val('tkNewDesc'), category: val('tkNewCat'), priority: pri, status: 'open',
    assigneeId: owner, requester: req, requesterType: (state.isp && state.isp.subscribers || []).some(function (s) { return s.name === req; }) ? 'customer' : 'staff',
    branchId: me.role === 'admin' ? (ctx && ctx !== 'all' ? ctx : null) : me.branchId,
    createdAt: at, updatedAt: at, dueAt: due ? new Date(due + (pri === 'urgent' ? 'T' + pad2(new Date(Date.now() + 4 * 36e5).getHours()) + ':00:00' : 'T17:00:00')).toISOString() : null,
    resolvedAt: null, firstResponseAt: null,
    thread: [{ id: uid(), kind: 'comment', by: req, at: at, text: val('tkNewDesc') || subject }]
  };
  if (owner) t.thread.push({ id: uid(), kind: 'event', by: me.name, at: at, text: 'assigned this to ' + tkUserName(owner) });
  t.site = val('tkNewSite'); t.contact = val('tkNewContact');
  var techId = val('tkNewTech') || null, how = null;
  if (techId) { t.techId = techId; t.thread.push({ id: uid(), kind: 'event', by: me.name, at: at, text: 'dispatched a job order to ' + tkTech(techId).name }); how = tkDispatchJob(t); }
  state.tickets.unshift(t);
  addLog('CREATE', 'Ticket', t.id, 'Created ' + t.no + ': ' + subject);
  saveState();
  closeDialog();
  toast(t.no + ' created' + (how === 'sms' ? ', job order texted to ' + tkTech(t.techId).name : '') + '.', 'green');
  refreshTicketBadges();
  if (systemOf(currentPage) === 'tickets') renderTickets(); else goto('tk-inbox');
}

/* ---------- Badges + search ---------- */
function refreshTicketBadges() {
  if (!state.tickets) return;
  var me = (currentUser() || {}).id, all = tkScoped(), open = all.filter(function (t) { return !tkIsDone(t); });
  setBadge('tkBadgeOpen', open.length);
  setBadge('tkBadgeMine', open.filter(function (t) { return t.assigneeId === me; }).length);
  setBadge('tkBadgeUnassigned', open.filter(function (t) { return !t.assigneeId; }).length);
  setBadge('tkBadgeOverdue', open.filter(tkIsOverdue).length);
  if (state.tkDispatch) setBadge('tkBadgeDispatch', open.filter(tkAckLate).length);
  var dot = document.getElementById('railDot-tickets');
  if (dot) dot.classList.toggle('hidden', !open.some(function (t) { return !t.assigneeId || tkIsOverdue(t); }));
}
function ticketPaletteItems() {
  var out = [{ icon: '+', label: 'New ticket', sub: 'Tickets', run: openNewTicket }];
  tkScoped().forEach(function (t) {
    out.push({ icon: '#', label: t.no + ' · ' + t.subject, sub: 'Ticket · ' + (TK_STATUS[t.status] || {}).label + ' · ' + (tkUserName(t.assigneeId) || 'Unassigned'), run: function () { openTicket(t.id); }, closed: tkIsDone(t) });
  });
  return out;
}
