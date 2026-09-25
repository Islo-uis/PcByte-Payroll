/* ============================================================
   PAYTRACK CRM — login.js
   Login page logic. Relies on globals from auth.js and alerts.js.
   ============================================================ */

function doLogin() {
  var username = (document.getElementById('loginUsername').value || '').trim();
  var password = document.getElementById('loginPassword').value || '';
  var err = document.getElementById('loginError');
  var btn = document.getElementById('loginBtn');
  var btnText = document.getElementById('loginBtnText');

  err.classList.add('hidden');

  if (!username || !password) {
    err.textContent = 'Please enter both username and password.';
    err.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btnText.textContent = 'Signing in…';

  setTimeout(function () {
    var u = null;
    for (var i = 0; i < state.users.length; i++) {
      if (state.users[i].username === username && state.users[i].password === password) { u = state.users[i]; break; }
    }

    if (!u) {
      err.textContent = 'Invalid username or password.';
      err.classList.remove('hidden');
      btn.disabled = false;
      btnText.textContent = 'Sign in';
      return;
    }

    if (u.status !== 'active') {
      err.textContent = 'This account is inactive. Contact your admin.';
      err.classList.remove('hidden');
      btn.disabled = false;
      btnText.textContent = 'Sign in';
      return;
    }

    setSession({ userId: u.id, currentBranchId: u.role === 'admin' ? 'all' : u.branchId });
    addLog('LOGIN', 'Auth', u.id, u.name + ' signed in', { username: u.username, role: u.role });
    document.getElementById('loginPassword').value = '';
    window.location.href = 'index.html';
  }, 250);
}

async function resetDemoData() {
  var ok = await confirmDialog(
    'Reset demo data?',
    'This deletes every branch, user, employee, attendance record, deduction, and log in this browser. Only affects this browser.',
    { danger: true, confirmText: 'Reset everything' }
  );
  if (!ok) return;
  try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  location.reload();
}

(function () {
  loadState();
  applyTheme();
  if (getSession() && currentUser()) {
    window.location.href = 'index.html';
  }
})();