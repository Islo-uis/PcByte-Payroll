/* ============================================================
   Sign-in for everyone, by Employee ID + PIN.
   After sign-in, a launcher shows what this person can open:
   their own timesheet and pay (everyone), and the office systems
   an admin has given them (Payroll, Tickets, Internet, Inventory).
   Someone with only the portal skips the launcher and lands on it.
   A staff username sign-in remains for setup accounts that are
   not tied to an employee.
   ============================================================ */
var EMP_SESSION = 'paytrack_emp_session';
var LOCK_KEY = 'paytrack_emp_lock';
var APP_INFO = {
  payroll: { name: 'Payroll', desc: 'Payroll, timesheets, leave and pay disputes', home: 'dashboard', icon: 'cash' },
  tickets: { name: 'Tickets', desc: 'Task ticketing for the team', home: 'tk-inbox', icon: 'ticket' },
  isp: { name: 'Internet', desc: 'Subscribers, billing, SMS and email', home: 'isp-overview', icon: 'wifi' },
  inv: { name: 'Inventory', desc: 'Stock, point of sale and transfers', home: 'inv-overview', icon: 'box' }
};

function getLocks() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}'); } catch (e) { return {}; } }
function setLocks(l) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(l)); } catch (e) {} }
function signedInEmployee() {
  try {
    var s = JSON.parse(sessionStorage.getItem(EMP_SESSION) || 'null');
    var e = s && getEmployee(s.id);
    return e && e.status !== 'archived' && e.status !== 'inactive' ? e : null;
  } catch (x) { return null; }
}

function doLogin() {
  var idIn = (document.getElementById('loginEmpId').value || '').trim().toLowerCase();
  var pin = document.getElementById('loginPin').value || '';
  var err = document.getElementById('loginError');
  err.classList.add('hidden');
  function fail(msg) { err.textContent = msg; err.classList.remove('hidden'); document.getElementById('loginPin').value = ''; }
  var locks = getLocks(), lk = locks[idIn];
  if (lk && lk.until && lk.until > Date.now()) { fail('Too many attempts. Try again in ' + Math.ceil((lk.until - Date.now()) / 60000) + ' minute(s).'); return; }
  var emp = null;
  for (var i = 0; i < state.employees.length; i++) if ((state.employees[i].empId || '').toLowerCase() === idIn) { emp = state.employees[i]; break; }
  if (!emp || String(emp.pin || '') !== pin) {
    lk = lk && !(lk.until && lk.until <= Date.now()) ? lk : { count: 0 };
    lk.count++;
    if (lk.count >= 5) { lk.until = Date.now() + 5 * 60000; lk.count = 0; }
    locks[idIn] = lk; setLocks(locks);
    fail(lk.until ? 'Too many attempts. Sign-in locked for 5 minutes.' : 'Employee ID or PIN is incorrect.');
    return;
  }
  if (emp.status === 'archived' || emp.status === 'inactive') { fail('Your access is inactive. Please contact your admin.'); return; }
  delete locks[idIn]; setLocks(locks);

  sessionStorage.setItem(EMP_SESSION, JSON.stringify({ id: emp.id, at: new Date().toISOString() }));
  var u = syncEmpUser(emp);
  if (u) setSession({ userId: u.id, currentBranchId: u.role === 'admin' ? 'all' : u.branchId });
  else clearSession();
  saveState();
  state.logs.unshift({ id: uid(), ts: new Date().toISOString(), userId: u ? u.id : emp.id, userName: emp.name, userRole: u ? u.role : 'employee', branchId: emp.branchId,
    action: 'LOGIN', entityType: 'Auth', entityId: emp.id, description: emp.name + ' signed in', metadata: { empId: emp.empId, systems: empSystems(emp) } });
  saveState();
  document.getElementById('loginPin').value = '';
  // Planned: default passwords must be replaced on first sign-in (off in the demo)
  if (typeof needsPasswordChange === 'function' && needsPasswordChange(emp)) { showPasswordChange(emp); return; }
  showLauncher();
}

function doStaffLogin() {
  var username = (document.getElementById('loginUsername').value || '').trim();
  var password = document.getElementById('loginPassword').value || '';
  var err = document.getElementById('staffError');
  err.classList.add('hidden');
  var u = null;
  for (var i = 0; i < state.users.length; i++) {
    var x = state.users[i];
    if (!x.empLink && x.username === username && x.password && x.password === password) { u = x; break; }
  }
  if (!u) { err.textContent = 'Invalid username or password.'; err.classList.remove('hidden'); return; }
  if (u.status !== 'active') { err.textContent = 'This account is inactive. Contact your admin.'; err.classList.remove('hidden'); return; }
  sessionStorage.removeItem(EMP_SESSION);
  setSession({ userId: u.id, currentBranchId: u.role === 'admin' ? 'all' : u.branchId });
  addLog('LOGIN', 'Auth', u.id, u.name + ' signed in', { username: u.username, role: u.role });
  document.getElementById('loginPassword').value = '';
  showLauncher();
}

