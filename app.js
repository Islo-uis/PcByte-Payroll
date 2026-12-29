/* =================================================================
   PAYTRACK CRM — app.js
   Main application logic. Requires globals from auth.js and alerts.js.
   ================================================================= */

/* =================================================================
   PERIOD DOM HELPERS
   ================================================================= */
function selectedPeriod() {
  var el = document.getElementById('globalPeriod');
  return el ? getPeriodById(el.value) : null;
}
function populatePeriodSelect() {
  var sel = document.getElementById('globalPeriod');
  if (!sel) return;
  var cur = curPeriodId(), ps = getPeriods(), html = '';
  for (var i = 0; i < ps.length; i++) {
    html += '<option value="' + ps[i].id + '"' + (ps[i].id === cur ? ' selected' : '') + '>' + esc(ps[i].label) + '</option>';
  }
  sel.innerHTML = html;
}
function onPeriodChange() { renderCurrentPage(); }

/* =================================================================
   NAV
   ================================================================= */
var currentPage = 'dashboard';
var currentPageParam = null;
var PAGE_TITLES = {
  dashboard: ['Dashboard', 'Overview of your business'],
  employees: ['People', 'Employee directory'],
  employeeProfile: ['Employee Profile', ''],
  attendance: ['Timesheets', 'Time records & employee corrections'],
  leaves: ['Leaves', 'Paid & unpaid leave management'],
  disputes: ['Pay Disputes', 'Employee payroll concerns & corrections'],
  settings: ['Settings', 'Company & payroll policies'],
  payroll: ['Payroll', 'Compensation, deductions & payslips'],
  import: ['Import', 'Biometric attendance data'],
  reports: ['Reports', 'Exports & summaries'],
  activity: ['Activity Log', 'Who did what, when'],
  branches: ['Branches', 'Admin — manage branches'],
  users: ['Staff logins', 'Username sign-ins not tied to an employee'],
  access: ['Access', 'Who can open which system'],
  'tk-inbox': ['All open tickets', 'Every ticket that is not resolved'],
  'tk-mine': ['Assigned to me', 'Tickets you own'],
  'tk-unassigned': ['Unassigned', 'Pick these up first'],
  'tk-overdue': ['Overdue', 'Past their due time'],
  'tk-closed': ['Resolved', 'Resolved and closed tickets'],
  'tk-board': ['Board', 'Drag tickets between stages'],
  'tk-insights': ['Insights', 'Volume, speed and workload'],
  'isp-overview': ['Internet overview', 'Subscribers, collections and messages'],
  'isp-subscribers': ['Subscribers', 'Accounts, plans and balances'],
  'isp-plans': ['Plans', 'Speeds and monthly prices'],
  'isp-billing': ['Billing', 'Invoices and payments'],
  'isp-automation': ['Automations', 'When SMS and email go out'],
  'isp-templates': ['Templates', 'SMS and email wording'],
  'isp-outbox': ['Outbox', 'Every message sent or queued'],
  'isp-areas': ['Areas', 'Subscribers and collections by service area'],
  'tk-dispatch': ['Field dispatch', 'Job orders texted to technicians'],
  'isp-chat': ['Messenger', 'Customer chats answered by the assistant'],
  'isp-map': ['Outage map', 'Where fault reports are rising'],
  'inv-overview': ['Inventory overview', 'Sales, stock and what needs action'],
  'inv-pos': ['Point of sale', 'Ring up a sale and print the receipt'],
  'inv-sales': ['Sales', 'Receipts, returns and refunds'],
  'inv-stock': ['Stock', 'On hand at each location'],
  'inv-products': ['Products', 'Catalogue, prices and categories'],
  'inv-transfers': ['Transfers', 'Stock requests between locations'],
  'inv-issued': ['Issued to staff', 'Materials out for installs and repairs'],
  'inv-defects': ['Defects & returns', 'Removals and supplier returns'],
  'inv-moves': ['Stock movements', 'Every change to stock, who and when']
};

/* Separate systems in one site. Each has its own nav and home page;
   the app switcher in the top bar moves between them. */
var SYSTEMS = {
  payroll: { name: 'Payroll', sub: 'Timesheets & pay', home: 'dashboard', icon: 'cash' },
  tickets: { name: 'Tickets', sub: 'Help desk', home: 'tk-inbox', icon: 'ticket' },
  isp: { name: 'Internet', sub: 'Subscriptions & billing', home: 'isp-overview', icon: 'wifi' },
  inv: { name: 'Inventory', sub: 'Stock & point of sale', home: 'inv-overview', icon: 'box' }
};
var currentSystem = null, lastPageBySystem = {};
function systemOf(page) {
  if (String(page).indexOf('tk-') === 0) return 'tickets';
  if (String(page).indexOf('isp-') === 0) return 'isp';
  if (String(page).indexOf('inv-') === 0) return 'inv';
  return 'payroll';
}
function switchSystem(sys) {
  closeSysMenu();
  var last = lastPageBySystem[sys];
  if (last) goto(last.page, last.param); else goto(SYSTEMS[sys].home);
}
function applySystemChrome(sys) {
  currentSystem = sys;
  document.querySelectorAll('[data-sys-nav]').forEach(function (n) { n.classList.toggle('hidden', n.getAttribute('data-sys-nav') !== sys); });
  var s = SYSTEMS[sys];
  var tile = document.getElementById('sysTile');
  tile.className = 'sys-tile ' + sys; tile.innerHTML = icon(s.icon);
  document.getElementById('sysName').textContent = s.name;
  document.getElementById('sysSub').textContent = s.sub;
  // The pay period only means something in Payroll
  var pw = document.getElementById('periodWrap');
  if (pw) { pw.classList.toggle('hidden', sys !== 'payroll'); pw.classList.toggle('flex', sys === 'payroll'); }
  document.title = s.name + ' · Byte Plus';
}
/* Phone tab bar: four main pages per system plus More (opens the side menu) */
var BOTTOM_NAV = {
  payroll: [['dashboard', 'home', 'Home'], ['attendance', 'clock', 'Timesheets'], ['disputes', 'chat', 'Disputes', 'disputeBadge'], ['employees', 'people', 'People']],
  tickets: [['tk-inbox', 'inbox', 'Open', 'tkBadgeOpen'], ['tk-mine', 'user', 'Mine', 'tkBadgeMine'], ['tk-dispatch', 'wrench', 'Dispatch', 'tkBadgeDispatch'], ['tk-board', 'board', 'Board']],
  isp: [['isp-overview', 'home', 'Overview'], ['isp-subscribers', 'people', 'Subscribers', 'ispBadgeOverdue'], ['isp-chat', 'chat', 'Messenger', 'ispBadgeChat'], ['isp-map', 'map', 'Map', 'ispBadgeOutage']],
  inv: [['inv-overview', 'home', 'Overview'], ['inv-pos', 'cart', 'Sell'], ['inv-stock', 'box', 'Stock', 'invBadgeLow'], ['inv-transfers', 'swap', 'Transfers', 'invBadgeTransfers']]
};
function renderBottomNav() {
  var el = document.getElementById('bottomNav'); if (!el || !currentSystem) return;
  var items = BOTTOM_NAV[currentSystem] || [], onMain = items.some(function (x) { return x[0] === currentPage; });
  el.innerHTML = items.map(function (x) {
    var b = x[3] && document.getElementById(x[3]), n = b && !b.classList.contains('hidden') ? b.textContent : '';
    return '<button onclick="goto(\'' + x[0] + '\')" class="bn-item' + (x[0] === currentPage ? ' active' : '') + '"' + (x[0] === currentPage ? ' aria-current="page"' : '') + '>' +
      '<span class="bn-ico">' + icon(x[1]) + (n && n !== '0' ? '<span class="bn-count">' + esc(n) + '</span>' : '') + '</span><span class="bn-label">' + x[2] + '</span></button>';
  }).join('') +
    '<button onclick="toggleSidebar()" class="bn-item' + (onMain ? '' : ' active') + '"><span class="bn-ico">' + icon('menu') + '</span><span class="bn-label">More</span></button>';
}

/* Things waiting in each system, for the switcher */
function systemAttention(sys) {
  if (sys === 'payroll') {
    var open = scopedDisputes().filter(function (d) { return disputeIsOpen(d) && d.status !== 'needs_info'; }).length;
    return open + pendingLeaveRequests().length + pendingCashAdvanceRequests().length;
  }
  if (sys === 'tickets' && typeof tkScoped === 'function') return tkScoped().filter(function (t) { return !tkIsDone(t) && (!t.assigneeId || tkIsOverdue(t)); }).length;
  if (sys === 'isp' && typeof ispSubs === 'function') return ispSubs(true).filter(function (x) { return ispStatusOf(x) === 'overdue'; }).length;
  if (sys === 'inv' && typeof invAttention === 'function') return invAttention();
  return 0;
}
function renderSysMenu() {
  var m = document.getElementById('sysMenu'), u = currentUser();
  var h = '<div class="px-4 pt-1.5 pb-2 text-[10.5px] font-semibold uppercase tracking-[.08em] text-slate-400">Byte Plus apps</div>';
  userSystems(u).forEach(function (k) {
    var s = SYSTEMS[k], n = systemAttention(k), on = k === currentSystem;
    h += '<button role="menuitem" onclick="switchSystem(\'' + k + '\')" class="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ' + (on ? 'bg-slate-50 dark:bg-slate-800' : '') + '">' +
      '<span class="sys-tile ' + k + '">' + icon(s.icon) + '</span><span class="flex-1 min-w-0 leading-tight"><span class="block text-[13.5px] font-medium">' + s.name + '</span><span class="block text-[12px] text-slate-500 truncate">' + s.sub + '</span></span>' +
      (n ? '<span class="nav-count urgent" title="' + n + ' need attention">' + n + '</span>' : '') +
      (on ? '<span class="text-blue-600">' + icon('check') + '</span>' : '') + '</button>';
  });
  if (u && u.empLink) {
    h += '<div class="my-1.5 border-t border-slate-100 dark:border-slate-800"></div>' +
      '<a href="employee.html" class="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800"><span class="sys-tile portal">' + icon('clock') + '</span>' +
      '<span class="flex-1 min-w-0 leading-tight"><span class="block text-[13.5px] font-medium">My timesheet &amp; pay</span><span class="block text-[12px] text-slate-500">Your own hours, payslips and requests</span></span>' + icon('external', 'text-slate-400') + '</a>';
  }
  m.innerHTML = h;
}
function toggleSysMenu() {
  var m = document.getElementById('sysMenu'), b = document.getElementById('sysSwitchBtn');
  var open = m.classList.contains('hidden');
  if (open) renderSysMenu();
  m.classList.toggle('hidden', !open);
  b.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function closeSysMenu() {
  var m = document.getElementById('sysMenu'); if (!m) return;
  m.classList.add('hidden');
  document.getElementById('sysSwitchBtn').setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', function (e) {
  var m = document.getElementById('sysMenu');
  if (m && !m.classList.contains('hidden') && !m.parentElement.contains(e.target)) closeSysMenu();
});
function fillIcons(root) {
  (root || document).querySelectorAll('[data-ico]').forEach(function (el) {
    if (el.firstChild) return;
    el.outerHTML = icon(el.getAttribute('data-ico'));
  });
}

function goto(page, param) {
  if ((page === 'branches' || page === 'users' || page === 'settings' || page === 'access') && !isAdmin()) {
    toast('Access denied.', 'red');
    return;
  }
  if (!userCan(systemOf(page))) {
    var allowed = userSystems();
    if (!allowed.length) { window.location.href = 'login.html'; return; }
    if (currentSystem) { toast('You do not have access to ' + SYSTEMS[systemOf(page)].name + '. Ask an admin.', 'red'); return; }
    page = SYSTEMS[allowed[0]].home; param = null;
  }
  currentPage = page; currentPageParam = param || null;
  var sys = systemOf(page);
  lastPageBySystem[sys] = { page: page, param: currentPageParam };
  if (sys !== currentSystem) applySystemChrome(sys);
  try { sessionStorage.setItem('paytrack_page', JSON.stringify({ page: page, param: currentPageParam })); } catch (e) {}
  var items = document.querySelectorAll('.nav-item');
  for (var i = 0; i < items.length; i++) {
    if (items[i].getAttribute('data-page') === page) {
      items[i].classList.add('active');
    } else {
      items[i].classList.remove('active');
    }
  }
  var t = PAGE_TITLES[page] || [page, ''];
  var titleHtml = '<span class="truncate">' + esc(t[0]) + '</span>' + (t[1] ? '<span class="hidden 2xl:inline text-[13px] text-slate-500 font-normal ml-2.5">' + esc(t[1]) + '</span>' : '');
  document.getElementById('topbarTitle').innerHTML = titleHtml;
  document.getElementById('topbarActions').innerHTML = '';
  document.getElementById('topbarActions').className = 'flex items-center gap-2 whitespace-nowrap shrink-0';
  renderCurrentPage();
  renderBottomNav();
  if (window.innerWidth < 1024) closeSidebar();
  var c = document.getElementById('content'); if (c) c.scrollTop = 0;
}

function renderCurrentPage() {
  if (currentPage === 'dashboard') renderDashboard();
  else if (currentPage === 'employees') renderEmployees();
  else if (currentPage === 'employeeProfile') renderEmployeeProfile();
  else if (currentPage === 'attendance') renderAttendance();
  else if (currentPage === 'leaves') renderLeaves();
  else if (currentPage === 'disputes') renderDisputes();
  else if (currentPage === 'settings') renderSettings();
  else if (currentPage === 'payroll') renderPayroll();
  else if (currentPage === 'import') renderImportPage();
  else if (currentPage === 'reports') renderReports();
  else if (currentPage === 'activity') renderActivity();
  else if (currentPage === 'branches') renderBranches();
  else if (currentPage === 'users') renderUsers();
  else if (currentPage === 'access') renderAccess();
  else if (systemOf(currentPage) === 'tickets') renderTickets();
  else if (systemOf(currentPage) === 'isp') renderIsp();
  else if (systemOf(currentPage) === 'inv') renderInv();
  refreshNavBadges();
  refreshOpenDisputeModal();
}

/* =================================================================
   MODAL
   ================================================================= */
function openModal(id) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');          // <— enables items-center / justify-center
  requestAnimationFrame(function () { el.classList.remove('hidden-fade'); });
}
function closeModal(id) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden-fade');
  setTimeout(function () {
    el.classList.add('hidden');
    el.classList.remove('flex');     // <— restore clean state
  }, 150);
}
function setupOverlayClose() {
  var overlays = document.querySelectorAll('.overlay');
  for (var j = 0; j < overlays.length; j++) {
    (function (ov) {
      ov.addEventListener('click', function (e) {
        if (e.target === ov) {
          closeModal(ov.id);
        }
      });
    })(overlays[j]);
  }
}
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    var open = document.querySelectorAll('.overlay:not(.hidden)');
    for (var i = 0; i < open.length; i++) closeModal(open[i].id);
    closeUserMenu(); closeSysMenu();
  }
});

/* =================================================================
   QUICK JUMP (⌘K / Ctrl+K, or "/")
   ================================================================= */
var palItems = [], palIdx = 0;
function openPalette() {
  openModal('modalPalette');
  var i = document.getElementById('palInput'); i.value = '';
  renderPalette('');
  setTimeout(function () { i.focus(); }, 30);
}
function paletteSource() {
  var out = [];
  var oc = scopedDisputes().filter(function (d) { return d.corrections && disputeIsOpen(d); }).length;
  if (oc) out.push({ icon: '◷', label: 'Review ' + oc + ' timesheet correction' + (oc > 1 ? 's' : ''), sub: 'Timesheets', run: function () { goto('attendance'); } });
  var pl = pendingLeaveRequests().length;
  if (pl) out.push({ icon: '·', label: 'Approve ' + pl + ' leave request' + (pl > 1 ? 's' : ''), sub: 'Leaves', run: function () { leaveStatusFilter = 'pending'; goto('leaves'); } });
  out.push({ icon: '+', label: 'Log attendance', sub: 'Action', run: function () { openAddAttendance(); } });
  out.push({ icon: '+', label: 'Add employee', sub: 'Action', run: function () { openAddEmployee(); } });
  out.push({ icon: '+', label: 'File leave for an employee', sub: 'Action', run: function () { openAddLeave(); } });
  Object.keys(PAGE_TITLES).forEach(function (k) {
    if (k === 'employeeProfile') return;
    if ((k === 'branches' || k === 'users' || k === 'settings' || k === 'access') && !isAdmin()) return;
    if (!userCan(systemOf(k))) return;
    out.push({ icon: '→', label: PAGE_TITLES[k][0], sub: PAGE_TITLES[k][1], run: function () { goto(k); } });
  });
  scopedEmployees().filter(function (e) { return e.status !== 'archived'; }).forEach(function (e) {
    out.push({ icon: initials(e.name), label: e.name, sub: (e.empId || '') + ' · ' + (e.department || '') + ' · ' + getBranchName(e.branchId), run: function () { goto('employeeProfile', e.id); }, person: true });
  });
  if (userCan('tickets')) out = out.concat(ticketPaletteItems());
  if (userCan('isp')) out = out.concat(ispPaletteItems());
  if (userCan('inv') && typeof invPaletteItems === 'function') out = out.concat(invPaletteItems());
  if (!userCan('payroll')) return out.filter(function (x) { return x.sub !== 'Action'; });
  scopedDisputes().forEach(function (d) {
    var e = getEmployee(d.empId) || {};
    out.push({ icon: '#', label: d.ticketNo + ' · ' + (e.name || ''), sub: getDisputeCategory(d.category).label + ' · ' + (DISPUTE_STATUS[d.status] || {}).label, run: function () { openDisputeDetail(d.id); }, closed: !disputeIsOpen(d) });
  });
  return out;
}
function renderPalette(qs) {
  var words = (qs || '').toLowerCase().split(/\s+/).filter(Boolean);
  var all = paletteSource();
  if (!words.length) palItems = all.filter(function (x) { return !x.person && !x.closed; });
  else {
    // Rank: label starts with query → a word in the label does → label contains → only the subtitle matches
    palItems = all.map(function (x, i) {
      var label = x.label.toLowerCase(), hay = label + ' ' + (x.sub || '').toLowerCase();
      if (!words.every(function (w) { return hay.indexOf(w) >= 0; })) return null;
      var w0 = words[0], score = label.indexOf(w0) === 0 ? 0 : (new RegExp('(^|[^a-z0-9])' + w0.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(label) ? 1 : (label.indexOf(w0) >= 0 ? 2 : 3));
      return { x: x, s: score + (x.closed ? 0.5 : 0), i: i };
    }).filter(Boolean).sort(function (a, b) { return a.s - b.s || a.i - b.i; }).map(function (r) { return r.x; });
  }
  palItems = palItems.slice(0, 40);
  palIdx = 0;
  paintPalette();
}
function paintPalette() {
  var h = '';
  if (!palItems.length) h = '<div class="px-4 py-8 text-center text-sm text-slate-500">No matches</div>';
  palItems.forEach(function (x, i) {
    h += '<button data-i="' + i + '" onmouseenter="palIdx=' + i + ';paintPaletteSel()" onclick="runPalette(' + i + ')" class="pal-row w-full flex items-center gap-3 px-4 py-2 text-left text-sm ' + (i === palIdx ? 'bg-blue-50 dark:bg-blue-950/40' : '') + '">' +
      '<span class="w-7 h-7 rounded-lg grid place-items-center text-[11px] font-semibold shrink-0 ' + (x.person ? 'rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-100' : 'bg-slate-100 dark:bg-slate-800 text-slate-500') + '">' + esc(x.icon) + '</span>' +
      '<span class="flex-1 min-w-0"><span class="block truncate">' + esc(x.label) + '</span><span class="block text-[11px] text-slate-500 truncate">' + esc(x.sub || '') + '</span></span></button>';
  });
  document.getElementById('palList').innerHTML = h;
}
function paintPaletteSel() {
  document.querySelectorAll('#palList .pal-row').forEach(function (b) { var on = +b.getAttribute('data-i') === palIdx; b.classList.toggle('bg-blue-50', on); b.classList.toggle('dark:bg-blue-950/40', on); if (on) b.scrollIntoView({ block: 'nearest' }); });
}
function paletteKey(e) {
  if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); paintPaletteSel(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); paintPaletteSel(); }
  else if (e.key === 'Enter') { e.preventDefault(); runPalette(palIdx); }
}
function runPalette(i) {
  var x = palItems[i]; if (!x) return;
  closeModal('modalPalette');
  setTimeout(x.run, 160);
}
document.addEventListener('keydown', function (e) {
  var k = (e.key || '').toLowerCase();
  var typing = /^(input|textarea|select)$/i.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
  if (((e.metaKey || e.ctrlKey) && k === 'k') || (k === '/' && !typing)) {
    if (!document.getElementById('modalPalette')) return;
    if (!getSession()) return;
    e.preventDefault();
    openPalette();
  }
});

/* =================================================================
   USER MENU / SIDEBAR
   ================================================================= */
function toggleUserMenu() {
  var m = document.getElementById('userMenu');
  if (m) m.classList.toggle('hidden');
}
function closeUserMenu() {
  var m = document.getElementById('userMenu');
  if (m) m.classList.add('hidden');
}
document.addEventListener('click', function (e) {
  var menu = document.getElementById('userMenu');
  if (!menu || menu.classList.contains('hidden')) return;
  if (!menu.parentElement.contains(e.target)) closeUserMenu();
});

function toggleSidebar() {
  var sb = document.getElementById('sidebar'), bd = document.getElementById('sidebarBackdrop');
  if (!sb) return;
  var open = sb.classList.toggle('open');
  if (bd) bd.classList.toggle('hidden', !open);
}
function closeSidebar() {
  var sb = document.getElementById('sidebar'), bd = document.getElementById('sidebarBackdrop');
  if (sb) sb.classList.remove('open');
  if (bd) bd.classList.add('hidden');
}

/* =================================================================
   TOPBAR
   ================================================================= */
function refreshTopbar() {
  var u = currentUser();
  if (!u) return;

  document.getElementById('userAvatar').textContent = initials(u.name);
  document.getElementById('userNameLabel').textContent = u.name;
  var rl = roleLabelOf(u);
  document.getElementById('userRoleLabel').textContent = rl + (u.role !== 'admin' && u.branchId ? ' · ' + getBranchName(u.branchId) : '');
  document.getElementById('userMenuName').textContent = u.name;
  document.getElementById('userMenuRole').textContent = rl + ' · ' + userSystems(u).map(function (k) { return SYSTEMS[k].name; }).join(', ');
  document.getElementById('myPortalLink').classList.toggle('hidden', !u.empLink);
  document.getElementById('myPortalLink').classList.toggle('flex', !!u.empLink);

  var switcherWrap = document.getElementById('branchSwitcherWrap');
  var indicator = document.getElementById('branchIndicator');
  var adminSection = document.getElementById('adminNavSection');

  if (u.role === 'admin') {
    switcherWrap.classList.remove('hidden');
    switcherWrap.classList.add('flex');
    indicator.classList.add('hidden');
    indicator.classList.remove('flex');
    adminSection.classList.remove('hidden');
    populateBranchSwitcher();
  } else {
    switcherWrap.classList.add('hidden');
    switcherWrap.classList.remove('flex');
    indicator.classList.remove('hidden');
    indicator.classList.add('flex');
    adminSection.classList.add('hidden');
    var b = getBranchById(u.branchId);
    document.getElementById('branchIndicatorName').textContent = b ? b.name : 'Unassigned';
  }
}

