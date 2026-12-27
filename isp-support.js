/* =========================================================
   Byte Plus · Internet support
   Messenger assistant → fault reports → area outages or job orders
   → technician SMS → customer texts and a public tracking link.
   Demo only: in production the Meta webhook calls a server function,
   which runs this same flow against the database.
   ========================================================= */

var ispChatFilter = { q: '', view: 'all' };
var ispChatOpenId = null, ispChatAs = 'customer';
var ispMapWin = 60, ispMapArea = null;
var ispBotClock = null;   // seeding replays the bot at past times

function ispNow() { return ispBotClock || new Date().toISOString(); }
function ispMinAgo(iso, from) { return ((from ? new Date(from) : new Date(ispNow())).getTime() - new Date(iso).getTime()) / 6e4; }
function ispToken() {
  var a = new Uint8Array(12), c = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
  (window.crypto || window.msCrypto).getRandomValues(a);
  for (var i = 0; i < a.length; i++) out += c[a[i] % c.length];
  return out;
}
function ispTrackUrl(t) { return ispSup().settings.trackBase + t.trackToken; }
function ispTrackHref(t) { return 'track.html?t=' + encodeURIComponent(t.trackToken); }
function ispMaskPhone(p) { var d = String(p || '').replace(/\D/g, ''); return d.length > 4 ? '09•• ••• ' + d.slice(-4) : p; }
function ispPlain(x) { return typeof tkSmsSafe === 'function' ? tkSmsSafe(x) : x; }

/* ---------- Data ---------- */
function ispSup() {
  var D = ispD();
  if (!D.support) ispSupportSeed();
  return D.support;
}
function ispOutage(id) { var o = ispSup().outages; for (var i = 0; i < o.length; i++) if (o[i].id === id) return o[i]; return null; }
function ispActiveOutage(areaId) { return ispSup().outages.filter(function (o) { return o.areaId === areaId && o.status !== 'restored'; })[0] || null; }
function ispConvo(id) { var c = ispSup().convos; for (var i = 0; i < c.length; i++) if (c[i].id === id) return c[i]; return null; }
function ispOpenJobOf(subId) { return (state.tickets || []).filter(function (t) { return t.customerSubId === subId && !tkIsDone(t); })[0] || null; }
var ISP_OUTAGE_ST = {
  investigating: { label: 'Investigating', color: 'red' },
  identified: { label: 'Cause found', color: 'orange' },
  restoring: { label: 'Restoring', color: 'amber' },
  restored: { label: 'Restored', color: 'emerald' }
};
var ISP_OUTCOME = {
  job: { label: 'Job order', color: 'blue' },
  outage: { label: 'Area outage', color: 'red' },
  unpaid: { label: 'Unpaid', color: 'amber' },
  fixed: { label: 'Fixed by restart', color: 'emerald' },
  open: { label: 'Already open', color: 'slate' }
};

function ispSupportSeed() {
  var D = state.isp;
  D.support = {
    settings: { botOn: true, troubleshoot: true, outageCount: 3, outageWindow: 15, customerSms: true, trackBase: 'byteplus.ph/t/', hours: '8:00 AM to 6:00 PM, Monday to Saturday' },
    convos: [], reports: [], outages: []
  };
  if (typeof tkEnsureSeed === 'function') tkEnsureSeed();
  if (typeof tkEnsureDispatch === 'function') tkEnsureDispatch();
  var S = D.support, now = Date.now(), rnd = seeded(23);
  var ago = function (m) { return new Date(now - m * 6e4).toISOString(); };
  var live = D.subscribers.filter(function (s) { return s.status === 'active'; });
  var inArea = function (aid, n) { return live.filter(function (s) { return s.areaId === aid; })[n || 0] || live[n || 0]; };
  // A week of ordinary reports, so the map knows what "usual" looks like
  for (var i = 0; i < 26; i++) {
    var s = live[Math.floor(rnd() * live.length)], x = rnd();
    S.reports.push({ id: uid(), at: ago(90 + Math.floor(rnd() * 7 * 1440)), subId: s.id, areaId: s.areaId, source: x < 0.6 ? 'messenger' : 'call',
      kind: x < 0.5 ? 'no_internet' : x < 0.8 ? 'slow' : 'intermittent', outcome: x < 0.45 ? 'fixed' : x < 0.85 ? 'job' : 'unpaid', ticketId: null, outageId: null });
  }
  // Scripted chats, replayed through the real assistant so everything links up
  var chat = function (name, subId, lines) {
    var c = ispNewConvo(name, subId ? null : null, lines[0][0]);
    lines.forEach(function (l) { ispBotClock = ago(l[0]); ispCustomerSays(c, l[1]); });
    ispBotClock = null;
    return c;
  };
  var faq = live[5] || live[0], mab1 = inArea('ar3', 0), mab2 = inArea('ar3', 1), riz = inArea('ar4', 1) || live[2];
  var susp = D.subscribers.filter(function (s) { return s.status === 'suspended'; })[0];
  chat(faq.name, null, [[190, 'Hi! magkano po Fiber 100?'], [188, 'where can i pay?']]);
  if (susp) chat(susp.name, null, [[95, 'wala po kaming internet since kahapon'], [94, susp.acct], [93, susp.phone.replace(/\D/g, '').slice(-4)]]);
  var r = chat(riz.name, null, [[42, 'No internet po, red light sa modem'], [41, riz.acct], [40, riz.phone.replace(/\D/g, '').slice(-4)], [39, '1']]);
  // Two calls from Mabini, then a Messenger report tips it over into an area outage
  [13, 10].forEach(function (m, k) {
    var s = inArea('ar3', 2 + k);
    S.reports.push({ id: uid(), at: ago(m), subId: s.id, areaId: 'ar3', source: 'call', kind: 'no_internet', outcome: 'job', ticketId: null, outageId: null });
  });
  chat(mab1.name, null, [[6, 'walang internet dito sa Mabini'], [5.5, mab1.acct], [5, mab1.phone.replace(/\D/g, '').slice(-4)], [4.5, '2 NO'], [3.5, 'STILL DOWN']]);
  if (mab2 && mab2 !== mab1) chat(mab2.name, null, [[2, 'down po internet namin'], [1.6, mab2.acct], [1.3, mab2.phone.replace(/\D/g, '').slice(-4)]]);
  var o = ispActiveOutage('ar3'); if (o) { o.note = 'Possible fiber cut near Mabini St. bridge. Crew checking.'; o.status = 'identified'; o.eta = new Date(now + 150 * 6e4).toISOString(); }
  // One stray report in Bonifacio: higher than usual, not an outage
  var bon = inArea('ar5', 0);
  S.reports.push({ id: uid(), at: ago(34), subId: bon.id, areaId: 'ar5', source: 'call', kind: 'slow', outcome: 'fixed', ticketId: null, outageId: null });
  var hum = chat('Jenny Pangilinan', null, [[22, 'Hello, interested po ako mag apply sa area namin sa Rizal'], [21, 'pwede po ba makausap ang tao']]);
  hum.unread = 1;
  S.reports.sort(function (a, b) { return b.at.localeCompare(a.at); });
  S.convos.sort(function (a, b) { return b.lastAt.localeCompare(a.lastAt); });
  // The Rizal job: the technician has already accepted
  if (r.ticketId) { var t = tkGet(r.ticketId); if (t) { t.joAckAt = ago(30); t.status = 'in_progress'; t.thread.push({ id: uid(), kind: 'event', by: (tkTech(t.techId) || {}).name || 'Technician', at: ago(30), text: 'accepted the job order by text' }); ispBotClock = ago(30); ispTextCustomer(t, 'ack'); ispBotClock = null; } }
}

/* ---------- Conversations ---------- */
function ispNewConvo(name, subId, minsAgo) {
  var at = ispNow();
  var c = { id: uid(), name: name, psid: 'fb_' + ispToken().slice(0, 8), subId: subId || null, stage: 'idle', intent: null, tries: 0, mode: 'bot', unread: 0, msgs: [], lastAt: at, lastCustomerAt: at, ticketId: null };
  ispSup().convos.unshift(c);
  return c;
}
function ispPush(c, from, text, quick) {
  var at = ispNow();
  if (from !== 'customer' && ispBotClock) at = new Date(new Date(at).getTime() + 4000).toISOString();
  c.msgs.push({ id: uid(), at: at, from: from, text: text, quick: quick || null });
  c.lastAt = at;
  if (from === 'customer') c.lastCustomerAt = at;
}
function ispInWindow(c) { return Date.now() - new Date(c.lastCustomerAt).getTime() < 24 * 36e5; }