function toggleStaffMode() {
  var staff = document.getElementById('staffForm').classList.toggle('hidden') === false;
  document.getElementById('empForm').classList.toggle('hidden', staff);
  document.getElementById('modeToggle').textContent = staff ? 'Sign in with your Employee ID' : 'Use a staff username instead';
  setTimeout(function () { document.getElementById(staff ? 'loginUsername' : 'loginEmpId').focus(); }, 20);
}

function appCard(href, onclick, tileCls, ico, name, desc, tag) {
  return '<a ' + (href ? 'href="' + href + '"' : 'href="#" onclick="' + onclick + ';return false"') + ' class="group flex items-center gap-4 p-4 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-blue-500 hover:shadow-md transition-shadow">' +
    '<span class="sys-tile ' + tileCls + ' !w-11 !h-11 !rounded-[10px]">' + icon(ico, '!w-5 !h-5') + '</span>' +
    '<span class="flex-1 min-w-0"><span class="flex items-center gap-2 text-[15px] font-medium">' + esc(name) + (tag ? '<span class="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">' + esc(tag) + '</span>' : '') + '</span>' +
    '<span class="block text-[13px] text-slate-500 truncate mt-0.5">' + esc(desc) + '</span></span>' +
    '<span class="text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-transform">' + icon('arrow') + '</span></a>';
}
function showLauncher() {
  var emp = signedInEmployee(), u = currentUser();
  if (!emp && !u) { showSignin(); return; }
  var systems = u ? userSystems(u) : [];
  // Only the portal (timesheet and pay): skip the launcher and go straight there.
  // replace() keeps the sign-in page out of history, so Back does not bounce through it.
  if (emp && !systems.length) { window.location.replace('employee.html'); return; }
  var name = emp ? emp.name : u.name;
  document.getElementById('launchHello').textContent = 'Hi, ' + name.split(' ')[0];
  document.getElementById('launchSub').textContent = (emp ? emp.empId + ' · ' : '') + (u ? roleLabelOf(u) : 'Employee') + (u && u.role !== 'admin' && u.branchId ? ' · ' + getBranchName(u.branchId) : '');
  var mine = '';
  if (emp) {
    mine = '<div class="text-[10.5px] font-semibold uppercase tracking-[.08em] text-slate-500 mb-2.5">Just for you</div>' +
      appCard('employee.html', null, 'portal', 'clock', 'My timesheet & pay', 'Your hours, payslips, leave and requests', '') + '<div class="h-7"></div>';
  }
  document.getElementById('launchMine').innerHTML = mine;
  var off = '';
  if (systems.length) {
    off = '<div class="text-[10.5px] font-semibold uppercase tracking-[.08em] text-slate-500 mb-2.5">Byte Plus apps</div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">';
    systems.forEach(function (k) {
      var a = APP_INFO[k], tag = k === 'payroll' && u.role === 'branch' ? getBranchName(u.branchId) : '';
      off += appCard(null, "openApp('" + k + "')", k, a.icon, a.name, a.desc, tag);
    });
    off += '</div>';
    if (u.role !== 'admin') off += '<p class="text-[12.5px] text-slate-500 mt-4">Need another system? Ask an admin to add it under Access.</p>';
  }
  document.getElementById('launchOffice').innerHTML = off;
  document.getElementById('signinView').classList.add('hidden');
  document.getElementById('launcherView').classList.remove('hidden');
}
function openApp(k) {
  try { sessionStorage.setItem('paytrack_page', JSON.stringify({ page: APP_INFO[k].home, param: null })); } catch (e) {}
  window.location.href = 'index.html';
}
function showSignin() {
  document.getElementById('launcherView').classList.add('hidden');
  document.getElementById('signinView').classList.remove('hidden');
  setTimeout(function () { var f = document.getElementById('loginEmpId'); if (f) f.focus(); }, 20);
}
function signOutAll() {
  var u = currentUser();
  if (u) addLog('LOGOUT', 'Auth', u.id, 'Signed out');
  clearSession();
  try { sessionStorage.removeItem(EMP_SESSION); sessionStorage.removeItem('paytrack_page'); } catch (e) {}
  showSignin();
}

async function resetDemoData() {
  var ok = await confirmDialog(
    'Reset demo data?',
    'This deletes every branch, user, employee, ticket, subscriber, product, sale, attendance record and log in this browser. Only affects this browser.',
    { danger: true, confirmText: 'Reset everything' }
  );
  if (!ok) return;
  try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  try { sessionStorage.clear(); } catch (e) {}
  location.reload();
}

(function () {
  loadState();
  applyTheme();
  document.querySelectorAll('[data-company]').forEach(function (el) { if (state.settings.company) el.textContent = state.settings.company; });
  if (signedInEmployee() || currentUser()) showLauncher();
  else showSignin();
})();
