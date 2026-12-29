/* ============================================================
   PAYTRACK CRM — auth.js
   Shared: state, storage, session, branch context, helpers.
   Loaded by both login.html and index.html.
   ============================================================ */

var state = {
  branches: [],
  users: [],
  employees: [],
  attendance: [],
  leaves: [],
  deductionTypes: [],
  employeeDeductions: [],
  payrollHistory: [],
  importBatches: [],
  logs: [],
  disputes: [],
  adjustments: [],
  tickets: [],
  isp: null,
  inv: null,
  settings: { theme: 'light', currency: '₱', grace: 0, absentRule: 'full_day', company: '', disputeSlaDays: 5, disputeWindowDays: 60 }
};
var STORE_KEY = 'paytrack_crm_v3';
var SESSION_KEY = 'paytrack_session';

/* Leave types (extensible). `paid` = credited as a payable day in payroll. */
var LEAVE_TYPES = [
  { id: 'paid',      label: 'Paid Leave',      paid: true },
  { id: 'sick',      label: 'Sick Leave',      paid: true },
  { id: 'unpaid',    label: 'Unpaid Leave',    paid: false },
  { id: 'emergency', label: 'Emergency Leave', paid: false }
];
function getLeaveType(id) { for (var i = 0; i < LEAVE_TYPES.length; i++) if (LEAVE_TYPES[i].id === id) return LEAVE_TYPES[i]; return null; }
function isPaidLeaveType(id) { var t = getLeaveType(id); return !!(t && t.paid); }
function leaveTypeLabel(id) { var t = getLeaveType(id); return t ? t.label : (id || '—'); }
function leaveTypeBadge(id) {
  return '<span class="st st-' + (isPaidLeaveType(id) ? 'purple' : 'slate') + '"><b>' + esc(leaveTypeLabel(id)) + '</b></span>';
}
var LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

/* ---------- UTILITIES ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function pad2(s) { s = String(s); return s.length < 2 ? '0' + s : s; }
function cur$() { return state.settings.currency || '₱'; }
function fmt$(n) { return cur$() + (Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtN(n) { return (Number(n) || 0).toFixed(2); }
function grace() { return parseInt(state.settings.grace, 10) || 0; }
function timeToMins(t) { if (!t) return null; var p = t.split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1], 10); }
function shiftHrs(si, so) { var d = (timeToMins(so) || 0) - (timeToMins(si) || 0); return d / 60 || 8; }
var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmtDate(d) { if (!d) return '—'; var p = d.split('-'); return MONTHS[parseInt(p[1], 10) - 1] + ' ' + parseInt(p[2], 10) + ', ' + p[0]; }
function today() { var n = new Date(); return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate()); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function initials(name) {
  if (!name) return '?';
  var parts = name.split(' '), out = '';
  for (var i = 0; i < parts.length && out.length < 2; i++) if (parts[i]) out += parts[i][0];
  return out.toUpperCase();
}

/* ---------- STORAGE ---------- */
function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); return true; }
  catch (e) {
    console.error('[PayTrack] saveState', e);
    if (window.toast) toast('Could not save — browser storage is full. Remove large attachments or export a backup.', 'red');
    return false;
  }
}
function loadState() {
  try {
    var raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      var p = JSON.parse(raw);
      if (p) {
        state.branches = p.branches || [];
        state.users = p.users || [];
        state.employees = p.employees || [];
        state.attendance = p.attendance || [];
        state.leaves = p.leaves || [];
        state.deductionTypes = p.deductionTypes || [];
        state.employeeDeductions = p.employeeDeductions || [];
        state.payrollHistory = p.payrollHistory || [];
        state.importBatches = p.importBatches || [];
        state.logs = p.logs || [];
        state.disputes = p.disputes || [];
        state.adjustments = p.adjustments || [];
        state.tickets = p.tickets || [];
        state.isp = p.isp || null;
        state.inv = p.inv || null;
        state.tkDispatch = p.tkDispatch || null;
        state.settings = p.settings || state.settings;
      }
    }
  } catch (e) { console.error('[PayTrack] loadState', e); }
  if (!state.settings) state.settings = { theme: 'light', currency: '₱', grace: 0, absentRule: 'full_day', company: '' };
  if (!state.settings.theme) state.settings.theme = 'light';
  if (!state.settings.currency) state.settings.currency = '₱';
  if (!(state.settings.disputeSlaDays > 0)) state.settings.disputeSlaDays = 5;
  if (!(state.settings.disputeWindowDays > 0)) state.settings.disputeWindowDays = 60;
  // Migration: every employee needs a portal PIN to sign in to the Employee Portal
  var migrated = false;
  for (var m = 0; m < state.employees.length; m++) {
    if (!state.employees[m].pin) { state.employees[m].pin = '1234'; migrated = true; }
  }
  if (migrated) saveState();

  // Self-heal: reseed if admin or branches are missing
  var hasAdmin = false;
  for (var i = 0; i < state.users.length; i++) {
    if (state.users[i].username === 'admin' && state.users[i].role === 'admin' && state.users[i].password) { hasAdmin = true; break; }
  }
  if (!hasAdmin || !state.branches.length) {
    console.warn('[PayTrack] seeding demo. users:', state.users.length, 'branches:', state.branches.length);
    seedFresh();
  }
  migrateAccess();
}