function populateBranchSwitcher() {
  var sel = document.getElementById('branchSwitcher');
  if (!sel) return;
  var ctx = getBranchContext();
  var html = '<option value="all"' + (ctx === 'all' ? ' selected' : '') + '>All Branches</option>';
  for (var i = 0; i < state.branches.length; i++) {
    var b = state.branches[i];
    html += '<option value="' + b.id + '"' + (ctx === b.id ? ' selected' : '') + '>' + esc(b.name) + (b.status !== 'active' ? ' (inactive)' : '') + '</option>';
  }
  sel.innerHTML = html;
}

function onBranchSwitch() {
  var v = document.getElementById('branchSwitcher').value;
  setBranchContext(v);
  refreshNavBadges();
  renderCurrentPage();
}

/* =================================================================
   BOOT / INIT
   ================================================================= */
function bootApp() {
  var u = currentUser();
  if (!u) { window.location.href = 'login.html'; return; }

  document.getElementById('appContainer').classList.remove('hidden');

  applyTheme();
  populatePeriodSelect();
  refreshTopbar();
  document.getElementById('logBadge').textContent = scopedLogs().length;
  refreshNavBadges();
  setupOverlayClose();
  // Keep badges fresh when the Employee Portal (another tab) files a dispute or request
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY) return;
    loadState();
    refreshNavBadges();
    if (currentPage === 'disputes' || currentPage === 'dashboard' || currentSystem !== 'payroll') renderCurrentPage();
    if (typeof refreshOpenDisputeModal === 'function') refreshOpenDisputeModal();
  });
  fillIcons();
  var start = 'dashboard', startParam = null;
  try {
    var saved = JSON.parse(sessionStorage.getItem('paytrack_page') || 'null');
    if (saved && PAGE_TITLES[saved.page] && saved.page !== 'employeeProfile' &&
        !((saved.page === 'branches' || saved.page === 'users' || saved.page === 'settings' || saved.page === 'access') && !isAdmin()) &&
        userCan(systemOf(saved.page))) { start = saved.page; startParam = saved.param; }
  } catch (e) {}
  goto(start, startParam);
}

function doLogout() {
  addLog('LOGOUT', 'Auth', null, 'Signed out');
  closeUserMenu();
  clearSession();
  try { sessionStorage.removeItem('paytrack_emp_session'); sessionStorage.removeItem('paytrack_page'); } catch (e) {}
  window.location.href = 'login.html';
}

function init() {
  loadState();
  console.log('[Byte Plus] ready — users:', state.users.length, 'branches:', state.branches.length);
  if (!getSession() || !currentUser()) {
    window.location.href = 'login.html';
    return;
  }
  bootApp();
}

/* =================================================================
   SHARED HELPERS
   ================================================================= */
function statCard(label, value, color) {
  var colorMap = {
    slate: 'bg-slate-400', emerald: 'bg-emerald-500', amber: 'bg-amber-500',
    violet: 'bg-violet-500', red: 'bg-red-500', blue: 'bg-blue-500', cyan: 'bg-cyan-500'
  };
  var bar = colorMap[color] || 'bg-blue-500';
  var tone = color === 'red' ? 'text-red-700 dark:text-red-400' : '';
  return '<div class="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-3.5">' +
    '<div class="text-[12px] text-slate-500 dark:text-slate-400">' + esc(label) + '</div>' +
    '<div class="text-[22px] leading-8 font-medium tracking-tight mt-0.5 ' + tone + '">' + esc(value) + '</div>' +
  '</div>';
}

function emptyState(icon, text, btnLabel, btnAction) {
  var b = btnLabel ? '<button onclick="' + btnAction + '" class="mt-4 px-3.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-[13px] font-medium hover:border-blue-400">' + esc(btnLabel.replace(/^\+ /, '')) + '</button>' : '';
  return '<div class="text-center py-14 text-slate-500 dark:text-slate-400">' +
    '<div class="text-sm text-slate-600 dark:text-slate-400">' + esc(text) + '</div>' + b +
  '</div>';
}

function dayBadge(s) {
  var c = { present: 'emerald', absent: 'red', leave: 'cyan', holiday: 'violet' }[s] || 'slate';
  return statusDot(c, s.charAt(0).toUpperCase() + s.slice(1));
}
function bioBadge(b) {
  var m = { complete: ['emerald', 'Complete'], no_bio: ['muted', 'No bio'], in_only: ['amber', 'In only'], out_only: ['amber', 'Out only'] }[b] || ['slate', b];
  return statusDot(m[0], m[1], m[0] === 'muted');
}

/* =================================================================
   EMPLOYEES
   ================================================================= */
