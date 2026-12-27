/* =================================================================
   TICKETS: field dispatch by SMS
   A ticket sent to a field technician becomes a job order. The job
   order goes out as a plain text message through the SMS gateway, so
   it reaches technicians with no mobile data or Wi-Fi. They answer by
   text: ACK to accept, OTW when on the way, DONE when finished, DELAY
   with a reason. Replies update the ticket.

   Demo: nothing is sent. Messages land in the dispatch log, and the
   ticket drawer has buttons that simulate the technician's reply.
   Data: state.tkDispatch.
   ================================================================= */
var TK_REPLY = {
  ACK: { label: 'Accept', text: 'accepted the job order by text' },
  OTW: { label: 'On the way', text: 'is on the way (by text)' },
  DONE: { label: 'Done', text: 'marked the job done by text' },
  DELAY: { label: 'Delay', text: 'reported a delay by text' }
};
var tkDispFilter = { tech: 'all', state: 'open', log: 'all' };

function tkDisp() { tkEnsureDispatch(); return state.tkDispatch; }
function tkTech(id) { var a = tkDisp().techs; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
function tkTechOnline(x) { return !!(x && x.lastSeenAt && Date.now() - new Date(x.lastSeenAt).getTime() < tkDisp().settings.onlineMin * 6e4); }
function tkTechPresence(x) {
  return tkTechOnline(x) ? statusDot('emerald', 'Online in app') : statusDot('slate', 'Offline · seen ' + (x.lastSeenAt ? relTime(x.lastSeenAt) : 'never'));
}
function tkJoNum(t) { return String(t.no).replace(/\D/g, ''); }
function tkIsJob(t) { return !!t.techId; }
function tkJobState(t) {
  if (!t.techId) return null;
  if (tkIsDone(t)) return { key: 'done', label: 'Done', color: 'emerald' };
  if (t.joAckAt) return { key: 'accepted', label: 'Accepted', color: 'blue' };
  if (t.joSentAt) return { key: 'waiting', label: 'Waiting for ACK', color: 'amber' };
  return { key: 'app', label: 'In-app only', color: 'slate' };
}
function tkAckLate(t) { return t.joSentAt && !t.joAckAt && !tkIsDone(t) && Date.now() - new Date(t.joSentAt).getTime() > tkDisp().settings.resendMin * 6e4; }

/* ---------- Demo data ---------- */
function tkEnsureDispatch() {
  if (state.tkDispatch) return;
  var now = Date.now(), ago = function (m) { return new Date(now - m * 6e4).toISOString(); };
  var D = state.tkDispatch = {
    settings: { enabled: true, mode: 'always', urgentAlways: true, resendMin: 30, onlineMin: 10 },
    techs: [
      { id: 'tc1', name: 'Dante Villareal', phone: '+63 917 555 0141', area: 'San Isidro', skills: 'Fiber splicing, installs', lastSeenAt: ago(3) },
      { id: 'tc2', name: 'Jun Mercado', phone: '+63 918 555 0172', area: 'Poblacion', skills: 'Fiber, wireless', lastSeenAt: ago(130) },
      { id: 'tc3', name: 'Arvin Cruz', phone: '+63 919 555 0198', area: 'Mabini', skills: 'Installs, CCTV', lastSeenAt: ago(26 * 60) },
      { id: 'tc4', name: 'Leo Bautista', phone: '+63 917 555 0115', area: 'Rizal', skills: 'POS, office network', lastSeenAt: ago(1) }
    ],
    sms: []
  };
  // Field tickets already in the queue get a technician and a texted job order
  var plan = [
    ['Fiber drop at Purok 3', 'tc1', 'Purok 3, Brgy. San Isidro', 'Ramon Villanueva · +63 917 402 1187', 'ack'],
    ['Install modem for new subscriber', 'tc3', '88 Mabini St.', 'Hazel Ocampo · +63 918 233 9012', 'ack'],
    ['Slow internet in the evening', 'tc2', '120 Purok 3, Brgy. San Isidro', 'Liza Mercado · +63 919 520 4471', 'wait'],
    ['Router keeps rebooting at Branch A', 'tc4', 'Branch A, Rizal St.', 'Branch A front desk · +63 2 8123 4567', 'wait']
  ];
  (state.tickets || []).forEach(function (t) {
    plan.forEach(function (p) {
      if (t.subject.indexOf(p[0]) !== 0 || t.techId) return;
      var tech = tkTech(p[1]), sent = new Date(new Date(t.createdAt).getTime() + 18 * 6e4);
      if (sent.getTime() > now) sent = new Date(now - 5 * 6e4);
      t.techId = p[1]; t.site = p[2]; t.contact = p[3];
      if (tkIsDone(t)) return;
      var at = sent.toISOString(), out = tkMakeSms(t, tech, 'out', tkJoText(t, tech), at, 'delivered');
      t.joSentAt = at;
      t.thread.push({ id: uid(), kind: 'event', by: 'System', at: at, text: 'dispatched a job order to ' + tech.name });
      t.thread.push({ id: uid(), kind: 'sms', dir: 'out', by: 'Byte Plus SMS', who: tech.name, phone: tech.phone, at: at, text: out.body, smsId: out.id });
      if (p[4] === 'ack') {
        var at2 = new Date(Math.min(now - 60e3, sent.getTime() + 14 * 6e4)).toISOString(), back = 'ACK ' + tkJoNum(t);
        var inn = tkMakeSms(t, tech, 'in', back, at2, 'received');
        t.joAckAt = at2;
        t.thread.push({ id: uid(), kind: 'sms', dir: 'in', by: tech.name, who: tech.name, phone: tech.phone, at: at2, text: back, smsId: inn.id });
        t.thread.push({ id: uid(), kind: 'event', by: tech.name, at: at2, text: TK_REPLY.ACK.text });
      }
      t.thread.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    });
  });
  D.sms.sort(function (a, b) { return b.at.localeCompare(a.at); });
  saveState();
}
function tkMakeSms(t, tech, dir, body, at, status) {
  var m = { id: uid(), at: at || new Date().toISOString(), dir: dir, techId: tech.id, ticketId: t ? t.id : null, phone: tech.phone, body: body, status: status || (dir === 'in' ? 'received' : 'queued') };
  state.tkDispatch.sms.unshift(m);
  return m;
}

/* The job order as one text message: short enough for two SMS parts */
function tkJoText(t, tech) {
  var pri = t.priority === 'urgent' || t.priority === 'high' ? ' ' + TK_PRIORITY[t.priority].label.toUpperCase() : '';
  var due = t.dueAt ? (isoDay(t.dueAt) === today() ? 'today ' : shortDate(t.dueAt) + ' ') + new Date(t.dueAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) : 'no due time';
  var clean = function (x) { return String(x || '').trim().replace(/[.\s]+$/, ''); };
  return tkSmsSafe('PCBYTE JO ' + t.no + pri + ': ' + clean(t.subject) + '. Site: ' + clean(t.site || 'see ticket') + '. Contact: ' + clean(t.contact || t.requester) + '. Due ' + due +
    '. Reply ACK ' + tkJoNum(t) + ' to accept, DONE ' + tkJoNum(t) + ' when finished.');
}
/* Plain GSM characters only: one symbol like · or ₱ turns a 160-character SMS into a 70-character one */
function tkSmsSafe(x) {
  return String(x).replace(/[·•]/g, '-').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/₱/g, 'P').replace(/…/g, '...').replace(/[^\x20-\x7E\n]/g, '');
}

