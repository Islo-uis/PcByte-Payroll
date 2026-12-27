/* =================================================================
   INTERNET: statement of account (SOA)
   Generated from the bills on file, the way local ISPs lay theirs out:
   account details, an account summary (previous balance, payments,
   current charges, total due), the current charges with a VAT
   breakdown, payment history, reminders, where to pay, and a tear-off
   payment slip. Issuing a bill attaches it to the bill email; staff can
   open, print (save as PDF) or re-send it from the subscriber or bill.
   ================================================================= */

function ispSoaNo(v) { var s = ispSub(v.subId) || { acct: '' }; return 'SOA-' + v.due.slice(0, 7).replace('-', '') + '-' + s.acct.replace(/\D/g, ''); }
function ispLongDate(iso) { if (!iso) return '—'; var d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso); return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
function ispMoney(n) { return fmt$(n); }

/* All the figures on one statement */
function ispSoaData(v) {
  var s = ispSub(v.subId), plan = ispPlan(s.planId);
  var all = ispD().invoices.filter(function (x) { return x.subId === v.subId; }).sort(function (a, b) { return a.due.localeCompare(b.due); });
  var idx = all.indexOf(v), prior = all.slice(0, idx), prev = prior[prior.length - 1] || null;
  var asOf = function (x, iso) { return !x.paidAt || x.paidAt.slice(0, 10) > iso; };
  // What was owed on the last statement, and what has been paid on it since
  var prevBal = prev ? prior.filter(function (x) { return asOf(x, prev.issued); }).reduce(function (t, x) { return t + x.amount; }, 0) : 0;
  var payments = prior.filter(function (x) { return x.paidAt && (!prev || x.paidAt.slice(0, 10) > prev.issued) && x.paidAt.slice(0, 10) <= v.issued; });
  var paid = payments.reduce(function (t, x) { return t + x.amount; }, 0);
  var forward = Math.max(0, prevBal - paid);
  var vatable = Math.round(v.amount / 1.12 * 100) / 100, vat = Math.round((v.amount - vatable) * 100) / 100;
  var dueD = new Date(v.due + 'T00:00:00');
  var from = isoDay(new Date(dueD.getFullYear(), dueD.getMonth() - 1, dueD.getDate())), to = ispAdd(v.due, -1);
  return {
    s: s, v: v, plan: plan, no: ispSoaNo(v), prevBal: prevBal, payments: payments, paid: paid, forward: forward,
    current: v.amount, vatable: vatable, vat: vat, totalDue: forward + v.amount, from: from, to: to,
    history: all.slice(Math.max(0, idx - 5), idx + 1).reverse(), S: ispD().settings.soa || {}
  };
}

/* A simple bar code for the payment slip (decorative in the demo) */
function ispBarcode(text) {
  var bars = '', x = 0, str = String(text).replace(/\D/g, '') || '0';
  for (var i = 0; i < str.length; i++) {
    var d = +str[i];
    [1 + (d % 3), 1, 2 + (d % 2), 1].forEach(function (w, k) { if (k % 2 === 0) bars += '<rect x="' + x + '" y="0" width="' + w + '" height="34"/>'; x += w + 0.6; });
  }
  return '<svg viewBox="0 0 ' + Math.ceil(x) + ' 34" preserveAspectRatio="none" class="w-full h-9" fill="currentColor" aria-hidden="true">' + bars + '</svg>';
}