function openAddEmployee() {
  document.getElementById('empEditId').value = '';
  var ids = ['empName', 'empEmpId', 'empBiometricId', 'empPosition', 'empDept', 'empContact', 'empRate', 'empSSS', 'empPhilHealth', 'empPagIbig'];
  for (var i = 0; i < ids.length; i++) document.getElementById(ids[i]).value = '';
  document.getElementById('empStatus').value = 'active';
  document.getElementById('empType').value = 'regular';
  document.getElementById('empShiftIn').value = '08:00';
  document.getElementById('empShiftOut').value = '17:00';
  document.getElementById('empOtRate').value = '1.25';
  document.getElementById('empPin').value = '';
  document.getElementById('empModalTitle').textContent = 'Add Employee';

  var bg = document.getElementById('empBranchGroup');
  if (isAdmin()) {
    bg.classList.remove('hidden');
    var sel = document.getElementById('empBranch');
    var ctx = getBranchContext();
    var opts = '';
    for (var j = 0; j < state.branches.length; j++) {
      var b = state.branches[j];
      opts += '<option value="' + b.id + '"' + (b.id === ctx ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }
    sel.innerHTML = opts;
  } else {
    bg.classList.add('hidden');
  }
  openModal('modalEmployee');
}

function editEmployee(id) {
  var e = getEmployee(id); if (!e) return;
  if (!canAccessBranch(e.branchId)) { toast('Access denied.', 'red'); return; }
  document.getElementById('empEditId').value = e.id;
  document.getElementById('empName').value = e.name;
  document.getElementById('empEmpId').value = e.empId || '';
  document.getElementById('empBiometricId').value = e.biometricId || '';
  document.getElementById('empPosition').value = e.position || '';
  document.getElementById('empDept').value = e.department || '';
  document.getElementById('empContact').value = e.contact || '';
  document.getElementById('empStatus').value = e.status || 'active';
  document.getElementById('empType').value = e.type || 'regular';
  document.getElementById('empRate').value = e.dailyRate || '';
  document.getElementById('empShiftIn').value = e.shiftIn || '08:00';
  document.getElementById('empShiftOut').value = e.shiftOut || '17:00';
  document.getElementById('empOtRate').value = e.otRate || '1.25';
  document.getElementById('empSSS').value = e.sss || '';
  document.getElementById('empPhilHealth').value = e.philHealth || '';
  document.getElementById('empPagIbig').value = e.pagIbig || '';
  document.getElementById('empPin').value = e.pin || '';
  document.getElementById('empModalTitle').textContent = 'Edit Employee';

  var bg = document.getElementById('empBranchGroup');
  if (isAdmin()) {
    bg.classList.remove('hidden');
    var sel = document.getElementById('empBranch');
    var opts = '';
    for (var j = 0; j < state.branches.length; j++) {
      var b = state.branches[j];
      opts += '<option value="' + b.id + '"' + (b.id === e.branchId ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }
    sel.innerHTML = opts;
  } else {
    bg.classList.add('hidden');
  }
  openModal('modalEmployee');
}

function saveEmployee() {
  var name = document.getElementById('empName').value.trim();
  var rate = parseFloat(document.getElementById('empRate').value);
  if (!name || isNaN(rate)) { toast('Name and daily rate required.', 'red'); return; }
  var editId = document.getElementById('empEditId').value;
  var isEdit = !!editId;
  var id = editId || uid();

  var branchId;
  if (isAdmin()) {
    branchId = document.getElementById('empBranch').value;
    if (!branchId) { toast('Please select a branch.', 'red'); return; }
    if (isEdit && !canAccessBranch(branchId)) { toast('Access denied.', 'red'); return; }
  } else {
    var u = currentUser();
    branchId = u.branchId;
  }

  var empId = document.getElementById('empEmpId').value.trim();
  if (!empId) {
    var maxN = 0;
    for (var n = 0; n < state.employees.length; n++) {
      var mm = /(\d+)$/.exec(state.employees[n].empId || '');
      if (mm && parseInt(mm[1], 10) > maxN) maxN = parseInt(mm[1], 10);
    }
    empId = 'EMP-' + String(maxN + 1).padStart(4, '0');
  }
  // Employee ID is the portal username, so it must be unique across all branches
  for (var u2 = 0; u2 < state.employees.length; u2++) {
    if (state.employees[u2].id !== id && (state.employees[u2].empId || '').toLowerCase() === empId.toLowerCase()) {
      toast('Employee ID ' + empId + ' is already used by ' + state.employees[u2].name + '.', 'red'); return;
    }
  }
  var pin = document.getElementById('empPin').value.trim();
  if (pin && !/^\d{4,6}$/.test(pin)) { toast('Portal PIN must be 4–6 digits.', 'red'); return; }
  var bioId = document.getElementById('empBiometricId').value.trim();
  if (bioId) {
    var existing = scopedEmployees();
    for (var i = 0; i < existing.length; i++) {
      var o = existing[i];
      if (o.biometricId === bioId && o.id !== id) { toast('Biometric ID already assigned to ' + o.name + '.', 'red'); return; }
    }
  }

  var prev = isEdit ? getEmployee(id) : null;
  var emp = {
    id: id, branchId: branchId, empId: empId, biometricId: bioId, name: name,
    position: document.getElementById('empPosition').value.trim(),
    department: document.getElementById('empDept').value.trim(),
    contact: document.getElementById('empContact').value.trim(),
    status: document.getElementById('empStatus').value,
    type: document.getElementById('empType').value,
    dailyRate: rate,
    shiftIn: document.getElementById('empShiftIn').value,
    shiftOut: document.getElementById('empShiftOut').value,
    otRate: parseFloat(document.getElementById('empOtRate').value),
    sss: parseFloat(document.getElementById('empSSS').value) || 0,
    philHealth: parseFloat(document.getElementById('empPhilHealth').value) || 0,
    pagIbig: parseFloat(document.getElementById('empPagIbig').value) || 0,
    pin: pin || (prev && prev.pin) || '1234',
    createdAt: prev ? prev.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (isEdit) {
    for (var j = 0; j < state.employees.length; j++) if (state.employees[j].id === id) state.employees[j] = emp;
  } else {
    state.employees.push(emp);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'Employee', id, (isEdit ? 'Updated employee: ' : 'Created employee: ') + name + ' (' + empId + ')', { name: name, empId: empId, branchName: getBranchName(branchId) });
  toast(isEdit ? name + ' updated.' : name + ' added.');
  closeModal('modalEmployee');
  renderCurrentPage();
}

async function archiveEmployee(id) {
  var e = getEmployee(id); if (!e) return;
  if (!canAccessBranch(e.branchId)) { toast('Access denied.', 'red'); return; }
  var ok = await confirmDialog(
    'Archive employee?',
    'Archive ' + e.name + '? Their records will be preserved but hidden from active lists.',
    { icon: 'warning', confirmText: 'Archive' }
  );
  if (!ok) return;
  e.status = 'archived'; e.updatedAt = new Date().toISOString();
  saveState();
  addLog('UPDATE', 'Employee', id, 'Archived employee: ' + e.name, { name: e.name, status: 'archived' });
  toast(e.name + ' archived.', 'amber');
  renderCurrentPage();
}

async function restoreEmployee(id) {
  var e = getEmployee(id); if (!e) return;
  if (!canAccessBranch(e.branchId)) { toast('Access denied.', 'red'); return; }
  e.status = 'active'; e.updatedAt = new Date().toISOString();
  saveState();
  addLog('UPDATE', 'Employee', id, 'Restored employee: ' + e.name, { name: e.name, status: 'active' });
  toast(e.name + ' restored.');
  renderCurrentPage();
}

async function deleteEmployee(id) {
  var e = getEmployee(id); if (!e) return;
  if (!canAccessBranch(e.branchId)) { toast('Access denied.', 'red'); return; }
  var ok = await confirmDialog(
    'Delete employee?',
    'Permanently delete ' + e.name + ' and all related records? This cannot be undone.',
    { danger: true, confirmText: 'Delete permanently' }
  );
  if (!ok) return;
  state.employees = state.employees.filter(function (x) { return x.id !== id; });
  state.attendance = state.attendance.filter(function (x) { return x.empId !== id; });
  state.employeeDeductions = state.employeeDeductions.filter(function (x) { return x.empId !== id; });
  state.leaves = state.leaves.filter(function (x) { return x.empId !== id; });
  saveState();
  addLog('DELETE', 'Employee', id, 'Deleted employee: ' + e.name, { name: e.name });
  toast(e.name + ' deleted.', 'red');
  renderCurrentPage();
}

var empFilterStatus = 'active';
var empSearch = '';
var empDept = 'all', empSort = 'name';
var leaveSort = 'newest';
/* Small sort/filter dropdown shared by the payroll lists */
function listSelect(onchange, value, opts) {
  return '<select onchange="' + onchange + '" class="h-10 md:h-9 px-3 pr-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm shrink-0">' +
    opts.map(function (o) { return '<option value="' + o[0] + '"' + (value === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
}

function empRowHtml(e) {
  var statusColor = e.status === 'active' ? 'emerald' : (e.status === 'archived' ? 'slate' : 'slate');
  var branch = getBranchById(e.branchId);
  var showBranchCol = isAdmin() && getBranchContext() === 'all';
  return '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800">' +
      '<div class="flex items-center gap-3 cursor-pointer" onclick="goto(\'employeeProfile\',\'' + e.id + '\')">' +
        '<div class="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-xs font-semibold shrink-0">' + initials(e.name) + '</div>' +
        '<div class="min-w-0"><div class="text-sm font-medium truncate">' + esc(e.name) + '</div>' +
        '<div class="text-xs text-slate-500 dark:text-slate-400 truncate">' + esc(e.position || e.type) + '</div></div>' +
      '</div>' +
    '</td>' +
    (showBranchCol ? '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + esc(branch ? branch.name : '—') + '</td>' : '') +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-mono">' + esc(e.empId || '—') + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-mono">' + (e.biometricId ? esc(e.biometricId) : '<span class="text-slate-400">not set</span>') + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-sm">' + esc(e.department || '—') + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-sm text-right">' + fmt$(e.dailyRate) + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-mono">' + esc(e.shiftIn) + '–' + esc(e.shiftOut) + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800">' + statusDot(statusColor, String(e.status).charAt(0).toUpperCase() + String(e.status).slice(1), e.status !== 'active') + '</td>' +
    '<td class="px-4 py-3 border-b border-slate-100 dark:border-slate-800">' +
      '<div class="flex gap-1 flex-wrap">' +
        '<button onclick="goto(\'employeeProfile\',\'' + e.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">View</button>' +
        '<button onclick="editEmployee(\'' + e.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button>' +
        (e.status === 'archived'
          ? '<button onclick="restoreEmployee(\'' + e.id + '\')" class="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs">Restore</button>'
          : '<button onclick="archiveEmployee(\'' + e.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Archive</button>') +
      '</div>' +
    '</td>' +
  '</tr>';
}

function renderEmployees() {
  var all = scopedEmployees();
  var total = all.length;
  var active = all.filter(function (e) { return e.status === 'active'; }).length;
  var archived = all.filter(function (e) { return e.status === 'archived'; }).length;
  var bioSet = all.filter(function (e) { return e.biometricId; }).length;

  var list = all;
  if (empFilterStatus !== 'all') list = list.filter(function (e) { return e.status === empFilterStatus; });
  if (empDept !== 'all') list = list.filter(function (e) { return (e.department || '') === empDept; });
  if (empSearch) {
    var s = empSearch.toLowerCase();
    list = list.filter(function (e) {
      return (e.name || '').toLowerCase().indexOf(s) >= 0 ||
             (e.empId || '').toLowerCase().indexOf(s) >= 0 ||
             (e.biometricId || '').toLowerCase().indexOf(s) >= 0 ||
             (e.department || '').toLowerCase().indexOf(s) >= 0;
    });
  }

  list = list.slice().sort(function (a, b) {
    if (empSort === 'id') return String(a.empId || '').localeCompare(String(b.empId || ''));
    if (empSort === 'dept') return String(a.department || '~').localeCompare(String(b.department || '~')) || a.name.localeCompare(b.name);
    if (empSort === 'rate') return (parseFloat(b.dailyRate) || 0) - (parseFloat(a.dailyRate) || 0);
    if (empSort === 'newest') return String(b.createdAt || b.id || '').localeCompare(String(a.createdAt || a.id || ''));
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  var depts = []; all.forEach(function (e) { if (e.department && depts.indexOf(e.department) < 0) depts.push(e.department); }); depts.sort();

  document.getElementById('topbarActions').innerHTML = '<button onclick="openAddEmployee()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add Employee</button>';

  var showBranchCol = isAdmin() && getBranchContext() === 'all';
  var html = '';
  html += '<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">';
  html += statCard('Total Employees', total, 'slate');
  html += statCard('Active', active, 'emerald');
  html += statCard('Archived', archived, 'amber');
  html += statCard('Biometric IDs', bioSet, 'violet');
  html += '</div>';

  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="flex flex-wrap gap-3 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<div class="relative flex-1 min-w-[200px] max-w-sm">';
  html += '<input type="text" placeholder="Search name, ID, biometric…" value="' + esc(empSearch) + '" oninput="empSearch=this.value;renderEmployees()" class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">';
  html += '<svg class="ico absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></div>';
  html += '<select onchange="empFilterStatus=this.value;renderEmployees()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">';
  var opts = [['active','Active'],['probationary','Probationary'],['inactive','Inactive'],['archived','Archived'],['all','All']];
  for (var o = 0; o < opts.length; o++) html += '<option value="' + opts[o][0] + '"' + (empFilterStatus === opts[o][0] ? ' selected' : '') + '>' + opts[o][1] + '</option>';
  html += '</select>';
  html += listSelect('empDept=this.value;renderEmployees()', empDept, [['all', 'All departments']].concat(depts.map(function (d) { return [d, d]; })));
  html += listSelect('empSort=this.value;renderEmployees()', empSort, [['name', 'Sort: name A–Z'], ['id', 'Sort: employee ID'], ['dept', 'Sort: department'], ['rate', 'Sort: daily rate, highest'], ['newest', 'Sort: recently added']]);
  html += '<span class="text-xs text-slate-500 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800">' + list.length + ' shown</span>';
  html += '</div>';

  if (list.length) {
    html += '<div class="w-full overflow-x-auto">';
    html += '<table class="w-full min-w-[900px] text-sm">';
    html += '<thead class="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider sticky top-0 z-10">';
    html += '<tr>';
    html += '<th class="px-4 py-3 text-left font-semibold">Employee</th>';
    if (showBranchCol) html += '<th class="px-4 py-3 text-left font-semibold">Branch</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Employee ID</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Biometric</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Department</th>';
    html += '<th class="px-4 py-3 text-right font-semibold">Daily Rate</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Shift</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Status</th>';
    html += '<th class="px-4 py-3 text-left font-semibold">Actions</th>';
    html += '</tr></thead><tbody>';
    for (var i = 0; i < list.length; i++) html += empRowHtml(list[i]);
    html += '</tbody></table></div>';
  } else {
    html += emptyState('◍', 'No employees match', '+ Add Employee', 'openAddEmployee()');
  }
  html += '</div>';

  document.getElementById('contentInner').innerHTML = html;
}

/* =================================================================
   EMPLOYEE PROFILE
   ================================================================= */
function renderEmployeeProfile() {
  var emp = getEmployee(currentPageParam);
  if (!emp || !canAccessBranch(emp.branchId)) { goto('employees'); return; }
  document.getElementById('topbarTitle').innerHTML = '<span class="truncate">' + esc(emp.name) + '</span><span class="hidden xl:inline text-[13px] text-slate-500 font-normal ml-2.5">' + esc(emp.position || emp.type) + '</span>';
  document.getElementById('topbarActions').innerHTML = '<button onclick="goto(\'employees\')" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">← Back</button>' +
    '<button onclick="editEmployee(\'' + emp.id + '\')" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Edit</button>';

  var period = selectedPeriod();
  var entries = period ? scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; }) : [];
  var pay = period ? computePay(emp, period, entries) : null;

  var html = '';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 mb-5">';
  html += '<div class="flex flex-wrap gap-4">';
  html += '<div class="w-16 h-16 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-xl font-semibold shrink-0">' + initials(emp.name) + '</div>';
  html += '<div class="flex-1 min-w-[220px]">';
  html += '<div class="text-xl font-bold">' + esc(emp.name) + '</div>';
  html += '<div class="text-sm text-slate-500 dark:text-slate-400 mt-1">' + esc(emp.position || '—') + ' · ' + esc(emp.department || 'No department') + '</div>';
  html += '<div class="flex flex-wrap gap-2 mt-3 text-xs">';
  html += '<span class="px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800">' + esc(emp.empId || '—') + '</span>';
  html += '<span class="px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800">Bio: ' + esc(emp.biometricId || 'not set') + '</span>';
  html += '<span class="px-2 py-1 rounded-full bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium">' + esc(getBranchName(emp.branchId)) + '</span>';
  html += '</div></div>';
  html += '<div class="text-right text-xs text-slate-500 dark:text-slate-400">';
  html += '<div class="mb-1">Daily Rate: <strong class="text-slate-900 dark:text-white">' + fmt$(emp.dailyRate) + '</strong></div>';
  html += '<div class="mb-1">Shift: <strong class="text-slate-900 dark:text-white">' + esc(emp.shiftIn) + '–' + esc(emp.shiftOut) + '</strong></div>';
  html += '<div>Contact: <strong class="text-slate-900 dark:text-white">' + esc(emp.contact || '—') + '</strong></div>';
  html += '</div></div></div>';

  if (pay) {
    html += '<div class="grid grid-cols-2 md:grid-cols-6 gap-3 mb-5">';
    html += statCard('Days Present', pay.daysPresent, 'blue');
    html += statCard('Paid Leave', pay.daysPaidLeave, 'violet');
    html += statCard('Late + UT', (pay.lateMins + pay.utMins) + ' min', 'amber');
    html += statCard('Gross Pay', fmt$(pay.gross), 'emerald');
    html += statCard('Total Deductions', fmt$(pay.totalDed));
    html += statCard('Net Pay', fmt$(pay.netPay), 'violet');
    html += '</div>';
  }

  html += '<div id="empProfileTab"></div>';
  document.getElementById('contentInner').innerHTML = html;

  var tabs = '<div class="inline-flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">';
  tabs += '<button class="emp-tab px-4 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 shadow-sm" onclick="empProfileTab(\'attendance\',this)">Attendance</button>';
  tabs += '<button class="emp-tab px-4 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400" onclick="empProfileTab(\'leaves\',this)">Leaves</button>';
  tabs += '<button class="emp-tab px-4 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400" onclick="empProfileTab(\'deductions\',this)">Deductions</button>';
  tabs += '<button class="emp-tab px-4 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400" onclick="empProfileTab(\'contributions\',this)">Gov Contributions</button>';
  tabs += '</div><div id="empProfileTabBody"></div>';
  document.getElementById('empProfileTab').innerHTML = tabs;
  empProfileTab('attendance', document.querySelector('.emp-tab'));
}

function empProfileTab(tab, btn) {
  var tabs = document.querySelectorAll('.emp-tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].classList.remove('bg-white', 'dark:bg-slate-900', 'shadow-sm');
    tabs[i].classList.add('text-slate-600', 'dark:text-slate-400');
  }
  btn.classList.add('bg-white', 'dark:bg-slate-900', 'shadow-sm');
  btn.classList.remove('text-slate-600', 'dark:text-slate-400');

  var emp = getEmployee(currentPageParam);
  var body = document.getElementById('empProfileTabBody');
  var period = selectedPeriod();

  if (tab === 'attendance') {
    var list = period ? scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; }) : [];
    if (!list.length) {
      body.innerHTML = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">' + emptyState('▤', 'No attendance in this period') + '</div>';
      return;
    }
    list.sort(function (a, b) { return b.date.localeCompare(a.date); });
    var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
    h += '<div class="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">';
    h += '<div class="font-semibold text-sm">Attendance — ' + esc(period.label) + '</div>';
    h += '<button onclick="openAddAttendance(\'' + emp.id + '\')" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Log</button></div>';
    h += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[700px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500">';
    h += '<tr><th class="px-4 py-2 text-left">Date</th><th class="px-4 py-2 text-left">Status</th><th class="px-4 py-2 text-left">Bio</th><th class="px-4 py-2 text-left">In</th><th class="px-4 py-2 text-left">Out</th><th class="px-4 py-2 text-right">Late</th><th class="px-4 py-2 text-right">UT</th><th class="px-4 py-2 text-right">OT</th></tr></thead><tbody>';
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      h += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(a.date) + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800">' + dayBadge(a.dayStatus) + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800">' + bioBadge(a.bioStatus) + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (a.timeIn || '—') + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (a.timeOut || '—') + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.late || 0) + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.ut || 0) + '</td>';
      h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.ot || 0) + '</td>';
      h += '</tr>';
    }
    h += '</tbody></table></div></div>';
    body.innerHTML = h;
  }
  else if (tab === 'leaves') {
    var empLeaves = scopedLeaves().filter(function (l) { return l.empId === emp.id; });
    var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
    h += '<div class="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">';
    h += '<div class="font-semibold text-sm">Employee Leaves</div>';
    h += '<button onclick="openAddLeaveFor(\'' + emp.id + '\')" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add Leave</button></div>';
    if (empLeaves.length) {
      h += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[700px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-left">Type</th><th class="px-4 py-2 text-left">Start</th><th class="px-4 py-2 text-left">End</th><th class="px-4 py-2 text-right">Days</th><th class="px-4 py-2 text-left">Status</th></tr></thead><tbody>';
      for (var l = 0; l < empLeaves.length; l++) {
        var lv = empLeaves[l];
        var sColor = { approved: 'emerald', pending: 'amber', rejected: 'red', cancelled: 'slate' }[lv.status] || 'slate';
        h += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800">' + leaveTypeBadge(lv.leaveType) + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(lv.startDate) + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(lv.endDate) + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + lv.days + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800">' + statusDot(sColor, String(lv.status).charAt(0).toUpperCase() + String(lv.status).slice(1), lv.status === 'cancelled') + '</td>';
        h += '</tr>';
      }
      h += '</tbody></table></div>';
    } else h += emptyState('◇', 'No leaves recorded');
    h += '</div>';
    body.innerHTML = h;
  }
  else if (tab === 'deductions') {
    var empDeds = scopedEmployeeDeductions().filter(function (d) { return d.empId === emp.id; });
    var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
    h += '<div class="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">';
    h += '<div class="font-semibold text-sm">Employee Deductions</div>';
    h += '<button onclick="openAddEmpDeduction(\'' + emp.id + '\')" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Assign</button></div>';
    if (empDeds.length) {
      h += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[600px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr><th class="px-4 py-2 text-left">Type</th><th class="px-4 py-2 text-right">Amount</th><th class="px-4 py-2 text-left">Frequency</th><th class="px-4 py-2 text-right">Balance</th><th class="px-4 py-2 text-left">Notes</th><th class="px-4 py-2"></th></tr></thead><tbody>';
      for (var j = 0; j < empDeds.length; j++) {
        var dd = empDeds[j]; var t = getDeductionType(dd.typeId);
        h += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 font-medium">' + esc(t ? t.name : 'Unknown') + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + fmt$(dd.amount) + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-xs">' + dd.frequency.replace('_', ' ') + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-right">' + (dd.balance > 0 ? fmt$(dd.balance) : '—') + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + esc(dd.notes || '—') + '</td>';
        h += '<td class="px-4 py-2 border-b border-slate-100 dark:border-slate-800"><button onclick="removeEmployeeDeduction(\'' + dd.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Remove</button></td>';
        h += '</tr>';
      }
      h += '</tbody></table></div>';
    } else h += emptyState('−', 'No deductions assigned');
    h += '</div>';
    body.innerHTML = h;
  }
  else {
    var h = '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
    h += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Government Contributions</div><div class="text-xs text-slate-500 mt-0.5">Per cutoff (half of monthly)</div></div>';
    h += '<div class="p-5"><table class="w-full text-sm">';
    h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="py-2">SSS</td><td class="py-2 text-right">' + fmt$(emp.sss / 2) + ' <span class="text-xs text-slate-500">(' + fmt$(emp.sss) + '/month)</span></td></tr>';
    h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="py-2">PhilHealth</td><td class="py-2 text-right">' + fmt$(emp.philHealth / 2) + ' <span class="text-xs text-slate-500">(' + fmt$(emp.philHealth) + '/month)</span></td></tr>';
    h += '<tr class="border-b border-slate-100 dark:border-slate-800"><td class="py-2">Pag-IBIG (HDMF)</td><td class="py-2 text-right">' + fmt$(emp.pagIbig / 2) + ' <span class="text-xs text-slate-500">(' + fmt$(emp.pagIbig) + '/month)</span></td></tr>';
    h += '<tr><td class="py-2 font-semibold">Total per cutoff</td><td class="py-2 text-right font-semibold">' + fmt$((emp.sss + emp.philHealth + emp.pagIbig) / 2) + '</td></tr>';
    h += '</table></div></div>';
    body.innerHTML = h;
  }
}

/* =================================================================
   ATTENDANCE
   ================================================================= */
function openAddAttendance(empId) {
  var sel = document.getElementById('attEmp');
  var list = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  var html = '';
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    html += '<option value="' + e.id + '">' + esc(e.name) + ' — ' + esc(e.empId || '') + '</option>';
  }
  sel.innerHTML = html;
  if (empId) sel.value = empId;
  document.getElementById('attEditId').value = '';
  document.getElementById('attDate').value = today();
  document.getElementById('attDayStatus').value = 'present';
  document.getElementById('attBioStatus').value = 'complete';
  document.getElementById('attLate').value = '';
  document.getElementById('attUT').value = '';
  document.getElementById('attOT').value = '';
  document.getElementById('attHoliday').value = 'none';
  document.getElementById('attNotes').value = '';
  document.getElementById('attModalTitle').textContent = 'Log Attendance';
  prefillShift();
  openModal('modalAttendance');
}
function prefillShift() {
  var id = document.getElementById('attEmp').value;
  var e = getEmployee(id); if (!e) return;
  document.getElementById('attTimeIn').value = e.shiftIn;
  document.getElementById('attTimeOut').value = e.shiftOut;
}
/* autoLateUT() lives in payroll-core.js (shared with the Employee Portal) */

async function saveAttendance() {
  var empId = document.getElementById('attEmp').value;
  var date = document.getElementById('attDate').value;
  if (!empId || !date) { toast('Employee and date required.', 'red'); return; }
  var emp = getEmployee(empId);
  if (!emp || !canAccessBranch(emp.branchId)) { toast('Access denied.', 'red'); return; }

  var bioStatus = document.getElementById('attBioStatus').value;
  var dayStatus = document.getElementById('attDayStatus').value;
  var tIn = document.getElementById('attTimeIn').value;
  var tOut = document.getElementById('attTimeOut').value;
  var ovLate = document.getElementById('attLate').value;
  var ovUT = document.getElementById('attUT').value;
  var ot = parseFloat(document.getElementById('attOT').value) || 0;
  var holiday = document.getElementById('attHoliday').value;
  var notes = document.getElementById('attNotes').value.trim();

  var late = 0, ut = 0;
  if (dayStatus === 'present') {
    var auto = autoLateUT(emp, tIn, tOut, bioStatus);
    late = ovLate !== '' ? parseInt(ovLate, 10) : auto.late;
    ut = ovUT !== '' ? parseInt(ovUT, 10) : auto.ut;
  }
  var editId = document.getElementById('attEditId').value;
  var isEdit = !!editId;
  var id = editId || uid();

  if (!isEdit) {
    var dup = null;
    var existing = scopedAttendance();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].empId === empId && existing[i].date === date) { dup = existing[i]; break; }
    }
    if (dup) {
      var proceed = await confirmDialog(
        'Duplicate record',
        emp.name + ' already has a record on ' + fmtDate(date) + '. Add another anyway?',
        { icon: 'warning', confirmText: 'Add anyway' }
      );
      if (!proceed) return;
    }
  }
  var prev = null;
  for (var k = 0; k < state.attendance.length; k++) if (state.attendance[k].id === id) prev = state.attendance[k];

  var entry = {
    id: id, branchId: emp.branchId, empId: empId, date: date,
    dayStatus: dayStatus, bioStatus: bioStatus,
    timeIn: tIn, timeOut: tOut, late: late, ut: ut, ot: ot, holiday: holiday, notes: notes,
    source: prev ? prev.source : 'manual',
    importBatchId: prev ? prev.importBatchId : null,
    createdAt: prev ? prev.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (isEdit) {
    for (var j = 0; j < state.attendance.length; j++) if (state.attendance[j].id === id) state.attendance[j] = entry;
  } else {
    state.attendance.push(entry);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'Attendance', id, (isEdit ? 'Updated ' : 'Logged ') + dayStatus + ' for ' + emp.name + ' on ' + fmtDate(date), { employee: emp.name, date: date, dayStatus: dayStatus });
  toast(isEdit ? 'Entry updated.' : 'Entry logged.');
  closeModal('modalAttendance');
  renderCurrentPage();
}
function editAttendance(id) {
  var a = null;
  for (var i = 0; i < state.attendance.length; i++) if (state.attendance[i].id === id) a = state.attendance[i];
  if (!a) return;
  if (!canAccessBranch(a.branchId)) { toast('Access denied.', 'red'); return; }
  var sel = document.getElementById('attEmp');
  var list = scopedEmployees();
  var html = '';
  for (var k = 0; k < list.length; k++) {
    var e = list[k];
    html += '<option value="' + e.id + '">' + esc(e.name) + ' — ' + esc(e.empId || '') + '</option>';
  }
  sel.innerHTML = html;
  document.getElementById('attEditId').value = a.id;
  document.getElementById('attEmp').value = a.empId;
  document.getElementById('attDate').value = a.date;
  document.getElementById('attDayStatus').value = a.dayStatus;
  document.getElementById('attBioStatus').value = a.bioStatus;
  document.getElementById('attTimeIn').value = a.timeIn || '';
  document.getElementById('attTimeOut').value = a.timeOut || '';
  document.getElementById('attLate').value = a.late || '';
  document.getElementById('attUT').value = a.ut || '';
  document.getElementById('attOT').value = a.ot || '';
  document.getElementById('attHoliday').value = a.holiday || 'none';
  document.getElementById('attNotes').value = a.notes || '';
  document.getElementById('attModalTitle').textContent = 'Edit Attendance';
  openModal('modalAttendance');
}

async function deleteAttendance(id) {
  var a = null;
  for (var i = 0; i < state.attendance.length; i++) if (state.attendance[i].id === id) a = state.attendance[i];
  if (!a) return;
  if (!canAccessBranch(a.branchId)) { toast('Access denied.', 'red'); return; }
  var e = getEmployee(a.empId);
  var ok = await confirmDialog(
    'Delete attendance?',
    'Delete attendance for ' + (e ? e.name : '?') + ' on ' + fmtDate(a.date) + '?',
    { danger: true, confirmText: 'Delete' }
  );
  if (!ok) return;
  state.attendance = state.attendance.filter(function (x) { return x.id !== id; });
  saveState();
  addLog('DELETE', 'Attendance', id, 'Deleted attendance for ' + (e ? e.name : '?'), { employee: e ? e.name : null, date: a.date });
  toast('Deleted.', 'red');
  renderAttendance();
}

var attEmpFilter = '', attSearch = '', attStatusFilter = '', attDeptFilter = '', attDateFilter = '', attBranchFilter = '';

function renderAttendance() {
  var period = selectedPeriod(); if (!period) return;

  var deptSet = {};
  var scoped = scopedEmployees();
  for (var i = 0; i < scoped.length; i++) { var dep = scoped[i].department; if (dep) deptSet[dep] = 1; }
  var depts = Object.keys(deptSet).sort();

  var list = scopedAttendance().filter(function (a) { return a.date >= period.start && a.date <= period.end; });
  if (attEmpFilter) list = list.filter(function (a) { return a.empId === attEmpFilter; });
  if (attStatusFilter) list = list.filter(function (a) { return a.dayStatus === attStatusFilter; });
  if (attDeptFilter) list = list.filter(function (a) { var e = getEmployee(a.empId); return e && (e.department || '') === attDeptFilter; });
  if (attDateFilter) list = list.filter(function (a) { return a.date === attDateFilter; });
  if (attBranchFilter) list = list.filter(function (a) { return a.branchId === attBranchFilter; });
  if (attSearch) {
    var qs = attSearch.toLowerCase();
    list = list.filter(function (a) { var e = getEmployee(a.empId); return e && e.name.toLowerCase().indexOf(qs) >= 0; });
  }

  list.sort(function (a, b) { return b.date.localeCompare(a.date) || (getEmployee(a.empId) || {}).name.localeCompare((getEmployee(b.empId) || {}).name); });

  var leaveMap = {};
  for (var li = 0; li < state.leaves.length; li++) {
    var lv = state.leaves[li];
    if (lv.status !== 'approved') continue;
    var lvStart = new Date(lv.startDate + 'T00:00:00');
    var lvEnd = new Date(lv.endDate + 'T00:00:00');
    var lvD = new Date(lvStart);
    while (lvD <= lvEnd) {
      var lvKey = lv.empId + '|' + lvD.getFullYear() + '-' + pad2(lvD.getMonth() + 1) + '-' + pad2(lvD.getDate());
      leaveMap[lvKey] = lv;
      lvD.setDate(lvD.getDate() + 1);
    }
  }

  var totalLate = 0, totalUT = 0, totalOT = 0, totalAbsent = 0, totalPresent = 0;
  for (var s = 0; s < list.length; s++) {
    totalLate += list[s].late || 0; totalUT += list[s].ut || 0; totalOT += list[s].ot || 0;
    if (list[s].dayStatus === 'absent') totalAbsent++;
    if (list[s].dayStatus === 'present') totalPresent++;
  }

  document.getElementById('topbarActions').innerHTML =
    '<button onclick="goto(\'import\')" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">↑ Import</button>' +
    '<button onclick="openAddAttendance()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap">+ Log time</button>';

  var showBranchCol = isAdmin() && getBranchContext() === 'all';
  var html = renderCorrectionInbox();
  html += '<div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">';
  html += statCard('Records Shown', list.length, 'blue');
  html += statCard('Present', totalPresent, 'emerald');
  html += statCard('Absent', totalAbsent, 'red');
  html += statCard('Late + UT', (totalLate + totalUT), 'amber');
  html += statCard('OT (hrs)', totalOT, 'violet');
  html += '</div>';

  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="flex flex-wrap gap-2 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<div class="relative flex-1 min-w-[180px] max-w-xs"><input type="text" placeholder="Search employee…" value="' + esc(attSearch) + '" oninput="attSearch=this.value;renderAttendance()" class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"><svg class="ico absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></div>';

  if (showBranchCol) {
    html += '<select onchange="attBranchFilter=this.value;renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Branches</option>';
    for (var bi = 0; bi < state.branches.length; bi++) html += '<option value="' + state.branches[bi].id + '"' + (attBranchFilter === state.branches[bi].id ? ' selected' : '') + '>' + esc(state.branches[bi].name) + '</option>';
    html += '</select>';
  }

  html += '<select onchange="attDeptFilter=this.value;renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Departments</option>';
  for (var d = 0; d < depts.length; d++) html += '<option value="' + esc(depts[d]) + '"' + (depts[d] === attDeptFilter ? ' selected' : '') + '>' + esc(depts[d]) + '</option>';
  html += '</select>';

  html += '<select onchange="attEmpFilter=this.value;renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Employees</option>';
  for (var ei = 0; ei < scoped.length; ei++) html += '<option value="' + scoped[ei].id + '"' + (scoped[ei].id === attEmpFilter ? ' selected' : '') + '>' + esc(scoped[ei].name) + '</option>';
  html += '</select>';

  html += '<select onchange="attStatusFilter=this.value;renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Status</option><option value="present"' + (attStatusFilter === 'present' ? ' selected' : '') + '>Present</option><option value="absent"' + (attStatusFilter === 'absent' ? ' selected' : '') + '>Absent</option><option value="leave"' + (attStatusFilter === 'leave' ? ' selected' : '') + '>Leave</option><option value="holiday"' + (attStatusFilter === 'holiday' ? ' selected' : '') + '>Holiday</option></select>';

  html += '<input type="date" value="' + esc(attDateFilter) + '" onchange="attDateFilter=this.value;renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" title="Filter by date">';
  if (attDateFilter) html += '<button onclick="attDateFilter=\'\';renderAttendance()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">✕ Clear</button>';

  html += '</div>';

  if (list.length) {
    html += '<div class="w-full overflow-x-auto">';
    html += '<table class="w-full min-w-[1200px] text-sm">';
    html += '<thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500 sticky top-0 z-10"><tr>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Date</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Employee</th>';
    if (showBranchCol) html += '<th class="px-3 py-2.5 text-left font-semibold">Branch</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Department</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Status</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Bio</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">In</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Out</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Late</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">UT</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">OT</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Source</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Actions</th>';
    html += '</tr></thead><tbody>';
    for (var r = 0; r < list.length; r++) {
      var a = list[r]; var e = getEmployee(a.empId) || { name: '', empId: '', department: '' };
      var leaveRecord = leaveMap[(a.empId || '') + '|' + a.date];
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(a.date) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex items-center gap-2"><div class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-[10px] font-semibold shrink-0">' + initials(e.name) + '</div><div><div class="text-xs font-medium">' + esc(e.name) + '</div><div class="text-[10px] text-slate-500">' + esc(e.empId || '') + '</div></div></div></td>';
      if (showBranchCol) html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + esc(getBranchName(a.branchId)) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + esc(e.department || '—') + '</td>';
      var corr = openCorrectionOn(a.empId, a.date);
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">' + dayBadge(a.dayStatus) + (corr ? ' <button onclick="openDisputeDetail(\'' + corr.id + '\')" class="ml-2 text-[12px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 decoration-blue-300 dark:decoration-blue-700" title="Employee asked to correct this day">' + esc(corr.ticketNo) + '</button>' : '') + (leaveRecord ? ' <span class="ml-1">' + leaveTypeBadge(leaveRecord.leaveType) + '</span>' : '') + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">' + bioBadge(a.bioStatus) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (a.timeIn || '—') + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (a.timeOut || '—') + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.late || 0) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.ut || 0) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (a.ot || 0) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">' + (a.source || 'manual') + '</span></td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1"><button onclick="editAttendance(\'' + a.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button><button onclick="deleteAttendance(\'' + a.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Delete</button></div></td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';
  } else {
    html += emptyState('▤', 'No attendance records', '+ Log Attendance', 'openAddAttendance()');
  }
  html += '</div>';

  document.getElementById('contentInner').innerHTML = html;
}

/* =================================================================
   LEAVES
   ================================================================= */
var leaveSearch = '';
var leaveStatusFilter = '';
var leaveTypeFilter = '';

function renderLeaves() {
  var list = scopedLeaves();
  if (leaveSearch) {
    var s = leaveSearch.toLowerCase();
    list = list.filter(function (l) {
      var e = getEmployee(l.empId) || {};
      return (e.name || '').toLowerCase().indexOf(s) >= 0;
    });
  }
  if (leaveStatusFilter) list = list.filter(function (l) { return l.status === leaveStatusFilter; });
  if (leaveTypeFilter) list = list.filter(function (l) { return l.leaveType === leaveTypeFilter; });
  list.sort(function (a, b) {
    if (leaveSort === 'start') return (b.startDate || '').localeCompare(a.startDate || '');
    if (leaveSort === 'start_asc') return (a.startDate || '').localeCompare(b.startDate || '');
    if (leaveSort === 'name') return ((getEmployee(a.empId) || {}).name || '').localeCompare((getEmployee(b.empId) || {}).name || '');
    if (leaveSort === 'days') return (b.days || 0) - (a.days || 0);
    if (leaveSort === 'pending') return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || (b.createdAt || '').localeCompare(a.createdAt || '');
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  document.getElementById('topbarActions').innerHTML =
    '<button onclick="openAddLeave()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add Leave</button>';

  var totalApproved = list.filter(function (l) { return l.status === 'approved'; }).length;
  var totalPending = list.filter(function (l) { return l.status === 'pending'; }).length;
  var totalPaid = list.filter(function (l) { return l.status === 'approved' && isPaidLeaveType(l.leaveType); }).length;

  var html = '';
  html += '<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">';
  html += statCard('Leave Records', list.length, 'blue');
  html += statCard('Approved', totalApproved, 'emerald');
  html += statCard('Pending', totalPending, 'amber');
  html += statCard('Paid Leaves', totalPaid, 'violet');
  html += '</div>';

  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="flex flex-wrap gap-2 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<div class="relative flex-1 min-w-[180px] max-w-xs"><input type="text" placeholder="Search employee…" value="' + esc(leaveSearch) + '" oninput="leaveSearch=this.value;renderLeaves()" class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"><svg class="ico absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></div>';
  html += '<select onchange="leaveTypeFilter=this.value;renderLeaves()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Types</option>';
  for (var t = 0; t < LEAVE_TYPES.length; t++) html += '<option value="' + LEAVE_TYPES[t].id + '"' + (leaveTypeFilter === LEAVE_TYPES[t].id ? ' selected' : '') + '>' + LEAVE_TYPES[t].label + '</option>';
  html += '</select>';
  html += '<select onchange="leaveStatusFilter=this.value;renderLeaves()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Status</option>';
  for (var s = 0; s < LEAVE_STATUSES.length; s++) html += '<option value="' + LEAVE_STATUSES[s] + '"' + (leaveStatusFilter === LEAVE_STATUSES[s] ? ' selected' : '') + '>' + LEAVE_STATUSES[s] + '</option>';
  html += '</select>';
  html += listSelect('leaveSort=this.value;renderLeaves()', leaveSort, [['newest', 'Sort: newest request'], ['pending', 'Sort: pending first'], ['start', 'Sort: start date, latest'], ['start_asc', 'Sort: start date, earliest'], ['name', 'Sort: employee A–Z'], ['days', 'Sort: most days']]);
  html += '<span class="text-xs text-slate-500 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800">' + list.length + ' shown</span>';
  html += '</div>';

  if (list.length) {
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[1000px] text-sm">';
    html += '<thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Employee</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Type</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Start</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">End</th>';
    html += '<th class="px-4 py-2.5 text-right font-semibold">Days</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Reason</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Status</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Actions</th>';
    html += '</tr></thead><tbody>';
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      var e = getEmployee(l.empId) || { name: '?', empId: '' };
      var statusColor = { approved: 'emerald', pending: 'amber', rejected: 'red', cancelled: 'slate' }[l.status] || 'slate';
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex items-center gap-2"><div class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-[10px] font-semibold shrink-0">' + initials(e.name) + '</div><div><div class="text-xs font-medium">' + esc(e.name) + '</div><div class="text-[10px] text-slate-500">' + esc(e.empId || '') + '</div></div></div></td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">' + leaveTypeBadge(l.leaveType) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(l.startDate) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + fmtDate(l.endDate) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (l.days || '—') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 max-w-[200px] truncate" title="' + esc(l.reason || '') + '">' + (l.createdBy === l.empId ? '<span class="text-[9px] font-semibold uppercase text-blue-600 mr-1">Portal</span>' : '') + esc(l.reason || '—') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">' + statusDot(statusColor, String(l.status).charAt(0).toUpperCase() + String(l.status).slice(1), l.status === 'cancelled') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1 flex-wrap">';
      if (l.status === 'pending') {
        html += '<button onclick="approveLeave(\'' + l.id + '\')" class="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs">Approve</button>';
        html += '<button onclick="rejectLeave(\'' + l.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs">Reject</button>';
      } else if (l.status === 'approved') {
        html += '<button onclick="cancelLeave(\'' + l.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs">Cancel</button>';
      }
      html += '<button onclick="editLeave(\'' + l.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs">Edit</button>';
      html += '<button onclick="deleteLeave(\'' + l.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Delete</button>';
      html += '</div></td></tr>';
    }
    html += '</tbody></table></div>';
  } else {
    html += emptyState('◇', 'No leave records', '+ Add Leave', 'openAddLeave()');
  }
  html += '</div>';
  document.getElementById('contentInner').innerHTML = html;
}

function openAddLeave() { openLeaveModal(null, null); }
function openAddLeaveFor(empId) { openLeaveModal(null, empId); }

function openLeaveModal(editId, presetEmpId) {
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  if (!emps.length) { toast('Add employees first.', 'red'); return; }
  var sel = document.getElementById('lvEmp');
  var opts = '';
  for (var i = 0; i < emps.length; i++) opts += '<option value="' + emps[i].id + '">' + esc(emps[i].name) + ' — ' + esc(emps[i].empId || '') + '</option>';
  sel.innerHTML = opts;
  if (presetEmpId) sel.value = presetEmpId;
  var tSel = document.getElementById('lvType'), tOpts = '';
  for (var t = 0; t < LEAVE_TYPES.length; t++) tOpts += '<option value="' + LEAVE_TYPES[t].id + '">' + LEAVE_TYPES[t].label + (LEAVE_TYPES[t].paid ? ' (paid)' : ' (unpaid)') + '</option>';
  tSel.innerHTML = tOpts;
  document.getElementById('lvEditId').value = editId || '';
  document.getElementById('lvType').value = 'paid';
  document.getElementById('lvStatus').value = 'pending';
  document.getElementById('lvStart').value = today();
  document.getElementById('lvEnd').value = today();
  document.getElementById('lvDays').value = '';
  document.getElementById('lvReason').value = '';
  document.getElementById('lvModalTitle').textContent = editId ? 'Edit Leave' : 'Add Leave';
  openModal('modalLeave');
}

function editLeave(id) {
  var l = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) l = state.leaves[i];
  if (!l) return;
  if (!canAccessBranch(l.branchId)) { toast('Access denied.', 'red'); return; }
  openLeaveModal(l.id, l.empId);
  document.getElementById('lvType').value = l.leaveType;
  document.getElementById('lvStatus').value = l.status;
  document.getElementById('lvStart').value = l.startDate;
  document.getElementById('lvEnd').value = l.endDate;
  document.getElementById('lvDays').value = l.days || '';
  document.getElementById('lvReason').value = l.reason || '';
}

function saveLeave() {
  var empId = document.getElementById('lvEmp').value;
  var leaveType = document.getElementById('lvType').value;
  var status = document.getElementById('lvStatus').value;
  var start = document.getElementById('lvStart').value;
  var end = document.getElementById('lvEnd').value;
  var daysInput = document.getElementById('lvDays').value;
  var reason = document.getElementById('lvReason').value.trim();

  if (!empId || !start || !end) { toast('Employee and dates required.', 'red'); return; }
  if (end < start) { toast('End date must be after start date.', 'red'); return; }
  var emp = getEmployee(empId);
  if (!emp || !canAccessBranch(emp.branchId)) { toast('Access denied.', 'red'); return; }

  var days = daysInput ? parseInt(daysInput, 10) : calcLeaveDays(start, end);
  if (days <= 0) { toast('Invalid leave days.', 'red'); return; }

  var editId = document.getElementById('lvEditId').value;
  var isEdit = !!editId;
  var id = editId || uid();
  var u = currentUser();
  var prev = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) prev = state.leaves[i];

  var leave = {
    id: id, branchId: emp.branchId, empId: empId,
    leaveType: leaveType, startDate: start, endDate: end, days: days,
    reason: reason, status: status,
    createdBy: prev ? prev.createdBy : (u ? u.id : null),
    approvedBy: status === 'approved' ? (prev && prev.approvedBy ? prev.approvedBy : (u ? u.id : null)) : null,
    createdAt: prev ? prev.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (isEdit) {
    for (var j = 0; j < state.leaves.length; j++) if (state.leaves[j].id === id) state.leaves[j] = leave;
  } else {
    state.leaves.push(leave);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'Leave', id, (isEdit ? 'Updated ' : 'Created ') + leaveType + ' leave for ' + emp.name, { employee: emp.name, type: leaveType, status: status, days: days });
  toast(isEdit ? 'Leave updated.' : 'Leave created.');
  closeModal('modalLeave');
  renderCurrentPage();
}

async function approveLeave(id) {
  var l = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) l = state.leaves[i];
  if (!l) return;
  if (!canAccessBranch(l.branchId)) { toast('Access denied.', 'red'); return; }
  if (blockOwn(l.empId)) return;
  var emp = getEmployee(l.empId);
  var ok = await confirmDialog(
    'Approve leave?',
    'Approve ' + leaveTypeLabel(l.leaveType).toLowerCase() + ' for ' + (emp ? emp.name : '?') + ' (' + l.days + ' day' + (l.days !== 1 ? 's' : '') + ')?',
    { icon: 'question', confirmText: 'Approve' }
  );
  if (!ok) return;
  var u = currentUser();
  l.status = 'approved';
  l.approvedBy = u ? u.id : null;
  l.updatedAt = new Date().toISOString();
  saveState();
  addLog('APPROVE', 'Leave', id, 'Approved leave for ' + (emp ? emp.name : '?'), { employee: emp ? emp.name : null, days: l.days, type: l.leaveType });
  toast('Leave approved.', 'green');
  refreshNavBadges(); renderCurrentPage();
}

async function rejectLeave(id) {
  var l = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) l = state.leaves[i];
  if (!l) return;
  if (blockOwn(l.empId)) return;
  if (!canAccessBranch(l.branchId)) { toast('Access denied.', 'red'); return; }
  var emp = getEmployee(l.empId);
  var ok = await confirmDialog(
    'Reject leave?',
    'Reject leave for ' + (emp ? emp.name : '?') + '?',
    { icon: 'warning', confirmText: 'Reject' }
  );
  if (!ok) return;
  l.status = 'rejected';
  l.updatedAt = new Date().toISOString();
  saveState();
  addLog('REJECT', 'Leave', id, 'Rejected leave for ' + (emp ? emp.name : '?'), { employee: emp ? emp.name : null, days: l.days });
  toast('Leave rejected.', 'amber');
  refreshNavBadges(); renderCurrentPage();
}

async function cancelLeave(id) {
  var l = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) l = state.leaves[i];
  if (!l) return;
  if (!canAccessBranch(l.branchId)) { toast('Access denied.', 'red'); return; }
  var emp = getEmployee(l.empId);
  var ok = await confirmDialog(
    'Cancel approved leave?',
    'Cancel ' + (l.days) + ' day' + (l.days !== 1 ? 's' : '') + ' of leave for ' + (emp ? emp.name : '?') + '?',
    { danger: true, confirmText: 'Cancel leave' }
  );
  if (!ok) return;
  l.status = 'cancelled';
  l.updatedAt = new Date().toISOString();
  saveState();
  addLog('CANCEL', 'Leave', id, 'Cancelled leave for ' + (emp ? emp.name : '?'), { employee: emp ? emp.name : null });
  toast('Leave cancelled.', 'amber');
  renderLeaves();
}

async function deleteLeave(id) {
  var l = null;
  for (var i = 0; i < state.leaves.length; i++) if (state.leaves[i].id === id) l = state.leaves[i];
  if (!l) return;
  if (!canAccessBranch(l.branchId)) { toast('Access denied.', 'red'); return; }
  var emp = getEmployee(l.empId);
  var ok = await confirmDialog(
    'Delete leave?',
    'Permanently delete leave record for ' + (emp ? emp.name : '?') + '? This cannot be undone.',
    { danger: true, confirmText: 'Delete' }
  );
  if (!ok) return;
  state.leaves = state.leaves.filter(function (x) { return x.id !== id; });
  saveState();
  addLog('DELETE', 'Leave', id, 'Deleted leave for ' + (emp ? emp.name : '?'), { employee: emp ? emp.name : null });
  toast('Leave deleted.', 'red');
  renderLeaves();
}

/* computePay() lives in payroll-core.js (shared with the Employee Portal) */

/* =================================================================
   PAYROLL
   ================================================================= */
var payrollTab = 'summary';
var payrollEmpFilter = '';

function renderPayroll() {
  document.getElementById('topbarActions').innerHTML = '';
  document.getElementById('topbarActions').className = 'flex items-center gap-2 whitespace-nowrap shrink-0';
  var html = '<div class="inline-flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">';
  html += '<button class="pay-tab px-4 py-1.5 rounded-lg text-xs font-medium" onclick="payrollTab=\'summary\';renderPayroll()">Payroll Summary</button>';
  html += '<button class="pay-tab px-4 py-1.5 rounded-lg text-xs font-medium" onclick="payrollTab=\'types\';renderPayroll()">Deduction Types</button>';
  html += '<button class="pay-tab px-4 py-1.5 rounded-lg text-xs font-medium" onclick="payrollTab=\'assignments\';renderPayroll()">Employee Assignments</button>';
  html += '</div><div id="payrollTabBody"></div>';
  document.getElementById('contentInner').innerHTML = html;

  var tabs = document.querySelectorAll('.pay-tab');
  var activeIdx = payrollTab === 'summary' ? 0 : (payrollTab === 'types' ? 1 : 2);
  for (var i = 0; i < tabs.length; i++) {
    if (i === activeIdx) {
      tabs[i].classList.add('bg-white', 'dark:bg-slate-900', 'shadow-sm');
      tabs[i].classList.remove('text-slate-600', 'dark:text-slate-400');
    } else {
      tabs[i].classList.add('text-slate-600', 'dark:text-slate-400');
    }
  }
  if (payrollTab === 'summary') renderPayrollSummary();
  else if (payrollTab === 'types') renderDeductionTypesTab();
  else renderEmployeeAssignmentsTab();
}

function renderPayrollSummary() {
  var period = selectedPeriod(); if (!period) return;
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  if (payrollEmpFilter) emps = emps.filter(function (e) { return e.id === payrollEmpFilter; });

  var rows = emps.map(function (emp) {
    var entries = scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; });
    return { emp: emp, p: computePay(emp, period, entries) };
  });

  var totalGross = 0, totalNet = 0, totalDed = 0;
  for (var i = 0; i < rows.length; i++) { totalGross += rows[i].p.gross; totalNet += rows[i].p.netPay; totalDed += rows[i].p.totalDed; }

  document.getElementById('topbarActions').innerHTML =
    '<button onclick="exportPayrollCSV()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Export CSV</button>' +
    '<button onclick="openPrintReport()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Print</button>' +
    '<button onclick="finalizePayroll()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">Finalize</button>';

  var showBranchCol = isAdmin() && getBranchContext() === 'all';
  var html = '';
  html += '<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">';
  html += statCard('Total Net Payroll', fmt$(totalNet), 'emerald');
  html += statCard('Total Gross', fmt$(totalGross), 'blue');
  html += statCard('Total Deductions', fmt$(totalDed));
  html += statCard('Employees', rows.length, 'violet');
  html += '</div>';

  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="flex flex-wrap gap-3 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<select onchange="payrollEmpFilter=this.value;renderPayrollSummary()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Employees</option>';
  var empOpts = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  for (var k = 0; k < empOpts.length; k++) html += '<option value="' + empOpts[k].id + '"' + (empOpts[k].id === payrollEmpFilter ? ' selected' : '') + '>' + esc(empOpts[k].name) + '</option>';
  html += '</select>';
  html += '<span class="text-xs text-slate-500">' + rows.length + ' employees</span>';
  html += '</div>';

  if (rows.length) {
    html += '<div class="w-full overflow-x-auto">';
    html += '<table class="w-full min-w-[1200px] text-sm">';
    html += '<thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500 sticky top-0 z-10"><tr>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Employee</th>';
    if (showBranchCol) html += '<th class="px-3 py-2.5 text-left font-semibold">Branch</th>';
    html += '<th class="px-3 py-2.5 text-left font-semibold">Type</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Days</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">PL</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Late</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">UT</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">OT</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Gross</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Govt</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Loans</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Total Ded.</th>';
    html += '<th class="px-3 py-2.5 text-right font-semibold">Net Pay</th>';
    html += '<th class="px-3 py-2.5"></th>';
    html += '</tr></thead><tbody>';
    for (var r = 0; r < rows.length; r++) {
      var emp = rows[r].emp, p = rows[r].p;
      var isWarning = p.netPay < (p.gross * 0.5) && p.gross > 0;
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50' + (isWarning ? ' bg-amber-50 dark:bg-amber-950/20' : '') + '">';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex items-center gap-2"><div class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-[10px] font-semibold shrink-0">' + initials(emp.name) + '</div><div><div class="text-xs font-medium">' + esc(emp.name) + '</div><div class="text-[10px] text-slate-500">' + esc(emp.empId || '') + '</div></div></div></td>';
      if (showBranchCol) html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + esc(getBranchName(emp.branchId)) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">' + emp.type + '</span></td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + p.daysPresent + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (p.daysPaidLeave > 0 ? 'text-violet-600' : '') + '">' + p.daysPaidLeave + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (p.lateMins > 0 ? 'text-amber-600' : '') + '">' + p.lateMins + 'm</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (p.utMins > 0 ? 'text-amber-600' : '') + '">' + p.utMins + 'm</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (p.otHrs > 0 ? 'text-emerald-600' : '') + '">' + p.otHrs + 'h</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + fmt$(p.gross) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right text-slate-600 dark:text-slate-300">' + fmt$(p.govtDed) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right text-slate-600 dark:text-slate-300">' + fmt$(p.customDedTotal) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right text-slate-600 dark:text-slate-300">' + fmt$(p.totalDed) + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right font-semibold">' + fmt$(p.netPay) + (isWarning ? ' <span class="text-amber-600" title="Net pay below 50% of gross">!</span>' : '') + '</td>';
      html += '<td class="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800"><button onclick="showPayslip(\'' + emp.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Payslip</button></td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';
  } else {
    html += emptyState('₱', 'No employees to process');
  }
  html += '</div>';
  document.getElementById('payrollTabBody').innerHTML = html;
}

function methodLabel(m) {
  if (m === 'attendance_late') return 'Auto: Late (per minute)';
  if (m === 'attendance_ut') return 'Auto: Undertime (per minute)';
  if (m === 'attendance_absent') return 'Auto: Absence (per day)';
  if (m === 'fixed') return 'Fixed amount';
  return m;
}

function renderDeductionTypesTab() {
  document.getElementById('topbarActions').innerHTML = '<button onclick="openAddDedType()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add Type</button>';
  var types = scopedDeductionTypes();
  var html = '';
  html += '<div class="mb-4 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500 rounded-none px-4 py-3">';
  html += '<strong>Late, Undertime, Absence</strong> carry an optional rate (0 = use employee\'s own rate). <strong>Cash Advance, Cash Bond, custom fixed</strong> take an amount at assignment. <strong>Government contributions</strong> are on the employee profile.';
  html += '</div>';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Deduction Types</div><div class="text-xs text-slate-500 mt-0.5">' + types.length + ' configured for ' + (getBranchContext() === 'all' ? 'all branches' : esc(getBranchName(getBranchContext()))) + '</div></div>';
  if (types.length) {
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[800px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500 sticky top-0 z-10"><tr>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Name</th>';
    if (isAdmin() && getBranchContext() === 'all') html += '<th class="px-4 py-2.5 text-left font-semibold">Branch</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Method</th>';
    html += '<th class="px-4 py-2.5 text-right font-semibold">Rate</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Recurring</th>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Status</th>';
    html += '<th class="px-4 py-2.5"></th></tr></thead><tbody>';
    for (var i = 0; i < types.length; i++) {
      var d = types[i];
      var isAtt = d.method !== 'fixed';
      var rateDisp = '—';
      if (isAtt) {
        if (d.rate > 0) rateDisp = fmt$(d.rate) + (d.method === 'attendance_absent' ? ' /day' : ' /min');
        else rateDisp = '<span class="text-slate-400">Auto</span>';
      }
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-medium">' + esc(d.name) + (d.description ? '<div class="text-[10px] text-slate-500 mt-0.5">' + esc(d.description) + '</div>' : '') + '</td>';
      if (isAdmin() && getBranchContext() === 'all') html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + esc(getBranchName(d.branchId)) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + methodLabel(d.method) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + rateDisp + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + (d.recurring ? '✓ Each cutoff' : '— One-time') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full ' + (d.active ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500') + '">' + (d.active ? 'Active' : 'Inactive') + '</span></td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1"><button onclick="editDedType(\'' + d.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs">Edit</button><button onclick="deleteDedType(\'' + d.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Delete</button></div></td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';
  } else {
    html += emptyState('−', 'No deduction types', '+ Add Type', 'openAddDedType()');
  }
  html += '</div>';
  document.getElementById('payrollTabBody').innerHTML = html;
}

function renderEmployeeAssignmentsTab() {
  document.getElementById('topbarActions').innerHTML = '<button onclick="openAddEmpDeduction()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Assign Deduction</button>';
  var allDeds = scopedEmployeeDeductions();
  var pendingReqs = allDeds.filter(function (d) { return d.pending; });
  var list = allDeds.filter(function (d) { return !d.pending && d.status !== 'rejected'; });
  var byEmp = {};
  for (var i = 0; i < list.length; i++) {
    if (!byEmp[list[i].empId]) byEmp[list[i].empId] = [];
    byEmp[list[i].empId].push(list[i]);
  }
  var html = '';
  html += '<div class="mb-4 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500 rounded-none px-4 py-3">Assign fixed deductions (loans, cash advances, cash bonds) to specific employees.</div>';
  html += renderCashAdvanceRequests(pendingReqs);
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Employee Deduction Assignments</div><div class="text-xs text-slate-500 mt-0.5">' + list.length + ' active</div></div>';
  var empIds = Object.keys(byEmp);
  if (empIds.length) {
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[900px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Employee</th><th class="px-4 py-2.5 text-left font-semibold">Deduction</th><th class="px-4 py-2.5 text-right font-semibold">Amount</th><th class="px-4 py-2.5 text-left font-semibold">Frequency</th><th class="px-4 py-2.5 text-right font-semibold">Balance</th><th class="px-4 py-2.5 text-left font-semibold">Notes</th><th class="px-4 py-2.5"></th></tr></thead><tbody>';
    for (var k = 0; k < empIds.length; k++) {
      var empId = empIds[k]; var e = getEmployee(empId); var deds = byEmp[empId];
      for (var j = 0; j < deds.length; j++) {
        var dd = deds[j]; var t = getDeductionType(dd.typeId);
        html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
        if (j === 0) html += '<td rowspan="' + deds.length + '" class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 align-top"><div class="flex items-center gap-2"><div class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 grid place-items-center text-slate-700 dark:text-slate-100 text-[10px] font-semibold shrink-0">' + initials(e ? e.name : '?') + '</div><div><div class="text-xs font-medium">' + esc(e ? e.name : '?') + '</div><div class="text-[10px] text-slate-500">' + esc(e ? e.empId : '') + '</div></div></div></td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-medium">' + esc(t ? t.name : 'Unknown') + '</td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (dd.amount > 0 ? fmt$(dd.amount) : '—') + '</td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + dd.frequency.replace('_', ' ') + '</td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + (dd.balance > 0 ? fmt$(dd.balance) : '—') + '</td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + esc(dd.notes || '—') + '</td>';
        html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><button onclick="removeEmployeeDeduction(\'' + dd.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Remove</button></td>';
        html += '</tr>';
      }
    }
    html += '</tbody></table></div>';
  } else {
    html += emptyState('−', 'No deductions assigned yet', '+ Assign Deduction', 'openAddEmpDeduction()');
  }
  html += '</div>';
  document.getElementById('payrollTabBody').innerHTML = html;
}

function onDedMethodChange() {
  var m = document.getElementById('dtMethod').value;
  var g = document.getElementById('dtRateGroup');
  var lbl = document.getElementById('dtRateLabel');
  var hint = document.getElementById('dtRateHint');
  if (m === 'fixed') { g.classList.add('hidden'); return; }
  g.classList.remove('hidden');
  if (m === 'attendance_absent') {
    lbl.textContent = 'Rate per day (₱) — optional';
    hint.textContent = "Leave 0 to use each employee's daily rate.";
  } else {
    lbl.textContent = 'Rate per minute (₱) — optional';
    hint.textContent = "Leave 0 to use each employee's per-minute rate.";
  }
}
function openAddDedType() {
  document.getElementById('dtEditId').value = '';
  document.getElementById('dtName').value = '';
  document.getElementById('dtDescription').value = '';
  document.getElementById('dtMethod').value = 'attendance_late';
  document.getElementById('dtRecurring').value = 'true';
  document.getElementById('dtActive').value = 'true';
  document.getElementById('dtRate').value = '';
  document.getElementById('dtModalTitle').textContent = 'Add Deduction Type';
  onDedMethodChange();
  openModal('modalDedType');
}
function editDedType(id) {
  var d = getDeductionType(id); if (!d) return;
  if (!canAccessBranch(d.branchId)) { toast('Access denied.', 'red'); return; }
  document.getElementById('dtEditId').value = d.id;
  document.getElementById('dtName').value = d.name;
  document.getElementById('dtDescription').value = d.description || '';
  document.getElementById('dtMethod').value = d.method;
  document.getElementById('dtRecurring').value = String(d.recurring);
  document.getElementById('dtActive').value = String(d.active);
  document.getElementById('dtRate').value = d.rate || 0;
  document.getElementById('dtModalTitle').textContent = 'Edit Deduction Type';
  onDedMethodChange();
  openModal('modalDedType');
}
function saveDeductionType() {
  var name = document.getElementById('dtName').value.trim();
  if (!name) { toast('Name required.', 'red'); return; }
  var editId = document.getElementById('dtEditId').value;
  var isEdit = !!editId;
  var branchId;
  var ctx = getBranchContext();
  if (ctx === 'all') {
    if (!state.branches.length) { toast('No branches yet.', 'red'); return; }
    branchId = state.branches[0].id;
  } else {
    branchId = ctx;
  }
  if (isEdit) {
    var prev = getDeductionType(editId);
    if (!prev || !canAccessBranch(prev.branchId)) { toast('Access denied.', 'red'); return; }
    branchId = prev.branchId;
  }
  var id = editId || uid();
  var method = document.getElementById('dtMethod').value;
  var dt = {
    id: id, branchId: branchId, name: name,
    description: document.getElementById('dtDescription').value.trim(),
    method: method,
    recurring: document.getElementById('dtRecurring').value === 'true',
    active: document.getElementById('dtActive').value === 'true',
    rate: method === 'fixed' ? 0 : (parseFloat(document.getElementById('dtRate').value) || 0)
  };
  if (isEdit) {
    for (var i = 0; i < state.deductionTypes.length; i++) if (state.deductionTypes[i].id === id) state.deductionTypes[i] = dt;
  } else {
    state.deductionTypes.push(dt);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'DeductionType', id, (isEdit ? 'Updated ' : 'Created ') + 'deduction type: ' + name, { name: name, method: method });
  toast(isEdit ? 'Type updated.' : 'Type added.');
  closeModal('modalDedType');
  renderPayroll();
}
async function deleteDedType(id) {
  var d = getDeductionType(id); if (!d) return;
  if (!canAccessBranch(d.branchId)) { toast('Access denied.', 'red'); return; }
  var ok = await confirmDialog(
    'Delete deduction type?',
    'Delete "' + d.name + '"? All employee assignments using it will also be removed.',
    { danger: true, confirmText: 'Delete' }
  );
  if (!ok) return;
  state.deductionTypes = state.deductionTypes.filter(function (x) { return x.id !== id; });
  state.employeeDeductions = state.employeeDeductions.filter(function (x) { return x.typeId !== id; });
  saveState();
  addLog('DELETE', 'DeductionType', id, 'Deleted deduction type: ' + d.name, { name: d.name });
  toast('Deleted.', 'red');
  renderPayroll();
}

function openAddEmpDeduction(empId) {
  var sel = document.getElementById('edEmp');
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  var html = '';
  for (var i = 0; i < emps.length; i++) html += '<option value="' + emps[i].id + '">' + esc(emps[i].name) + '</option>';
  sel.innerHTML = html;
  if (empId) sel.value = empId;
  var assignable = scopedDeductionTypes().filter(function (d) { return d.active && d.method === 'fixed'; });
  if (!assignable.length) { toast('No fixed deduction types available. Add one first.', 'red'); return; }
  var typeSel = document.getElementById('edType');
  var th = '';
  for (var k = 0; k < assignable.length; k++) th += '<option value="' + assignable[k].id + '">' + esc(assignable[k].name) + '</option>';
  typeSel.innerHTML = th;
  document.getElementById('edEditId').value = '';
  document.getElementById('edAmount').value = '';
  document.getElementById('edFrequency').value = 'per_cutoff';
  document.getElementById('edBalance').value = '';
  document.getElementById('edNotes').value = '';
  document.getElementById('edModalTitle').textContent = 'Assign Deduction';
  openModal('modalEmpDed');
}
function saveEmployeeDeduction() {
  var empId = document.getElementById('edEmp').value;
  var typeId = document.getElementById('edType').value;
  if (!empId || !typeId) { toast('Employee and type required.', 'red'); return; }
  var emp = getEmployee(empId);
  if (!emp || !canAccessBranch(emp.branchId)) { toast('Access denied.', 'red'); return; }
  var editId = document.getElementById('edEditId').value;
  var isEdit = !!editId;
  var id = editId || uid();
  var ded = {
    id: id, branchId: emp.branchId, empId: empId, typeId: typeId,
    amount: parseFloat(document.getElementById('edAmount').value) || 0,
    frequency: document.getElementById('edFrequency').value,
    balance: parseFloat(document.getElementById('edBalance').value) || 0,
    notes: document.getElementById('edNotes').value.trim(),
    active: true
  };
  if (isEdit) {
    for (var i = 0; i < state.employeeDeductions.length; i++) if (state.employeeDeductions[i].id === id) state.employeeDeductions[i] = ded;
  } else {
    state.employeeDeductions.push(ded);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'EmployeeDeduction', id, (isEdit ? 'Updated ' : 'Assigned ') + 'deduction for ' + emp.name, { employee: emp.name });
  toast('Deduction saved.');
  closeModal('modalEmpDed');
  if (currentPage === 'payroll') renderPayroll();
  else if (currentPage === 'employeeProfile') renderEmployeeProfile();
}
async function removeEmployeeDeduction(id) {
  var d = null;
  for (var i = 0; i < state.employeeDeductions.length; i++) if (state.employeeDeductions[i].id === id) d = state.employeeDeductions[i];
  if (!d) return;
  if (!canAccessBranch(d.branchId)) { toast('Access denied.', 'red'); return; }
  var emp = getEmployee(d.empId);
  var ok = await confirmDialog(
    'Remove deduction?',
    'Remove this deduction assignment for ' + (emp ? emp.name : '?') + '?',
    { danger: true, confirmText: 'Remove' }
  );
  if (!ok) return;
  state.employeeDeductions = state.employeeDeductions.filter(function (x) { return x.id !== id; });
  saveState();
  addLog('DELETE', 'EmployeeDeduction', id, 'Removed deduction assignment', {});
  toast('Removed.', 'red');
  if (currentPage === 'payroll') renderPayroll();
  else if (currentPage === 'employeeProfile') renderEmployeeProfile();
}

/* =================================================================
   PAYSLIP
   ================================================================= */
function showPayslip(empId) {
  var emp = getEmployee(empId); if (!emp) return;
  if (!canAccessBranch(emp.branchId)) { toast('Access denied.', 'red'); return; }
  var period = selectedPeriod(); if (!period) return;
  var entries = scopedAttendance().filter(function (a) { return a.empId === empId && a.date >= period.start && a.date <= period.end; });
  var p = computePay(emp, period, entries);
  var company = state.settings.company || 'Company';

  document.getElementById('psTitle').textContent = 'Payslip — ' + emp.name;
  var html = '';
  var empDisputes = state.disputes.filter(function (d) { return d.empId === emp.id && d.periodId === period.id && disputeIsOpen(d); });
  if (empDisputes.length) {
    html += '<div class="mb-4 border-l-4 border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-violet-800 dark:text-violet-300 px-4 py-3 rounded text-xs flex items-center justify-between gap-3">';
    html += '<span><strong>' + empDisputes.length + ' open dispute' + (empDisputes.length > 1 ? 's' : '') + '</strong> filed by this employee for this period.</span>';
    html += '<button onclick="closeModal(\'modalPayslip\');openDisputeDetail(\'' + empDisputes[0].id + '\')" class="px-2 py-1 rounded-md bg-violet-600 text-white text-[11px] font-medium shrink-0">Review →</button></div>';
  }
  if (isPeriodFinalized(emp.branchId, period.id)) {
    html += '<div class="mb-4 text-[11px] text-slate-500">Payroll for this period is <strong class="text-emerald-600">finalized</strong>. Figures below are recomputed from current records; the employee sees the finalized snapshot.</div>';
  }
  if (p.netPay < (p.gross * 0.5) && p.gross > 0) {
    html += '<div class="mb-4 border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-4 py-3 rounded text-xs">';
    html += '<strong>Warning:</strong> Net pay has fallen below 50% of gross due to heavy deductions.';
    html += '</div>';
  }
  html += '<div class="flex flex-wrap justify-between items-start gap-3 pb-4 mb-4 border-b border-slate-200 dark:border-slate-800">';
  html += '<div><div class="text-lg font-bold">' + esc(emp.name) + '</div>';
  html += '<div class="flex flex-wrap gap-2 mt-2 text-xs">';
  html += '<span class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">' + emp.type + '</span>';
  if (emp.department) html += '<span class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">' + esc(emp.department) + '</span>';
  html += '<span class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">' + esc(emp.empId || '') + '</span>';
  html += '<span class="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">' + esc(getBranchName(emp.branchId)) + '</span>';
  html += '</div></div>';
  html += '<div class="text-right text-xs text-slate-500">';
  html += '<div class="font-semibold text-slate-900 dark:text-white mb-1">' + esc(company) + '</div>';
  html += '<div>' + esc(period.label) + '</div>';
  html += '<div>Daily Rate: <strong class="text-slate-900 dark:text-white">' + fmt$(emp.dailyRate) + '</strong></div>';
  html += '<div>Hourly: <strong class="text-slate-900 dark:text-white">' + fmt$(p.hourly) + '</strong></div>';
  html += '</div></div>';

  function psRow(label, value, cls) {
    return '<div class="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm"><span>' + label + '</span><span class="' + (cls || '') + '">' + value + '</span></div>';
  }
  function psHead(t) { return '<div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-5 mb-2">' + t + '</div>'; }

  html += psHead('Earnings');
  html += psRow('Base Pay (' + p.payableDays + ' day' + (p.payableDays !== 1 ? 's' : '') + ')', fmt$(p.basePay), 'text-emerald-600');
  if (p.daysPaidLeave > 0) {
    html += psRow('Paid Leave (' + p.daysPaidLeave + ' day' + (p.daysPaidLeave !== 1 ? 's' : '') + ')', fmt$(p.daysPaidLeave * emp.dailyRate), 'text-violet-600');
  }
  html += psRow('Overtime (' + p.otHrs + ' hrs)', fmt$(p.otPay), 'text-emerald-600');
  html += psRow('Holiday Pay', fmt$(p.holidayPay), 'text-emerald-600');
  for (var ae = 0; ae < p.adjustments.length; ae++) if (p.adjustments[ae].amount >= 0) html += psRow(esc(p.adjustments[ae].label), fmt$(p.adjustments[ae].amount), 'text-emerald-600');
  html += '<div class="flex justify-between py-2 text-sm font-bold"><span>Gross Pay</span><span>' + fmt$(p.gross) + '</span></div>';

  html += psHead('Attendance Deductions');
  html += psRow('Absent (' + p.daysAbsent + ' day' + (p.daysAbsent !== 1 ? 's' : '') + ')', '− ' + fmt$(p.absentDed), 'text-slate-600 dark:text-slate-300');
  html += psRow('Late (' + p.lateMins + ' min)', '− ' + fmt$(p.lateDed), 'text-slate-600 dark:text-slate-300');
  html += psRow('Undertime (' + p.utMins + ' min)', '− ' + fmt$(p.utDed), 'text-slate-600 dark:text-slate-300');

  html += psHead('Government Contributions');
  html += psRow('SSS', '− ' + fmt$(p.sssDed), 'text-slate-600 dark:text-slate-300');
  html += psRow('PhilHealth', '− ' + fmt$(p.philHealthDed), 'text-slate-600 dark:text-slate-300');
  html += psRow('Pag-IBIG (HDMF)', '− ' + fmt$(p.pagIbigDed), 'text-slate-600 dark:text-slate-300');

  if (p.customDeds.length) {
    html += psHead('Other Deductions');
    for (var i = 0; i < p.customDeds.length; i++) html += psRow(esc(p.customDeds[i].name), '− ' + fmt$(p.customDeds[i].amount), 'text-slate-600 dark:text-slate-300');
  }
  var negAdj = p.adjustments.filter(function (a) { return a.amount < 0; });
  if (negAdj.length) {
    html += psHead('Adjustments');
    for (var na = 0; na < negAdj.length; na++) html += psRow(esc(negAdj[na].label), '− ' + fmt$(-negAdj[na].amount), 'text-slate-600 dark:text-slate-300');
  }
  html += '<div class="my-4 h-px bg-slate-200 dark:bg-slate-800"></div>';
  html += psRow('Total Deductions', '− ' + fmt$(p.totalDed), 'text-slate-600 dark:text-slate-300');
  html += '<div class="my-4 h-px bg-slate-200 dark:bg-slate-800"></div>';
  html += '<div class="flex justify-between py-2 text-base font-bold"><span>NET PAY</span><span class="text-blue-600 text-xl">' + fmt$(p.netPay) + '</span></div>';

  document.getElementById('psBody').innerHTML = html;
  openModal('modalPayslip');
}

function printPayslip() {
  var contentHtml = document.getElementById('psBody').innerHTML;
  var title = document.getElementById('psTitle').textContent;
  var w = window.open('', '', 'width=800,height=600');
  if (!w) { toast('Popup blocked.', 'red'); return; }
  w.document.write('<html><head><title>' + title + '</title><style>body{font-family:system-ui,sans-serif;font-size:13px;padding:24px;color:#0f172a}h2{border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:16px}.text-emerald-600{color:#059669}.text-violet-600{color:#7c3aed}.text-red-600{color:#dc2626}.text-blue-600{color:#2563eb;font-weight:bold}div.flex{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dashed #e2e8f0}.my-4{margin:16px 0}.h-px{height:1px;background:#e2e8f0}</style></head><body><h2>' + title + '</h2>' + contentHtml + '</body></html>');
  w.document.close();
  w.focus();
  setTimeout(function () { w.print(); w.close(); }, 250);
}

async function finalizePayroll() {
  var period = selectedPeriod(); if (!period) return;
  var ctx = getBranchContext();
  if (ctx === 'all') { toast('Select a specific branch to finalize.', 'amber'); return; }
  var existing = getFinalizedRecord(ctx, period.id);
  var openDisp = state.disputes.filter(function (d) { return d.branchId === ctx && d.periodId === period.id && disputeIsOpen(d); }).length;
  var ok = await confirmDialog(
    existing ? 'Re-finalize payroll?' : 'Finalize payroll?',
    (existing
      ? period.label + ' was already finalized on ' + fmtDateTime(existing.finalizedAt) + '. Re-finalizing replaces the snapshot employees see. Loan balances will NOT be deducted again.'
      : 'Finalize payroll for ' + period.label + '? Loan balances will be deducted automatically and employees will see this as their final payslip.') +
    (openDisp ? '\n\nNote: ' + openDisp + ' pay dispute' + (openDisp > 1 ? 's are' : ' is') + ' still open for this period.' : ''),
    { icon: openDisp ? 'warning' : 'question', confirmText: existing ? 'Re-finalize' : 'Finalize payroll' }
  );
  if (!ok) return;
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  var snapshot = [];
  for (var i = 0; i < emps.length; i++) {
    var emp = emps[i];
    var entries = scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; });
    var p = computePay(emp, period, entries);
    snapshot.push({ empId: emp.id, empName: emp.name, empCode: emp.empId, netPay: p.netPay, totalDed: p.totalDed, gross: p.gross, p: p });
  }
  if (!existing) {
    for (var k = 0; k < state.employeeDeductions.length; k++) {
      var d = state.employeeDeductions[k];
      if (d.branchId !== ctx || !d.active || d.pending) continue;
      if (d.startPeriodId && period.id < d.startPeriodId) continue;
      if (d.balance > 0 && d.frequency === 'per_cutoff') d.balance = Math.max(0, d.balance - d.amount);
    }
  }
  state.adjustments.forEach(function (a) { if (a.branchId === ctx && a.periodId === period.id && a.status !== 'void') a.status = 'paid'; });
  if (existing) state.payrollHistory = state.payrollHistory.filter(function (r) { return r !== existing; });
  var totalNet = 0;
  for (var s = 0; s < snapshot.length; s++) totalNet += snapshot[s].netPay;
  state.payrollHistory.unshift({
    id: uid(), branchId: ctx, periodId: period.id, periodLabel: period.label,
    finalizedAt: new Date().toISOString(), totalNet: totalNet, snapshot: snapshot
  });
  if (state.payrollHistory.length > 100) state.payrollHistory = state.payrollHistory.slice(0, 100);
  saveState();
  addLog('FINALIZE', 'Payroll', period.id, 'Finalized payroll for ' + period.label, { periodLabel: period.label, totalNet: totalNet });
  toast('Payroll finalized.', 'green');
  renderPayroll();
}

/* =================================================================
   DASHBOARD
   ================================================================= */
/* =================================================================
   IMPORT
   ================================================================= */
var importState = { step: 1, fileName: '', rawRows: [], headers: [], mapping: { empId: '', date: '', time: '', type: '' }, parsed: [], stats: { total: 0, valid: 0, duplicates: 0, unmatched: 0, invalid: 0 } };

function renderImportPage() {
  document.getElementById('topbarActions').innerHTML = '<button onclick="startImport()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">↑ New Import</button>';
  var batches = scopedImportBatches();
  var html = '';
  html += '<div class="mb-4 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500 rounded-none px-4 py-3"><strong>Biometric USB Import.</strong> Export attendance from your biometric device to USB, then upload. CSV, TXT, TSV supported.</div>';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Recent Import Batches</div><div class="text-xs text-slate-500 mt-0.5">' + batches.length + ' batches</div></div>';
  if (batches.length) {
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[800px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">File</th><th class="px-4 py-2.5 text-left font-semibold">Imported</th><th class="px-4 py-2.5 text-right font-semibold">Records</th><th class="px-4 py-2.5 text-right font-semibold">Matched</th><th class="px-4 py-2.5 text-right font-semibold">Unmatched</th><th class="px-4 py-2.5 text-right font-semibold">Duplicates</th><th class="px-4 py-2.5"></th>';
    html += '</tr></thead><tbody>';
    for (var i = 0; i < batches.length; i++) {
      var b = batches[i];
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-medium text-xs">' + esc(b.fileName) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + new Date(b.importedAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + b.recordsImported + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right text-emerald-600">' + b.matched + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (b.unmatched > 0 ? 'text-amber-600' : '') + '">' + b.unmatched + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right ' + (b.duplicates > 0 ? 'text-amber-600' : '') + '">' + b.duplicates + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><button onclick="deleteImportBatch(\'' + b.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Revert</button></td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';
  } else html += emptyState('↑', 'No imports yet', '↑ New Import', 'startImport()');
  html += '</div>';
  document.getElementById('contentInner').innerHTML = html;
}

async function deleteImportBatch(id) {
  var b = null;
  for (var i = 0; i < state.importBatches.length; i++) if (state.importBatches[i].id === id) b = state.importBatches[i];
  if (!b) return;
  if (!canAccessBranch(b.branchId)) { toast('Access denied.', 'red'); return; }
  var ok = await confirmDialog(
    'Revert import?',
    'Revert "' + b.fileName + '"? This will remove ' + b.recordsImported + ' attendance records.',
    { danger: true, confirmText: 'Revert import' }
  );
  if (!ok) return;
  state.attendance = state.attendance.filter(function (a) { return a.importBatchId !== id; });
  state.importBatches = state.importBatches.filter(function (x) { return x.id !== id; });
  saveState();
  addLog('REVERT', 'Import', id, 'Reverted import: ' + b.fileName, { fileName: b.fileName, records: b.recordsImported });
  toast('Reverted.', 'red');
  renderImportPage();
}

function startImport() {
  var ctx = getBranchContext();
  if (ctx === 'all') { toast('Select a specific branch to import into.', 'amber'); return; }
  importState = { step: 1, fileName: '', rawRows: [], headers: [], mapping: { empId: '', date: '', time: '', type: '' }, parsed: [], stats: { total: 0, valid: 0, duplicates: 0, unmatched: 0, invalid: 0 } };
  openImportModal();
}
function closeImport() {
  var m = document.getElementById('importModalTemp');
  if (m) m.remove();
}

function openImportModal() {
  var el = document.createElement('div');
  el.id = 'importModalTemp';
  el.className = 'fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4';
  el.innerHTML = '<div class="bg-white dark:bg-slate-900 rounded-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-xl border border-slate-200 dark:border-slate-800"><div class="sticky top-0 bg-white dark:bg-slate-900 px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between"><div class="font-semibold">Biometric Import</div><button onclick="closeImport()" class="w-8 h-8 grid place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">✕</button></div><div class="p-5" id="importBody"></div></div>';
  document.body.appendChild(el);
  renderImportStep();
}

function renderImportStep() {
  var body = document.getElementById('importBody');
  if (!body) return;
  var s = importState.step;
  var steps = ['Upload', 'Map Columns', 'Preview', 'Done'];
  var bar = '<div class="flex items-center gap-2 mb-5">';
  for (var i = 0; i < steps.length; i++) {
    var n = i + 1;
    var active = n === s, done = n < s;
    bar += '<div class="flex items-center gap-2 text-xs font-medium ' + (active ? 'text-blue-600' : done ? 'text-emerald-600' : 'text-slate-400') + '"><span class="w-6 h-6 rounded-full grid place-items-center text-[10px] font-bold ' + (active ? 'bg-blue-600 text-white' : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800') + '">' + (done ? '✓' : n) + '</span><span>' + steps[i] + '</span></div>';
    if (i < steps.length - 1) bar += '<div class="flex-1 h-px bg-slate-200 dark:bg-slate-800"></div>';
  }
  bar += '</div>';

  if (s === 1) {
    body.innerHTML = bar +
      '<div id="dropzone" onclick="document.getElementById(\'fileInput\').click()" class="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/20 transition">' +
      '<div class="text-3xl mb-2 opacity-60">↑</div>' +
      '<div class="font-semibold text-sm mb-1">Click to select a biometric file</div>' +
      '<div class="text-xs text-slate-500">CSV, TXT, TSV supported</div>' +
      '<input type="file" id="fileInput" accept=".csv,.txt,.tsv,text/*" style="display:none" onchange="handleImportFile(this.files[0])">' +
      '</div>';
    var dz = document.getElementById('dropzone');
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('border-blue-500', 'bg-blue-50'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('border-blue-500', 'bg-blue-50'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('border-blue-500', 'bg-blue-50'); if (e.dataTransfer.files[0]) handleImportFile(e.dataTransfer.files[0]); });
  } else if (s === 2) {
    var h = importState.headers;
    function selOpt(val) {
      var out = '<option value="">— select —</option>';
      for (var k = 0; k < h.length; k++) out += '<option value="' + esc(h[k]) + '"' + (h[k] === val ? ' selected' : '') + '>' + esc(h[k]) + '</option>';
      return out;
    }
    body.innerHTML = bar +
      '<div class="mb-4 text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-l-4 border-blue-500 rounded px-3 py-2">File: <strong>' + esc(importState.fileName) + '</strong> — ' + importState.rawRows.length + ' rows</div>' +
      '<div class="grid grid-cols-2 gap-3 mb-4">' +
      '<div><label class="block text-[13px] font-medium mb-1">Employee/Biometric ID *</label><select id="mapEmpId" onchange="updateMapping()" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">' + selOpt(importState.mapping.empId) + '</select></div>' +
      '<div><label class="block text-[13px] font-medium mb-1">Date *</label><select id="mapDate" onchange="updateMapping()" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">' + selOpt(importState.mapping.date) + '</select></div>' +
      '<div><label class="block text-[13px] font-medium mb-1">Time</label><select id="mapTime" onchange="updateMapping()" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">' + selOpt(importState.mapping.time) + '</select></div>' +
      '<div><label class="block text-[13px] font-medium mb-1">IN/OUT type (optional)</label><select id="mapType" onchange="updateMapping()" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">' + selOpt(importState.mapping.type) + '</select></div>' +
      '</div>' +
      '<div class="flex justify-end gap-2"><button onclick="importState.step=1;renderImportStep()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">← Back</button>' +
      '<button onclick="parseImportRecords()" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">Parse & Preview →</button></div>';
  } else if (s === 3) {
    var p = importState.parsed, stat = importState.stats;
    var rows = '';
    var maxP = Math.min(p.length, 200);
    for (var j = 0; j < maxP; j++) {
      var rr = p[j];
      rows += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + rr.row + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + esc(rr.bioId) + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 text-xs">' + (rr.empName ? esc(rr.empName) : '<span class="text-amber-600">unmatched</span>') + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (rr.date || '—') + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (rr.timeIn || '—') + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + (rr.timeOut || '—') + '</td>';
      rows += '<td class="px-3 py-2 border-b border-slate-100 dark:border-slate-800">' + previewStatusBadge(rr) + '</td></tr>';
    }
    body.innerHTML = bar +
      '<div class="grid grid-cols-4 gap-3 mb-4">' +
      '<div class="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"><div class="text-[10px] font-semibold uppercase text-slate-500">Total</div><div class="text-xl font-bold">' + stat.total + '</div></div>' +
      '<div class="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30"><div class="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">Ready</div><div class="text-xl font-bold text-emerald-700 dark:text-emerald-300">' + stat.valid + '</div></div>' +
      '<div class="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30"><div class="text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">Duplicates</div><div class="text-xl font-bold text-amber-700 dark:text-amber-300">' + stat.duplicates + '</div></div>' +
      '<div class="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30"><div class="text-[10px] font-semibold uppercase text-red-700 dark:text-red-300">Unmatched/Invalid</div><div class="text-xl font-bold text-red-700 dark:text-red-300">' + (stat.unmatched + stat.invalid) + '</div></div>' +
      '</div>' +
      '<div class="w-full overflow-x-auto max-h-[340px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg"><table class="w-full min-w-[700px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500 sticky top-0"><tr><th class="px-3 py-2 text-left">Row</th><th class="px-3 py-2 text-left">Bio ID</th><th class="px-3 py-2 text-left">Employee</th><th class="px-3 py-2 text-left">Date</th><th class="px-3 py-2 text-left">In</th><th class="px-3 py-2 text-left">Out</th><th class="px-3 py-2 text-left">Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="flex justify-end gap-2 mt-4"><button onclick="importState.step=2;renderImportStep()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">← Back</button>' +
      '<button onclick="commitImport()" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"' + (stat.valid === 0 ? ' disabled' : '') + '>Import ' + stat.valid + ' Record' + (stat.valid !== 1 ? 's' : '') + '</button></div>';
  } else {
    var st = importState.stats;
    body.innerHTML = bar +
      '<div class="text-center py-10">' +
      '<div class="text-5xl mb-3">✓</div>' +
      '<div class="text-lg font-bold mb-1">Import Complete</div>' +
      '<div class="text-sm text-slate-500 mb-5">' + st.valid + ' record' + (st.valid !== 1 ? 's' : '') + ' added.</div>' +
      '<div class="flex justify-center gap-2"><button onclick="closeImport()" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">Close</button>' +
      '<button onclick="closeImport();goto(\'attendance\')" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">View Attendance</button></div></div>';
  }
}
function previewStatusBadge(r) {
  var m = { ok: ['emerald', 'Ready'], duplicate: ['amber', 'Duplicate'], unmatched: ['red', 'Unmatched'], invalid: ['red', 'Invalid'] }[r.status] || ['slate', r.status];
  return statusDot(m[0], m[1]);
}
function updateMapping() {
  importState.mapping.empId = document.getElementById('mapEmpId').value;
  importState.mapping.date = document.getElementById('mapDate').value;
  importState.mapping.time = document.getElementById('mapTime').value;
  importState.mapping.type = document.getElementById('mapType').value;
}
function handleImportFile(file) {
  if (!file) return;
  importState.fileName = file.name;
  var reader = new FileReader();
  reader.onload = function (e) { parseImportText(e.target.result); };
  reader.readAsText(file);
}
function detectDelimiter(line) {
  var cands = [',', '\t', ';', '|']; var best = ',', bestN = 0;
  for (var i = 0; i < cands.length; i++) { var n = line.split(cands[i]).length; if (n > bestN) { bestN = n; best = cands[i]; } }
  return best;
}
function splitCSVLine(line, delim) {
  var out = [], cur = '', inQ = false;
  for (var i = 0; i < line.length; i++) {
    var c = line[i];
    if (c === '"' && !inQ) { inQ = true; continue; }
    if (c === '"' && inQ) { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; continue; }
    if (c === delim && !inQ) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  for (var j = 0; j < out.length; j++) out[j] = out[j].trim();
  return out;
}
function parseImportText(text) {
  var lines = text.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
  if (!lines.length) { toast('File empty.', 'red'); return; }
  var delim = detectDelimiter(lines[0]);
  var first = splitCSVLine(lines[0], delim);
  var looksLikeHeader = false;
  for (var i = 0; i < first.length; i++) if (/[a-zA-Z]/.test(first[i]) && /(id|name|date|time|no|emp|code|in|out|state)/i.test(first[i])) { looksLikeHeader = true; break; }
  var headers = looksLikeHeader ? first.slice() : first.map(function (_, idx) { return 'Column ' + (idx + 1); });
  var dataLines = looksLikeHeader ? lines.slice(1) : lines;
  var rows = dataLines.map(function (l) { return splitCSVLine(l, delim); });
  importState.headers = headers;
  importState.rawRows = rows;
  function find(pats) {
    for (var k = 0; k < headers.length; k++) {
      var hh = headers[k].toLowerCase();
      for (var m = 0; m < pats.length; m++) if (hh.indexOf(pats[m]) >= 0) return headers[k];
    }
    return '';
  }
  importState.mapping.empId = find(['emp id', 'employee id', 'biometric', 'bio id', 'enroll', 'user id', 'userid', 'employee no', 'id no', 'code', 'id', 'no']) || headers[0] || '';
  importState.mapping.date = find(['date', 'day', 'punch date']) || headers[1] || '';
  importState.mapping.time = find(['time', 'clock', 'punch', 'timestamp']) || headers[2] || '';
  importState.mapping.type = find(['type', 'state', 'status', 'in/out', 'punch type', 'check']) || '';
  importState.step = 2;
  renderImportStep();
}
function parseDateTime(value) {
  if (!value) return null;
  value = String(value).trim();
  var m = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) { var t1 = (value.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/) || [])[0] || ''; return { date: m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]), time: t1 }; }
  m = value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) { var t2 = (value.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/) || [])[0] || ''; return { date: m[3] + '-' + pad2(m[1]) + '-' + pad2(m[2]), time: t2 }; }
  return null;
}
function normalizeTime(t) { if (!t) return ''; var m = String(t).match(/(\d{1,2}):(\d{2})/); return m ? pad2(m[1]) + ':' + m[2] : ''; }

function parseImportRecords() {
  var mapping = importState.mapping, rawRows = importState.rawRows, headers = importState.headers;
  var idx = {};
  ['empId', 'date', 'time', 'type'].forEach(function (k) { idx[k] = mapping[k] ? headers.indexOf(mapping[k]) : -1; });
  var scopedEmps = scopedEmployees();
  var grouped = {};
  for (var r = 0; r < rawRows.length; r++) {
    var row = rawRows[r];
    var bioId = idx.empId >= 0 ? String(row[idx.empId] || '').trim() : '';
    var dateVal = idx.date >= 0 ? String(row[idx.date] || '').trim() : '';
    var timeVal = idx.time >= 0 ? String(row[idx.time] || '').trim() : '';
    if (timeVal && /[-/]/.test(timeVal) && !/^\d{1,2}:\d{2}/.test(timeVal)) {
      var dt = parseDateTime(timeVal); if (dt) { dateVal = dt.date; timeVal = dt.time; }
    } else {
      var dt2 = parseDateTime(dateVal); if (dt2) { if (!timeVal) timeVal = dt2.time || ''; dateVal = dt2.date; }
    }
    var t = normalizeTime(timeVal);
    var matchedEmp = null;
    for (var e1 = 0; e1 < scopedEmps.length; e1++) if (scopedEmps[e1].biometricId === bioId) { matchedEmp = scopedEmps[e1]; break; }
    if (!matchedEmp) for (var e2 = 0; e2 < scopedEmps.length; e2++) if (scopedEmps[e2].empId === bioId) { matchedEmp = scopedEmps[e2]; break; }
    var status = (!bioId || !dateVal) ? 'invalid' : (!matchedEmp ? 'unmatched' : 'ok');
    var key = bioId + '|' + dateVal;
    if (!grouped[key]) grouped[key] = { bioId: bioId, date: dateVal, empName: matchedEmp ? matchedEmp.name : '', empId: matchedEmp ? matchedEmp.id : null, times: [], status: status };
    if (t) grouped[key].times.push(t);
  }
  var parsed = [], keysArr = Object.keys(grouped);
  for (var g = 0; g < keysArr.length; g++) {
    var grp = grouped[keysArr[g]];
    grp.times.sort();
    var timeIn = grp.times[0] || '';
    var timeOut = grp.times.length > 1 ? grp.times[grp.times.length - 1] : '';
    var st = grp.status;
    if (st === 'ok') {
      var dup = false;
      var attn = scopedAttendance();
      for (var c = 0; c < attn.length; c++) if (attn[c].empId === grp.empId && attn[c].date === grp.date) { dup = true; break; }
      if (dup) st = 'duplicate';
    }
    parsed.push({ row: g + 1, bioId: grp.bioId, empId: grp.empId, empName: grp.empName, date: grp.date, timeIn: timeIn, timeOut: timeOut, status: st });
  }
  importState.parsed = parsed;
  var stat = { total: parsed.length, valid: 0, duplicates: 0, unmatched: 0, invalid: 0 };
  for (var p = 0; p < parsed.length; p++) {
    if (parsed[p].status === 'ok') stat.valid++;
    else if (parsed[p].status === 'duplicate') stat.duplicates++;
    else if (parsed[p].status === 'unmatched') stat.unmatched++;
    else if (parsed[p].status === 'invalid') stat.invalid++;
  }
  importState.stats = stat;
  importState.step = 3;
  renderImportStep();
}
function commitImport() {
  var ctx = getBranchContext();
  if (ctx === 'all') { toast('Select a branch first.', 'red'); return; }
  var batchId = uid();
  var period = selectedPeriod();
  var imported = 0;
  for (var i = 0; i < importState.parsed.length; i++) {
    var r = importState.parsed[i];
    if (r.status !== 'ok') continue;
    var emp = getEmployee(r.empId); if (!emp) continue;
    if (!canAccessBranch(emp.branchId)) continue;
    var bio = r.timeIn && r.timeOut ? 'complete' : (r.timeIn ? 'in_only' : 'out_only');
    var auto = autoLateUT(emp, r.timeIn, r.timeOut, bio);
    state.attendance.push({
      id: uid(), branchId: ctx, empId: r.empId, date: r.date, dayStatus: 'present', bioStatus: bio,
      timeIn: r.timeIn, timeOut: r.timeOut, late: auto.late, ut: auto.ut, ot: 0,
      holiday: 'none', notes: 'Imported from ' + importState.fileName,
      source: 'import', importBatchId: batchId, createdAt: new Date().toISOString()
    });
    imported++;
  }
  state.importBatches.unshift({
    id: batchId, branchId: ctx, fileName: importState.fileName, importedAt: new Date().toISOString(),
    recordsImported: imported, matched: importState.stats.valid,
    unmatched: importState.stats.unmatched, duplicates: importState.stats.duplicates,
    periodId: period ? period.id : null
  });
  importState.stats.valid = imported;
  importState.step = 4;
  saveState();
  addLog('IMPORT', 'Import', batchId, 'Imported ' + imported + ' records from ' + importState.fileName, { fileName: importState.fileName, records: imported });
  toast('Imported ' + imported + ' records.', 'green');
  renderImportStep();
}

/* =================================================================
   REPORTS
   ================================================================= */
function renderReports() {
  var period = selectedPeriod();
  var html = '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">';
  html += cardReport('Combined print report', 'Printable payroll + deductions report. Group by department, one per employee, or single table.', 'Open Print Report', 'openPrintReport()', 'primary');
  html += cardReport('Payroll Summary', 'Computed payroll for ' + (period ? esc(period.label) : '—'), 'Export CSV', 'exportPayrollCSV()');
  html += cardReport('Attendance Register', 'All attendance entries for the period.', 'Export CSV', 'exportAttendanceCSV()');
  html += cardReport('Employee Directory', 'Full employee list for this branch.', 'Export CSV', 'exportEmployeesCSV()');
  html += cardReport('Leaves Register', 'All leave records for this branch.', 'Export CSV', 'exportLeavesCSV()');
  html += cardReport('Deductions Register', 'Employee deduction assignments.', 'Export CSV', 'exportDeductionsCSV()');
  html += cardReport('Pay Disputes Register', 'Every dispute with category, claim, outcome, and resolution time.', 'Export CSV', 'exportDisputesCSV()');
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">';
  html += '<div class="font-semibold text-sm mb-1">Backup & Restore</div>';
  html += '<p class="text-xs text-slate-500 mb-4">Full JSON backup or restore.</p>';
  html += '<div class="flex gap-2"><button onclick="exportBackup()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Download backup</button>';
  html += '<label class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer">↑ Restore<input type="file" accept=".json" style="display:none" onchange="importBackup(this)"></label></div></div>';
  html += '</div>';
  document.getElementById('contentInner').innerHTML = html;
}
function cardReport(title, desc, btnLabel, btnAction, variant) {
  var cls = variant === 'primary' ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'border border-slate-300 dark:border-slate-700 hover:border-blue-400';
  return '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">' +
    '<div class="font-semibold text-sm mb-1">' + title + '</div>' +
    '<p class="text-xs text-slate-500 mb-4">' + desc + '</p>' +
    '<button onclick="' + btnAction + '" class="px-3 py-1.5 rounded-lg ' + cls + ' text-xs font-medium">' + btnLabel + '</button></div>';
}

function csvEsc(v) { var s = String(v == null ? '' : v); return /[,"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function downloadFile(name, type, content) {
  var blob = new Blob([content], { type: type });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
}
function exportPayrollCSV() {
  var period = selectedPeriod(); if (!period) return;
  var headers = ['Branch','Employee ID','Employee','Department','Type','Daily Rate','Days Present','Paid Leave Days','Absent Days','Leave Days','Late (min)','UT (min)','OT (hrs)','Base Pay','OT Pay','Holiday Pay','Gross','Late Ded','UT Ded','Absent Ded','SSS','PhilHealth','Pag-IBIG','Other Deductions','Total Deductions','Net Pay'];
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  var lines = [headers.join(',')];
  for (var i = 0; i < emps.length; i++) {
    var emp = emps[i];
    var entries = scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; });
    var p = computePay(emp, period, entries);
    var cells = [getBranchName(emp.branchId), emp.empId, emp.name, emp.department, emp.type, emp.dailyRate, p.daysPresent, p.daysPaidLeave, p.daysAbsent, p.daysLeave, p.lateMins, p.utMins, p.otHrs,
      fmtN(p.basePay), fmtN(p.otPay), fmtN(p.holidayPay), fmtN(p.gross),
      fmtN(p.lateDed), fmtN(p.utDed), fmtN(p.absentDed),
      fmtN(p.sssDed), fmtN(p.philHealthDed), fmtN(p.pagIbigDed), fmtN(p.customDedTotal),
      fmtN(p.totalDed), fmtN(p.netPay)];
    lines.push(cells.map(csvEsc).join(','));
  }
  downloadFile('payroll_' + period.id + '.csv', 'text/csv', lines.join('\n'));
  addLog('EXPORT', 'Report', null, 'Exported payroll CSV for ' + period.label, { periodLabel: period.label });
  toast('Payroll CSV exported.');
}
function exportAttendanceCSV() {
  var period = selectedPeriod(); if (!period) return;
  var headers = ['Branch','Date','Employee ID','Employee','Department','Status','Bio Status','Time In','Time Out','Late (min)','UT (min)','OT (hrs)','Holiday','Source','Notes'];
  var list = scopedAttendance().filter(function (a) { return a.date >= period.start && a.date <= period.end; });
  var lines = [headers.join(',')];
  for (var i = 0; i < list.length; i++) {
    var a = list[i]; var e = getEmployee(a.empId) || {};
    var cells = [getBranchName(a.branchId), a.date, e.empId || '', e.name || '', e.department || '', a.dayStatus, a.bioStatus, a.timeIn || '', a.timeOut || '', a.late || 0, a.ut || 0, a.ot || 0, a.holiday || 'none', a.source || 'manual', a.notes || ''];
    lines.push(cells.map(csvEsc).join(','));
  }
  downloadFile('attendance_' + period.id + '.csv', 'text/csv', lines.join('\n'));
  addLog('EXPORT', 'Report', null, 'Exported attendance CSV for ' + period.label, { periodLabel: period.label });
  toast('Attendance CSV exported.');
}
function exportEmployeesCSV() {
  var headers = ['Branch','Employee ID','Biometric ID','Name','Position','Department','Contact','Status','Type','Daily Rate','Shift In','Shift Out','OT Rate','SSS','PhilHealth','Pag-IBIG'];
  var emps = scopedEmployees();
  var lines = [headers.join(',')];
  for (var i = 0; i < emps.length; i++) {
    var e = emps[i];
    var cells = [getBranchName(e.branchId), e.empId, e.biometricId, e.name, e.position, e.department, e.contact, e.status, e.type, e.dailyRate, e.shiftIn, e.shiftOut, e.otRate, e.sss, e.philHealth, e.pagIbig];
    lines.push(cells.map(csvEsc).join(','));
  }
  downloadFile('employees_' + today() + '.csv', 'text/csv', lines.join('\n'));
  addLog('EXPORT', 'Report', null, 'Exported employee directory', {});
  toast('Employees CSV exported.');
}
function exportLeavesCSV() {
  var headers = ['Branch','Employee','Type','Start','End','Days','Status','Reason'];
  var list = scopedLeaves();
  var lines = [headers.join(',')];
  for (var i = 0; i < list.length; i++) {
    var l = list[i]; var e = getEmployee(l.empId) || {};
    var cells = [getBranchName(l.branchId), e.name || '', l.leaveType, l.startDate, l.endDate, l.days, l.status, l.reason || ''];
    lines.push(cells.map(csvEsc).join(','));
  }
  downloadFile('leaves_' + today() + '.csv', 'text/csv', lines.join('\n'));
  addLog('EXPORT', 'Report', null, 'Exported leaves register', {});
  toast('Leaves CSV exported.');
}
function exportDeductionsCSV() {
  var headers = ['Branch','Employee','Deduction','Amount','Frequency','Balance','Notes'];
  var list = scopedEmployeeDeductions();
  var lines = [headers.join(',')];
  for (var i = 0; i < list.length; i++) {
    var d = list[i];
    var e = getEmployee(d.empId) || {};
    var t = getDeductionType(d.typeId) || {};
    var cells = [getBranchName(d.branchId), e.name || '', t.name || '', d.amount, d.frequency, d.balance, d.notes];
    lines.push(cells.map(csvEsc).join(','));
  }
  downloadFile('deductions_' + today() + '.csv', 'text/csv', lines.join('\n'));
  addLog('EXPORT', 'Report', null, 'Exported deductions register', {});
  toast('Deductions CSV exported.');
}
function exportBackup() {
  var u = currentUser();
  var data = u && u.role === 'admin' ? state : {
    employees: scopedEmployees(), attendance: scopedAttendance(), leaves: scopedLeaves(),
    deductionTypes: scopedDeductionTypes(), employeeDeductions: scopedEmployeeDeductions(),
    importBatches: scopedImportBatches(), logs: scopedLogs(), settings: state.settings,
    disputes: scopedDisputes(), adjustments: q(state.adjustments),
    branches: state.branches.filter(function (b) { return canAccessBranch(b.id); })
  };
  downloadFile('paytrack_backup_' + today() + '.json', 'application/json', JSON.stringify(data, null, 2));
  toast('Backup downloaded.', 'amber');
}
function importBackup(input) {
  var file = input.files[0]; if (!file) return;
  var reader = new FileReader();
  reader.onload = async function (e) {
    try {
      var data = JSON.parse(e.target.result);
      var ok = await confirmDialog(
        'Restore backup?',
        'This will overwrite all current data with the contents of the backup file.',
        { danger: true, confirmText: 'Restore' }
      );
      if (!ok) return;
      state = Object.assign(state, data);
      saveState();
      populatePeriodSelect(); applyTheme(); refreshTopbar();
      toast('Backup restored.', 'amber');
      renderCurrentPage();
    } catch (err) { toast('Invalid backup.', 'red'); }
  };
  reader.readAsText(file);
  input.value = '';
}