/* The customer sends a message: the assistant answers unless a person took over */
function ispCustomerSays(c, text) {
  text = String(text || '').trim(); if (!text) return;
  ispPush(c, 'customer', text);
  var S = ispSup().settings;
  if (c.mode === 'human' || !S.botOn) { c.unread = (c.unread || 0) + 1; return; }
  ispBot(c, text);
}

var ISP_KW = {
  human: /\b(agent|human|person|tao|staff|representative|kausap|makausap)\b/,
  fault: /(no internet|walang internet|wala.*internet|internet.*(down|wala)|down|offline|no signal|red light|los\b|pula|nawala|putol|no connection|cannot connect|hindi maka ?connect)/,
  slow: /(slow|mabagal|lag|bagal|intermittent|pawala|putol putol)/,
  price: /(magkano|price|how much|plan|plans|rate|promo|mbps|fiber \d+)/,
  pay: /(pay|bayad|magbayad|gcash|maya|payment|where.*pay|saan.*bayad)/,
  balance: /(balance|bill|utang|due|statement|soa|magkano.*bayaran)/,
  status: /(status|update|technician|tech|kailan|when.*(fix|come)|asan na)/,
  apply: /(apply|install|new connection|mag ?pakabit|kabit|interested)/,
  hours: /(open|hours|office|oras|location|address.*office|saan.*office)/,
  hi: /^(hi|hello|hey|good (morning|afternoon|evening)|magandang|kumusta|musta)\b/
};

function ispBot(c, raw) {
  var t = raw.toLowerCase(), D = ispD(), S = ispSup().settings;
  var say = function (x, quick) { ispPush(c, 'bot', x, quick); };
  if (ISP_KW.human.test(t)) {
    c.mode = 'human'; c.unread = (c.unread || 0) + 1; c.stage = 'idle';
    return say('Sure. I\'ve passed this chat to our team and someone will reply here during office hours (' + S.hours + ').');
  }
  // Waiting for an answer to one of the assistant's questions
  if (c.stage === 'ask_acct') {
    var m = raw.match(/(?:acc[-\s]?)?(\d{5})/i), sub = null;
    if (m) D.subscribers.forEach(function (s) { if (s.acct.replace(/\D/g, '') === m[1]) sub = s; });
    if (!sub) {
      c.tries++;
      if (c.tries >= 2) { c.mode = 'human'; c.unread = (c.unread || 0) + 1; c.stage = 'idle'; return say('I still can\'t find that account. I\'ve passed this to our team, and they\'ll reply here shortly.'); }
      return say('I couldn\'t find that account number. It\'s on your bill and looks like ACC-10004. Can you check and send it again?');
    }
    c.pendingSub = sub.id; c.stage = 'ask_last4'; c.tries = 0;
    return say('Thanks. To make sure it\'s you, what are the last 4 digits of the mobile number on the account?');
  }
  if (c.stage === 'ask_last4') {
    var s4 = ispSub(c.pendingSub), d = raw.replace(/\D/g, '');
    if (!s4 || d.slice(-4) !== s4.phone.replace(/\D/g, '').slice(-4)) {
      c.tries++;
      if (c.tries >= 2) { c.mode = 'human'; c.unread = (c.unread || 0) + 1; c.stage = 'idle'; c.pendingSub = null; return say('That doesn\'t match our records. For your security I\'ve passed this to our team instead.'); }
      return say('That doesn\'t match the number on the account. Please try again (last 4 digits only).');
    }
    c.subId = s4.id; c.pendingSub = null; c.tries = 0; c.stage = 'idle';
    if (c.name !== s4.name) c.fbName = c.name;
    say('Thank you, ' + s4.name.split(' ')[0] + '. Your Messenger is now linked to ' + s4.acct + ', so you won\'t need to do this again.');
    var want = c.intent; c.intent = null;
    if (want === 'balance') return ispBotBalance(c);
    if (want === 'status') return ispBotStatus(c);
    return ispBotFault(c, want === 'slow' ? 'slow' : 'no_internet');
  }
  if (c.stage === 'trouble_los') {
    if (/^(1|yes|oo|opo|red|pula|blink)/.test(t)) return ispBotCreateJob(c, 'los');
    if (/^(2|no|hindi|wala|green)/.test(t)) {
      c.stage = 'trouble_restart';
      return say('Okay. Please unplug the modem, wait 30 seconds, plug it back in, then wait 2 minutes for the lights to settle. Is your internet back?', ['FIXED', 'STILL DOWN']);
    }
    return say('Just reply 1 if the LOS light is red or blinking, or 2 if it isn\'t.', ['1 YES', '2 NO']);
  }
  if (c.stage === 'trouble_restart') {
    if (/(fixed|ok|okay|working|back|gumana|ayos|yes|oo)/.test(t) && !/still|not|hindi/.test(t)) {
      c.stage = 'idle'; ispLogReport(c, 'no_internet', 'fixed');
      return say('Great, glad it\'s back! If it drops again, just message us here.');
    }
    return ispBotCreateJob(c, 'no_internet');
  }
  if (c.stage === 'confirm_fix') {
    c.stage = 'idle';
    var job = c.ticketId && tkGet(c.ticketId);
    if (/^(no|hindi|wala|not|still)/.test(t) && job) {
      job.status = 'open'; job.resolvedAt = null; job.otwAt = null; job.updatedAt = ispNow();
      job.thread.push({ id: uid(), kind: 'event', by: 'Byte Plus assistant', at: ispNow(), text: 'reopened this: the customer says the internet is still down' });
      if (typeof tkDispatchJob === 'function') tkDispatchJob(job, true);
      return say('Sorry about that. I\'ve reopened ' + job.no + ' and texted the technician again.');
    }
    return say('Thanks for confirming! Have a good day.');
  }
  // Fresh message
  if (ISP_KW.fault.test(t) || ISP_KW.slow.test(t)) {
    var kind = ISP_KW.fault.test(t) ? 'no_internet' : 'slow';
    if (!c.subId) { c.stage = 'ask_acct'; c.intent = kind; c.tries = 0; return say('Sorry about that, let me check right away. What\'s your account number? It\'s on your bill, like ACC-10004.'); }
    return ispBotFault(c, kind);
  }
  if (ISP_KW.status.test(t) && (c.ticketId || c.subId)) return ispBotStatus(c);
  if (ISP_KW.balance.test(t) && !ISP_KW.price.test(t)) {
    if (!c.subId) { c.stage = 'ask_acct'; c.intent = 'balance'; c.tries = 0; return say('I can check that. First, what\'s your account number? It\'s on your bill, like ACC-10004.'); }
    return ispBotBalance(c);
  }
  if (ISP_KW.pay.test(t)) return say('You can pay through:\n• GCash or Maya: Pay Bills → ' + ispCompany() + ', use your account number\n• Bank transfer: use your account number as the reference\n• Over the counter at any ' + ispCompany() + ' branch\nPayments post within 24 hours.');
  if (ISP_KW.price.test(t)) {
    return say('Our plans:\n' + D.plans.map(function (p) { return '• ' + p.name + ' (' + p.speed + ' Mbps): ' + ispPeso(p.price) + '/month'; }).join('\n') + '\nWant to apply? Reply APPLY.');
  }
  if (ISP_KW.apply.test(t)) { c.mode = 'human'; c.unread = (c.unread || 0) + 1; return say('Thanks for your interest! I\'ve passed this to our sales team to check coverage in your area. They\'ll message you here.'); }
  if (ISP_KW.hours.test(t)) return say('Our office is open ' + S.hours + '. Hotline: ' + (D.settings.soa && D.settings.soa.hotline || '(02) 8123 4567') + '.');
  if (ISP_KW.hi.test(t)) return say('Hi! I\'m the ' + ispCompany() + ' assistant. I can help with:', ['No internet', 'Plans and prices', 'Where to pay', 'My balance', 'Talk to a person']);
  return say('Sorry, I didn\'t get that. I can help with these, or type AGENT to talk to a person:', ['No internet', 'Plans and prices', 'Where to pay', 'My balance']);
}

function ispBotBalance(c) {
  var s = ispSub(c.subId), bal = ispBalance(s);
  ispPush(c, 'bot', bal ? 'Your balance is ' + ispPeso(bal) + ', due ' + shortDate(ispNextDue(s)) + '. Reply "where to pay" for payment options.' : 'You\'re all paid up. Your next bill is due ' + shortDate(ispNextDue(s)) + '. Thank you!');
}
function ispBotStatus(c) {
  var t = (c.ticketId && tkGet(c.ticketId)) || (c.subId && ispOpenJobOf(c.subId));
  if (!t) return ispPush(c, 'bot', 'You don\'t have an open repair right now. If your internet is down, just tell me and I\'ll check.');
  ispPush(c, 'bot', 'Your repair ' + t.no + ' is ' + ispTrackStage(t).label.toLowerCase() + '. Track it here: ' + ispTrackUrl(t));
}