function seedFresh() {
  var bA = uid(), bB = uid();
  state.branches = [
    { id: bA, name: 'Branch A', location: 'Main Office', status: 'active', createdAt: new Date().toISOString() },
    { id: bB, name: 'Branch B', location: 'Second Office', status: 'active', createdAt: new Date().toISOString() }
  ];
  state.users = [
    { id: uid(), name: 'System Admin', username: 'admin', password: 'admin123', role: 'admin', branchId: null, status: 'active', createdAt: new Date().toISOString() },
    { id: uid(), name: 'Branch A Manager', username: 'branchA', password: 'branchA123', role: 'branch', branchId: bA, status: 'active', createdAt: new Date().toISOString() },
    { id: uid(), name: 'Branch B Manager', username: 'branchB', password: 'branchB123', role: 'branch', branchId: bB, status: 'active', createdAt: new Date().toISOString() }
  ];

  var dtLate   = { name: 'Late',         description: '', method: 'attendance_late',   recurring: true, active: true, rate: 0 };
  var dtUT     = { name: 'Undertime',    description: '', method: 'attendance_ut',     recurring: true, active: true, rate: 0 };
  var dtAbsent = { name: 'Absence',      description: '', method: 'attendance_absent', recurring: true, active: true, rate: 0 };
  var dtCash   = { name: 'Cash Advance', description: '', method: 'fixed',             recurring: true, active: true, rate: 0 };
  var dtBond   = { name: 'Cash Bond',    description: '', method: 'fixed',             recurring: true, active: true, rate: 0 };

  function stamp(base, bid) {
    var c = JSON.parse(JSON.stringify(base));
    c.id = uid(); c.branchId = bid;
    return c;
  }
  state.deductionTypes = [
    stamp(dtLate, bA), stamp(dtUT, bA), stamp(dtAbsent, bA), stamp(dtCash, bA), stamp(dtBond, bA),
    stamp(dtLate, bB), stamp(dtUT, bB), stamp(dtAbsent, bB), stamp(dtCash, bB), stamp(dtBond, bB)
  ];

  var now = new Date(), y = now.getFullYear(), m = pad2(now.getMonth() + 1);
  var base = now.getDate() <= 15 ? (y + '-' + m + '-01') : (y + '-' + m + '-16');
  function d(n) { var dt = new Date(base + 'T00:00:00'); dt.setDate(dt.getDate() + n); return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }

  var e1 = uid(), e2 = uid(), e3 = uid();
  state.employees = [
    { id: e1, branchId: bA, empId: 'EMP-0001', biometricId: '1042', name: 'Maria Santos', position: 'Senior Associate', department: 'Operations', contact: '09171234567', status: 'active', type: 'regular', dailyRate: 620, shiftIn: '08:00', shiftOut: '17:00', otRate: 1.25, sss: 800, philHealth: 400, pagIbig: 200, pin: '1234', createdAt: new Date().toISOString() },
    { id: e2, branchId: bA, empId: 'EMP-0002', biometricId: '1043', name: 'Jose Reyes', position: 'Manager', department: 'Management', contact: '09181234567', status: 'active', type: 'exempt', dailyRate: 750, shiftIn: '08:00', shiftOut: '17:00', otRate: 1.25, sss: 1000, philHealth: 500, pagIbig: 200, pin: '1234', createdAt: new Date().toISOString() },
    { id: e3, branchId: bA, empId: 'EMP-0003', biometricId: '1044', name: 'Ana Cruz', position: 'Associate', department: 'Operations', contact: '09191234567', status: 'active', type: 'regular', dailyRate: 580, shiftIn: '08:00', shiftOut: '17:00', otRate: 1.25, sss: 700, philHealth: 350, pagIbig: 200, pin: '1234', createdAt: new Date().toISOString() }
  ];
  state.attendance = [
    { id: uid(), branchId: bA, empId: e1, date: d(0), dayStatus: 'present', bioStatus: 'complete', timeIn: '08:12', timeOut: '17:00', late: 12, ut: 0, ot: 0, holiday: 'none', notes: '', source: 'manual', importBatchId: null, createdAt: new Date().toISOString() },
    { id: uid(), branchId: bA, empId: e1, date: d(1), dayStatus: 'present', bioStatus: 'out_only', timeIn: '', timeOut: '17:00', late: 0, ut: 0, ot: 2, holiday: 'none', notes: 'Forgot bio-in', source: 'manual', importBatchId: null, createdAt: new Date().toISOString() },
    { id: uid(), branchId: bA, empId: e2, date: d(0), dayStatus: 'present', bioStatus: 'no_bio', timeIn: '08:00', timeOut: '17:00', late: 0, ut: 0, ot: 0, holiday: 'none', notes: '', source: 'manual', importBatchId: null, createdAt: new Date().toISOString() },
    { id: uid(), branchId: bA, empId: e3, date: d(0), dayStatus: 'present', bioStatus: 'complete', timeIn: '08:00', timeOut: '17:00', late: 0, ut: 0, ot: 0, holiday: 'none', notes: '', source: 'manual', importBatchId: null, createdAt: new Date().toISOString() },
    { id: uid(), branchId: bA, empId: e3, date: d(1), dayStatus: 'absent', bioStatus: 'no_bio', timeIn: '', timeOut: '', late: 0, ut: 0, ot: 0, holiday: 'none', notes: 'No show', source: 'manual', importBatchId: null, createdAt: new Date().toISOString() }
  ];
  // Five months of realistic history before the current period, so charts,
  // payslips and the dashboard have something to show in the demo.
  var rnd = (function (seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; })(42);
  var startH = new Date(base + 'T00:00:00'); startH.setMonth(startH.getMonth() - 5);
  var endH = new Date(); endH.setHours(0, 0, 0, 0); // up to yesterday
  [e1, e2, e3].forEach(function (eid, k) {
    for (var dt = new Date(startH); dt < endH; dt.setDate(dt.getDate() + 1)) {
      if (dt.getDay() === 0) continue; // Sunday rest day
      var ds = dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
      // Keep the hand-made days above, and leave two gaps for Maria so the
      // timesheet demo has missing days to fix.
      if (ds === d(0) || ds === d(1) || (eid === e1 && (ds === d(2) || ds === d(5)))) continue;
      var r = rnd();
      if (r < 0.04 + k * 0.02) {
        state.attendance.push({ id: uid(), branchId: bA, empId: eid, date: ds, dayStatus: 'absent', bioStatus: 'no_bio', timeIn: '', timeOut: '', late: 0, ut: 0, ot: 0, holiday: 'none', notes: '', source: 'import', importBatchId: null, createdAt: new Date().toISOString() });
        continue;
      }
      var late = rnd() < 0.18 ? Math.round(3 + rnd() * 22) : 0;
      var ot = rnd() < 0.22 ? (rnd() < 0.5 ? 1 : 2) : 0;
      var tin = '08:' + pad2(late), tout = ot ? (17 + ot) + ':00' : '17:00';
      state.attendance.push({ id: uid(), branchId: bA, empId: eid, date: ds, dayStatus: 'present', bioStatus: 'complete', timeIn: tin, timeOut: tout, late: late, ut: 0, ot: ot, holiday: 'none', notes: '', source: 'import', importBatchId: null, createdAt: new Date().toISOString() });
    }
  });
  state.disputes = [];
  state.adjustments = [];
  state.payrollHistory = [];
  state.leaves = [];
  state.employeeDeductions = [];
  state.importBatches = [];
  saveState();
}