/* Send (or re-send) the job order. Called when a technician is set on a ticket. */
function tkDispatchJob(t, resend) {
  var D = tkDisp(), S = D.settings, tech = tkTech(t.techId); if (!tech) return 'none';
  var at = new Date().toISOString();
  var smsNeeded = S.enabled && (S.mode === 'always' || !tkTechOnline(tech) || (S.urgentAlways && t.priority === 'urgent'));
  if (!smsNeeded) {
    t.thread.push({ id: uid(), kind: 'event', by: 'System', at: at, text: 'notified ' + tech.name + ' in the app' + (S.enabled ? ' (online, so no text was needed)' : ' (texting is off)') });
    saveState();
    return 'app';
  }
  var body = (resend ? 'REMINDER ' : '') + tkJoText(t, tech);
  var m = tkMakeSms(t, tech, 'out', body, at, 'queued');
  t.joSentAt = at; if (resend) t.joAckAt = null;
  t.thread.push({ id: uid(), kind: 'sms', dir: 'out', by: 'Byte Plus SMS', who: tech.name, phone: tech.phone, at: at, text: body, smsId: m.id });
  saveState();
  // Demo delivery: queued → sent → delivered
  setTimeout(function () { m.status = 'sent'; saveState(); tkDispRefresh(); }, 700);
  setTimeout(function () { m.status = 'delivered'; saveState(); tkDispRefresh(); }, 1900);
  return 'sms';
}
function tkSmsStatus(smsId) {
  var m = (state.tkDispatch.sms || []).filter(function (x) { return x.id === smsId; })[0];
  if (!m) return '';
  var map = { queued: ['amber', 'Sending'], sent: ['blue', 'Sent'], delivered: ['emerald', 'Delivered'], failed: ['red', 'Failed'], received: ['blue', 'Received'] };
  var x = map[m.status] || ['slate', m.status];
  return statusDot(x[0], x[1]);
}
function tkDispRefresh() {
  if (currentPage === 'tk-dispatch') renderDispatch();
  tkRepaintDrawer(); refreshTicketBadges();
}