/* Checks before anyone is sent out */
function ispBotFault(c, kind) {
  var s = ispSub(c.subId), say = function (x, q) { ispPush(c, 'bot', x, q); };
  if (!s) return;
  if (s.status === 'suspended' || s.status === 'cancelled') {
    ispLogReport(c, kind, 'unpaid');
    var bal = ispBalance(s);
    return say('Your account is currently disconnected' + (bal ? ' for an unpaid balance of ' + ispPeso(bal) : '') + '. Once payment posts, service comes back within an hour. Reply "where to pay" for payment options.');
  }
  var open = ispOpenJobOf(s.id);
  if (open) {
    c.ticketId = open.id; ispLogReport(c, kind, 'open', open.id);
    return say('You already have an open repair, ' + open.no + ', and it\'s ' + ispTrackStage(open).label.toLowerCase() + '. Track it here: ' + ispTrackUrl(open));
  }
  var o = ispActiveOutage(s.areaId);
  if (o) {
    ispLogReport(c, kind, 'outage', null, o.id);
    return say('There\'s a known outage in ' + ispArea(s.areaId).name + ' since ' + ispClock(o.startedAt) + ', and our team is on it.' + (o.eta ? ' Expected back by ' + ispClock(o.eta) + '.' : '') + ' We\'ll text you at ' + ispMaskPhone(s.phone) + ' when it\'s restored. No need to report it again.');
  }
  if (ispSup().settings.troubleshoot && kind === 'no_internet') {
    c.stage = 'trouble_los';
    return say('Let\'s do a quick check first. Look at your modem: is the LOS light red or blinking?', ['1 YES', '2 NO']);
  }
  ispBotCreateJob(c, kind);
}

/* Record the report, then either open an area outage or send a technician */
function ispBotCreateJob(c, kind) {
  c.stage = 'idle';
  var s = ispSub(c.subId), rep = ispLogReport(c, kind === 'los' ? 'no_internet' : kind, 'job');
  var o = ispCheckOutage(s.areaId);
  if (o) {
    rep.outcome = 'outage'; rep.outageId = o.id;
    return ispPush(c, 'bot', 'Thanks. Several neighbours in ' + ispArea(s.areaId).name + ' reported the same thing just now, so we\'ve opened an area outage and our team is checking the line. We\'ll text you at ' + ispMaskPhone(s.phone) + ' when it\'s back.');
  }
  var t = ispMakeJob(s, kind, c);
  rep.ticketId = t.id; c.ticketId = t.id;
  ispPush(c, 'bot', 'I\'ve opened repair ' + t.no + (t.techId ? ' and sent it to ' + tkTech(t.techId).name.split(' ')[0] + ', our technician for ' + ispArea(s.areaId).name : '') + '. We\'ll text updates to ' + ispMaskPhone(s.phone) + '. Track it here: ' + ispTrackUrl(t));
}

function ispLogReport(c, kind, outcome, ticketId, outageId) {
  var s = ispSub(c.subId);
  var r = { id: uid(), at: ispNow(), subId: s.id, areaId: s.areaId, source: 'messenger', kind: kind, outcome: outcome, ticketId: ticketId || null, outageId: outageId || null, convoId: c.id };
  ispSup().reports.unshift(r);
  return r;
}

/* N reports from one area inside the window = one area outage, not N truck rolls */
function ispCheckOutage(areaId) {
  var S = ispSup(), set = S.settings;
  if (ispActiveOutage(areaId)) return null;
  var recent = S.reports.filter(function (r) { return r.areaId === areaId && r.outcome !== 'fixed' && r.outcome !== 'unpaid' && ispMinAgo(r.at) <= set.outageWindow; });
  var subs = {}; recent.forEach(function (r) { subs[r.subId] = 1; });
  if (Object.keys(subs).length < set.outageCount) return null;
  var at = ispNow();
  var first = recent.map(function (r) { return r.at; }).sort()[0];
  var o = { id: uid(), areaId: areaId, startedAt: first, detectedAt: at, status: 'investigating', eta: null, note: '', restoredAt: null };
  S.outages.unshift(o);
  recent.forEach(function (r) {
    r.outageId = o.id;
    var t = r.ticketId && tkGet(r.ticketId);
    if (t && !tkIsDone(t)) t.thread.push({ id: uid(), kind: 'event', by: 'System', at: at, text: 'linked this to the ' + ispArea(areaId).name + ' area outage' });
  });
  addLog('CREATE', 'Outage', o.id, 'Area outage opened: ' + ispArea(areaId).name + ' (' + Object.keys(subs).length + ' reports in ' + set.outageWindow + ' min)');
  return o;
}

function ispPickTech(areaId) {
  var techs = tkDisp().techs, name = ispArea(areaId).name;
  return techs.filter(function (x) { return x.area === name; })[0] || techs.filter(tkTechOnline)[0] || techs[0] || null;
}
function ispMakeJob(s, kind, c) {
  var at = ispNow(), area = ispArea(s.areaId).name, pri = kind === 'los' ? 'high' : 'normal';
  var label = kind === 'los' ? 'No internet, LOS light red' : kind === 'slow' ? 'Slow or unstable internet' : 'No internet';
  var tech = ispPickTech(s.areaId);
  var t = {
    id: uid(), no: tkNextNo(), subject: label + ': ' + s.acct + ' ' + area, category: 'network', priority: pri, status: 'open',
    assigneeId: null, requester: s.name, requesterType: 'customer', branchId: s.branchId || null,
    createdAt: at, updatedAt: at, dueAt: new Date(new Date(at).getTime() + TK_PRIORITY[pri].hours * 36e5).toISOString(), resolvedAt: null, firstResponseAt: at,
    thread: [], source: 'messenger', customerSubId: s.id, convoId: c ? c.id : null, trackToken: ispToken(),
    site: s.address + ', ' + area, contact: s.name + ' · ' + s.phone
  };
  var said = c ? c.msgs.filter(function (m) { return m.from === 'customer'; }).map(function (m) { return m.text; }) : [];
  t.description = said.join(' / ');
  t.thread.push({ id: uid(), kind: 'comment', by: s.name, at: at, text: (said[0] || label) + (kind === 'los' ? '\n\nAssistant check: LOS light is red or blinking.' : kind === 'no_internet' ? '\n\nAssistant check: no LOS light, restart did not fix it.' : '') });
  t.thread.push({ id: uid(), kind: 'event', by: 'Byte Plus assistant', at: at, text: 'created this from Messenger after verifying ' + s.acct });
  state.tickets.unshift(t);
  if (tech) {
    t.techId = tech.id;
    t.thread.push({ id: uid(), kind: 'event', by: 'Byte Plus assistant', at: at, text: 'dispatched a job order to ' + tech.name + ' (' + tech.area + ')' });
    tkDispatchJob(t);
    if (ispBotClock) {  // seeding: keep the job order at the time it happened
      t.joSentAt = at;
      t.thread.forEach(function (x) { if (x.at > at) x.at = at; });
      tkDisp().sms.forEach(function (m) { if (m.ticketId === t.id) { m.at = at; m.status = 'delivered'; } });
    }
  }
  addLog('CREATE', 'Ticket', t.id, 'Messenger assistant created ' + t.no + ' for ' + s.acct);
  ispTextCustomer(t, 'new');
  return t;
}