/* ---------- SESSION ---------- */
function getSession() {
  try { var s = sessionStorage.getItem(SESSION_KEY); return s ? JSON.parse(s) : null; }
  catch (e) { return null; }
}
function setSession(s) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
function clearSession() { sessionStorage.removeItem(SESSION_KEY); }

function currentUser() {
  var s = getSession();
  if (!s) return null;
  for (var i = 0; i < state.users.length; i++) if (state.users[i].id === s.userId) return state.users[i].status === 'inactive' ? null : state.users[i];
  return null;
}

function isAdmin() { var u = currentUser(); return !!(u && u.role === 'admin'); }

/* ---------- ACCESS ----------
   Everyone with an Employee ID gets the employee portal (their own
   timesheet, pay and requests). Office systems are separate and are
   granted by an admin per employee:
     role 'employee'   → portal only, plus any apps assigned
     role 'supervisor' → Payroll for their branch, plus apps assigned
     role 'admin'      → every system, all branches
   apps: extra systems, e.g. ['tickets', 'isp', 'inv'].
   Signing in with an Employee ID creates or updates a linked staff
   account (users[].empLink) so the office screens can scope by branch. */
var ACCESS_ROLES = { employee: 'Employee', supervisor: 'Supervisor', admin: 'Admin' };
var OFFICE_SYSTEMS = ['payroll', 'tickets', 'isp', 'inv'];
var SYSTEM_LABELS = { payroll: 'Payroll', tickets: 'Tickets', isp: 'Internet', inv: 'Inventory' };
/* Inventory has its own job roles, as in the PcByte Inventory system:
   cashier sells; stockman runs stock; viewer only looks. Admins do everything. */
