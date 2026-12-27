/* ============================================================
   First sign-in: replace the default password

   Planned behaviour (switched OFF while Byte Plus is a demo):
   a person given a default ID and password must set their own
   password the first time they sign in, before they can open
   anything. The new password has to pass every rule below.

   To turn it on later: set FORCE_PASSWORD_CHANGE to true and mark
   new accounts with mustChangePassword: true. The real check and
   storage belong on the server (hash with bcrypt or argon2, never
   store the password itself). Until then the screen can be previewed
   from "Demo sign-ins" on the sign-in page; the preview saves nothing.
   ============================================================ */
var FORCE_PASSWORD_CHANGE = false;
var PW_MIN = 12;
var PW_COMMON = ['password', 'password1', 'password123', '123456', '12345678', '123456789', '1234567890', 'qwerty', 'qwerty123', 'abc123', 'admin', 'admin123',
  'welcome', 'welcome1', 'letmein', 'iloveyou', 'changeme', 'pcbyte', 'byteplus', 'p@ssw0rd', 'passw0rd', 'default', 'temp1234', 'monkey', 'dragon', 'sunshine', 'princess'];

/* Each rule: { id, label, ok } for the live checklist */
function passwordRules(pw, ctx) {
  ctx = ctx || {};
  var low = String(pw || '').toLowerCase();
  var personal = [ctx.empId, ctx.username].concat(String(ctx.name || '').split(/\s+/))
    .map(function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); })
    .filter(function (x) { return x.length >= 3; });
  var squashed = low.replace(/[^a-z0-9]/g, '');
  var unleet = low.replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[$5]/g, 's').replace(/7/g, 't');
  return [
    { id: 'len', label: 'At least ' + PW_MIN + ' characters', ok: pw.length >= PW_MIN },
    { id: 'upper', label: 'An uppercase letter (A–Z)', ok: /[A-Z]/.test(pw) },
    { id: 'lower', label: 'A lowercase letter (a–z)', ok: /[a-z]/.test(pw) },
    { id: 'digit', label: 'A number (0–9)', ok: /[0-9]/.test(pw) },
    { id: 'symbol', label: 'A symbol, like ! @ # $ %', ok: /[^A-Za-z0-9\s]/.test(pw) },
    { id: 'personal', label: 'Does not contain your name or Employee ID', ok: !!pw && !personal.some(function (p) { return squashed.indexOf(p) >= 0; }) },
    { id: 'common', label: 'Not a common or easy-to-guess password', ok: !!pw && !PW_COMMON.some(function (c) { return low.indexOf(c) >= 0 || unleet.indexOf(c) >= 0; }) },
    { id: 'pattern', label: 'No runs like aaa, 123 or abc', ok: !!pw && !/(.)\1\1/.test(pw) && !hasSequence(low) },
    { id: 'new', label: 'Different from the password you were given', ok: !!pw && pw !== String(ctx.current || '') }
  ];
}
function hasSequence(s) {
  var rows = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  for (var i = 0; i + 3 <= s.length; i++) {
    var part = s.slice(i, i + 3), rev = part.split('').reverse().join('');
    if (rows.some(function (r) { return r.indexOf(part) >= 0 || r.indexOf(rev) >= 0; })) return true;
  }
  return false;
}
/* 0 to 4 for the meter: passing rules plus a bonus for length */
function passwordScore(pw, ctx) {
  if (!pw) return 0;
  var r = passwordRules(pw, ctx), passed = r.filter(function (x) { return x.ok; }).length;
  if (passed < r.length) return Math.min(2, Math.floor(passed / r.length * 3));
  return pw.length >= 16 ? 4 : 3;
}

/* ---------- Screen ---------- */
var pwCtx = null, pwPreview = false;
function needsPasswordChange(emp) { return FORCE_PASSWORD_CHANGE && !!(emp && emp.mustChangePassword); }
function showPasswordChange(emp, preview) {
  pwPreview = !!preview;
  pwCtx = { id: emp && emp.id, empId: emp ? emp.empId : 'EMP-0001', name: emp ? emp.name : '', username: '', current: emp ? emp.pin : '' };
  ['signinView', 'launcherView'].forEach(function (id) { var el = document.getElementById(id); if (el) el.classList.add('hidden'); });
  var v = document.getElementById('pwChangeView');
  v.classList.remove('hidden');
  document.getElementById('pwWho').textContent = (emp ? emp.name + ' · ' + emp.empId : 'New account');
  document.getElementById('pwPreviewNote').classList.toggle('hidden', !pwPreview);
  document.getElementById('pwNew').value = ''; document.getElementById('pwConfirm').value = '';
  pwCheck();
  setTimeout(function () { document.getElementById('pwNew').focus(); }, 30);
}
function pwToggleShow(btn) {
  var a = document.getElementById('pwNew'), b = document.getElementById('pwConfirm'), show = a.type === 'password';
  a.type = b.type = show ? 'text' : 'password';
  btn.textContent = show ? 'Hide' : 'Show';
}
function pwCheck() {
  var pw = document.getElementById('pwNew').value, cf = document.getElementById('pwConfirm').value;
  var rules = passwordRules(pw, pwCtx).concat([{ id: 'match', label: 'Both entries match', ok: !!pw && pw === cf }]);
  document.getElementById('pwRules').innerHTML = rules.map(function (r) {
    return '<li class="flex items-center gap-2 ' + (r.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500') + '">' +
      '<span class="w-4 h-4 rounded-full grid place-items-center text-[10px] font-bold ' + (r.ok ? 'bg-emerald-500 text-white' : 'border border-slate-300 dark:border-slate-600') + '">' + (r.ok ? '✓' : '') + '</span>' + esc(r.label) + '</li>';
  }).join('');
  var sc = passwordScore(pw, pwCtx), labels = ['Too weak', 'Weak', 'Fair', 'Strong', 'Very strong'], colors = ['#f2545b', '#f2545b', '#e8a33a', '#00bda5', '#00a38d'];
  document.querySelectorAll('#pwMeter span').forEach(function (s, i) { s.style.background = pw && i < Math.max(1, sc) ? colors[sc] : ''; });
  document.getElementById('pwMeterLabel').textContent = pw ? labels[sc] : '';
  var ok = rules.every(function (r) { return r.ok; });
  document.getElementById('pwSave').disabled = !ok;
  return ok;
}
function pwSave() {
  if (!pwCheck()) return;
  if (pwPreview) {
    toast('Preview only: nothing was saved. This step is switched off in the demo.', 'info');
    pwCancel();
    return;
  }
  var emp = getEmployee(pwCtx.id);
  if (emp) {
    // Demo storage only. The backend must hash this; it must never be kept in plain text.
    emp.password = document.getElementById('pwNew').value;
    emp.mustChangePassword = false;
    emp.passwordChangedAt = new Date().toISOString();
    saveState();
  }
  document.getElementById('pwChangeView').classList.add('hidden');
  showLauncher();
}
function pwCancel() {
  document.getElementById('pwChangeView').classList.add('hidden');
  if (pwPreview) { if (typeof signedInEmployee === 'function' && signedInEmployee()) showLauncher(); else document.getElementById('signinView').classList.remove('hidden'); return; }
  signOutAll();
}