/* A text from the technician, simulated in the demo */
function tkTechReply(ticketId, code) {
  var t = tkGet(ticketId), tech = t && tkTech(t.techId); if (!tech) return;
  var note = '';
  if (code === 'DONE') note = ' Replaced the connector, signal back to normal.';
  if (code === 'DELAY') note = ' Waiting for a ladder from the warehouse, about 1 hour.';
  if (code === 'OTW') note = ' ETA 20 mins.';
  var body = code + ' ' + tkJoNum(t) + note, at = new Date().toISOString();
  var m = tkMakeSms(t, tech, 'in', body, at, 'received');
  tech.lastSeenAt = tech.lastSeenAt; // a text does not mean they are online in the app
  t.thread.push({ id: uid(), kind: 'sms', dir: 'in', by: tech.name, who: tech.name, phone: tech.phone, at: at, text: body, smsId: m.id });
  t.thread.push({ id: uid(), kind: 'event', by: tech.name, at: at, text: TK_REPLY[code].text });
  if (code === 'ACK') { t.joAckAt = at; if (t.status === 'open' || t.status === 'waiting') t.status = 'in_progress'; }
  if (code === 'DONE') { t.status = 'resolved'; t.resolvedAt = at; t.joAckAt = t.joAckAt || at; }
  if (code === 'DELAY') t.thread.push({ id: uid(), kind: 'note', by: tech.name, at: at, text: 'Delay:' + note });
  t.updatedAt = at;
  if (!t.firstResponseAt) t.firstResponseAt = at;
  addLog('UPDATE', 'Ticket', t.id, t.no + ': ' + tech.name + ' replied ' + code + ' by SMS');
  if (typeof ispOnJobUpdate === 'function') ispOnJobUpdate(t, code);
  saveState(); tkAfterChange();
  toast(tech.name + ' replied “' + code + ' ' + tkJoNum(t) + '” by text.', 'green');
}
function tkResendJo(id) {
  var t = tkGet(id); if (!t) return;
  var r = tkDispatchJob(t, true);
  t.updatedAt = new Date().toISOString(); saveState(); tkAfterChange();
  toast(r === 'sms' ? 'Job order texted again to ' + tkTech(t.techId).name + '.' : 'Technician notified in the app.', 'green');
}