var INV_ROLES = { cashier: 'Cashier', stockman: 'Stockman', viewer: 'Viewer' };
function empAccess(e) { var a = (e && e.access) || {}; return { role: a.role || 'employee', apps: (a.apps || []).slice(), invRole: INV_ROLES[a.invRole] ? a.invRole : 'stockman' }; }
function empSystems(e) {
  var a = empAccess(e);
  if (a.role === 'admin') return OFFICE_SYSTEMS.slice();
  var out = a.role === 'supervisor' ? ['payroll'] : [];
  a.apps.forEach(function (x) { if (x !== 'payroll' && OFFICE_SYSTEMS.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); });
  return out;
}
function userCan(sys, u) {
  u = u || currentUser(); if (!u) return false;
  if (u.role === 'admin') return true;
  if (sys === 'payroll') return u.role === 'branch';
  return (u.apps || []).indexOf(sys) >= 0;
}
function userSystems(u) { return OFFICE_SYSTEMS.filter(function (s) { return userCan(s, u); }); }
function linkedUserOf(empId) { for (var i = 0; i < state.users.length; i++) if (state.users[i].empLink === empId) return state.users[i]; return null; }
function syncEmpUser(e) {
  var sys = empSystems(e), a = empAccess(e), u = linkedUserOf(e.id);
  var off = !sys.length || e.status === 'archived' || e.status === 'inactive';
  if (off) { if (u) u.status = 'inactive'; return null; }
  if (!u) { u = { id: uid(), empLink: e.id, createdAt: new Date().toISOString() }; state.users.push(u); }
  u.name = e.name; u.username = e.empId; u.password = '';
  u.role = a.role === 'admin' ? 'admin' : a.role === 'supervisor' ? 'branch' : 'staff';
  u.branchId = u.role === 'admin' ? null : e.branchId;
  u.apps = sys; u.invRole = a.invRole; u.status = 'active';
  return u;
}
/* A supervisor's or admin's own timesheet, leave and pay stay separate from
   office work: someone else has to decide on them. */
