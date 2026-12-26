/* ============================================================
   PAYTRACK CRM — alerts.js
   Centralized popup/toast system built on SweetAlert2.
   Replaces the old custom toast() and native confirm().

   Load order: SweetAlert2 CDN → alerts.js → auth.js → app.js

   Exposes:
     toast(msg, type)                → non-blocking notification
     confirmDialog(title, text)      → Promise<boolean>
     promptDialog(title, opts)       → Promise<string|null>
     errorDialog(title, text)        → blocking error popup
     successDialog(title, text)      → blocking success popup
   ============================================================ */

(function () {
  if (!window.Swal) {
    console.warn('[alerts] SweetAlert2 not loaded — falling back to native.');
    window.toast = function (msg) { console.log('[toast]', msg); };
    window.confirmDialog = function (title, text) { return Promise.resolve(confirm(title + '\n\n' + (text || ''))); };
    return;
  }

  // ---- Theme-aware SweetAlert2 config ----
  function themeIsDark() {
    return document.documentElement.classList.contains('dark');
  }

  function baseConfig() {
    var dark = themeIsDark();
    return {
      background: dark ? '#0f172a' : '#ffffff',
      color: dark ? '#f1f5f9' : '#0f172a',
      confirmButtonColor: '#2563eb',
      cancelButtonColor: dark ? '#334155' : '#e2e8f0',
      cancelButtonTextColor: dark ? '#cbd5e1' : '#334155',
      customClass: {
        popup: 'rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800',
        title: 'text-lg font-semibold',
        htmlContainer: 'text-sm',
        confirmButton: 'px-5 py-2 rounded-lg text-sm font-medium shadow-sm',
        cancelButton: 'px-5 py-2 rounded-lg text-sm font-medium'
      },
      buttonsStyling: true
    };
  }

  // Merge helper (shallow)
  function merge(a, b) {
    var out = {};
    for (var k in a) out[k] = a[k];
    for (var k2 in b) out[k2] = b[k2];
    return out;
  }

   // ---------------- toast() ----------------
  // Non-blocking corner notification with auto-dismiss.
  window.toast = function (msg, type) {
    type = type || 'success';
    var icon = 'success';
    if (type === 'red' || type === 'error') icon = 'error';
    else if (type === 'amber' || type === 'warning') icon = 'warning';
    else if (type === 'info') icon = 'info';

    // A real toast: corner, non-blocking, doesn't steal focus or need a click.
    var dark = themeIsDark();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: icon,
      title: msg,
      showConfirmButton: false,
      timer: 2800,
      timerProgressBar: true,
      background: dark ? '#0f172a' : '#ffffff',
      color: dark ? '#f1f5f9' : '#0f172a',
      customClass: { popup: 'rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 text-sm' },
      didOpen: function (el) {
        el.addEventListener('mouseenter', Swal.stopTimer);
        el.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });
  };

  // ---------------- confirmDialog() ----------------
  // Promise<boolean>. Replaces native confirm() calls.
  window.confirmDialog = function (title, text, opts) {
    opts = opts || {};
    return Swal.fire(merge(baseConfig(), {
      title: title,
      text: text || '',
      icon: opts.icon || 'question',
      showCancelButton: true,
      confirmButtonText: opts.confirmText || 'Confirm',
      cancelButtonText: opts.cancelText || 'Cancel',
      reverseButtons: true,
      focusCancel: opts.focusCancel !== false,
      confirmButtonColor: opts.danger ? '#dc2626' : '#2563eb'
    })).then(function (r) {
      return !!r.isConfirmed;
    });
  };

  // ---------------- promptDialog() ----------------
  window.promptDialog = function (title, opts) {
    opts = opts || {};
    return Swal.fire(merge(baseConfig(), {
      title: title,
      input: opts.inputType || 'text',
      inputLabel: opts.label || '',
      inputPlaceholder: opts.placeholder || '',
      inputValue: opts.value || '',
      inputAttributes: opts.inputAttributes || {},
      showCancelButton: true,
      confirmButtonText: opts.confirmText || 'OK',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      inputValidator: opts.validator
    })).then(function (r) {
      return r.isConfirmed ? r.value : null;
    });
  };

  // ---------------- errorDialog() ----------------
  window.errorDialog = function (title, text) {
    return Swal.fire(merge(baseConfig(), {
      icon: 'error',
      title: title,
      text: text || '',
      confirmButtonText: 'OK',
      confirmButtonColor: '#dc2626'
    }));
  };

  // ---------------- successDialog() ----------------
  window.successDialog = function (title, text) {
    return Swal.fire(merge(baseConfig(), {
      icon: 'success',
      title: title,
      text: text || '',
      confirmButtonText: 'OK',
      confirmButtonColor: '#059669'
    }));
  };

  // ---------------- updateTheme ----------------
  // Call this from applyTheme() so open dialogs re-theme.
  // SweetAlert2 reads config at open time; nothing to do here,
  // but keeping the hook for future use.
  window.alertsRefreshTheme = function () { /* noop */ };
})();