/* =================================================================
   PRINT REPORT
   ================================================================= */
function openPrintReport() {
  if (getBranchContext() === 'all') { toast('Select a branch to print a report.', 'amber'); return; }
  var deptSet = {};
  var scoped = scopedEmployees();
  for (var i = 0; i < scoped.length; i++) if (scoped[i].department) deptSet[scoped[i].department] = 1;
  var depts = Object.keys(deptSet).sort();
  var sel = document.getElementById('prDept');
  var html = '<option value="">All Departments</option>';
  for (var k = 0; k < depts.length; k++) html += '<option value="' + esc(depts[k]) + '">' + esc(depts[k]) + '</option>';
  sel.innerHTML = html;
  openModal('modalPrintReport');
}
function generatePrintReport() {
  var period = selectedPeriod(); if (!period) { toast('Select period.', 'red'); return; }
  var deptFilter = document.getElementById('prDept').value;
  var groupBy = document.getElementById('prGroup').value;
  var includeDeds = document.getElementById('prIncludeDeds').checked;
  var includeAtt = document.getElementById('prIncludeAtt').checked;
  var title = document.getElementById('prTitle').value.trim() || 'Payroll & Deductions Report';
  var emps = scopedEmployees().filter(function (e) { return e.status !== 'archived'; });
  if (deptFilter) emps = emps.filter(function (e) { return (e.department || '') === deptFilter; });
  if (!emps.length) { toast('No employees match.', 'red'); return; }
  var rows = emps.map(function (emp) {
    var entries = scopedAttendance().filter(function (a) { return a.empId === emp.id && a.date >= period.start && a.date <= period.end; });
    return { emp: emp, p: computePay(emp, period, entries), entries: entries };
  });
  var html = buildPrintHTML(rows, period, { title: title, groupBy: groupBy, includeDeds: includeDeds, includeAtt: includeAtt, deptFilter: deptFilter });
  var w = window.open('', '_blank');
  if (!w) { toast('Popup blocked.', 'red'); return; }
  w.document.open(); w.document.write(html); w.document.close();
  closeModal('modalPrintReport');
  addLog('EXPORT', 'Report', null, 'Generated print report for ' + period.label, { periodLabel: period.label, groupBy: groupBy });
  setTimeout(function () { try { w.focus(); w.print(); } catch (e) { } }, 500);
}
function buildPrintHTML(rows, period, opts) {
  var title = opts.title, groupBy = opts.groupBy, includeDeds = opts.includeDeds, includeAtt = opts.includeAtt, deptFilter = opts.deptFilter;
  var company = state.settings.company || 'Company Name';
  var cy = cur$();
  var branchName = getBranchName(getBranchContext());
  function f(n) { return cy + (Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var header = '<div class="rpt-header"><div><h1>' + esc(company) + '</h1><div class="rpt-sub">' + esc(title) + '</div></div>';
  header += '<div class="rpt-period">';
  header += '<div><strong>Branch:</strong> ' + esc(branchName) + '</div>';
  header += '<div><strong>Period:</strong> ' + esc(period.label) + '</div>';
  if (deptFilter) header += '<div><strong>Department:</strong> ' + esc(deptFilter) + '</div>';
  header += '<div><strong>Employees:</strong> ' + rows.length + '</div>';
  header += '<div><strong>Generated:</strong> ' + new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) + '</div></div></div>';

  function summaryTable(list) {
    var h = '<table><thead><tr><th>#</th><th>Employee</th><th>Emp ID</th><th>Department</th><th class="r">Days</th><th class="r">PL</th><th class="r">Late</th><th class="r">UT</th><th class="r">OT</th><th class="r">Gross</th><th class="r">Govt</th><th class="r">Loans</th><th class="r">Total Ded.</th><th class="r">Net Pay</th></tr></thead><tbody>';
    var totG = 0, totGv = 0, totL = 0, totD = 0, totN = 0;
    for (var i = 0; i < list.length; i++) {
      var r = list[i], p = r.p, emp = r.emp;
      totG += p.gross; totGv += p.govtDed; totL += p.customDedTotal; totD += p.totalDed; totN += p.netPay;
      h += '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(emp.name) + '</td><td>' + esc(emp.empId || '') + '</td><td>' + esc(emp.department || '—') + '</td>';
      h += '<td class="r">' + p.daysPresent + '</td><td class="r">' + p.daysPaidLeave + '</td><td class="r">' + p.lateMins + '</td><td class="r">' + p.utMins + '</td><td class="r">' + p.otHrs + '</td>';
      h += '<td class="r">' + f(p.gross) + '</td><td class="r">' + f(p.govtDed) + '</td><td class="r">' + f(p.customDedTotal) + '</td><td class="r">' + f(p.totalDed) + '</td><td class="r"><strong>' + f(p.netPay) + '</strong></td></tr>';
    }
    h += '<tr class="totals-row"><td colspan="9" class="r">Subtotal</td><td class="r">' + f(totG) + '</td><td class="r">' + f(totGv) + '</td><td class="r">' + f(totL) + '</td><td class="r">' + f(totD) + '</td><td class="r">' + f(totN) + '</td></tr></tbody></table>';
    return h;
  }
  function deductionsTable(list) {
    var any = false;
    for (var i = 0; i < list.length; i++) if (list[i].p.customDeds.length) { any = true; break; }
    if (!any) return '<div style="font-size:10px;color:#64748b;font-style:italic;padding:6px 0">No additional fixed deductions.</div>';
    var h = '<table><thead><tr><th>Employee</th><th>Deduction</th><th class="r">Amount</th></tr></thead><tbody>';
    for (var k = 0; k < list.length; k++) {
      var r = list[k];
      if (r.p.customDeds.length) {
        for (var j = 0; j < r.p.customDeds.length; j++) {
          h += '<tr>';
          if (j === 0) h += '<td rowspan="' + r.p.customDeds.length + '">' + esc(r.emp.name) + '</td>';
          h += '<td>' + esc(r.p.customDeds[j].name) + '</td><td class="r">' + f(r.p.customDeds[j].amount) + '</td></tr>';
        }
      } else h += '<tr><td>' + esc(r.emp.name) + '</td><td style="color:#94a3b8">—</td><td class="r">—</td></tr>';
    }
    h += '</tbody></table>';
    return h;
  }
  function attendanceTable(list) {
    var h = '<table class="att-tbl"><thead><tr><th>Employee</th><th>Date</th><th>Status</th><th>Bio</th><th>In</th><th>Out</th><th class="r">Late</th><th class="r">UT</th><th class="r">OT</th></tr></thead><tbody>';
    for (var k = 0; k < list.length; k++) {
      var r = list[k];
      var ent = r.entries.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
      if (ent.length) {
        for (var j = 0; j < ent.length; j++) {
          var a = ent[j];
          h += '<tr>';
          if (j === 0) h += '<td rowspan="' + ent.length + '">' + esc(r.emp.name) + '</td>';
          h += '<td>' + esc(a.date) + '</td><td>' + esc(a.dayStatus) + '</td><td>' + esc(a.bioStatus) + '</td><td>' + esc(a.timeIn || '—') + '</td><td>' + esc(a.timeOut || '—') + '</td>';
          h += '<td class="r">' + (a.late || 0) + '</td><td class="r">' + (a.ut || 0) + '</td><td class="r">' + (a.ot || 0) + '</td></tr>';
        }
      } else h += '<tr><td>' + esc(r.emp.name) + '</td><td colspan="8" style="color:#94a3b8">No records</td></tr>';
    }
    h += '</tbody></table>';
    return h;
  }
  function employeePage(r) {
    var emp = r.emp, p = r.p;
    var h = '<div class="emp-block-page"><div class="emp-block"><div class="emp-head"><div><div class="emp-name">' + esc(emp.name) + '</div>';
    h += '<div class="emp-meta">' + esc(emp.empId || '') + ' · ' + esc(emp.position || emp.type) + ' · ' + esc(emp.department || 'No Department') + '</div></div>';
    h += '<div style="text-align:right;font-size:10px;color:#64748b"><div>Daily Rate: <strong>' + f(emp.dailyRate) + '</strong></div><div>Shift: ' + esc(emp.shiftIn) + '–' + esc(emp.shiftOut) + '</div><div>Branch: ' + esc(branchName) + '</div><div>' + esc(period.label) + '</div></div></div>';
    h += '<div class="cols"><div class="col"><h3>Earnings</h3>';
    h += '<div class="line"><span>Base Pay (' + p.payableDays + ' days)</span><span>' + f(p.basePay) + '</span></div>';
    if (p.daysPaidLeave > 0) h += '<div class="line"><span>Paid Leave (' + p.daysPaidLeave + ' days)</span><span>' + f(p.daysPaidLeave * emp.dailyRate) + '</span></div>';
    h += '<div class="line"><span>Overtime (' + p.otHrs + ' hrs)</span><span>' + f(p.otPay) + '</span></div>';
    h += '<div class="line"><span>Holiday Pay</span><span>' + f(p.holidayPay) + '</span></div>';
    h += '<div class="line total"><span>Gross Pay</span><span>' + f(p.gross) + '</span></div>';
    h += '<h3>Attendance Deductions</h3>';
    h += '<div class="line"><span>Absent (' + p.daysAbsent + ')</span><span>− ' + f(p.absentDed) + '</span></div>';
    h += '<div class="line"><span>Late (' + p.lateMins + ' min)</span><span>− ' + f(p.lateDed) + '</span></div>';
    h += '<div class="line"><span>Undertime (' + p.utMins + ' min)</span><span>− ' + f(p.utDed) + '</span></div>';
    h += '</div><div class="col"><h3>Government Contributions</h3>';
    h += '<div class="line"><span>SSS</span><span>− ' + f(p.sssDed) + '</span></div>';
    h += '<div class="line"><span>PhilHealth</span><span>− ' + f(p.philHealthDed) + '</span></div>';
    h += '<div class="line"><span>Pag-IBIG</span><span>− ' + f(p.pagIbigDed) + '</span></div>';
    if (p.customDeds.length) {
      h += '<h3>Other Deductions</h3>';
      for (var i = 0; i < p.customDeds.length; i++) h += '<div class="line"><span>' + esc(p.customDeds[i].name) + '</span><span>− ' + f(p.customDeds[i].amount) + '</span></div>';
    }
    h += '<h3>Summary</h3>';
    h += '<div class="line"><span>Total Deductions</span><span>− ' + f(p.totalDed) + '</span></div>';
    h += '<div class="net-line"><span>NET PAY</span><span>' + f(p.netPay) + '</span></div>';
    h += '</div></div>';
    if (includeAtt && r.entries.length) {
      h += '<h3 style="font-size:9px;text-transform:uppercase;color:#64748b;margin:14px 0 5px;border-bottom:1px solid #e2e8f0;padding-bottom:3px">Attendance</h3>';
      h += '<table class="att-tbl"><thead><tr><th>Date</th><th>Status</th><th>Bio</th><th>In</th><th>Out</th><th class="r">Late</th><th class="r">UT</th><th class="r">OT</th></tr></thead><tbody>';
      var ent = r.entries.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
      for (var j = 0; j < ent.length; j++) {
        var a = ent[j];
        h += '<tr><td>' + esc(a.date) + '</td><td>' + esc(a.dayStatus) + '</td><td>' + esc(a.bioStatus) + '</td><td>' + esc(a.timeIn || '—') + '</td><td>' + esc(a.timeOut || '—') + '</td>';
        h += '<td class="r">' + (a.late || 0) + '</td><td class="r">' + (a.ut || 0) + '</td><td class="r">' + (a.ot || 0) + '</td></tr>';
      }
      h += '</tbody></table>';
    }
    h += '</div></div>';
    return h;
  }
  var body = '';
  if (groupBy === 'none') {
    var tG = 0, tD = 0, tN = 0;
    for (var i = 0; i < rows.length; i++) { tG += rows[i].p.gross; tD += rows[i].p.totalDed; tN += rows[i].p.netPay; }
    body = '<div class="page">' + header + summaryTable(rows);
    if (includeDeds) body += '<h2>Deductions Breakdown</h2>' + deductionsTable(rows);
    if (includeAtt) body += '<h2 style="margin-top:14px">Attendance</h2>' + attendanceTable(rows);
    body += '<div class="grand-total">GRAND TOTAL | Gross: ' + f(tG) + ' | Deductions: ' + f(tD) + ' | NET PAY: ' + f(tN) + '</div>';
    body += '<div class="foot">' + esc(company) + ' · Generated ' + new Date().toLocaleString('en-PH') + '</div></div>';
  } else if (groupBy === 'department') {
    var byDept = {};
    for (var d = 0; d < rows.length; d++) { var dept = rows[d].emp.department || '(No Department)'; if (!byDept[dept]) byDept[dept] = []; byDept[dept].push(rows[d]); }
    var deptNames = Object.keys(byDept).sort();
    var tG2 = 0, tD2 = 0, tN2 = 0;
    for (var q = 0; q < rows.length; q++) { tG2 += rows[q].p.gross; tD2 += rows[q].p.totalDed; tN2 += rows[q].p.netPay; }
    body = '<div class="page">' + header;
    for (var dn = 0; dn < deptNames.length; dn++) {
      var list = byDept[deptNames[dn]];
      var sg = 0, sd = 0, sn = 0;
      for (var m = 0; m < list.length; m++) { sg += list[m].p.gross; sd += list[m].p.totalDed; sn += list[m].p.netPay; }
      body += '<div class="dept-block"><h2>' + esc(deptNames[dn]) + ' <span style="float:right;font-size:10px;font-weight:400;opacity:.85">' + list.length + ' employee' + (list.length !== 1 ? 's' : '') + '</span></h2>';
      body += summaryTable(list);
      body += '<div class="dept-subtotal"><span>' + esc(deptNames[dn]) + ' Subtotal</span><span>Gross: ' + f(sg) + ' | Deductions: ' + f(sd) + ' | <strong>Net: ' + f(sn) + '</strong></span></div>';
      if (includeDeds) body += deductionsTable(list);
      if (includeAtt) body += '<div style="margin-top:8px">' + attendanceTable(list) + '</div>';
      body += '</div>';
    }
    body += '<div class="grand-total">GRAND TOTAL | Gross: ' + f(tG2) + ' | Deductions: ' + f(tD2) + ' | NET PAY: ' + f(tN2) + '</div>';
    body += '<div class="foot">' + esc(company) + ' · Generated ' + new Date().toLocaleString('en-PH') + '</div></div>';
  } else {
    body = '<div class="page">' + header + '</div>';
    for (var e = 0; e < rows.length; e++) body += employeePage(rows[e]);
  }
  var css = '<style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:system-ui,-apple-system,sans-serif;font-size:10px;color:#0f172a;margin:0;padding:0}h1{font-size:18px;margin:0 0 3px}h2{font-size:12px;margin:0;padding:8px 12px;background:#0f172a;color:#fff;text-transform:uppercase}.rpt-header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px double #0f172a;padding-bottom:10px;margin-bottom:14px}.rpt-sub{font-size:11px;color:#64748b}.rpt-period{text-align:right;font-size:10px;line-height:1.6}table{width:100%;border-collapse:collapse;margin:0 0 14px;font-size:9.5px}th{background:#f1f5f9;text-align:left;padding:6px;border:1px solid #cbd5e1;font-weight:700;font-size:8.5px;text-transform:uppercase;color:#334155}td{padding:5px 6px;border:1px solid #e2e8f0;vertical-align:top}.r{text-align:right}.c{text-align:center}tr.totals-row td{background:#fef3c7;font-weight:700}.dept-block{margin-bottom:18px;page-break-inside:avoid}.dept-subtotal{background:#f1f5f9;padding:7px 12px;display:flex;justify-content:space-between;font-size:10px;font-weight:600;border:1px solid #cbd5e1;border-top:none}.grand-total{background:#0f172a;color:#fff;padding:12px 16px;text-align:center;font-size:13px;margin-top:18px}.emp-block{border:1px solid #cbd5e1;padding:12px 14px;margin-bottom:14px;page-break-inside:avoid}.emp-block-page{page-break-after:always}.emp-block-page:last-child{page-break-after:auto}.emp-head{display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px}.emp-name{font-size:14px;font-weight:700}.emp-meta{font-size:10px;color:#64748b;margin-top:3px}.cols{display:flex;gap:20px;flex-wrap:wrap}.col{flex:1;min-width:260px}.col h3{font-size:9px;text-transform:uppercase;color:#64748b;margin:12px 0 5px;border-bottom:1px solid #e2e8f0;padding-bottom:3px}.line{display:flex;justify-content:space-between;padding:3px 0;font-size:9.5px;border-bottom:1px dotted #e2e8f0}.line.total{font-weight:700;border-top:1px solid #0f172a;border-bottom:none;padding-top:6px;margin-top:4px;font-size:11px}.net-line{background:#fef3c7;padding:8px 10px;margin-top:8px;display:flex;justify-content:space-between;font-weight:700;font-size:13px;border:1px solid #fbbf24}.att-tbl{font-size:8.5px}.foot{text-align:center;font-size:9px;color:#94a3b8;margin-top:20px;border-top:1px solid #e2e8f0;padding-top:8px}@media screen{body{background:#e2e8f0;padding:20px}.page{background:#fff;padding:24px;max-width:1400px;margin:0 auto 20px;box-shadow:0 4px 20px rgba(0,0,0,.1)}}</style>';
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + esc(title) + ' — ' + esc(period.label) + '</title>' + css + '</head><body>' + body + '</body></html>';
}

/* =================================================================
   ACTIVITY LOG — with filters, structured output
   ================================================================= */
var logSearch = '';
var logActionFilter = '';
var logEntityFilter = '';
var logUserFilter = '';
var logBranchFilter = '';
var logDateFrom = '';
var logDateTo = '';

function renderActivity() {
  document.getElementById('topbarActions').innerHTML =
    '<button onclick="clearLogs()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Clear Logs</button>';

  var logs = scopedLogs();
  if (logSearch) {
    var s = logSearch.toLowerCase();
    logs = logs.filter(function (l) {
      return (l.description || '').toLowerCase().indexOf(s) >= 0 ||
             (l.userName || '').toLowerCase().indexOf(s) >= 0;
    });
  }
  if (logActionFilter) logs = logs.filter(function (l) { return l.action === logActionFilter; });
  if (logEntityFilter) logs = logs.filter(function (l) { return l.entityType === logEntityFilter; });
  if (logUserFilter) logs = logs.filter(function (l) { return l.userId === logUserFilter; });
  if (isAdmin() && logBranchFilter) logs = logs.filter(function (l) { return l.branchId === logBranchFilter; });
  if (logDateFrom) logs = logs.filter(function (l) { return l.ts >= logDateFrom; });
  if (logDateTo) logs = logs.filter(function (l) { return l.ts <= logDateTo + 'T23:59:59'; });

  var actionSet = {}, entitySet = {}, userSet = {};
  var allLogs = scopedLogs();
  for (var i = 0; i < allLogs.length; i++) {
    if (allLogs[i].action) actionSet[allLogs[i].action] = 1;
    if (allLogs[i].entityType) entitySet[allLogs[i].entityType] = 1;
    if (allLogs[i].userId) userSet[allLogs[i].userId] = allLogs[i].userName || allLogs[i].userId;
  }
  var actionKeys = Object.keys(actionSet).sort();
  var entityKeys = Object.keys(entitySet).sort();
  var userKeys = Object.keys(userSet).sort(function (a, b) { return (userSet[a] || '').localeCompare(userSet[b] || ''); });

  var b = document.getElementById('logBadge');
  if (b) b.textContent = scopedLogs().length;

  var html = '';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Activity Log</div>';
  html += '<div class="text-xs text-slate-500 mt-0.5">' + logs.length + ' of ' + scopedLogs().length + ' event' + (scopedLogs().length === 1 ? '' : 's') + '</div></div>';

  html += '<div class="flex flex-wrap gap-2 items-center p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">';
  html += '<div class="relative flex-1 min-w-[180px] max-w-xs"><input type="text" placeholder="Search…" value="' + esc(logSearch) + '" oninput="logSearch=this.value;renderActivity()" class="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"><svg class="ico absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></div>';

  html += '<select onchange="logActionFilter=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Actions</option>';
  for (var a = 0; a < actionKeys.length; a++) html += '<option value="' + esc(actionKeys[a]) + '"' + (logActionFilter === actionKeys[a] ? ' selected' : '') + '>' + esc(actionKeys[a]) + '</option>';
  html += '</select>';

  html += '<select onchange="logEntityFilter=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Entities</option>';
  for (var e = 0; e < entityKeys.length; e++) html += '<option value="' + esc(entityKeys[e]) + '"' + (logEntityFilter === entityKeys[e] ? ' selected' : '') + '>' + esc(entityKeys[e]) + '</option>';
  html += '</select>';

  html += '<select onchange="logUserFilter=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Users</option>';
  for (var u = 0; u < userKeys.length; u++) html += '<option value="' + esc(userKeys[u]) + '"' + (logUserFilter === userKeys[u] ? ' selected' : '') + '>' + esc(userSet[userKeys[u]]) + '</option>';
  html += '</select>';

  if (isAdmin()) {
    html += '<select onchange="logBranchFilter=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"><option value="">All Branches</option>';
    for (var bi = 0; bi < state.branches.length; bi++) html += '<option value="' + state.branches[bi].id + '"' + (logBranchFilter === state.branches[bi].id ? ' selected' : '') + '>' + esc(state.branches[bi].name) + '</option>';
    html += '</select>';
  }

  html += '<input type="date" value="' + esc(logDateFrom) + '" onchange="logDateFrom=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" title="From">';
  html += '<input type="date" value="' + esc(logDateTo) + '" onchange="logDateTo=this.value;renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" title="To">';

  if (logSearch || logActionFilter || logEntityFilter || logUserFilter || logBranchFilter || logDateFrom || logDateTo) {
    html += '<button onclick="logSearch=\'\';logActionFilter=\'\';logEntityFilter=\'\';logUserFilter=\'\';logBranchFilter=\'\';logDateFrom=\'\';logDateTo=\'\';renderActivity()" class="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">✕ Clear</button>';
  }
  html += '<span class="text-xs text-slate-500 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800">' + logs.length + ' shown</span>';
  html += '</div>';

  html += '<div class="p-5">';
  if (logs.length) {
    for (var i = 0; i < logs.length; i++) {
      var l = logs[i];
      var color = 'slate';
      if (l.action === 'CREATE' || l.action === 'LOGIN' || l.action === 'APPROVE' || l.action === 'IMPORT') color = 'emerald';
      else if (l.action === 'DELETE' || l.action === 'REJECT' || l.action === 'LOGIN_FAILED') color = 'red';
      else if (l.action === 'UPDATE' || l.action === 'CANCEL' || l.action === 'REVERT') color = 'amber';
      else if (l.action === 'LOGOUT' || l.action === 'FINALIZE' || l.action === 'EXPORT') color = 'blue';

      html += '<div class="flex gap-3 py-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0">';
      html += '<div class="w-8 h-8 rounded-lg shrink-0 grid place-items-center bg-' + color + '-100 dark:bg-' + color + '-950/40 text-' + color + '-700 dark:text-' + color + '-300 text-[10px] font-bold">' + esc((l.action || '?').slice(0, 3)) + '</div>';
      html += '<div class="flex-1 min-w-0">';
      html += '<div class="text-sm">' + esc(l.description || '(no description)') + '</div>';
      html += '<div class="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap gap-2">';
      html += '<span>' + esc(l.userName || 'system') + '</span>';
      if (l.entityType) html += '<span>' + esc(l.entityType) + '</span>';
      if (l.branchId) html += '<span>' + esc(getBranchName(l.branchId)) + '</span>';
      html += '<span>' + new Date(l.ts).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) + '</span>';
      html += '</div></div></div>';
    }
  } else {
    html += emptyState('≡', 'No activity matches');
  }
  html += '</div></div>';
  document.getElementById('contentInner').innerHTML = html;
}