function isOwnRecord(empId) { var u = currentUser(); return !!(u && u.empLink && u.empLink === empId); }
function blockOwn(empId) {
  if (!isOwnRecord(empId)) return false;
  if (window.errorDialog) errorDialog('This is your own request', 'Your own timesheet, leave and pay are kept separate from office work. Another supervisor or an admin has to decide on it.');
  return true;
}
function roleLabelOf(u) {
  if (!u) return '';
  if (u.role === 'admin') return 'Admin';
  if (u.role === 'branch') return u.empLink ? 'Supervisor' : 'Branch';
  return 'Staff';
}
/* One-time: give the demo employees different access so the flows can be tried */
function migrateAccess() {
  if (state.settings.accessV1) { migrateAccessInv(); migrateAccessInvRoles(); migrateInvBranchB(); return; }
  var demo = { 'EMP-0002': { role: 'admin', apps: [] }, 'EMP-0001': { role: 'supervisor', apps: ['tickets'] }, 'EMP-0003': { role: 'employee', apps: ['isp'] } };
  state.employees.forEach(function (e) { if (!e.access) e.access = demo[e.empId] || { role: 'employee', apps: [] }; syncEmpUser(e); });
  state.settings.accessV1 = true;
  saveState();
  migrateAccessInv();
  migrateAccessInvRoles();
  migrateInvBranchB();
}
/* One-time: Inventory arrived later. Give the demo supervisor and employee
   Inventory too, so the stock and point-of-sale flows can be tried. */
function migrateAccessInv() {
  if (state.settings.accessInv) return;
  state.employees.forEach(function (e) {
    if ((e.empId === 'EMP-0001' || e.empId === 'EMP-0003') && e.access && (e.access.apps || []).indexOf('inv') < 0) {
      e.access.apps = (e.access.apps || []).concat(['inv']); syncEmpUser(e);
    }
  });
  state.settings.accessInv = true;
  saveState();
}
/* One-time: Inventory roles. The demo employee works the till as a cashier. */
function migrateAccessInvRoles() {
  if (state.settings.accessInvRoles) return;
  state.employees.forEach(function (e) {
    if (!e.access) return;
    if (!e.access.invRole) e.access.invRole = e.empId === 'EMP-0003' ? 'cashier' : 'stockman';
    syncEmpUser(e);
  });
  state.settings.accessInvRoles = true;
  saveState();
}
/* One-time: Inventory stock belongs to each person, and stock moves between
   people and branches. Branch B had nobody, so add a cashier there. */