/* ---------- Customer updates ---------- */
function ispClock(iso) { return new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }); }
function ispTrackStage(t) {
  if (tkIsDone(t)) return { k: 4, label: 'Fixed' };
  if (t.otwAt) return { k: 3, label: 'On the way' };
  if (t.joAckAt) return { k: 2, label: 'Technician assigned' };
  return { k: 1, label: 'Received' };
}
function ispTextCustomer(t, what) {
  var s = t.customerSubId && ispSub(t.customerSubId); if (!s || !ispSup().settings.customerSms) return null;
  var tech = t.techId && tkTech(t.techId), first = tech ? tech.name.split(' ')[0] : 'Our technician', co = ispCompany().toUpperCase();
  var body = {
    new: co + ': We got your report ' + t.no + '. A technician will be assigned shortly. Track it: ' + ispTrackUrl(t),
    ack: co + ': ' + first + ' is your technician for ' + t.no + ' and will contact you before coming. Track: ' + ispTrackUrl(t),
    otw: co + ': ' + first + ' is on the way for ' + t.no + ', about 20 mins. Please keep your line open.',
    done: co + ': ' + t.no + ' is marked fixed. Still no internet? Reply on Messenger or call ' + ((ispD().settings.soa || {}).hotline || 'our hotline') + '.'
  }[what];
  if (!body) return null;
  var m = { id: uid(), at: ispNow(), subId: s.id, channel: 'sms', to: s.phone, tplId: null, rule: 'Repair update', subject: '', body: ispPlain(body), status: ispBotClock ? 'delivered' : 'queued', error: '', ticketId: t.id };
  ispD().outbox.unshift(m);
  if (!ispBotClock) setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); }, 1200);
  t.thread.push({ id: uid(), kind: 'event', by: 'Byte Plus SMS', at: m.at, text: 'texted the customer: ' + ({ new: 'report received', ack: 'technician assigned', otw: 'technician on the way', done: 'marked fixed' })[what] });
  // Messenger only allows a free reply within 24 hours of the customer's last message
  var c = t.convoId && ispConvo(t.convoId);
  if (c && ispInWindow(c) && what !== 'new') {
    ispPush(c, 'bot', body.replace(co + ': ', ''));
    if (what === 'done') { c.stage = 'confirm_fix'; ispPush(c, 'bot', 'Is your internet back now?', ['YES', 'NO']); }
  }
  return m;
}
/* Called by the ticket system when a technician texts back or staff resolve the ticket */
function ispOnJobUpdate(t, code) {
  if (!t || !t.customerSubId) return;
  var at = new Date().toISOString();
  if (code === 'OTW') t.otwAt = at;
  var map = { ACK: 'ack', OTW: 'otw', DONE: 'done', RESOLVED: 'done' };
  if (map[code]) ispTextCustomer(t, map[code]);
  saveState();
  refreshIspBadges();
}

/* ---------- Outage actions ---------- */
function ispOutageSubs(o) { return ispD().subscribers.filter(function (s) { return s.areaId === o.areaId && (s.status === 'active'); }); }
function ispSetOutage(id, k, v) {
  var o = ispOutage(id); if (!o) return;
  if (k === 'eta') { var d = new Date(); var p = String(v).split(':'); d.setHours(+p[0] || 0, +p[1] || 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); v = d.toISOString(); }
  o[k] = v;
  addLog('UPDATE', 'Outage', o.id, ispArea(o.areaId).name + ' outage: ' + k + ' → ' + (k === 'eta' ? ispClock(v) : v));
  saveState(); renderIsp(); refreshIspBadges(); toast('Saved.', 'green');
}
function ispTextOutage(id, restored) {
  var o = ispOutage(id); if (!o) return;
  var area = ispArea(o.areaId).name, subs = ispOutageSubs(o), co = ispCompany().toUpperCase(), n = 0;
  var body = restored ? co + ': Service in ' + area + ' is restored. If you are still offline, restart your modem or message us on Messenger.'
                      : co + ': We are fixing an outage in ' + area + '.' + (o.eta ? ' Expected back by ' + ispClock(o.eta) + '.' : '') + ' No need to report it again. Sorry for the trouble.';
  subs.forEach(function (s) {
    var m = { id: uid(), at: new Date().toISOString(), subId: s.id, channel: 'sms', to: s.phone, tplId: null, rule: restored ? 'Outage restored' : 'Outage notice', subject: '', body: ispPlain(body), status: 'queued', error: '' };
    ispD().outbox.unshift(m); n++;
    setTimeout(function () { m.status = 'delivered'; saveState(); if (currentPage === 'isp-outbox') renderIsp(); }, 900 + n * 60);
  });
  o[restored ? 'textedRestoredAt' : 'textedAt'] = new Date().toISOString();
  addLog('UPDATE', 'Outage', o.id, 'Texted ' + n + ' subscribers in ' + area);
  saveState(); renderIsp();
  toast('Texted ' + n + ' subscriber' + (n === 1 ? '' : 's') + ' in ' + area + ' (' + n + ' × ' + ispSegments(ispPlain(body)) + ' SMS).', 'green');
}
async function ispRestoreOutage(id) {
  var o = ispOutage(id); if (!o) return;
  var ok = await confirmDialog('Mark ' + ispArea(o.areaId).name + ' restored?', 'This closes the outage and texts ' + ispOutageSubs(o).length + ' active subscribers in the area that service is back.');
  if (!ok) return;
  o.status = 'restored'; o.restoredAt = new Date().toISOString();
  ispTextOutage(id, true);
  refreshIspBadges();
}
async function ispOpenOutageManual(areaId) {
  areaId = areaId || ispMapArea || ispD().areas[0].id;
  if (ispActiveOutage(areaId)) { toast(ispArea(areaId).name + ' already has an open outage.', 'amber'); return; }
  var ok = await confirmDialog('Open an outage for ' + ispArea(areaId).name + '?', 'New reports from this area will join the outage instead of creating job orders.');
  if (!ok) return;
  ispSup().outages.unshift({ id: uid(), areaId: areaId, startedAt: new Date().toISOString(), detectedAt: new Date().toISOString(), status: 'investigating', eta: null, note: '', restoredAt: null, manual: true });
  saveState(); renderIsp(); refreshIspBadges();
}
/* Demo: a burst of reports from one area */
function ispSimulateSurge() {
  var D = ispD(), S = ispSup(), quiet = D.areas.filter(function (a) { return !ispActiveOutage(a.id) && ISP_MAP_SHAPES[a.id]; });
  if (!quiet.length) { toast('Every area already has an outage. Restore one first.', 'amber'); return; }
  var a = quiet[Math.floor(Math.random() * quiet.length)], subs = D.subscribers.filter(function (s) { return s.areaId === a.id && s.status === 'active'; });
  if (subs.length < S.settings.outageCount) subs = D.subscribers.filter(function (s) { return s.status === 'active'; }).slice(0, S.settings.outageCount + 1);
  var n = Math.min(subs.length, S.settings.outageCount + 1), o = null;
  for (var i = 0; i < n; i++) {
    ispBotClock = new Date(Date.now() - (n - i) * 90e3).toISOString();
    S.reports.unshift({ id: uid(), at: ispBotClock, subId: subs[i].id, areaId: a.id, source: i % 2 ? 'call' : 'messenger', kind: 'no_internet', outcome: 'job', ticketId: null, outageId: null });
    o = o || ispCheckOutage(a.id);
  }
  ispBotClock = null;
  S.reports.forEach(function (r) { if (o && r.outageId === o.id) r.outcome = 'outage'; });
  ispMapArea = a.id;
  saveState(); renderIsp(); refreshIspBadges();
  toast(n + ' reports from ' + a.name + (o ? ': area outage opened automatically.' : '.'), o ? 'amber' : 'green');
}