function ispSoaHtml(v) {
  var d = ispSoaData(v), s = d.s, S = d.S, overdue = v.status !== 'paid' && v.due < today();
  var row = function (k, val, cls) { return '<div class="flex justify-between gap-4 py-1.5 ' + (cls || '') + '"><span>' + k + '</span><span class="tabular-nums text-right">' + val + '</span></div>'; };
  var cell = function (k, val) { return '<div class="min-w-0"><div class="soa-k">' + k + '</div><div class="soa-v">' + val + '</div></div>'; };
  var h = '<article class="soa-paper">';
  // Letterhead
  h += '<header class="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-[#0b54c4]">' +
    '<div class="flex items-center gap-3"><img src="assets/pcbyte-logo.png" alt="" class="w-14 h-14"><div class="leading-tight"><div class="text-[17px] font-semibold text-[#1a2b47]">' + esc(S.legalName || ispCompany()) + '</div>' +
    '<div class="text-[11.5px] text-slate-500">Byte Plus Internet · ' + esc(S.address || '') + '</div><div class="text-[11.5px] text-slate-500">TIN ' + esc(S.tin || '') + ' · Hotline ' + esc(S.hotline || '') + ' · ' + esc(S.email || '') + '</div></div></div>' +
    '<div class="text-right"><div class="text-[11px] font-semibold tracking-[.14em] text-[#fc6609]">STATEMENT OF ACCOUNT</div><div class="font-mono text-[12.5px] mt-1">' + esc(d.no) + '</div><div class="text-[11.5px] text-slate-500">Statement date ' + ispLongDate(v.issued) + '</div></div></header>';
  // Account details + amount due
  h += '<section class="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_220px] gap-4 mt-5">' +
    '<div class="grid grid-cols-2 gap-x-6 gap-y-3 text-[12.5px]">' +
    cell('Account name', esc(s.name)) + cell('Account number', '<span class="font-mono">' + esc(s.acct) + '</span>') +
    '<div class="col-span-2">' + cell('Service address', esc(s.address) + ', ' + esc(ispAreaName(s))) + '</div>' +
    cell('Plan', esc(d.plan.name) + ' · ' + d.plan.speed + ' Mbps') + cell('Service period', shortDate(d.from) + ' – ' + ispLongDate(d.to)) +
    cell('Bill number', '<span class="font-mono">' + esc(v.no) + '</span>') + cell('Contact', esc(s.phone)) + '</div>' +
    '<div class="rounded-lg ' + (overdue ? 'bg-red-50 border-red-200' : v.status === 'paid' ? 'bg-emerald-50 border-emerald-200' : 'bg-[#eef4fd] border-[#c7d8f7]') + ' border p-4 flex flex-col justify-center">' +
    '<div class="text-[11px] font-semibold tracking-[.08em] text-slate-500">TOTAL AMOUNT DUE</div><div class="text-[26px] font-semibold tabular-nums text-[#1a2b47] leading-tight mt-1">' + ispMoney(d.totalDue) + '</div>' +
    '<div class="text-[12px] mt-1 text-slate-600">Please pay on or before <b>' + ispLongDate(v.due) + '</b></div>' +
    (v.status === 'paid' ? '<div class="mt-2">' + statusDot('emerald', 'Paid ' + shortDate(v.paidAt) + ' · ' + (v.method || '')) + '</div>' : overdue ? '<div class="mt-2">' + statusDot('red', ispDays(v.due, today()) + ' days past due') + '</div>' : '') + '</div></section>';
  // Summary + current charges
  h += '<section class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5 text-[12.5px]">' +
    '<div class="soa-box"><div class="soa-h">Account summary</div>' +
    row('Previous balance', ispMoney(d.prevBal)) + row('Less: payments received', '− ' + ispMoney(d.paid)) + row('Adjustments', ispMoney(0)) +
    row('Balance forwarded', ispMoney(d.forward), 'border-t border-slate-200 mt-1 pt-2 ' + (d.forward ? 'text-red-700 font-medium' : '')) + row('Add: current charges', ispMoney(d.current)) +
    row('<b>Total amount due</b>', '<b>' + ispMoney(d.totalDue) + '</b>', 'border-t-2 border-[#1a2b47] mt-1 pt-2 text-[13.5px]') + '</div>' +
    '<div class="soa-box"><div class="soa-h">Current charges</div>' +
    row('Monthly service fee · ' + esc(d.plan.name), ispMoney(d.vatable)) + row('Value-added tax (12%)', ispMoney(d.vat)) + row('Other charges', ispMoney(0)) +
    row('<b>Total current charges</b>', '<b>' + ispMoney(d.current) + '</b>', 'border-t border-slate-200 mt-1 pt-2') +
    '<div class="grid grid-cols-2 gap-x-4 mt-3 pt-2 border-t border-dashed border-slate-200 text-[11.5px] text-slate-500">' +
    '<span>VATable sales</span><span class="text-right tabular-nums">' + ispMoney(d.vatable) + '</span><span>VAT-exempt sales</span><span class="text-right tabular-nums">' + ispMoney(0) + '</span>' +
    '<span>Zero-rated sales</span><span class="text-right tabular-nums">' + ispMoney(0) + '</span><span>VAT amount</span><span class="text-right tabular-nums">' + ispMoney(d.vat) + '</span></div></div></section>';
  // Payments + history
  h += '<section class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-[12.5px]">' +
    '<div class="soa-box"><div class="soa-h">Payments received</div>' +
    (d.payments.length ? d.payments.map(function (x) { return row(shortDate(x.paidAt) + ' · ' + esc(x.method || '') + (x.ref ? ' <span class="font-mono text-slate-400">' + esc(x.ref) + '</span>' : ''), ispMoney(x.amount)); }).join('') : '<div class="py-1.5 text-slate-500">No payments since the last statement.</div>') + '</div>' +
    '<div class="soa-box"><div class="soa-h">Billing history</div>' +
    d.history.map(function (x) { return row(esc(x.period), ispMoney(x.amount) + ' <span class="ml-2 text-[11px] ' + (x.status === 'paid' ? 'text-emerald-700' : x.due < today() ? 'text-red-700' : 'text-amber-700') + '">' + (x.status === 'paid' ? 'Paid' : x.due < today() ? 'Unpaid' : 'Due') + '</span>'); }).join('') + '</div></section>';
  // Reminders + where to pay
  h += '<section class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-[12px] leading-relaxed">' +
    '<div class="soa-box"><div class="soa-h">Important reminders</div><ul class="list-disc pl-4 space-y-1 text-slate-600">' +
    '<li>Pay on or before the due date to avoid interruption of service.</li>' +
    '<li>Accounts unpaid ' + (S.cutAfter || 10) + ' days after the due date may be temporarily disconnected. A reconnection fee of ' + ispMoney(S.reconnectFee || 0) + ' applies.</li>' +
    '<li>Disregard this statement if payment has been made. Allow up to 24 hours for payments to post.</li>' +
    '<li>Report concerns within 15 days of the statement date. Call ' + esc(S.hotline || '') + '.</li></ul></div>' +
    '<div class="soa-box"><div class="soa-h">Where to pay</div><div class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-slate-600">' +
    '<span><b class="text-slate-800">GCash</b> · Pay Bills</span><span><b class="text-slate-800">Maya</b> · Bills</span>' +
    '<span><b class="text-slate-800">Bank transfer</b> · ref. ' + esc(s.acct) + '</span><span><b class="text-slate-800">Over the counter</b> · any branch</span></div>' +
    '<div class="mt-2 text-slate-500">Online: <span class="font-mono">pay.example.com/' + esc(s.acct) + '</span>. Always use your account number as the reference.</div></div></section>';
  // Tear-off slip
  h += '<div class="mt-6 flex items-center gap-2 text-[10.5px] text-slate-400"><span>✂</span><span class="flex-1 border-t border-dashed border-slate-300"></span><span>Detach and present with your payment</span><span class="flex-1 border-t border-dashed border-slate-300"></span></div>' +
    '<section class="mt-3 grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_170px] gap-3 text-[12px] items-end">' +
    cell('Account name', esc(s.name)) + cell('Account number', '<span class="font-mono">' + esc(s.acct) + '</span>') + cell('Due date', ispLongDate(v.due)) +
    '<div class="col-span-2 sm:col-span-1">' + cell('Amount due', '<b class="text-[15px]">' + ispMoney(d.totalDue) + '</b>') + '</div>' +
    '<div class="col-span-2 sm:col-span-3 text-slate-800">' + ispBarcode(s.acct + v.due + Math.round(d.totalDue)) + '<div class="font-mono text-[10.5px] text-center tracking-[.3em] text-slate-500">' + esc(s.acct.replace(/\D/g, '') + v.due.replace(/-/g, '') + String(Math.round(d.totalDue)).padStart(6, '0')) + '</div></div>' +
    '<div class="col-span-2 sm:col-span-1">' + cell('Amount paid', '<div class="border-b border-slate-400 h-6"></div>') + '</div></section>';
  h += '<footer class="mt-5 pt-3 border-t border-slate-200 text-[10.5px] text-slate-400 flex flex-wrap justify-between gap-2"><span>This is a system-generated statement. No signature is required.</span><span>Demo document: not a valid billing statement.</span></footer>';
  return h + '</article>';
}