function migrateInvBranchB() {
  if (state.settings.invBranchB) return;
  var bB = state.branches[1];
  if (bB && !state.employees.some(function (e) { return e.branchId === bB.id && e.status !== 'archived'; })) {
    var n = 4, taken = function (id) { return state.employees.some(function (e) { return e.empId === id; }); };
    while (taken('EMP-' + String(n).padStart(4, '0'))) n++;
    var e = { id: uid(), branchId: bB.id, empId: 'EMP-' + String(n).padStart(4, '0'), biometricId: String(1040 + n), name: 'Carlo Dizon', position: 'Cashier', department: 'Operations', contact: '09201234567', status: 'active', type: 'regular', dailyRate: 560, shiftIn: '08:00', shiftOut: '17:00', otRate: 1.25, sss: 650, philHealth: 325, pagIbig: 200, pin: '1234', createdAt: new Date().toISOString(),
      access: { role: 'employee', apps: ['inv'], invRole: 'cashier' } };
    state.employees.push(e); syncEmpUser(e);
  }
  state.settings.invBranchB = true;
  saveState();
}
function requireAdmin() {
  if (!isAdmin()) { toast('Access denied. Admin only.', 'red'); return false; }
  return true;
}

/* ---------- BRANCH CONTEXT ---------- */
function getBranchContext() {
  var s = getSession(); if (!s) return null;
  var u = currentUser(); if (!u) return null;
  if (u.role === 'admin') return s.currentBranchId || 'all';
  return u.branchId;
}
function setBranchContext(bid) {
  var u = currentUser();
  if (!u || u.role !== 'admin') return;
  var s = getSession() || {};
  s.currentBranchId = bid;
  setSession(s);
}
function canAccessBranch(bid) {
  var u = currentUser(); if (!u) return false;
  if (u.role === 'admin') return true;
  return u.branchId === bid;
}
function q(items) {
  var ctx = getBranchContext();
  if (ctx === 'all' || ctx === null) return items.slice();
  return items.filter(function (x) { return x.branchId === ctx; });
}

function scopedEmployees() { return q(state.employees); }
function scopedAttendance() { return q(state.attendance); }
function scopedDeductionTypes() { return q(state.deductionTypes); }
function scopedEmployeeDeductions() { return q(state.employeeDeductions); }
function scopedImportBatches() { return q(state.importBatches); }
function scopedLeaves() {
  var u = currentUser();
  if (!u) return [];
  if (u.role === 'admin') {
    var ctx = getBranchContext();
    if (ctx === 'all') return state.leaves.slice();
    return state.leaves.filter(function (l) { return l.branchId === ctx; });
  }
  return state.leaves.filter(function (l) { return l.branchId === u.branchId; });
}
function scopedLogs() {
  var u = currentUser();
  if (!u) return [];
  if (u.role === 'admin') {
    var ctx = getBranchContext();
    if (ctx === 'all') return state.logs.slice();
    return state.logs.filter(function (l) { return l.branchId === ctx; });
  }
  return state.logs.filter(function (l) { return l.branchId === u.branchId; });
}

function getBranchById(id) { for (var i = 0; i < state.branches.length; i++) if (state.branches[i].id === id) return state.branches[i]; return null; }
function getBranchName(id) { var b = getBranchById(id); return b ? b.name : '—'; }
function getEmployee(id) { for (var i = 0; i < state.employees.length; i++) if (state.employees[i].id === id) return state.employees[i]; return null; }
function getDeductionType(id) { for (var i = 0; i < state.deductionTypes.length; i++) if (state.deductionTypes[i].id === id) return state.deductionTypes[i]; return null; }