/* ---------- Messenger page ---------- */
function ispChatNeeds(c) { return c.mode === 'human' && (c.unread || 0) > 0; }
function ispRenderChat() {
  var S = ispSup();
  ispActions('<button onclick="ispOpenBotSettings()" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3" aria-label="Assistant settings">' + icon('sliders') + '<span class="hidden sm:inline">Assistant</span></button>' +
    '<button onclick="ispNewTestChat()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + icon('plus') + 'Test chat</button>');
  var list = S.convos.filter(function (c) {
    var s = c.subId && ispSub(c.subId);
    if (ispFilter.area !== 'all' && (!s || s.areaId !== ispFilter.area)) return false;
    if (ispChatFilter.view === 'human' && c.mode !== 'human') return false;
    if (ispChatFilter.view === 'bot' && c.mode !== 'bot') return false;
    if (ispChatFilter.view === 'job' && !c.ticketId) return false;
    var q = ispChatFilter.q.toLowerCase();
    return !q || (c.name + ' ' + (s ? s.acct : '') + ' ' + c.msgs.map(function (m) { return m.text; }).join(' ')).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return (ispChatNeeds(b) - ispChatNeeds(a)) || b.lastAt.localeCompare(a.lastAt); });
  var all = S.convos, today0 = new Date(); today0.setHours(0, 0, 0, 0);
  var tdy = all.filter(function (c) { return new Date(c.lastAt) >= today0; });
  var jobs = (state.tickets || []).filter(function (t) { return t.source === 'messenger' && new Date(t.createdAt) >= today0; }).length;
  var handled = tdy.filter(function (c) { return c.mode === 'bot'; }).length;
  var h = (S.settings.botOn ? '' : demoNote('The assistant is off. Every new message waits for a person.')) +
    '<div class="hidden md:block">' + metricStrip([
      { label: 'Chats today', value: tdy.length, note: handled + ' handled by the assistant', hero: true },
      { label: 'Need a person', value: '<span class="' + (all.filter(ispChatNeeds).length ? 'text-red-600 dark:text-red-400' : '') + '">' + all.filter(ispChatNeeds).length + '</span>', note: 'Handed over by the assistant' },
      { label: 'Job orders from chat', value: jobs, note: 'Created and dispatched today' },
      { label: 'Meta connection', value: '<span class="text-[15px]">Demo</span>', note: 'Needs the backend webhook' }
    ]) + '</div>';
  var tabs = [['all', 'All'], ['human', 'Needs a person'], ['bot', 'Assistant'], ['job', 'With repair']];
  var listHtml = '<div class="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">' +
    '<div class="flex gap-1 overflow-x-auto no-scrollbar">' + tabs.map(function (x) { var on = ispChatFilter.view === x[0]; return '<button onclick="ispChatFilter.view=\'' + x[0] + '\';renderIsp()" class="shrink-0 h-8 px-2.5 rounded-md text-[12.5px] font-medium ' + (on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + x[1] + (x[0] === 'human' && all.filter(ispChatNeeds).length ? ' · ' + all.filter(ispChatNeeds).length : '') + '</button>'; }).join('') + '</div>' +
    '<label class="relative block"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input id="ispChatQ" value="' + esc(ispChatFilter.q) + '" oninput="ispChatFilter.q=this.value;ispPaintChatList()" placeholder="Name, account, message" class="' + FIELD + ' !pl-8 !h-9"></label></div>' +
    '<div id="ispChatList" class="flex-1 overflow-y-auto">' + ispChatListHtml(list) + '</div>';
  var open = ispChatOpenId && ispConvo(ispChatOpenId);
  h += '<div class="' + UI.card + ' overflow-hidden grid grid-cols-1 md:grid-cols-[300px_1fr] lg:grid-cols-[340px_1fr] h-[calc(100dvh-300px)] md:h-[calc(100vh-210px)] min-h-[420px]">' +
    '<div class="' + (open ? 'hidden md:flex' : 'flex') + ' flex-col min-h-0 min-w-0 border-r border-slate-200 dark:border-slate-800">' + listHtml + '</div>' +
    '<div class="' + (open ? 'flex' : 'hidden md:flex') + ' flex-col min-h-0 min-w-0" id="ispChatPane">' + (open ? ispChatPaneHtml(open) : '<div class="m-auto text-center text-[13px] text-slate-500 p-6">' + icon('chat', '!w-8 !h-8 mx-auto text-slate-300') + '<div class="mt-2">Pick a chat to read it.</div></div>') + '</div></div>';
  document.getElementById('contentInner').innerHTML = h;
  ispScrollChat();
  if (open && open.unread && open.mode === 'human') { open.unread = 0; saveState(); refreshIspBadges(); }
}
function ispChatListHtml(list) {
  if (!list.length) return '<div class="p-6 text-center text-[13px] text-slate-500">No chats here.</div>';
  return list.map(function (c) {
    var s = c.subId && ispSub(c.subId), last = c.msgs[c.msgs.length - 1] || { text: '' }, on = c.id === ispChatOpenId;
    var tag = ispChatNeeds(c) ? statusDot('red', 'Needs a person') : c.mode === 'human' ? statusDot('slate', 'With staff') : c.ticketId ? statusDot('blue', (tkGet(c.ticketId) || {}).no || 'Repair') : statusDot('teal', 'Assistant');
    return '<button onclick="ispOpenChat(\'' + c.id + '\')" class="w-full text-left flex gap-3 px-3 py-3 border-b border-slate-100 dark:border-slate-800/70 ' + (on ? 'bg-blue-50 dark:bg-blue-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40') + '">' +
      avatar(c.name, 36) + '<span class="flex-1 min-w-0"><span class="flex items-center justify-between gap-2"><span class="text-[13.5px] font-' + (ispChatNeeds(c) ? 'semibold' : 'medium') + ' truncate">' + esc(c.name) + '</span><span class="text-[11.5px] text-slate-400 shrink-0">' + relTime(c.lastAt) + '</span></span>' +
      '<span class="block text-[12px] text-slate-500 truncate">' + (s ? esc(s.acct) + ' · ' + esc(ispAreaName(s)) : 'Not linked to an account') + '</span>' +
      '<span class="block text-[12.5px] text-slate-600 dark:text-slate-300 truncate mt-0.5">' + (last.from === 'customer' ? '' : last.from === 'bot' ? 'Assistant: ' : 'You: ') + esc(last.text.split('\n')[0]) + '</span>' +
      '<span class="block mt-1.5">' + tag + '</span></span></button>';
  }).join('');
}
function ispPaintChatList() {
  var q = ispChatFilter.q, el = document.getElementById('ispChatList'); if (!el) return;
  var keep = document.activeElement && document.activeElement.id === 'ispChatQ';
  renderIsp();
  if (keep) { var i = document.getElementById('ispChatQ'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } }
}
function ispChatPaneHtml(c) {
  var s = c.subId && ispSub(c.subId), t = c.ticketId && tkGet(c.ticketId), win = ispInWindow(c);
  var head = '<div class="flex items-center gap-3 px-3 md:px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">' +
    '<button onclick="ispChatOpenId=null;renderIsp()" class="md:hidden -ml-1 h-9 w-9 grid place-items-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Back to chats"><span class="inline-block rotate-180">' + icon('chevron') + '</span></button>' +
    avatar(c.name, 32) + '<div class="flex-1 min-w-0"><div class="text-[14px] font-semibold truncate">' + esc(c.name) + '</div>' +
    '<div class="text-[12px] text-slate-500 truncate">' + (s ? '<button onclick="ispOpenSub(\'' + s.id + '\')" class="' + UI.link + ' !text-[12px]">' + esc(s.acct) + '</button> · ' + esc(ispAreaName(s)) : 'Messenger · not verified') + '</div></div>' +
    (t ? '<button onclick="ispOpenJob(\'' + t.id + '\')" class="hidden sm:inline-flex ' + UI.btn + ' ' + UI.ghost + '">' + icon('wrench') + esc(t.no) + '</button>' : '') +
    '<button onclick="ispToggleChatMode(\'' + c.id + '\')" class="' + UI.btn + ' ' + (c.mode === 'bot' ? UI.ghost : UI.primary) + '" title="Who answers this chat">' + (c.mode === 'bot' ? 'Take over' : 'Give back to assistant') + '</button></div>';
  var info = '';
  if (t) {
    var st = ispTrackStage(t);
    info = '<div class="mx-3 md:mx-4 mt-3 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-[12.5px] flex flex-wrap items-center gap-x-3 gap-y-1.5">' +
      icon('wrench', 'text-orange-500') + '<span class="font-medium">' + esc(t.no) + '</span>' + statusDot(st.k === 4 ? 'emerald' : st.k === 3 ? 'amber' : 'blue', st.label) +
      (t.techId && tkTech(t.techId) ? '<span class="text-slate-500">' + esc(tkTech(t.techId).name) + '</span>' : '') +
      '<a href="' + ispTrackHref(t) + '" target="_blank" rel="noopener" class="' + UI.link + ' ml-auto">Tracking page ' + icon('external', 'inline !w-3.5 !h-3.5') + '</a></div>';
  }
  var msgs = '<div id="ispChatMsgs" class="flex-1 overflow-y-auto px-3 md:px-4 py-3 space-y-2.5">' + c.msgs.map(ispBubble).join('') + '</div>';
  var lastBot = c.msgs.slice().reverse().filter(function (m) { return m.from !== 'customer'; })[0];
  var quick = ispChatAs === 'customer' && lastBot && lastBot.quick ? '<div class="flex gap-1.5 overflow-x-auto no-scrollbar px-3 md:px-4 pb-2">' + lastBot.quick.map(function (q) { return '<button onclick="ispChatSend(\'' + c.id + '\',' + esc(JSON.stringify(q)) + ')" class="shrink-0 h-9 sm:h-8 px-3 rounded-full border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[12.5px] font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40">' + esc(q) + '</button>'; }).join('') + '</div>' : '';
  var as = '<div class="flex items-center gap-1 text-[12px]"><span class="text-slate-500 mr-1">Type as</span>' + [['customer', 'Customer (demo)'], ['staff', 'Staff']].map(function (x) {
    return '<button onclick="ispChatAs=\'' + x[0] + '\';renderIsp()" class="h-7 px-2 rounded-md ' + (ispChatAs === x[0] ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + x[1] + '</button>'; }).join('') +
    (!win && ispChatAs === 'staff' ? '<span class="ml-auto text-amber-700 dark:text-amber-300">' + icon('alert', 'inline !w-3.5 !h-3.5 -mt-0.5') + ' Past Messenger\'s 24-hour window</span>' : '') + '</div>';
  var comp = '<div class="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2 shrink-0">' + as +
    '<div class="flex gap-2"><input id="ispChatInput" onkeydown="if(event.key===\'Enter\'){event.preventDefault();ispChatSend(\'' + c.id + '\')}" placeholder="' + (ispChatAs === 'customer' ? 'e.g. walang internet po' : 'Reply to ' + esc(c.name.split(' ')[0])) + '" class="' + FIELD + ' !h-10 flex-1">' +
    '<button onclick="ispChatSend(\'' + c.id + '\')" class="' + UI.btn + ' ' + UI.primary + ' !h-10 !px-3.5" aria-label="Send">' + icon('send') + '<span class="hidden sm:inline">Send</span></button></div></div>';
  return head + info + msgs + quick + comp;
}
function ispBubble(m) {
  var mine = m.from !== 'customer';
  var tone = m.from === 'customer' ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm' : m.from === 'bot' ? 'bg-blue-50 dark:bg-blue-950/40 text-slate-800 dark:text-slate-100 border border-blue-100 dark:border-blue-900 rounded-br-sm' : 'bg-blue-600 text-white rounded-br-sm';
  var who = m.from === 'bot' ? 'Assistant' : m.from === 'agent' ? (m.by || 'Staff') : '';
  var text = esc(m.text).replace(/(byteplus\.ph\/t\/[A-Za-z0-9]+)/g, function (u) {
    var tok = u.split('/').pop(); return '<a href="track.html?t=' + tok + '" target="_blank" rel="noopener" class="underline underline-offset-2 font-medium">' + u + '</a>';
  }).replace(/\n/g, '<br>');
  return '<div class="flex ' + (mine ? 'justify-end' : 'justify-start') + '"><div class="max-w-[85%] sm:max-w-[75%]">' +
    (who ? '<div class="text-[11px] text-slate-400 mb-0.5 ' + (mine ? 'text-right' : '') + '">' + (m.from === 'bot' ? icon('zap', 'inline !w-3 !h-3 -mt-0.5') + ' ' : '') + esc(who) + '</div>' : '') +
    '<div class="px-3 py-2 rounded-2xl text-[13.5px] leading-snug ' + tone + '">' + text + '</div>' +
    '<div class="text-[10.5px] text-slate-400 mt-0.5 ' + (mine ? 'text-right' : '') + '">' + ispClock(m.at) + '</div></div></div>';
}
function ispScrollChat() { var el = document.getElementById('ispChatMsgs'); if (el) el.scrollTop = el.scrollHeight; }
function ispOpenChat(id) { ispChatOpenId = id; var c = ispConvo(id); if (c && c.mode === 'human') c.unread = 0; saveState(); renderIsp(); refreshIspBadges(); }
function ispChatSend(id, preset) {
  var c = ispConvo(id), inp = document.getElementById('ispChatInput'), text = preset != null ? preset : (inp ? inp.value : '');
  text = String(text).trim(); if (!c || !text) return;
  if (ispChatAs === 'staff' && preset == null) {
    if (!ispInWindow(c)) { toast('Messenger only allows replies within 24 hours of the customer\'s last message. Text or call them instead.', 'amber'); return; }
    var me = currentUser() || { name: 'Staff' };
    c.msgs.push({ id: uid(), at: new Date().toISOString(), from: 'agent', by: me.name, text: text }); c.lastAt = new Date().toISOString();
    if (c.mode === 'bot') c.mode = 'human';
    c.unread = 0;
  } else {
    ispCustomerSays(c, text);
  }
  saveState(); renderIsp(); refreshIspBadges(); if (typeof refreshTicketBadges === 'function') refreshTicketBadges();
  var i2 = document.getElementById('ispChatInput'); if (i2 && preset == null) i2.focus();
}
function ispToggleChatMode(id) {
  var c = ispConvo(id); c.mode = c.mode === 'bot' ? 'human' : 'bot'; c.unread = 0; c.stage = 'idle';
  if (c.mode === 'human') ispChatAs = 'staff';
  saveState(); renderIsp(); refreshIspBadges();
  toast(c.mode === 'human' ? 'You\'re answering this chat now. The assistant stays quiet.' : 'The assistant will answer this chat again.', 'green');
}
function ispOpenJob(ticketId) {
  if (typeof userCan === 'function' && !userCan('tickets')) { toast('You don\'t have access to Tickets.', 'amber'); return; }
  goto('tk-inbox'); setTimeout(function () { openTicket(ticketId); }, 60);
}
function ispNewTestChat() {
  var subs = ispD().subscribers.filter(function (s) { return s.status === 'active'; }), s = subs[Math.floor(Math.random() * subs.length)];
  var c = ispNewConvo(s.name); ispChatOpenId = c.id; ispChatAs = 'customer';
  saveState(); renderIsp();
  toast('Test chat as ' + s.name + ' (' + s.acct + ', mobile ending ' + s.phone.replace(/\D/g, '').slice(-4) + '). Try "walang internet".', 'blue');
  setTimeout(function () { var i = document.getElementById('ispChatInput'); if (i) i.focus(); }, 50);
}
function ispOpenBotSettings() {
  var S = ispSup().settings;
  var row = function (k, title, note) { return '<div class="flex items-start justify-between gap-4 py-3 border-b border-slate-100 dark:border-slate-800"><div><div class="text-[13.5px] font-medium">' + title + '</div><div class="text-[12.5px] text-slate-500 mt-0.5">' + note + '</div></div>' + switchBtn(S[k], 'ispBotSet(\'' + k + '\',' + !S[k] + ')', title) + '</div>'; };
  var num = function (k, label, min, max) { return '<label class="block"><span class="' + LABEL + '">' + label + '</span><input type="number" min="' + min + '" max="' + max + '" value="' + S[k] + '" onchange="ispBotSet(\'' + k + '\',Math.max(' + min + ',Math.min(' + max + ',+this.value||' + S[k] + ')))" class="' + FIELD + '"></label>'; };
  openDialog('Messenger assistant',
    row('botOn', 'Assistant answers new messages', 'Answers questions, verifies the account, and opens repairs. It hands over when the customer asks for a person.') +
    row('troubleshoot', 'Quick check before sending a technician', 'Asks about the LOS light and a modem restart. Saves trips when a restart fixes it.') +
    row('customerSms', 'Text the customer repair updates', 'Received, technician assigned, on the way and fixed, with the tracking link.') +
    '<div class="grid grid-cols-2 gap-3 pt-3">' + num('outageCount', 'Reports that open an area outage', 2, 20) + num('outageWindow', 'Within this many minutes', 5, 120) + '</div>' +
    '<div class="mt-4 rounded-md border border-slate-200 dark:border-slate-700 p-3 text-[12.5px] text-slate-600 dark:text-slate-300 space-y-1">' +
    '<div class="font-medium text-slate-800 dark:text-slate-100">' + icon('lock', 'inline !w-3.5 !h-3.5 -mt-0.5') + ' Connecting the real Facebook Page</div>' +
    '<div>Meta sends each message to a server address (webhook). Byte Plus needs its backend first. Then: a Meta developer app linked to the Page, Business Verification, and App Review for the pages_messaging permission.</div></div>',
    '<button onclick="closeDialog()" class="' + UI.btn + ' ' + UI.primary + '">Done</button>');
}
function ispBotSet(k, v) { ispSup().settings[k] = v; saveState(); ispOpenBotSettings(); if (currentPage === 'isp-chat' || currentPage === 'isp-map') renderIsp(); }

/* ---------- Outage map ---------- */
/* Schematic shapes for the six seeded areas. Swap for real barangay boundaries later. */
var ISP_MAP_SHAPES = {
  ar3: [[20, 25], [210, 20], [200, 100], [190, 190], [110, 205], [20, 200]],                         // Mabini (NW)
  ar1: [[210, 20], [390, 20], [395, 95], [410, 185], [300, 205], [190, 190], [200, 100]],             // Poblacion (N)
  ar2: [[390, 20], [580, 25], [580, 195], [490, 180], [410, 185], [395, 95]],                         // San Isidro (NE)
  ar4: [[20, 200], [110, 205], [190, 190], [205, 270], [215, 360], [20, 360]],                        // Rizal (SW)
  ar5: [[190, 190], [300, 205], [410, 185], [400, 270], [395, 360], [215, 360], [205, 270]],          // Bonifacio (S)
  ar6: [[410, 185], [490, 180], [580, 195], [580, 360], [395, 360], [400, 270]]                       // Sampaguita (SE)
};
function ispCentroid(p) { var x = 0, y = 0; p.forEach(function (q) { x += q[0]; y += q[1]; }); return [x / p.length, y / p.length]; }
function ispInPoly(x, y, p) {
  var inside = false;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (((p[i][1] > y) !== (p[j][1] > y)) && (x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0])) inside = !inside;
  }
  return inside;
}
function ispSubPoint(s) {
  var p = ISP_MAP_SHAPES[s.areaId]; if (!p) return null;
  var seed = 0; for (var i = 0; i < s.id.length; i++) seed = (seed * 31 + s.id.charCodeAt(i)) >>> 0;
  var r = seeded(seed + 7), xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; });
  var x0 = Math.min.apply(null, xs) + 14, x1 = Math.max.apply(null, xs) - 14, y0 = Math.min.apply(null, ys) + 14, y1 = Math.max.apply(null, ys) - 14;
  for (var k = 0; k < 40; k++) { var x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0); if (ispInPoly(x, y, p)) return [x, y]; }
  return ispCentroid(p);
}
/* Reports in the window vs. the area's usual rate over the past week */
function ispAreaHeat(win) {
  var S = ispSup(), week = S.reports.filter(function (r) { return ispMinAgo(r.at) <= 7 * 1440; });
  return ispD().areas.map(function (a) {
    var now = S.reports.filter(function (r) { return r.areaId === a.id && ispMinAgo(r.at) <= win; });
    var usual = week.filter(function (r) { return r.areaId === a.id && ispMinAgo(r.at) > win; }).length / (7 * 1440) * win;
    var o = ispActiveOutage(a.id), n = now.length;
    var level = o ? 'outage' : n >= Math.max(2, usual * 4) ? 'spike' : n > 0 && n > usual * 1.5 ? 'up' : 'normal';
    return { a: a, n: n, usual: usual, level: level, outage: o, reports: now };
  });
}
var ISP_HEAT = {
  outage: { fill: 'rgb(239 68 68 / .30)', stroke: '#dc2626', label: 'Outage', color: 'red' },
  spike: { fill: 'rgb(252 102 9 / .28)', stroke: '#e05400', label: 'Sudden rise', color: 'orange' },
  up: { fill: 'rgb(245 158 11 / .18)', stroke: '#d97706', label: 'Higher than usual', color: 'amber' },
  normal: { fill: 'rgb(11 84 196 / .06)', stroke: '#94a3b8', label: 'Normal', color: 'slate' }
};
function ispRenderMap() {
  var S = ispSup();
  ispActions('<label class="head-select" title="Time window">' + icon('clock', 'text-slate-400') + '<select onchange="ispMapWin=+this.value;renderIsp()" aria-label="Time window">' +
    [[15, '15 min'], [60, '1 hour'], [360, '6 hours'], [1440, '24 hours']].map(function (o) { return '<option value="' + o[0] + '"' + (ispMapWin === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
    '<button onclick="ispSimulateSurge()" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3" aria-label="Simulate a surge of reports">' + icon('zap') + '<span class="hidden sm:inline">Simulate surge</span></button>');
  var heat = ispAreaHeat(ispMapWin), win = ispMapWin, active = S.outages.filter(function (o) { return o.status !== 'restored'; });
  var inWin = S.reports.filter(function (r) { return ispMinAgo(r.at) <= win; });
  var spikes = heat.filter(function (x) { return x.level === 'spike' || x.level === 'outage'; });
  var winLabel = win < 60 ? win + ' min' : win === 60 ? 'hour' : win / 60 + ' hours';
  var h = metricStrip([
    { label: 'Reports, last ' + winLabel, value: inWin.length, note: inWin.filter(function (r) { return r.source === 'messenger'; }).length + ' from Messenger', hero: true },
    { label: 'Areas rising', value: '<span class="' + (spikes.length ? 'text-orange-600 dark:text-orange-400' : '') + '">' + spikes.length + '</span>', note: spikes.map(function (x) { return x.a.name; }).join(', ') || 'All normal' },
    { label: 'Open outages', value: '<span class="' + (active.length ? 'text-red-600 dark:text-red-400' : '') + '">' + active.length + '</span>', note: active.length ? active.map(function (o) { return ispArea(o.areaId).name; }).join(', ') : 'None' },
    { label: 'Auto-outage rule', value: '<span class="text-[15px]">' + S.settings.outageCount + ' in ' + S.settings.outageWindow + ' min</span>', note: '<button onclick="ispOpenBotSettings()" class="' + UI.link + ' !text-[12px]">Change</button>' }
  ]);
  // Map
  var subsDots = '', shapes = '', labels = '', pulses = '';
  var recentSub = {}; inWin.forEach(function (r) { recentSub[r.subId] = 1; });
  heat.forEach(function (x) {
    var p = ISP_MAP_SHAPES[x.a.id]; if (!p) return;
    var st = ISP_HEAT[x.level], c = ispCentroid(p), sel = ispMapArea === x.a.id;
    shapes += '<polygon points="' + p.map(function (q) { return q.join(','); }).join(' ') + '" fill="' + st.fill + '" stroke="' + (sel ? '#0b54c4' : st.stroke) + '" stroke-width="' + (sel ? 3 : x.level === 'normal' ? 1 : 2) + '" class="cursor-pointer transition-colors hover:brightness-95" onclick="ispMapArea=ispMapArea===\'' + x.a.id + '\'?null:\'' + x.a.id + '\';renderIsp()"><title>' + esc(x.a.name) + ': ' + x.n + ' reports</title></polygon>';
    if (x.n) {
      var r = Math.min(34, 10 + x.n * 5);
      if (x.level === 'spike' || x.level === 'outage') pulses += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + r + '" fill="none" stroke="' + st.stroke + '" stroke-width="2" class="map-pulse"/>';
      pulses += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + r + '" fill="' + st.stroke + '" fill-opacity=".85" pointer-events="none"/><text x="' + c[0] + '" y="' + (c[1] + 5) + '" text-anchor="middle" font-size="17" font-weight="700" fill="#fff" pointer-events="none">' + x.n + '</text>';
    }
    labels += '<text x="' + c[0] + '" y="' + (c[1] + (x.n ? Math.min(34, 10 + x.n * 5) + 16 : 4)) + '" text-anchor="middle" font-size="16" font-weight="600" class="map-label" pointer-events="none">' + esc(x.a.name) + '</text>';
  });
  ispD().subscribers.forEach(function (s) {
    if (s.status === 'cancelled') return;
    var pt = ispSubPoint(s); if (!pt) return;
    var hit = recentSub[s.id];
    subsDots += '<circle cx="' + pt[0].toFixed(1) + '" cy="' + pt[1].toFixed(1) + '" r="' + (hit ? 4.5 : 3) + '" fill="' + (hit ? '#dc2626' : s.status === 'suspended' ? '#94a3b8' : '#0b54c4') + '" fill-opacity="' + (hit ? 1 : .55) + '" pointer-events="none"/>';
  });
  var svg = '<svg viewBox="0 0 600 380" class="w-full h-auto block select-none" role="img" aria-label="Map of service areas coloured by recent fault reports">' +
    '<rect x="0" y="0" width="600" height="380" class="map-bg"/>' +
    '<path d="M0 300 C 120 285, 160 240, 260 236 S 420 250, 600 228" class="map-river" fill="none" stroke-width="9" stroke-linecap="round" pointer-events="none"/>' +
    shapes +
    '<path d="M300 0 L 300 380 M0 192 L 600 190" class="map-road" fill="none" stroke-width="3" stroke-dasharray="1 0" pointer-events="none"/>' +
    subsDots + pulses + labels + '</svg>';
  var legend = '<div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-[12px] text-slate-500">' +
    ['outage', 'spike', 'up', 'normal'].map(function (k) { return '<span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm border" style="background:' + ISP_HEAT[k].fill + ';border-color:' + ISP_HEAT[k].stroke + '"></span>' + ISP_HEAT[k].label + '</span>'; }).join('') +
    '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-red-600"></span>Reported in window</span>' +
    '<span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-blue-600 opacity-60"></span>Subscriber</span>' +
    '<span class="basis-full sm:basis-auto sm:ml-auto text-slate-400">Schematic layout. Real barangay boundaries and pins come later.</span></div>';
  var noShape = ispD().areas.filter(function (a) { return !ISP_MAP_SHAPES[a.id]; });
  h += '<div class="grid gap-4 xl:grid-cols-[1fr_360px]">' +
    '<div class="min-w-0 space-y-4">' + cardOpen('Fault reports by area', ispMapArea ? '<button onclick="ispMapArea=null;renderIsp()" class="' + UI.link + '">Show all areas</button>' : '<span class="text-[12px] text-slate-500">Tap an area</span>') +
    '<div class="p-2 sm:p-3">' + svg + '</div>' + legend + (noShape.length ? '<div class="px-4 pb-3 text-[12px] text-slate-500">Not drawn yet: ' + noShape.map(function (a) { return esc(a.name); }).join(', ') + '</div>' : '') + '</div>' +
    ispAreaRankCard(heat) + '</div>' +
    '<div class="min-w-0 space-y-4">' + ispOutageCards(active) + ispReportFeed(inWin) + '</div></div>';
  document.getElementById('contentInner').innerHTML = h;
}
function ispAreaRankCard(heat) {
  var rows = heat.slice().sort(function (a, b) { var o = { outage: 0, spike: 1, up: 2, normal: 3 }; return o[a.level] - o[b.level] || b.n - a.n; });
  var h = cardOpen('Areas compared with usual', '');
  rows.forEach(function (x) {
    var st = ISP_HEAT[x.level], on = ispMapArea === x.a.id;
    h += '<button onclick="ispMapArea=ispMapArea===\'' + x.a.id + '\'?null:\'' + x.a.id + '\';renderIsp()" class="w-full flex items-center gap-3 px-4 py-2.5 text-left border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 ' + (on ? 'bg-blue-50/70 dark:bg-blue-950/30' : '') + '">' +
      '<span class="w-2 self-stretch rounded-full" style="background:' + st.stroke + '"></span><span class="flex-1 min-w-0"><span class="block text-[13.5px] font-medium truncate">' + esc(x.a.name) + '</span>' +
      '<span class="block text-[12px] text-slate-500">' + x.n + ' report' + (x.n === 1 ? '' : 's') + ' · usually ' + (x.usual < 0.1 ? 'none' : x.usual.toFixed(1)) + '</span></span>' + statusDot(st.color, st.label) + '</button>';
  });
  return h + '</div>';
}
function ispOutageCards(active) {
  var sel = ispMapArea, list = sel ? active.filter(function (o) { return o.areaId === sel; }) : active;
  var h = cardOpen('Open outages', sel && !ispActiveOutage(sel) ? '<button onclick="ispOpenOutageManual(\'' + sel + '\')" class="' + UI.link + '">Open one for ' + esc(ispArea(sel).name) + '</button>' : '');
  if (!list.length) return h + '<div class="px-4 py-6 text-center text-[13px] text-slate-500">' + (sel ? 'No outage in ' + esc(ispArea(sel).name) + '.' : 'No open outages. Reports from one area open one automatically.') + '</div></div>';
  list.forEach(function (o) {
    var area = ispArea(o.areaId).name, reps = ispSup().reports.filter(function (r) { return r.outageId === o.id; }), st = ISP_OUTAGE_ST[o.status];
    var eta = o.eta ? new Date(o.eta) : null, etaVal = eta ? pad2(eta.getHours()) + ':' + pad2(eta.getMinutes()) : '';
    h += '<div class="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0">' +
      '<div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="text-[14px] font-semibold flex items-center gap-1.5">' + icon('signal', 'text-red-500') + esc(area) + '</div>' +
      '<div class="text-[12px] text-slate-500 mt-0.5">Since ' + ispClock(o.startedAt) + ' · ' + reps.length + ' report' + (reps.length === 1 ? '' : 's') + ' · ' + ispOutageSubs(o).length + ' active subscribers</div></div>' + statusDot(st.color, st.label) + '</div>' +
      '<div class="grid grid-cols-2 gap-2 mt-3"><label><span class="' + LABEL + '">Status</span><select onchange="ispSetOutage(\'' + o.id + '\',\'status\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]">' +
      ['investigating', 'identified', 'restoring'].map(function (k) { return '<option value="' + k + '"' + (o.status === k ? ' selected' : '') + '>' + ISP_OUTAGE_ST[k].label + '</option>'; }).join('') + '</select></label>' +
      '<label><span class="' + LABEL + '">Back by</span><input type="time" value="' + etaVal + '" onchange="ispSetOutage(\'' + o.id + '\',\'eta\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]"></label></div>' +
      '<label class="block mt-2"><span class="' + LABEL + '">Note for staff</span><input value="' + esc(o.note || '') + '" placeholder="Cause, crew, landmark" onchange="ispSetOutage(\'' + o.id + '\',\'note\',this.value)" class="' + FIELD + ' !h-10 sm:!h-8 !text-[13px]"></label>' +
      '<div class="flex flex-wrap gap-2 mt-3"><button onclick="ispTextOutage(\'' + o.id + '\')" class="' + UI.btn + ' ' + UI.ghost + ' !h-10 sm:!h-8 flex-1 justify-center">' + icon('sms') + (o.textedAt ? 'Text again' : 'Text the area') + '</button>' +
      '<button onclick="ispRestoreOutage(\'' + o.id + '\')" class="' + UI.btn + ' ' + UI.primary + ' !h-10 sm:!h-8 flex-1 justify-center">' + icon('check') + 'Mark restored</button></div>' +
      (o.textedAt ? '<div class="text-[11.5px] text-slate-500 mt-2">Area texted ' + relTime(o.textedAt) + '</div>' : '') + '</div>';
  });
  return h + '</div>';
}
function ispReportFeed(inWin) {
  var list = (ispMapArea ? inWin.filter(function (r) { return r.areaId === ispMapArea; }) : inWin).slice(0, 30);
  var h = cardOpen('Reports' + (ispMapArea ? ' in ' + esc(ispArea(ispMapArea).name) : ''), '<span class="text-[12px] text-slate-500">' + list.length + '</span>');
  if (!list.length) return h + '<div class="px-4 py-6 text-center text-[13px] text-slate-500">No reports in this window.</div></div>';
  list.forEach(function (r) {
    var s = ispSub(r.subId) || { name: 'Unknown', acct: '' }, oc = ISP_OUTCOME[r.outcome] || ISP_OUTCOME.job, t = r.ticketId && tkGet(r.ticketId);
    h += '<div class="flex items-start gap-3 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0">' +
      '<span class="mt-0.5 text-slate-400">' + icon(r.source === 'messenger' ? 'chat' : 'phone') + '</span><div class="flex-1 min-w-0">' +
      '<div class="flex items-center justify-between gap-2"><button onclick="ispOpenSub(\'' + r.subId + '\')" class="text-[13px] font-medium truncate hover:underline text-left">' + esc(s.name) + '</button><span class="text-[11.5px] text-slate-400 shrink-0">' + relTime(r.at) + '</span></div>' +
      '<div class="text-[12px] text-slate-500 truncate">' + esc(ispArea(r.areaId).name) + ' · ' + (r.kind === 'slow' ? 'Slow' : r.kind === 'intermittent' ? 'Intermittent' : 'No internet') + ' · ' + (r.source === 'messenger' ? 'Messenger' : 'Call') + '</div>' +
      '<div class="mt-1 flex flex-wrap gap-1.5">' + statusDot(oc.color, oc.label) + (t ? '<button onclick="ispOpenJob(\'' + t.id + '\')" class="' + UI.link + ' !text-[12px]">' + esc(t.no) + '</button>' : '') + '</div></div></div>';
  });
  return h + '</div>';
}

/* Overview banner */
function ispOutageBanner() {
  var act = ispSup().outages.filter(function (o) { return o.status !== 'restored'; });
  var need = ispSup().convos.filter(ispChatNeeds).length;
  if (!act.length && !need) return '';
  var h = '';
  if (act.length) h += '<button onclick="goto(\'isp-map\')" class="w-full flex items-center gap-3 px-4 py-3 mb-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-left">' +
    '<span class="text-red-600 dark:text-red-400">' + icon('signal') + '</span><span class="flex-1 min-w-0"><span class="block text-[13.5px] font-semibold text-red-800 dark:text-red-200">' + act.length + ' area outage' + (act.length === 1 ? '' : 's') + ': ' + act.map(function (o) { return esc(ispArea(o.areaId).name); }).join(', ') + '</span>' +
    '<span class="block text-[12.5px] text-red-700/80 dark:text-red-300/80">New reports from ' + (act.length === 1 ? 'this area join the outage' : 'these areas join their outage') + ' instead of sending technicians.</span></span><span class="text-red-600">' + icon('chevron') + '</span></button>';
  if (need) h += '<button onclick="ispChatFilter.view=\'human\';goto(\'isp-chat\')" class="w-full flex items-center gap-3 px-4 py-3 mb-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-left">' +
    '<span class="text-amber-600">' + icon('chat') + '</span><span class="flex-1 text-[13.5px] font-medium text-amber-900 dark:text-amber-100">' + need + ' Messenger chat' + (need === 1 ? '' : 's') + ' waiting for a person</span><span class="text-amber-600">' + icon('chevron') + '</span></button>';
  return h;
}
function switchToChat() {
  if (typeof userCan === 'function' && !userCan('isp')) { toast('You don\'t have access to Internet.', 'amber'); return; }
  if (typeof closeDrawer === 'function') closeDrawer();
  goto('isp-chat');
}