/* Full-screen viewer with print and send */
function ispOpenSoa(invId) {
  var v = ispInv(invId); if (!v) return;
  var s = ispSub(v.subId), el = document.getElementById('soaView');
  if (!el) { el = document.createElement('div'); el.id = 'soaView'; document.body.appendChild(el); }
  el.className = 'soa-view';
  el.innerHTML = '<div class="soa-bar no-print"><button onclick="ispCloseSoa()" class="soa-btn" aria-label="Close">' + icon('x') + '<span class="hidden sm:inline">Close</span></button>' +
    '<div class="flex-1 min-w-0 leading-tight"><div class="text-[13.5px] font-medium truncate">' + esc(ispSoaNo(v)) + '</div><div class="text-[11.5px] opacity-70 truncate">' + esc(s.name) + ' · ' + esc(v.period) + '</div></div>' +
    '<button onclick="ispEmailSoa(\'' + v.id + '\')" class="soa-btn">' + icon('mail') + '<span class="hidden sm:inline">Email</span></button>' +
    '<button onclick="ispTextSoa(\'' + v.id + '\')" class="soa-btn">' + icon('sms') + '<span class="hidden sm:inline">Text</span></button>' +
    '<button onclick="window.print()" class="soa-btn soa-btn-primary">' + icon('printer') + '<span class="hidden sm:inline">Print / PDF</span></button></div>' +
    '<div class="soa-scroll">' + ispSoaHtml(v) + '</div>';
  document.body.classList.add('soa-open');
  document.addEventListener('keydown', ispSoaKey);
}
function ispSoaKey(e) { if (e.key === 'Escape') ispCloseSoa(); }
function ispCloseSoa() {
  var el = document.getElementById('soaView'); if (el) el.remove();
  document.body.classList.remove('soa-open');
  document.removeEventListener('keydown', ispSoaKey);
}
function ispOpenSoaSample() {
  var v = ispD().invoices.filter(function (x) { return x.status !== 'paid'; })[0] || ispD().invoices[0];
  if (v) ispOpenSoa(v.id);
}
function ispEmailSoa(invId) {
  var v = ispInv(invId), s = ispSub(v.subId), d = ispSoaData(v);
  if (!s.email) { toast(s.name + ' has no email address.', 'amber'); return; }
  var m = { id: uid(), at: new Date().toISOString(), subId: s.id, channel: 'email', to: s.email, tplId: null, rule: 'Statement of account', soa: v.id,
    subject: 'Your ' + ispCompany() + ' statement of account for ' + v.period,
    body: 'Hi ' + s.name.split(' ')[0] + ',\n\nAttached is your statement of account for ' + v.period + '.\n\nAccount: ' + s.acct + '\nTotal amount due: ' + ispMoney(d.totalDue) + '\nDue date: ' + ispLongDate(v.due) + '\n\nPay via GCash, Maya, bank transfer or at any branch, using your account number as the reference.\n\nThank you,\n' + ispCompany(),
    status: 'queued', error: '' };
  ispD().outbox.unshift(m);
  setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); ispRepaintSub(); }, 1200);
  addLog('CREATE', 'Message', s.id, 'Emailed ' + ispSoaNo(v) + ' to ' + s.acct);
  ispSave(); toast('Statement emailed to ' + s.email + ' (demo).', 'green');
}
function ispTextSoa(invId) {
  var v = ispInv(invId), s = ispSub(v.subId), d = ispSoaData(v);
  var m = { id: uid(), at: new Date().toISOString(), subId: s.id, channel: 'sms', to: s.phone, tplId: null, rule: 'Statement of account',
    subject: '', body: ispCompany() + ': SOA for ' + v.period + ', acct ' + s.acct + '. Total due ' + ispPeso(d.totalDue) + ' on ' + shortDate(v.due) + '. View: pay.example.com/soa/' + s.acct, status: 'queued', error: '' };
  ispD().outbox.unshift(m);
  setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); ispRepaintSub(); }, 1200);
  ispSave(); toast('Statement summary texted to ' + s.phone + ' (demo).', 'green');
}