/* ---------- Drawer section ---------- */
function tkJobSection(t) {
  var techs = tkDisp().techs, tech = tkTech(t.techId), st = tkJobState(t);
  var field = function (key, label, ph, type) {
    return '<div><div class="' + LABEL + '">' + label + '</div><input ' + (type ? 'type="' + type + '" ' : '') + 'value="' + esc(t[key] || '') + '" placeholder="' + ph + '" onchange="tkSetField(\'' + t.id + '\',\'' + key + '\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]"></div>';
  };
  var h = '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800">' +
    (t.trackToken ? '<div class="mb-3 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2.5 text-[12.5px]"><div class="flex flex-wrap items-center gap-x-2 gap-y-1">' + icon(t.source === 'messenger' ? 'chat' : 'user', 'text-blue-600') + '<span class="font-medium">' + (t.source === 'messenger' ? 'From Messenger' : 'Customer repair') + '</span><span class="text-slate-500">· customer gets texts at each step</span></div>' +
      '<div class="flex flex-wrap gap-2 mt-2"><a href="track.html?t=' + encodeURIComponent(t.trackToken) + '" target="_blank" rel="noopener" class="' + UI.btn + ' ' + UI.ghost + ' !h-9 sm:!h-7 bg-white dark:bg-slate-900">' + icon('external') + 'Tracking page</a>' +
      (t.convoId ? '<button onclick="ispChatOpenId=\'' + t.convoId + '\';switchToChat()" class="' + UI.btn + ' ' + UI.ghost + ' !h-9 sm:!h-7 bg-white dark:bg-slate-900">' + icon('chat') + 'Open chat</button>' : '') + '</div></div>' : '') +
    '<div class="flex items-center justify-between gap-2 mb-3"><div class="flex items-center gap-2 text-[13px] font-semibold">' + icon('wrench', 'text-orange-500') + 'Job order</div>' + (st ? statusDot(st.color, st.label) : '<span class="text-[12px] text-slate-400">No technician yet</span>') + '</div>' +
    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
    '<div class="sm:col-span-2"><div class="' + LABEL + '">Field technician</div><select onchange="tkSetField(\'' + t.id + '\',\'techId\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]"><option value="">Not dispatched</option>' +
    techs.map(function (x) { return '<option value="' + x.id + '"' + (x.id === t.techId ? ' selected' : '') + '>' + esc(x.name) + ' · ' + esc(x.area) + (tkTechOnline(x) ? ' · online' : ' · offline, gets SMS') + '</option>'; }).join('') + '</select></div>' +
    field('site', 'Site address', 'Street, barangay, landmark') + field('contact', 'Contact on site', 'Name · mobile number') + '</div>';
  if (tech) {
    h += '<div class="mt-3 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-[12.5px]">' +
      '<div class="flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2 min-w-0">' + avatar(tech.name, 26) + '<div class="min-w-0"><div class="font-medium truncate">' + esc(tech.name) + '</div>' +
      '<a href="tel:' + esc(tech.phone.replace(/\s/g, '')) + '" class="text-blue-600 dark:text-blue-400">' + esc(tech.phone) + '</a></div></div>' + tkTechPresence(tech) + '</div>' +
      '<div class="mt-2 text-slate-600 dark:text-slate-300">' + (t.joSentAt ? 'Texted ' + relTime(t.joSentAt) + (t.joAckAt ? ' · accepted ' + relTime(t.joAckAt) : tkAckLate(t) ? ' · <span class="text-red-600 dark:text-red-400 font-medium">no reply yet</span>' : ' · waiting for ACK') : 'Notified in the app only.') + '</div>' +
      (!tkIsDone(t) ? '<div class="flex flex-wrap gap-2 mt-3"><button onclick="tkResendJo(\'' + t.id + '\')" class="' + UI.btn + ' ' + UI.ghost + ' !h-10 sm:!h-8">' + icon('sms') + (t.joSentAt ? 'Text again' : 'Text job order') + '</button></div>' +
        '<div class="mt-3 pt-3 border-t border-dashed border-slate-200 dark:border-slate-700"><div class="text-[11.5px] text-slate-500 mb-1.5">Demo: simulate the technician texting back</div><div class="flex flex-wrap gap-1.5">' +
        Object.keys(TK_REPLY).map(function (k) { return '<button onclick="tkTechReply(\'' + t.id + '\',\'' + k + '\')" class="h-9 sm:h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 text-[12px] font-mono hover:border-blue-500 hover:text-blue-600">' + k + ' ' + tkJoNum(t) + '</button>'; }).join('') + '</div></div>' : '') +
      '</div>';
  }
  return h + '</div>';
}
/* SMS bubble inside the ticket conversation */
function tkSmsBubble(m) {
  var out = m.dir === 'out';
  return '<div class="flex ' + (out ? 'justify-end' : 'justify-start') + '"><div class="max-w-[88%]">' +
    '<div class="flex items-center gap-1.5 text-[11.5px] text-slate-500 mb-1 ' + (out ? 'justify-end' : '') + '">' + icon('sms', '!w-3.5 !h-3.5') + (out ? 'Text to ' + esc(m.who) : 'Text from ' + esc(m.who)) + ' · ' + esc(m.phone) + ' · ' + relTime(m.at) + '</div>' +
    '<div class="rounded-2xl px-3.5 py-2 text-[13px] leading-snug whitespace-pre-wrap ' + (out ? 'rounded-br-md bg-[#0b54c4] text-white' : 'rounded-bl-md bg-slate-100 dark:bg-slate-800 font-mono') + '">' + esc(m.text) + '</div>' +
    (out ? '<div class="flex justify-end mt-1">' + tkSmsStatus(m.smsId) + '</div>' : '') + '</div></div>';
}