async function clearLogs() {
  if (!isAdmin()) { toast('Admin only.', 'red'); return; }
  var ok = await confirmDialog(
    'Clear activity logs?',
    'All activity logs will be permanently removed. This cannot be undone.',
    { danger: true, confirmText: 'Clear all logs' }
  );
  if (!ok) return;
  state.logs = []; saveState();
  document.getElementById('logBadge').textContent = '0';
  renderActivity();
}

/* =================================================================
   BRANCHES (Admin only)
   ================================================================= */
function renderBranches() {
  if (!requireAdmin()) { goto('dashboard'); return; }
  document.getElementById('topbarActions').innerHTML = '<button onclick="openAddBranch()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add Branch</button>';

  var html = '';
  html += '<div class="mb-4 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500 rounded-none px-4 py-3">Admin only. Each branch has its own isolated employees, attendance, deductions, and payroll.</div>';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">Branches</div><div class="text-xs text-slate-500 mt-0.5">' + state.branches.length + ' total</div></div>';
  if (state.branches.length) {
    html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[800px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
    html += '<th class="px-4 py-2.5 text-left font-semibold">Name</th><th class="px-4 py-2.5 text-left font-semibold">Location</th><th class="px-4 py-2.5 text-left font-semibold">Status</th><th class="px-4 py-2.5 text-right font-semibold">Employees</th><th class="px-4 py-2.5 text-right font-semibold">Users</th><th class="px-4 py-2.5 text-right font-semibold">Records</th><th class="px-4 py-2.5"></th></tr></thead><tbody>';
    for (var i = 0; i < state.branches.length; i++) {
      var b = state.branches[i];
      var empCount = state.employees.filter(function (e) { return e.branchId === b.id; }).length;
      var userCount = state.users.filter(function (u) { return u.branchId === b.id; }).length;
      var attCount = state.attendance.filter(function (a) { return a.branchId === b.id; }).length;
      html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-medium">' + esc(b.name) + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">' + esc(b.location || '—') + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full ' + (b.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500') + '">' + b.status + '</span></td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + empCount + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + userCount + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-right">' + attCount + '</td>';
      html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1 justify-end">';
      html += '<button onclick="switchToBranch(\'' + b.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Open</button>';
      html += '<button onclick="editBranch(\'' + b.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button>';
      html += '<button onclick="deleteBranch(\'' + b.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Delete</button>';
      html += '</div></td></tr>';
    }
    html += '</tbody></table></div>';
  } else html += emptyState('▤', 'No branches yet', '+ Add Branch', 'openAddBranch()');
  html += '</div>';
  document.getElementById('contentInner').innerHTML = html;
}
function switchToBranch(id) {
  setBranchContext(id);
  populateBranchSwitcher();
  toast('Switched to ' + getBranchName(id), 'amber');
  goto('dashboard');
}
function openAddBranch() {
  if (!requireAdmin()) return;
  document.getElementById('brEditId').value = '';
  document.getElementById('brName').value = '';
  document.getElementById('brLocation').value = '';
  document.getElementById('brStatus').value = 'active';
  document.getElementById('brModalTitle').textContent = 'Add Branch';
  openModal('modalBranch');
}
function editBranch(id) {
  if (!requireAdmin()) return;
  var b = getBranchById(id); if (!b) return;
  document.getElementById('brEditId').value = b.id;
  document.getElementById('brName').value = b.name;
  document.getElementById('brLocation').value = b.location || '';
  document.getElementById('brStatus').value = b.status || 'active';
  document.getElementById('brModalTitle').textContent = 'Edit Branch';
  openModal('modalBranch');
}
function saveBranch() {
  if (!requireAdmin()) return;
  var name = document.getElementById('brName').value.trim();
  if (!name) { toast('Name required.', 'red'); return; }
  var editId = document.getElementById('brEditId').value;
  var isEdit = !!editId;
  var id = editId || uid();
  var b = {
    id: id, name: name,
    location: document.getElementById('brLocation').value.trim(),
    status: document.getElementById('brStatus').value,
    createdAt: isEdit && getBranchById(id) ? getBranchById(id).createdAt : new Date().toISOString()
  };
  if (isEdit) {
    for (var i = 0; i < state.branches.length; i++) if (state.branches[i].id === id) state.branches[i] = b;
  } else {
    state.branches.push(b);
  }
  saveState();
  addLog(isEdit ? 'UPDATE' : 'CREATE', 'Branch', id, (isEdit ? 'Updated ' : 'Created ') + 'branch: ' + name, { name: name });
  toast(isEdit ? 'Branch updated.' : 'Branch added.');
  closeModal('modalBranch');
  renderBranches();
  populateBranchSwitcher();
}
async function deleteBranch(id) {
  if (!requireAdmin()) return;
  var b = getBranchById(id); if (!b) return;
  var empCount = state.employees.filter(function (e) { return e.branchId === id; }).length;
  var ok = await confirmDialog(
    'Delete branch?',
    'Delete "' + b.name + '"? ' + empCount + ' employee(s) and all related data (attendance, leaves, deductions) will be permanently removed. This cannot be undone.',
    { danger: true, confirmText: 'Delete branch' }
  );
  if (!ok) return;
  state.branches = state.branches.filter(function (x) { return x.id !== id; });
  state.employees = state.employees.filter(function (x) { return x.branchId !== id; });
  state.attendance = state.attendance.filter(function (x) { return x.branchId !== id; });
  state.leaves = state.leaves.filter(function (x) { return x.branchId !== id; });
  state.deductionTypes = state.deductionTypes.filter(function (x) { return x.branchId !== id; });
  state.employeeDeductions = state.employeeDeductions.filter(function (x) { return x.branchId !== id; });
  state.importBatches = state.importBatches.filter(function (x) { return x.branchId !== id; });
  for (var i = 0; i < state.users.length; i++) if (state.users[i].branchId === id) state.users[i].branchId = null;
  saveState();
  addLog('DELETE', 'Branch', id, 'Deleted branch: ' + b.name, { name: b.name, employeesRemoved: empCount });
  toast('Branch deleted.', 'red');
  if (getBranchContext() === id) setBranchContext('all');
  renderBranches();
  populateBranchSwitcher();
}

/* =================================================================
   USERS (Admin only)
   ================================================================= */
function renderUsers() {
  if (!requireAdmin()) { goto('dashboard'); return; }
  document.getElementById('topbarActions').innerHTML = '<button onclick="openAddUser()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium">+ Add User</button>';
  var html = '';
  html += '<div class="mb-4 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500 rounded-none px-4 py-3">Username sign-ins that are not tied to an employee, such as the setup admin. To give an employee office access, use <button onclick=\"goto(\'access\')\" class=\"underline underline-offset-4 font-medium\">Access</button> instead.</div>';
  html += '<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">';
  html += '<div class="p-4 border-b border-slate-200 dark:border-slate-800"><div class="font-semibold text-sm">User Accounts</div><div class="text-xs text-slate-500 mt-0.5">' + state.users.filter(function (x) { return !x.empLink; }).length + ' total</div></div>';
  html += '<div class="w-full overflow-x-auto"><table class="w-full min-w-[800px] text-sm"><thead class="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase tracking-wider text-slate-500"><tr>';
  html += '<th class="px-4 py-2.5 text-left font-semibold">Name</th><th class="px-4 py-2.5 text-left font-semibold">Username</th><th class="px-4 py-2.5 text-left font-semibold">Role</th><th class="px-4 py-2.5 text-left font-semibold">Branch</th><th class="px-4 py-2.5 text-left font-semibold">Status</th><th class="px-4 py-2.5"></th>';
  html += '</tr></thead><tbody>';
  for (var i = 0; i < state.users.length; i++) {
    var u = state.users[i];
    if (u.empLink) continue;
    html += '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-medium">' + esc(u.name) + '</td>';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 font-mono text-xs">' + esc(u.username) + '</td>';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full ' + (u.role === 'admin' ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300') + '">' + u.role + '</span></td>';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">' + (u.role === 'admin' ? '<span class="text-slate-400">All branches</span>' : esc(getBranchName(u.branchId))) + '</td>';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><span class="text-[10px] px-2 py-0.5 rounded-full ' + (u.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500') + '">' + u.status + '</span></td>';
    html += '<td class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800"><div class="flex gap-1 justify-end">';
    html += '<button onclick="editUser(\'' + u.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button>';
    html += '<button onclick="deleteUser(\'' + u.id + '\')" class="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs">Delete</button>';
    html += '</div></td></tr>';
  }
  html += '</tbody></table></div></div>';
  document.getElementById('contentInner').innerHTML = html;
}
function onUserRoleChange() {
  var r = document.getElementById('usRole').value;
  var g = document.getElementById('usBranchGroup');
  if (r === 'admin') g.style.display = 'none';
  else g.style.display = '';
}
function populateUserBranchSelect(selectedId) {
  var sel = document.getElementById('usBranch');
  var html = '<option value="">— select branch —</option>';
  for (var i = 0; i < state.branches.length; i++) {
    var b = state.branches[i];
    html += '<option value="' + b.id + '"' + (b.id === selectedId ? ' selected' : '') + '>' + esc(b.name) + (b.status !== 'active' ? ' (inactive)' : '') + '</option>';
  }
  sel.innerHTML = html;
}
function openAddUser() {
  if (!requireAdmin()) return;
  document.getElementById('usEditId').value = '';
  document.getElementById('usName').value = '';
  document.getElementById('usUsername').value = '';
  document.getElementById('usPassword').value = '';
  document.getElementById('usRole').value = 'branch';
  document.getElementById('usStatus').value = 'active';
  populateUserBranchSelect('');
  onUserRoleChange();
  document.getElementById('usModalTitle').textContent = 'Add User';
  openModal('modalUser');
}
function editUser(id) {
  if (!requireAdmin()) return;
  var u = null;
  for (var i = 0; i < state.users.length; i++) if (state.users[i].id === id) u = state.users[i];
  if (!u) return;
  document.getElementById('usEditId').value = u.id;
  document.getElementById('usName').value = u.name;
  document.getElementById('usUsername').value = u.username;
  document.getElementById('usPassword').value = u.password;
  document.getElementById('usRole').value = u.role;
  document.getElementById('usStatus').value = u.status || 'active';
  populateUserBranchSelect(u.branchId);
  onUserRoleChange();
  document.getElementById('usModalTitle').textContent = 'Edit User';
  openModal('modalUser');
}
function saveUser() {
  if (!requireAdmin()) return;
  var name = document.getElementById('usName').value.trim();
  var username = document.getElementById('usUsername').value.trim();
  var password = document.getElementById('usPassword').value;
  var role = document.getElementById('usRole').value;
  var status = document.getElementById('usStatus').value;
  var branchId = role === 'branch' ? document.getElementById('usBranch').value : null;
  if (!name || !username || !password) { toast('Name, username, and password required.', 'red'); return; }
  if (role === 'branch' && !branchId) { toast('Please select a branch for this user.', 'red'); return; }
  var editId = document.getElementById('usEditId').value;
  for (var i = 0; i < state.users.length; i++) {
    if (state.users[i].username === username && state.users[i].id !== editId) { toast('Username already taken.', 'red'); return; }
  }
  var id = editId || uid();
  var existingUser = null;
  if (editId) for (var k = 0; k < state.users.length; k++) if (state.users[k].id === editId) existingUser = state.users[k];
  var u = { id: id, name: name, username: username, password: password, role: role, branchId: branchId, status: status, createdAt: existingUser ? existingUser.createdAt : new Date().toISOString() };
  if (editId) {
    for (var j = 0; j < state.users.length; j++) if (state.users[j].id === id) state.users[j] = u;
  } else {
    state.users.push(u);
  }
  saveState();
  addLog(editId ? 'UPDATE' : 'CREATE', 'User', id, (editId ? 'Updated ' : 'Created ') + 'user account: ' + username, { username: username, role: role });
  toast(editId ? 'User updated.' : 'User created.');
  closeModal('modalUser');
  renderUsers();
}
async function deleteUser(id) {
  if (!requireAdmin()) return;
  var me = currentUser();
  if (me && me.id === id) { toast('You cannot delete your own account.', 'red'); return; }
  var u = null;
  for (var i = 0; i < state.users.length; i++) if (state.users[i].id === id) u = state.users[i];
  if (!u) return;
  var ok = await confirmDialog(
    'Delete user?',
    'Delete "' + u.name + '" (' + u.username + ')? This cannot be undone.',
    { danger: true, confirmText: 'Delete user' }
  );
  if (!ok) return;
  state.users = state.users.filter(function (x) { return x.id !== id; });
  saveState();
  addLog('DELETE', 'User', id, 'Deleted user account: ' + u.username, { username: u.username });
  toast('User deleted.', 'red');
  renderUsers();
}

/* =================================================================
   ACCESS — who can open which system
   Everyone with an Employee ID has the employee portal. Office
   systems are granted here: a role (employee, supervisor, admin)
   plus extra apps (Tickets, Internet, Inventory).
   ================================================================= */
var accessQuery = '';
function renderAccess() {
  if (!requireAdmin()) { goto('dashboard'); return; }
  setTopbarActions('');
  var emps = state.employees.filter(function (e) { return e.status !== 'archived'; });
  var count = function (fn) { return emps.filter(fn).length; };
  var h = metricStrip([
    { label: 'Employee portal', value: emps.length, note: 'Everyone with an Employee ID', hero: true },
    { label: 'Admins', value: count(function (e) { return empAccess(e).role === 'admin'; }), note: 'Every system, all branches' },
    { label: 'Supervisors', value: count(function (e) { return empAccess(e).role === 'supervisor'; }), note: 'Payroll for their branch' },
    { label: 'Tickets', value: count(function (e) { return empSystems(e).indexOf('tickets') >= 0; }), note: 'Can open Tickets' },
    { label: 'Internet', value: count(function (e) { return empSystems(e).indexOf('isp') >= 0; }), note: 'Can open Internet' },
    { label: 'Inventory', value: count(function (e) { return empSystems(e).indexOf('inv') >= 0; }), note: 'Can open Inventory' }
  ]);
  h += '<div class="' + UI.card + ' overflow-hidden"><div class="card-head flex flex-wrap items-center gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">' +
    '<div class="text-[12.5px] text-slate-500 flex-1 min-w-[240px]">People sign in with their Employee ID. Their own timesheet and pay always stay in the employee portal, apart from the office systems below.</div>' +
    '<label class="relative w-full sm:w-64"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input value="' + esc(accessQuery) + '" oninput="accessQuery=this.value;paintAccess()" placeholder="Find a person" class="' + FIELD + ' !h-8 !pl-8"></label></div>' +
    '<div id="accessTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  paintAccess();
}
function paintAccess() {
  var el = document.getElementById('accessTable'); if (!el) return;
  var w = accessQuery.toLowerCase().split(/\s+/).filter(Boolean);
  var rows = state.employees.filter(function (e) {
    if (e.status === 'archived') return false;
    var hay = (e.name + ' ' + e.empId + ' ' + (e.position || '') + ' ' + getBranchName(e.branchId)).toLowerCase();
    return w.every(function (x) { return hay.indexOf(x) >= 0; });
  }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  var th = 'px-3 py-2 text-left text-[12px] font-medium text-slate-500 whitespace-nowrap';
  var h = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr>' +
    '<th class="' + th + ' !pl-4">Person</th><th class="' + th + '">Role</th><th class="' + th + ' hidden xl:table-cell">Payroll</th><th class="' + th + ' text-center">Tickets</th><th class="' + th + ' text-center">Internet</th><th class="' + th + ' text-center">Inventory</th><th class="' + th + ' hidden 2xl:table-cell !pr-4">Signs in to</th></tr></thead><tbody>';
  var me = currentUser() || {};
  rows.forEach(function (e) {
    var a = empAccess(e), sys = empSystems(e), admin = a.role === 'admin';
    var appCell = function (k) {
      if (admin) return '<span class="inline-flex text-blue-600" title="Admins have every system">' + icon('check') + '</span>';
      var on = sys.indexOf(k) >= 0, sw = switchBtn(on, "setEmpApp('" + e.id + "','" + k + "')", SYSTEMS[k].name + ' for ' + e.name);
      if (k !== 'inv' || !on) return sw;
      // Inventory also has a job role
      return '<div class="inline-flex flex-col items-center gap-1">' + sw + '<select onchange="setEmpInvRole(\'' + e.id + '\',this.value)" aria-label="Inventory role for ' + esc(e.name) + '" class="' + FIELD + ' !h-7 !w-auto !pr-7 !pl-2 !text-[12px]">' +
        Object.keys(INV_ROLES).map(function (r) { return '<option value="' + r + '"' + (a.invRole === r ? ' selected' : '') + '>' + INV_ROLES[r] + '</option>'; }).join('') + '</select></div>';
    };
    h += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0">' +
      '<td class="pl-4 pr-3 py-2.5"><div class="flex items-center gap-3">' + avatar(e.name, 28) + '<div class="min-w-0"><div class="font-medium truncate">' + esc(e.name) + (me.empLink === e.id ? ' <span class="text-slate-400 font-normal">(you)</span>' : '') + '</div>' +
      '<div class="text-[12px] text-slate-500 truncate max-w-[180px] xl:max-w-none"><span class="font-mono">' + esc(e.empId) + '</span> · ' + esc(e.position || '') + ' · ' + esc(getBranchName(e.branchId)) + '</div></div></div></td>' +
      '<td class="px-3 py-2.5"><select onchange="setEmpRole(\'' + e.id + '\',this.value)" class="' + FIELD + ' !h-8 !w-auto !pr-8 !text-[13px]">' +
      Object.keys(ACCESS_ROLES).map(function (k) { return '<option value="' + k + '"' + (a.role === k ? ' selected' : '') + '>' + ACCESS_ROLES[k] + '</option>'; }).join('') + '</select></td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap hidden xl:table-cell">' + (admin ? 'All branches' : a.role === 'supervisor' ? esc(getBranchName(e.branchId)) : '<span class="text-slate-400">—</span>') + '</td>' +
      '<td class="px-3 py-2.5 text-center">' + appCell('tickets') + '</td><td class="px-3 py-2.5 text-center">' + appCell('isp') + '</td><td class="px-3 py-2.5 text-center">' + appCell('inv') + '</td>' +
      '<td class="px-3 py-2.5 pr-4 hidden 2xl:table-cell"><div class="flex flex-wrap gap-1">' + chip('My portal', 'slate') + sys.map(function (k) { return chip(SYSTEMS[k].name, 'ink'); }).join('') + '</div></td></tr>';
  });
  if (!rows.length) h += '<tr><td colspan="7" class="px-4 py-12 text-center text-slate-500">No one matches.</td></tr>';
  el.innerHTML = h + '</tbody></table></div>';
}
function setEmpRole(id, role) {
  var e = getEmployee(id); if (!e) return;
  var a = empAccess(e), me = currentUser() || {};
  if (a.role === 'admin' && role !== 'admin') {
    var admins = state.employees.filter(function (x) { return x.status !== 'archived' && empAccess(x).role === 'admin'; }).length;
    var setupAdmin = state.users.some(function (u) { return !u.empLink && u.role === 'admin' && u.status === 'active'; });
    if (admins <= 1 && !setupAdmin) { errorDialog('Keep at least one admin', 'Make someone else an admin first.'); paintAccess(); return; }
    if (me.empLink === id) { errorDialog('You cannot remove your own admin role', 'Ask another admin to change it.'); paintAccess(); return; }
  }
  e.access = { role: role, apps: a.apps, invRole: a.invRole };
  afterAccessChange(e, e.name + ' is now ' + ACCESS_ROLES[role]);
}
function setEmpApp(id, app) {
  var e = getEmployee(id); if (!e) return;
  var a = empAccess(e), on = a.apps.indexOf(app) >= 0;
  a.apps = on ? a.apps.filter(function (x) { return x !== app; }) : a.apps.concat([app]);
  e.access = a;
  afterAccessChange(e, (on ? 'Removed ' : 'Gave ') + e.name + (on ? ' from ' : ' access to ') + SYSTEMS[app].name);
}
function setEmpInvRole(id, r) {
  var e = getEmployee(id); if (!e || !INV_ROLES[r]) return;
  var a = empAccess(e); a.invRole = r; e.access = a;
  afterAccessChange(e, e.name + ' is now ' + INV_ROLES[r] + ' in Inventory');
}
function afterAccessChange(e, msg) {
  syncEmpUser(e);
  addLog('UPDATE', 'Access', e.id, msg, { access: e.access });
  saveState();
  toast(msg + '.', 'green');
  renderAccess();
}

/* =================================================================
   INIT
   ================================================================= */
init();