/* ---------- LEAVE HELPERS ---------- */
function getPaidLeaveDates(empId) {
  var out = {};
  for (var i = 0; i < state.leaves.length; i++) {
    var l = state.leaves[i];
    if (l.empId !== empId) continue;
    if (l.status !== 'approved') continue;
    if (!isPaidLeaveType(l.leaveType)) continue;
    var d = new Date(l.startDate + 'T00:00:00');
    var end = new Date(l.endDate + 'T00:00:00');
    while (d <= end) {
      var key = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      out[key] = true;
      d.setDate(d.getDate() + 1);
    }
  }
  return out;
}
function getLeaveDates(empId) {
  var out = {};
  for (var i = 0; i < state.leaves.length; i++) {
    var l = state.leaves[i];
    if (l.empId !== empId) continue;
    if (l.status === 'rejected' || l.status === 'cancelled') continue;
    var d = new Date(l.startDate + 'T00:00:00');
    var end = new Date(l.endDate + 'T00:00:00');
    while (d <= end) {
      var key = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      out[key] = l;
      d.setDate(d.getDate() + 1);
    }
  }
  return out;
}
function calcLeaveDays(start, end) {
  if (!start || !end) return 0;
  var d1 = new Date(start + 'T00:00:00');
  var d2 = new Date(end + 'T00:00:00');
  if (d2 < d1) return 0;
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
}

/* ---------- PERIODS ---------- */
function getPeriods() {
  var now = new Date(), periods = [];
  for (var y = now.getFullYear(); y >= now.getFullYear() - 2; y--) {
    for (var m = 11; m >= 0; m--) {
      var mm = pad2(m + 1);
      var last = new Date(y, m + 1, 0).getDate();
      periods.push({ id: y + '-' + mm + '-2', label: MONTHS[m] + ' 16–' + last + ', ' + y, start: y + '-' + mm + '-16', end: y + '-' + mm + '-' + pad2(last) });
      periods.push({ id: y + '-' + mm + '-1', label: MONTHS[m] + ' 1–15, ' + y, start: y + '-' + mm + '-01', end: y + '-' + mm + '-15' });
    }
  }
  return periods;
}
function curPeriodId() {
  var n = new Date(), m = pad2(n.getMonth() + 1);
  return n.getFullYear() + '-' + m + '-' + (n.getDate() <= 15 ? '1' : '2');
}
function getPeriodById(id) { var ps = getPeriods(); for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i]; return null; }

/* ---------- THEME ---------- */
function applyTheme() {
  var t = state.settings.theme || 'light';
  if (t === 'dark') document.documentElement.classList.add('dark');
  else document.documentElement.classList.remove('dark');
  var icon = document.getElementById('themeIcon');
  var label = document.getElementById('themeLabel');
  if (icon && label) {
    var sun = '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg>';
    var moon = '<svg class="ico" viewBox="0 0 24 24"><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/></svg>';
    icon.innerHTML = t === 'dark' ? sun : moon;
    label.textContent = t === 'dark' ? 'Light mode' : 'Dark mode';
  }
}
function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveState(); applyTheme();
}

/* ---------- ACTIVITY LOG ----------
   Only meaningful USER actions. Never logs page views, renders,
   filters, or other UI noise.
   Structure: { id, ts, userId, userName, userRole, branchId,
                action, entityType, entityId, description, metadata }
   Actions: LOGIN | LOGOUT | LOGIN_FAILED
            CREATE | UPDATE | DELETE
            APPROVE | REJECT | CANCEL
            IMPORT | REVERT | FINALIZE | EXPORT
   ---------------------------------- */
function addLog(action, entityType, entityId, description, metadata) {
  var u = currentUser();
  var ctx = getBranchContext();
  var branchId = null;
  if (u && u.role === 'admin') {
    branchId = (ctx && ctx !== 'all') ? ctx : null;
  } else if (u) {
    branchId = u.branchId;
  }
  var entry = {
    id: uid(),
    ts: new Date().toISOString(),
    userId: u ? u.id : null,
    userName: u ? u.name : 'system',
    userRole: u ? u.role : null,
    branchId: branchId,
    action: action,
    entityType: entityType || null,
    entityId: entityId || null,
    description: description || '',
    metadata: metadata || null
  };
  state.logs.unshift(entry);
  if (state.logs.length > 1000) state.logs = state.logs.slice(0, 1000);
  saveState();
  var b = document.getElementById('logBadge');
  if (b) b.textContent = scopedLogs().length;
}