/* ---------- Field dispatch page ---------- */
function renderDispatch() {
  var D = tkDisp(), S = D.settings, all = tkScoped(), t0 = today();
  setTopbarActions('<button onclick="tkOpenTech()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'Add technician</button>');
  var jobs = all.filter(function (t) { return t.techId; }), open = jobs.filter(function (t) { return !tkIsDone(t); });
  var waiting = open.filter(function (t) { return t.joSentAt && !t.joAckAt; });
  var smsToday = D.sms.filter(function (m) { return m.dir === 'out' && isoDay(m.at) === t0; }).length;
  var h = metricStrip([
    { label: 'Open job orders', value: open.length, note: open.filter(function (t) { return t.joAckAt; }).length + ' accepted', hero: true },
    { label: 'Waiting for ACK', value: '<span class="' + (waiting.some(tkAckLate) ? 'text-red-600 dark:text-red-400' : '') + '">' + waiting.length + '</span>', note: waiting.filter(tkAckLate).length + ' past ' + S.resendMin + ' min' },
    { label: 'Technicians online', value: D.techs.filter(tkTechOnline).length + ' / ' + D.techs.length, note: 'Offline ones get texts' },
    { label: 'Texts sent today', value: smsToday, note: S.enabled ? (S.mode === 'always' ? 'Every job order is texted' : 'Only to offline technicians') : 'Texting is off' }
  ]);
  if (!S.enabled) h += demoNote('Texting job orders is off. Technicians only see new jobs when they open the app.');

  // Technicians
  h += '<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">';
  D.techs.forEach(function (x) {
    var mine = open.filter(function (t) { return t.techId === x.id; });
    var last = D.sms.filter(function (m) { return m.techId === x.id; })[0];
    h += '<div class="' + UI.card + ' p-4"><div class="flex items-start gap-3">' + avatar(x.name, 38) + '<div class="flex-1 min-w-0"><div class="font-semibold text-[14px] truncate">' + esc(x.name) + '</div>' +
      '<div class="text-[12px] text-slate-500 truncate">' + icon('pin', '!w-3.5 !h-3.5 inline -mt-0.5') + ' ' + esc(x.area) + ' · ' + esc(x.skills) + '</div></div></div>' +
      '<div class="mt-3">' + tkTechPresence(x) + '</div>' +
      '<div class="grid grid-cols-2 gap-2 mt-3 text-[12px]"><div><div class="text-slate-500">Open jobs</div><div class="text-[16px] font-semibold">' + mine.length + '</div></div><div><div class="text-slate-500">Last text</div><div class="truncate">' + (last ? (last.dir === 'in' ? 'From them ' : 'To them ') + relTime(last.at) : '—') + '</div></div></div>' +
      '<div class="flex gap-2 mt-3"><a href="tel:' + esc(x.phone.replace(/\s/g, '')) + '" class="' + UI.btn + ' ' + UI.ghost + ' flex-1 justify-center !h-10 sm:!h-8">' + icon('phone') + 'Call</a>' +
      '<button onclick="tkOpenTextTech(\'' + x.id + '\')" class="' + UI.btn + ' ' + UI.ghost + ' flex-1 justify-center !h-10 sm:!h-8">' + icon('sms') + 'Text</button>' +
      '<button onclick="tkOpenTech(\'' + x.id + '\')" class="' + UI.btn + ' ' + UI.ghost + ' !h-10 sm:!h-8" aria-label="Edit technician">' + icon('edit') + '</button></div></div>';
  });
  h += '</div>';

  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">';
  // Job orders
  var rows = jobs.filter(function (t) {
    if (tkDispFilter.tech !== 'all' && t.techId !== tkDispFilter.tech) return false;
    var st = tkJobState(t).key;
    if (tkDispFilter.state === 'open') return st !== 'done';
    if (tkDispFilter.state !== 'all') return st === tkDispFilter.state;
    return true;
  }).sort(function (a, b) { return (tkAckLate(b) ? 1 : 0) - (tkAckLate(a) ? 1 : 0) || TK_PRIORITY[a.priority].rank - TK_PRIORITY[b.priority].rank || String(a.dueAt).localeCompare(String(b.dueAt)); });
  var dsel = function (key, opts) { return '<select onchange="tkDispFilter.' + key + '=this.value;renderDispatch()" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px]">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (tkDispFilter[key] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
  h += '<div class="' + UI.card + ' overflow-hidden min-w-0"><div class="card-head flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800"><span class="' + UI.title + ' mr-auto">Job orders</span>' +
    dsel('tech', [['all', 'All technicians']].concat(D.techs.map(function (x) { return [x.id, x.name]; }))) +
    dsel('state', [['open', 'Open'], ['waiting', 'Waiting for ACK'], ['accepted', 'Accepted'], ['done', 'Done'], ['all', 'All']]) + '</div>';
  if (!rows.length) h += '<div class="px-4 py-12 text-center text-[13.5px] text-slate-500">No job orders here.</div>';
  rows.forEach(function (t) {
    var x = tkTech(t.techId), st = tkJobState(t);
    h += '<button onclick="openTicket(\'' + t.id + '\')" class="w-full text-left px-4 py-3 border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40">' +
      '<div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="flex items-center gap-2"><span class="font-mono text-[11.5px] text-slate-400">' + esc(t.no) + '</span>' + tkPriorityIcon(t.priority) + '</div>' +
      '<div class="text-[13.5px] font-medium leading-snug mt-0.5">' + esc(t.subject) + '</div>' +
      '<div class="text-[12px] text-slate-500 mt-0.5 truncate">' + icon('pin', '!w-3.5 !h-3.5 inline -mt-0.5') + ' ' + esc(t.site || '—') + '</div></div>' +
      '<div class="text-right shrink-0 text-[12px] tabular-nums">' + tkDue(t) + '</div></div>' +
      '<div class="flex flex-wrap items-center gap-2 mt-2">' + avatar(x ? x.name : '', 20) + '<span class="text-[12.5px]">' + esc(x ? x.name : '') + '</span>' + statusDot(st.color, st.label) +
      (tkAckLate(t) ? statusDot('red', 'No reply ' + relTime(t.joSentAt).replace(' ago', '')) : '') + '</div></button>';
  });
  h += '</div>';

  // Settings + log
  h += '<div class="space-y-4 min-w-0">';
  h += cardOpen('Texting job orders', switchBtn(S.enabled, "tkDispSet('enabled'," + (!S.enabled) + ")", 'Text job orders')) + '<div class="p-4 space-y-3 text-[13px]">' +
    '<div><label class="' + LABEL + '">Send a text</label><select onchange="tkDispSet(\'mode\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]"><option value="always"' + (S.mode === 'always' ? ' selected' : '') + '>For every job order</option><option value="offline"' + (S.mode === 'offline' ? ' selected' : '') + '>Only when the technician is offline</option></select></div>' +
    '<div class="flex items-start justify-between gap-3"><div><div class="font-medium">Always text urgent jobs</div><div class="text-[11.5px] text-slate-400">Even when the technician is online.</div></div>' + switchBtn(S.urgentAlways, "tkDispSet('urgentAlways'," + (!S.urgentAlways) + ")", 'Always text urgent jobs') + '</div>' +
    '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">Flag no reply after</label><select onchange="tkDispSet(\'resendMin\',+this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]">' + [15, 30, 60, 120].map(function (m) { return '<option value="' + m + '"' + (S.resendMin === m ? ' selected' : '') + '>' + m + ' min</option>'; }).join('') + '</select></div>' +
    '<div><label class="' + LABEL + '">Online means seen in</label><select onchange="tkDispSet(\'onlineMin\',+this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]">' + [5, 10, 30].map(function (m) { return '<option value="' + m + '"' + (S.onlineMin === m ? ' selected' : '') + '>Last ' + m + ' min</option>'; }).join('') + '</select></div></div>' +
    '<div class="rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-[12px] leading-relaxed"><div class="font-medium text-[12.5px] mb-1">How technicians reply</div>' +
    '<div class="grid grid-cols-[64px_1fr] gap-y-1"><span class="font-mono">ACK 1013</span><span>Accept the job</span><span class="font-mono">OTW 1013</span><span>On the way</span><span class="font-mono">DONE 1013</span><span>Finished, closes the ticket</span><span class="font-mono">DELAY 1013</span><span>Running late, add a reason</span></div>' +
    '<div class="text-slate-500 mt-2">Plain SMS works without mobile data. Uses the SMS gateway set up under Internet → Automations.</div></div></div></div>';
  var log = D.sms.filter(function (m) { return tkDispFilter.log === 'all' || m.dir === tkDispFilter.log; }).slice(0, 25);
  h += cardOpen('Text log', dsel('log', [['all', 'All'], ['out', 'Sent'], ['in', 'Replies']]));
  if (!log.length) h += '<div class="px-4 py-8 text-center text-[13px] text-slate-500">No texts yet.</div>';
  log.forEach(function (m) {
    var x = tkTech(m.techId) || { name: '?' }, tk = m.ticketId ? tkGet(m.ticketId) : null;
    h += '<div class="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0 text-[12.5px]"' + (tk ? ' onclick="openTicket(\'' + tk.id + '\')" role="button"' : '') + '>' +
      '<div class="flex items-center justify-between gap-2"><span class="font-medium truncate">' + (m.dir === 'in' ? '← ' : '→ ') + esc(x.name) + (tk ? ' <span class="font-mono text-slate-400">' + esc(tk.no) + '</span>' : '') + '</span><span class="text-slate-400 shrink-0">' + relTime(m.at) + '</span></div>' +
      '<div class="text-slate-500 line-clamp-2 mt-0.5 ' + (m.dir === 'in' ? 'font-mono' : '') + '">' + esc(m.body) + '</div>' +
      '<div class="mt-1">' + tkSmsStatus(m.id) + '</div></div>';
  });
  h += '</div></div></div>';
  document.getElementById('contentInner').innerHTML = h;
}
function tkDispSet(k, v) { tkDisp().settings[k] = v; saveState(); renderDispatch(); toast('Saved.', 'green'); }

function tkOpenTech(id) {
  var x = id ? tkTech(id) : { name: '', phone: '', area: '', skills: '' };
  var f = function (k, l, ph) { return '<div><label class="' + LABEL + '">' + l + '</label><input id="tkT_' + k + '" value="' + esc(x[k] || '') + '" placeholder="' + ph + '" class="' + FIELD + '"></div>'; };
  openDialog(id ? 'Edit technician' : 'Add technician', '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' + f('name', 'Name', 'Full name') + f('phone', 'Mobile number', '+63 9xx xxx xxxx') + f('area', 'Area', 'e.g. San Isidro') + f('skills', 'Skills', 'Fiber, installs') + '</div>' +
    '<div class="text-[12.5px] text-slate-500 mt-4">Job orders are texted to this number. It does not need mobile data.</div>', dialogButtons('Save', "tkSaveTech('" + (id || '') + "')"));
}
function tkSaveTech(id) {
  var name = val('tkT_name'), phone = val('tkT_phone');
  if (!name || !phone) { toast('Name and mobile number are required.', 'amber'); return; }
  var x = id ? tkTech(id) : { id: uid(), lastSeenAt: null };
  x.name = name; x.phone = phone; x.area = val('tkT_area'); x.skills = val('tkT_skills');
  if (!id) tkDisp().techs.push(x);
  closeDialog(); saveState(); renderDispatch(); toast('Technician saved.', 'green');
}
function tkOpenTextTech(id) {
  var x = tkTech(id);
  openDialog('Text ' + x.name, '<div class="text-[13px] text-slate-500 mb-3">To ' + esc(x.phone) + '</div><textarea id="tkTxt" rows="4" class="' + FIELD_AREA + '" placeholder="Message" oninput="document.getElementById(\'tkTxtN\').textContent=this.value.length+\' characters · \'+ispSegmentsSafe(this.value)+\' SMS\'"></textarea><div id="tkTxtN" class="text-[12px] text-slate-400 mt-1">0 characters</div>',
    dialogButtons('Send text', "tkSendTextTech('" + id + "')"));
}
function ispSegmentsSafe(t) { return typeof ispSegments === 'function' ? ispSegments(t) : Math.max(1, Math.ceil(t.length / 153)); }
function tkSendTextTech(id) {
  var x = tkTech(id), body = val('tkTxt'); if (!body) { toast('Write a message.', 'amber'); return; }
  var m = tkMakeSms(null, x, 'out', body, null, 'queued');
  setTimeout(function () { m.status = 'delivered'; saveState(); tkDispRefresh(); }, 1200);
  closeDialog(); saveState(); renderDispatch(); toast('Text queued to ' + x.name + ' (demo).', 'green');
}
