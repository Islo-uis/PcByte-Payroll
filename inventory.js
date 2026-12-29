/* =================================================================
   INVENTORY — stock and point of sale
   Rebuilt from the PcByte Inventory PHP system (public_html): products
   and categories, stock held per person (account), a POS with VAT-inclusive
   receipts, sale returns, stock transfers between people and branches, materials
   issued to field staff, defect removals (admin approval), supplier
   returns and a movement ledger. Runs in the browser like the other
   systems. Data: state.inv.

   Mapping from the PHP version:
     client (cashier / stockman)  → stock accounts, one per person (locations[], keyed by empId)
     product, category, stock      → products, categories, stock[loc][prod]
     totalsale + sales             → sales (with lines and returns)
     request                       → transfers (pending → approved → received)
     area                          → issues (materials issued to staff)
     removal                       → removals (admin approves)
     returnitem                    → supplierReturns
     logs                          → movements (derived) + the shared activity log
   ================================================================= */
var invFilter = { loc: 'all', q: '', cat: 'all', low: false, saleTab: 'all', saleQ: '', trTab: 'pending', isTab: 'out', defTab: 'removals', moveKind: 'all', moveQ: '', moveLimit: 150, prodQ: '', prodCat: 'all' };
var invCart = { lines: [], customer: '', discount: '', cash: '' };
var invPosLoc = null, invPosQ = '', invPosCat = 'all';
var INV_LOW_DEFAULT = 10;
var INV_REMOVAL_REASONS = ['Defective', 'Damaged', 'Lost', 'Expired'];
var INV_TR_STATUS = {
  pending: { label: 'Needs approval', color: 'amber' },
  approved: { label: 'In transit', color: 'blue' },
  received: { label: 'Received', color: 'emerald' },
  denied: { label: 'Denied', color: 'slate' },
  cancelled: { label: 'Cancelled', color: 'slate' }
};

function invD() {
  if (!state.inv) invSeed();
  if (!state.inv.accountsV1) { invLinkAccounts(state.inv); saveState(); }
  return state.inv;
}

/* ---------- Roles (as in the PHP system) ----------
   cashier  : point of sale, returns, transfers, issuing materials, reporting defects
   stockman : deliveries, counts, products, supplier returns, transfers, issuing, defects
   viewer   : looks at everything, changes nothing
   admin    : all of the above, plus approving removals and receipt/tax settings */
var INV_PERMS = { sell: ['admin', 'cashier'], stock: ['admin', 'stockman'], move: ['admin', 'cashier', 'stockman'], approve: ['admin'] };
function invRole() { var u = currentUser(); if (!u) return 'viewer'; if (u.role === 'admin') return 'admin'; return INV_ROLES[u.invRole] ? u.invRole : 'stockman'; }
function invRoleLabel() { var r = invRole(); return r === 'admin' ? 'Admin' : INV_ROLES[r]; }
function invCan(k) { return INV_PERMS[k].indexOf(invRole()) >= 0; }
function invGuard(k) { if (invCan(k)) return true; toast('As ' + invRoleLabel() + ' in Inventory you cannot do that. Ask an admin.', 'red'); return false; }
function invFind(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
function invLoc(id) { return invFind(invD().locations, id) || { id: '', name: '—' }; }
function invProd(id) { return invFind(invD().products, id) || { id: id, name: 'Removed product', sku: '—', price: 0, cost: 0, catId: '' }; }
function invCat(id) { return invFind(invD().categories, id) || { id: '', name: 'Uncategorised' }; }
function invQty(locId, prodId) { var s = invD().stock[locId]; return (s && s[prodId]) || 0; }
function invAddQty(locId, prodId, n) {
  var st = invD().stock; if (!st[locId]) st[locId] = {};
  st[locId][prodId] = Math.max(0, (st[locId][prodId] || 0) + n);
}
function invTotalQty(prodId) { var t = 0; invD().locations.forEach(function (l) { t += invQty(l.id, prodId); }); return t; }
function invReorder(p) { return p.reorder != null ? p.reorder : INV_LOW_DEFAULT; }
/* Low = at or below the reorder level in an account. With every account in view, low anywhere counts. */
function invLowestLoc(p) {
  var locs = invScopeLocs(), best = null;
  locs.forEach(function (l) { var q = invQty(l.id, p.id); if (!best || q < best.qty) best = { loc: l, qty: q }; });
  return best || { loc: invLoc(''), qty: 0 };
}
function invIsLow(p, locId) { return (locId ? invQty(locId, p.id) : invLowestLoc(p).qty) <= invReorder(p); }
function invActiveProducts() { return invD().products.filter(function (p) { return p.active; }); }
function invMoney(n) { return fmt$(n); }
function invR2(n) { return Math.round(n * 100) / 100; }
function invNo(kind, prefix, width) { var D = invD(); D.seq[kind] = (D.seq[kind] || 0) + 1; return prefix + '-' + String(D.seq[kind]).padStart(width || 4, '0'); }
function invMe() { var u = currentUser(); return u ? (u.name || u.username) : 'Staff'; }
function invVat(total) { var r = (invD().settings.vatRate || 0) / 100, net = invR2(total / (1 + r)); return { net: net, vat: invR2(total - net) }; }
function invWhen(iso) {
  if (!iso) return '—';
  var d = new Date(iso), h = d.getHours(), ap = h < 12 ? 'AM' : 'PM';
  return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + ((h % 12) || 12) + ':' + pad2(d.getMinutes()) + ' ' + ap;
}
function invDaysSince(iso) { return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5)); }
function invItemsText(lines) {
  if (!lines || !lines.length) return '—';
  var n = 0; lines.forEach(function (l) { n += l.qty; });
  var first = lines[0].name || invProd(lines[0].prodId).name;
  if (lines.length === 1) return (lines[0].qty > 1 ? lines[0].qty + ' × ' : '') + first;
  return n + ' items · ' + first + ' +' + (lines.length - 1) + ' more';
}
/* ---------- Stock accounts ----------
   As in the PHP system, stock belongs to a person's account (the PHP
   "client"): every cashier and stockman holds their own stock at their
   branch, and stock moves from one person to another, in the same branch
   or across branches. Admins and viewers see every account. */
function invAccEmp(l) { return l && l.empId ? invFind(state.employees, l.empId) : null; }
function invHolder(id) { var l = invLoc(id), e = invAccEmp(l); return e ? e.name : l.name; }
function invAccBranch(id) { var l = invLoc(id), e = invAccEmp(l), b = getBranchById((e && e.branchId) || l.branchId); return b ? b.name : ''; }
function invLocName(id) { var b = invAccBranch(id); return invHolder(id) + (b ? ' (' + b + ')' : ''); }
function invMyAccId() {
  var u = currentUser(); if (!u || !u.empLink) return null;
  var l = invD().locations.filter(function (x) { return x.empId === u.empLink; })[0];
  return l ? l.id : null;
}
function invSeesAll() { var r = invRole(); return r === 'admin' || r === 'viewer' || !invMyAccId(); }
/* Acts for this account: its holder, or an admin. */
function invHolds(locId) { return invRole() === 'admin' || (!!locId && invMyAccId() === locId); }
function invMyLocs() { var me = invMyAccId(); return invSeesAll() ? invD().locations : invD().locations.filter(function (l) { return l.id === me; }); }
function invScope() {
  invEnsureAccounts();
  if (!invSeesAll()) invFilter.loc = invMyAccId();
  else if (invFilter.loc !== 'all' && (!invFind(invD().locations, invFilter.loc) || !invInBranch(invFilter.loc))) invFilter.loc = 'all';
}
/* Everyone given Inventory as a cashier or stockman gets an account. */
function invEnsureAccounts() {
  var D = invD(), added = false;
  state.employees.forEach(function (e) {
    if (e.status === 'archived' || e.status === 'inactive') return;
    var a = empAccess(e);
    if (a.role === 'admin' || a.apps.indexOf('inv') < 0 || a.invRole === 'viewer') return;
    if (D.locations.some(function (l) { return l.empId === e.id; })) return;
    var id = 'acc' + uid();
    D.locations.push({ id: id, empId: e.id, name: e.name, branchId: e.branchId });
    D.stock[id] = {}; added = true;
  });
  if (added) saveState();
}
/* One-time: the first version held stock per place. Hand each place to a
   person (the old warehouse to the admin, the stores to the cashiers), give
   the stockman an account of their own. */
function invLinkAccounts(D, force) {
  if (D.accountsV1 && !force) return;
  var live = state.employees.filter(function (e) { return e.status !== 'archived'; });
  var byCode = function (c) { return live.filter(function (e) { return e.empId === c; })[0]; };
  var b1 = state.branches[1], inB = b1 ? live.filter(function (e) { return e.branchId === b1.id; })[0] : null;
  var map = { loc1: byCode('EMP-0002'), loc2: byCode('EMP-0003'), loc3: inB };
  D.locations.forEach(function (l) {
    var e = map[l.id];
    if (e && !l.empId && !D.locations.some(function (x) { return x.empId === e.id; })) { l.empId = e.id; l.name = e.name; l.branchId = e.branchId; }
    delete l.kind;
  });
  var m = byCode('EMP-0001');
  if (m && !D.locations.some(function (x) { return x.empId === m.id; })) {
    var id = invFind(D.locations, 'loc4') ? 'acc' + uid() : 'loc4', rnd = seeded(41);
    D.locations.push({ id: id, empId: m.id, name: m.name, branchId: m.branchId });
    D.stock[id] = {};
    D.products.forEach(function (p) { D.stock[id][p.id] = Math.round(invReorder(p) * (0.8 + rnd() * 1.6)); });
  }
  D.accountsV1 = true;
}
/* The header picks one account or all; for those who see every account,
   the app's branch switcher narrows "all" to one branch. */
function invBranchCtx() { if (!invSeesAll() || typeof getBranchContext !== 'function') return 'all'; return getBranchContext() || 'all'; }
function invAccBranchId(id) { var l = invLoc(id), e = invAccEmp(l); return (e && e.branchId) || l.branchId || null; }
function invInBranch(locId) { var b = invBranchCtx(); return b === 'all' || invAccBranchId(locId) === b; }
function invInScope(locId) { return invFilter.loc === 'all' ? invInBranch(locId) : invFilter.loc === locId; }
function invScopeLocs() { return invFilter.loc === 'all' ? invD().locations.filter(function (l) { return invInBranch(l.id); }) : [invLoc(invFilter.loc)]; }

/* ---------- Demo data ---------- */
function invSeed() {
  var rnd = seeded(29), now = new Date();
  var b0 = (state.branches[0] || {}).id || null, b1 = (state.branches[1] || state.branches[0] || {}).id || null;
  var D = {
    settings: { vatRate: 12, storeName: 'PcByte Computers Corp.', tin: '000-000-000-00000', footer: 'Thank you for shopping at PcByte! Items may be exchanged within 7 days with this receipt.' },
    seq: { sale: 0, tr: 0, is: 0, rm: 0, sr: 0, dr: 0, adj: 0, sku: 0 }, accountsV1: true,
    locations: [
      { id: 'loc1', name: 'Main stock', branchId: null },
      { id: 'loc2', name: 'Poblacion store', branchId: b0 },
      { id: 'loc3', name: 'San Isidro store', branchId: b1 }
    ],
    categories: ['Networking', 'Fiber & install', 'Cables', 'Storage', 'Peripherals', 'Components', 'Accessories'].map(function (n, i) { return { id: 'cat' + (i + 1), name: n }; }),
    products: [], stock: {}, sales: [], transfers: [], issues: [], removals: [], supplierReturns: [], deliveries: [], adjustments: []
  };
  state.inv = D;
  // [name, cat, supplier, cost, price, reorder, unit]
  var P = [
    ['Dual-band Wi-Fi router AC1200', 1, 'NetSource Trading', 1150, 1590, 5],
    ['Mesh Wi-Fi node (single)', 1, 'NetSource Trading', 1980, 2690, 3],
    ['8-port gigabit switch', 1, 'NetSource Trading', 720, 1050, 5],
    ['USB Wi-Fi adapter AC600', 1, 'NetSource Trading', 290, 450, 8],
    ['GPON ONU modem', 2, 'FiberLink Supply', 980, 1450, 10],
    ['Fiber drop cable, 1 km roll', 2, 'FiberLink Supply', 2450, 3200, 2],
    ['SC/APC fast connector', 2, 'FiberLink Supply', 18, 45, 50],
    ['Fiber splitter 1:8', 2, 'FiberLink Supply', 260, 420, 5],
    ['Cat6 UTP cable, per metre', 3, 'Metro Cable Co.', 14, 28, 100],
    ['HDMI cable 1.8 m', 3, 'Metro Cable Co.', 95, 180, 10],
    ['USB-C charging cable 1 m', 3, 'Metro Cable Co.', 70, 150, 15],
    ['RJ45 connector (pack of 50)', 3, 'Metro Cable Co.', 160, 280, 5],
    ['SSD 512 GB SATA', 4, 'Digital Parts Inc.', 1650, 2290, 5],
    ['SSD 1 TB NVMe', 4, 'Digital Parts Inc.', 2850, 3790, 3],
    ['USB flash drive 64 GB', 4, 'Digital Parts Inc.', 220, 380, 10],
    ['microSD card 128 GB', 4, 'Digital Parts Inc.', 390, 620, 8],
    ['Wireless mouse', 5, 'Peripheral Hub', 210, 390, 10],
    ['Keyboard and mouse combo', 5, 'Peripheral Hub', 480, 790, 6],
    ['USB headset with mic', 5, 'Peripheral Hub', 520, 850, 5],
    ['Webcam 1080p', 5, 'Peripheral Hub', 850, 1290, 4],
    ['DDR4 8 GB RAM', 6, 'Digital Parts Inc.', 1080, 1490, 5],
    ['600 W power supply', 6, 'Digital Parts Inc.', 1850, 2490, 3],
    ['Laptop cooling pad', 7, 'Peripheral Hub', 380, 650, 4],
    ['Surge-protected power strip', 7, 'Peripheral Hub', 340, 590, 6]
  ];
  P.forEach(function (x, i) {
    D.products.push({ id: 'p' + (i + 1), sku: 'PCB-' + (1001 + i), name: x[0], catId: 'cat' + x[1], supplier: x[2], cost: x[3], price: x[4], reorder: x[5], active: true, createdAt: isoDay(new Date(now.getFullYear(), now.getMonth() - 6, 3)) });
  });
  D.seq.sku = P.length;
  // Stock on hand
  D.products.forEach(function (p, i) {
    var r = invReorder(p);
    D.stock.loc1 = D.stock.loc1 || {}; D.stock.loc2 = D.stock.loc2 || {}; D.stock.loc3 = D.stock.loc3 || {};
    D.stock.loc1[p.id] = Math.round(r * (4 + rnd() * 6));
    D.stock.loc2[p.id] = Math.round(r * (1.2 + rnd() * 2.2));
    D.stock.loc3[p.id] = Math.round(r * (0.9 + rnd() * 2));
  });
  // A few that need restocking
  D.stock.loc2.p5 = 4; D.stock.loc3.p13 = 1; D.stock.loc3.p17 = 3; D.stock.loc2.p20 = 0; D.stock.loc1.p14 = 2;
  invLinkAccounts(D, true);
  var who = function (loc) { return invHolder(loc); };

  var staffNames = state.employees.filter(function (e) { return e.status !== 'archived'; }).map(function (e) { return e.name; });
  var cashiers = staffNames.length ? staffNames : ['Front desk'];
  var customers = ['Walk-in', 'Walk-in', 'Walk-in', 'Walk-in', 'Ramon Villanueva', 'Liza Mercado', 'Grace Tan', 'Carlo Bautista', 'Andrea Lim', 'Mark Gonzales', 'St. Jude School', 'Mabini Clinic'];
  var sellable = D.products.filter(function (p) { return p.catId !== 'cat2' || p.id === 'p7'; });
  // Sales, last 35 days
  for (var back = 35; back >= 0; back--) {
    var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    ['loc2', 'loc3'].forEach(function (loc) {
      var n = 2 + Math.floor(rnd() * (loc === 'loc2' ? 6 : 4)) + (day.getDay() === 6 ? 2 : 0);
      if (back === 0) n = loc === 'loc2' ? 4 : 2;
      for (var k = 0; k < n; k++) {
        var at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9 + Math.floor(rnd() * 10), Math.floor(rnd() * 60));
        if (at > now) at = new Date(now.getTime() - (k + 1) * 9 * 60000);
        var lines = [], used = {}, nl = rnd() < 0.7 ? 1 : rnd() < 0.7 ? 2 : 3;
        for (var j = 0; j < nl; j++) {
          var p = sellable[Math.floor(rnd() * sellable.length)];
          if (used[p.id]) continue; used[p.id] = 1;
          var q = p.id === 'p9' ? 5 + Math.floor(rnd() * 26) : p.id === 'p7' ? 2 + Math.floor(rnd() * 8) : rnd() < 0.85 ? 1 : 2;
          lines.push({ prodId: p.id, name: p.name, qty: q, price: p.price, cost: p.cost, returned: 0 });
        }
        var sub = lines.reduce(function (a, l) { return a + l.qty * l.price; }, 0);
        var disc = rnd() < 0.12 ? Math.round(sub * 0.05) : 0, total = sub - disc;
        var cash = Math.ceil(total / 100) * 100 + (rnd() < 0.4 ? 500 : 0);
        var v = invVat(total);
        D.sales.push({ id: 'sl' + (D.sales.length + 1), no: invNo('sale', 'OR', 6), locId: loc, cashier: who(loc), customer: customers[Math.floor(rnd() * customers.length)], at: at.toISOString(),
          lines: lines, subtotal: sub, discount: disc, total: total, net: v.net, vat: v.vat, cash: cash, change: cash - total, refunded: 0, returns: [] });
      }
    });
  }
  D.sales.sort(function (a, b) { return a.at.localeCompare(b.at); });
  D.sales.forEach(function (s, i) { s.no = 'OR-' + String(i + 1).padStart(6, '0'); });
  D.seq.sale = D.sales.length;
  // One sale with a returned item
  var rs = D.sales[D.sales.length - 12];
  if (rs) { var rl = rs.lines[0]; rl.returned = 1; var amt = invR2(rl.price * (rs.total / rs.subtotal)); rs.refunded = amt; rs.returns.push({ at: new Date(new Date(rs.at).getTime() + 864e5).toISOString(), by: rs.cashier, reason: 'Defective on arrival', lines: [{ prodId: rl.prodId, qty: 1 }], refund: amt }); }

  var ago = function (days, hour) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour || 10, 15); return d.toISOString(); };
  // Deliveries into the admin's account
  [[24, 'NetSource Trading', [['p1', 20], ['p3', 15], ['p4', 30]]], [12, 'FiberLink Supply', [['p5', 60], ['p7', 400], ['p8', 25]]], [3, 'Digital Parts Inc.', [['p13', 20], ['p15', 40], ['p21', 15]]]].forEach(function (x) {
    D.deliveries.push({ id: uid(), no: invNo('dr', 'DR', 5), locId: 'loc1', supplier: x[1], at: ago(x[0], 9), by: who('loc1'), lines: x[2].map(function (l) { return { prodId: l[0], qty: l[1], cost: invProd(l[0]).cost }; }) });
  });
  // Transfers between people, within and across branches
  var tr = function (from, to, lines, status, days, note) {
    var t = { id: uid(), no: invNo('tr', 'TR'), fromLocId: from, toLocId: to, lines: lines.map(function (l) { return { prodId: l[0], qty: l[1], given: status === 'pending' || status === 'denied' ? 0 : l[1] }; }),
      status: status, note: note || '', requestedBy: who(to), createdAt: ago(days, 11) };
    if (status !== 'pending') { t.decidedBy = who(from); t.decidedAt = ago(days, 15); }
    if (status === 'received') t.receivedAt = ago(Math.max(0, days - 1), 10);
    D.transfers.push(t);
  };
  tr('loc1', 'loc2', [['p1', 6], ['p17', 10]], 'received', 9);
  tr('loc1', 'loc3', [['p13', 4], ['p17', 8]], 'approved', 1, 'For the weekend sale');
  tr('loc1', 'loc2', [['p5', 12], ['p20', 4]], 'pending', 0, 'ONU stock is low, installs this week');
  tr('loc2', 'loc3', [['p11', 6]], 'pending', 0, 'Out of USB-C cables at Branch B');
  if (invFind(D.locations, 'loc4')) tr('loc4', 'loc2', [['p9', 50], ['p12', 2]], 'pending', 0, 'Cable for walk-in orders');
  tr('loc3', 'loc2', [['p24', 10]], 'denied', 6, 'Asked for too many');
  // Materials issued to field staff (the PHP "area" dispatch)
  var techs = staffNames.length ? staffNames : ['Field technician'];
  D.issues.push({ id: uid(), no: invNo('is', 'IS'), locId: 'loc1', staff: techs[0], job: 'Fiber installs, San Isidro', at: ago(1, 8), by: who('loc1'), status: 'out',
    lines: [{ prodId: 'p5', qty: 3, returned: 0 }, { prodId: 'p7', qty: 12, returned: 0 }, { prodId: 'p9', qty: 60, returned: 0 }], returns: [] });
  D.issues.push({ id: uid(), no: invNo('is', 'IS'), locId: 'loc2', staff: techs[1 % techs.length], job: 'Office network, Mabini Clinic', at: ago(5, 9), by: who('loc2'), status: 'out',
    lines: [{ prodId: 'p3', qty: 2, returned: 0 }, { prodId: 'p12', qty: 1, returned: 0 }, { prodId: 'p9', qty: 120, returned: 0 }], returns: [] });
  D.issues.push({ id: uid(), no: invNo('is', 'IS'), locId: 'loc1', staff: techs[2 % techs.length], job: 'Repair visits', at: ago(8, 8), by: who('loc1'), status: 'closed', closedAt: ago(7, 17),
    lines: [{ prodId: 'p5', qty: 2, returned: 1 }, { prodId: 'p7', qty: 10, returned: 4 }], returns: [{ at: ago(7, 17), by: who('loc1'), lines: [{ prodId: 'p5', qty: 1 }, { prodId: 'p7', qty: 4 }] }] });
  // Defects
  D.removals.push({ id: uid(), no: invNo('rm', 'RM'), locId: 'loc2', lines: [{ prodId: 'p5', qty: 1 }], reason: 'Defective', note: 'No PON light after setup, customer swapped', status: 'pending', requestedBy: who('loc2'), at: ago(0, 9) });
  D.removals.push({ id: uid(), no: invNo('rm', 'RM'), locId: 'loc1', lines: [{ prodId: 'p10', qty: 2 }], reason: 'Damaged', note: 'Crushed in delivery box', status: 'approved', requestedBy: who('loc1'), at: ago(10, 13), decidedBy: 'Admin', decidedAt: ago(9, 9) });
  D.supplierReturns.push({ id: uid(), no: invNo('sr', 'SR'), locId: 'loc1', prodId: 'p13', qty: 3, supplier: 'Digital Parts Inc.', note: 'Failed health check', at: ago(6, 14), by: who('loc1'), replaced: 0, status: 'returned', replacements: [] });
  D.supplierReturns.push({ id: uid(), no: invNo('sr', 'SR'), locId: 'loc1', prodId: 'p1', qty: 2, supplier: 'NetSource Trading', note: 'Under warranty', at: ago(20, 10), by: who('loc1'), replaced: 2, status: 'replaced', replacements: [{ at: ago(14, 10), qty: 2, by: who('loc1') }] });
  saveState();
}

/* ---------- Router ---------- */
function renderInv() {
  invD(); invScope();
  var nav = document.querySelector('.nav-item[data-page="inv-pos"]'); if (nav) nav.classList.toggle('hidden', !invCan('sell'));
  var p = currentPage;
  if (p === 'inv-pos') return invCan('sell') ? invRenderPos() : invRenderNoAccess('ring up sales');
  if (p === 'inv-sales') return invRenderSales();
  if (p === 'inv-stock') return invRenderStock();
  if (p === 'inv-products') return invRenderProducts();
  if (p === 'inv-transfers') return invRenderTransfers();
  if (p === 'inv-issued') return invRenderIssued();
  if (p === 'inv-defects') return invRenderDefects();
  if (p === 'inv-moves') return invRenderMoves();
  invRenderOverview();
}
function invSave(msg) {
  saveState(); refreshInvBadges();
  if (systemOf(currentPage) === 'inv') renderInv();
  if (invOpenDoc) invRepaintDoc();
  if (msg) toast(msg, 'green');
}
function invRenderNoAccess(what) {
  setTopbarActions('');
  document.getElementById('contentInner').innerHTML = '<div class="' + UI.card + ' px-6 py-14 text-center"><div class="mx-auto w-11 h-11 grid place-items-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 mb-3">' + icon('lock') + '</div>' +
    '<div class="text-[15px] font-semibold">Your Inventory role is ' + esc(invRoleLabel()) + '</div><div class="text-[13px] text-slate-500 mt-1">' + esc(invRoleLabel()) + 's cannot ' + esc(what) + '. An admin can change your role under Access.</div></div>';
}
function invLocSelect() {
  if (!invSeesAll()) return '<span class="head-select !pr-3" title="Your stock">' + icon('user', 'text-slate-400') + '<span class="font-medium">My stock</span></span>';
  return '<label class="head-select" title="Stock account">' + icon('user', 'text-slate-400') +
    '<select onchange="invFilter.loc=this.value;renderInv()" aria-label="Stock account"><option value="all">All accounts</option>' + invAccOptions(invFilter.loc, invD().locations.filter(function (l) { return invInBranch(l.id); })) + '</select></label>';
}
/* Account options grouped by branch. */
function invAccOptions(sel, list, label) {
  var groups = {}, order = [];
  (list || invD().locations).forEach(function (l) { var b = invAccBranch(l.id) || 'No branch'; if (!groups[b]) { groups[b] = []; order.push(b); } groups[b].push(l); });
  return order.map(function (b) {
    return '<optgroup label="' + esc(b) + '">' + groups[b].map(function (l) {
      return '<option value="' + l.id + '"' + (l.id === sel ? ' selected' : '') + '>' + esc(label ? label(l) : invHolder(l.id)) + '</option>';
    }).join('') + '</optgroup>';
  }).join('');
}
function invActions(extra) { setTopbarActions(invLocSelect() + (extra || '')); }
function invBtn(label, onclick, ico, primary) { return '<button onclick="' + onclick + '" class="' + UI.btn + ' ' + (primary ? UI.primary : UI.ghost) + ' !h-8 !px-3">' + (ico ? icon(ico) : '') + esc(label) + '</button>'; }
function invTabs(key, tabs, counts, after) {
  return '<div class="flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">' + tabs.map(function (t) {
    var on = invFilter[key] === t[0];
    return '<button onclick="invFilter.' + key + '=\'' + t[0] + '\';' + (after || 'renderInv()') + '" class="h-9 md:h-8 px-3 md:px-2.5 rounded-md text-[13px] whitespace-nowrap ' + (on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + t[1] +
      (counts && counts[t[0]] != null ? ' <span class="' + (on ? 'opacity-70' : 'text-slate-400') + ' tabular-nums">' + counts[t[0]] + '</span>' : '') + '</button>';
  }).join('') + '</div>';
}
function invSearch(key, placeholder, paint) {
  return '<label class="relative flex-1 min-w-full sm:min-w-[200px]"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span>' +
    '<input type="search" value="' + esc(invFilter[key]) + '" oninput="invFilter.' + key + '=this.value;' + paint + '()" placeholder="' + esc(placeholder) + '" class="' + FIELD + ' !h-10 md:!h-8 !pl-8"></label>';
}
var INV_TH = 'px-3 py-2 text-left text-[12px] font-medium text-slate-500 whitespace-nowrap';
var INV_TR = 'border-b border-slate-100 dark:border-slate-800/70 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer';
function invEmpty(text) { return '<div class="px-4 py-14 text-center text-[13.5px] text-slate-500">' + text + '</div>'; }
function invMatch(q, hay) { var w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); hay = hay.toLowerCase(); return w.every(function (x) { return hay.indexOf(x) >= 0; }); }

/* ---------- Overview ---------- */
function invScopedSales() { return invD().sales.filter(function (s) { return invInScope(s.locId); }); }
function invSaleCost(s) { return s.lines.reduce(function (a, l) { return a + (l.qty - l.returned) * l.cost; }, 0); }
function invSaleNet(s) { return s.total - s.refunded; }
function invRenderOverview() {
  invActions(invCan('sell') ? invBtn('New sale', "goto('inv-pos')", 'plus', true) : '');
  var D = invD(), t = today(), ym = t.slice(0, 7), sales = invScopedSales();
  var todays = sales.filter(function (s) { return isoDay(s.at) === t; });
  var month = sales.filter(function (s) { return isoDay(s.at).slice(0, 7) === ym; });
  var sum = function (arr, fn) { return arr.reduce(function (a, x) { return a + fn(x); }, 0); };
  var monthNet = sum(month, invSaleNet), monthVat = sum(month, function (s) { return invVat(invSaleNet(s)).vat; });
  var profit = sum(month, function (s) { return invVat(invSaleNet(s)).net - invSaleCost(s); });
  var locs = invScopeLocs();
  var value = 0; D.products.forEach(function (p) { locs.forEach(function (l) { value += invQty(l.id, p.id) * p.cost; }); });
  var low = invActiveProducts().filter(function (p) { return invIsLow(p); });
  var h = (invRole() !== 'admin' ? '<div class="flex items-center gap-2 mb-3 text-[12.5px] text-slate-500">' + icon('key', '!w-4 !h-4') + '<span>You work in Inventory as <b class="text-slate-700 dark:text-slate-200 font-medium">' + esc(invRoleLabel()) + '</b>' +
    (invRole() === 'viewer' ? ': you can look at everything but not change it.' : invRole() === 'cashier' ? ': selling, returns, transfers and issuing materials.' : ': deliveries, counts, products, transfers and returns.') + '</span></div>' : '') + metricStrip([
    { label: 'Sales today', value: invMoney(sum(todays, invSaleNet)).replace(/\.\d\d$/, ''), note: todays.length + ' receipt' + (todays.length === 1 ? '' : 's'), hero: true },
    { label: 'Sales this month', value: invMoney(monthNet).replace(/\.\d\d$/, ''), note: 'Includes ' + invMoney(monthVat).replace(/\.\d\d$/, '') + ' VAT' },
    { label: 'Gross profit', value: invMoney(profit).replace(/\.\d\d$/, ''), note: monthNet ? Math.round(profit / invVat(monthNet).net * 100) + '% margin before VAT' : 'No sales yet' },
    { label: 'Stock value', value: invMoney(value).replace(/\.\d\d$/, ''), note: 'At cost, ' + (invFilter.loc === 'all' ? 'all locations' : esc(invLocName(invFilter.loc))) },
    { label: 'Low stock', value: '<span class="' + (low.length ? 'text-red-600 dark:text-red-400' : '') + '">' + low.length + '</span>', note: invFilter.loc === 'all' ? 'At or below reorder in some account' : 'At or below reorder level' }
  ]);
  // Daily bars, last 14 days
  var days = [], max = 0;
  for (var i = 13; i >= 0; i--) {
    var d = new Date(); d.setDate(d.getDate() - i); var k = isoDay(d);
    var v = sum(sales.filter(function (s) { return isoDay(s.at) === k; }), invSaleNet);
    days.push({ k: k, v: v, d: d }); max = Math.max(max, v);
  }
  h += '<div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 mb-4">';
  h += cardOpen('Sales, last 14 days', '<button onclick="goto(\'inv-sales\')" class="' + UI.link + '">All sales</button>') + '<div class="px-4 pt-5 pb-3"><div class="flex items-end gap-1.5 h-[180px]">';
  days.forEach(function (x) {
    var pct = max ? Math.max(2, Math.round(x.v / max * 100)) : 2, isT = x.k === t;
    h += '<div class="flex-1 h-full flex flex-col justify-end items-center group relative" title="' + esc(shortDate(x.k) + ': ' + invMoney(x.v)) + '">' +
      '<div class="w-full rounded-t-[3px] ' + (isT ? 'bg-[#fc6609]' : 'bg-blue-600/85 group-hover:bg-blue-600') + '" style="height:' + pct + '%"></div></div>';
  });
  h += '</div><div class="flex gap-1.5 mt-1.5">' + days.map(function (x, i) { return '<div class="flex-1 text-center text-[10.5px] text-slate-400 tabular-nums">' + (i % 2 === 1 ? '' : x.d.getDate()) + '</div>'; }).join('') + '</div></div></div>';
  // Needs action
  var pend = D.transfers.filter(function (x) { return x.status === 'pending' && invInScope(x.fromLocId); });
  var transit = D.transfers.filter(function (x) { return x.status === 'approved' && invInScope(x.toLocId); });
  var rem = D.removals.filter(function (x) { return x.status === 'pending' && invInScope(x.locId); });
  var out = D.issues.filter(function (x) { return x.status === 'out' && invInScope(x.locId); });
  var sr = D.supplierReturns.filter(function (x) { return x.status !== 'replaced' && invInScope(x.locId); });
  var act = [
    [pend.length, 'Transfer requests to approve', "invFilter.trTab='pending';goto('inv-transfers')", 'amber'],
    [transit.length, 'Transfers in transit to receive', "invFilter.trTab='approved';goto('inv-transfers')", 'blue'],
    [rem.length, 'Removals waiting for an admin', "invFilter.defTab='removals';goto('inv-defects')", 'red'],
    [out.length, 'Material issues still out', "invFilter.isTab='out';goto('inv-issued')", 'purple'],
    [sr.length, 'Supplier returns awaiting replacement', "invFilter.defTab='supplier';goto('inv-defects')", 'slate'],
    [low.length, 'Products at or below reorder level', "invFilter.low=true;goto('inv-stock')", 'orange']
  ];
  h += cardOpen('Needs action') + '<div class="divide-y divide-slate-100 dark:divide-slate-800">';
  act.forEach(function (a) {
    h += '<button onclick="' + a[2] + '" class="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 ' + (a[0] ? '' : 'opacity-50') + '">' +
      statusDot(a[3]) + '<span class="flex-1 text-[13px]">' + a[1] + '</span><span class="tabular-nums font-semibold text-[14px]">' + a[0] + '</span><span class="text-slate-400">' + icon('chevron') + '</span></button>';
  });
  h += '</div></div></div>';
  // Top sellers and categories
  var byProd = {}, byCat = {};
  month.forEach(function (s) { s.lines.forEach(function (l) { var q = l.qty - l.returned, amt = q * l.price; byProd[l.prodId] = (byProd[l.prodId] || 0) + amt; var c = invProd(l.prodId).catId; byCat[c] = (byCat[c] || 0) + amt; }); });
  var top = Object.keys(byProd).sort(function (a, b) { return byProd[b] - byProd[a]; }).slice(0, 6).map(function (k) { return { label: invProd(k).name, value: byProd[k], display: invMoney(byProd[k]).replace(/\.\d\d$/, '') }; });
  var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) { return { label: invCat(k).name, value: byCat[k], display: invMoney(byCat[k]).replace(/\.\d\d$/, '') }; });
  h += '<div class="grid grid-cols-1 lg:grid-cols-3 gap-4">';
  h += cardOpen('Top sellers this month') + '<div class="p-4">' + (top.length ? hBars(top) : '<div class="text-[13px] text-slate-500">No sales yet.</div>') + '</div></div>';
  h += cardOpen('Sales by category') + '<div class="p-4">' + (cats.length ? hBars(cats, 'bg-[#fc6609]') : '<div class="text-[13px] text-slate-500">No sales yet.</div>') + '</div></div>';
  h += cardOpen('Low stock', '<button onclick="invFilter.low=true;goto(\'inv-stock\')" class="' + UI.link + '">See all</button>') + '<div class="divide-y divide-slate-100 dark:divide-slate-800">';
  if (!low.length) h += '<div class="px-4 py-6 text-[13px] text-slate-500">Everything is above its reorder level.</div>';
  low.slice(0, 7).forEach(function (p) {
    var lw = invLowestLoc(p);
    h += '<button onclick="invOpenProduct(\'' + p.id + '\')" class="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"><span class="flex-1 min-w-0"><span class="block text-[13px] truncate">' + esc(p.name) + '</span><span class="block text-[11.5px] text-slate-500">' + esc(lw.loc.name) + ' · reorder at ' + invReorder(p) + '</span></span>' +
      '<span class="tabular-nums font-semibold ' + (lw.qty ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400') + '">' + lw.qty + '</span></button>';
  });
  h += '</div></div></div>';
  document.getElementById('contentInner').innerHTML = h;
}

/* ---------- Point of sale ---------- */
function invPosLocation() {
  if (!invSeesAll()) return (invPosLoc = invMyAccId());
  if (invFilter.loc !== 'all') invPosLoc = invFilter.loc;
  if (!invPosLoc || !invFind(invD().locations, invPosLoc)) invPosLoc = invMyAccId() || invD().locations[0].id;
  return invPosLoc;
}
function invRenderPos() {
  var loc = invPosLocation();
  setTopbarActions(!invSeesAll() ? '<span class="head-select !pr-3" title="Selling from">' + icon('user', 'text-slate-400') + '<span class="font-medium">Selling from my stock</span></span>' :
    '<label class="head-select" title="Selling from">' + icon('user', 'text-slate-400') +
    '<select onchange="invPosLoc=this.value;if(invFilter.loc!==\'all\')invFilter.loc=this.value;invCart.lines=[];renderInv()" aria-label="Selling from">' +
    invAccOptions(loc, null, function (l) { return 'Selling from ' + invHolder(l.id); }) + '</select></label>');
  var cats = [['all', 'All']].concat(invD().categories.map(function (c) { return [c.id, c.name]; }));
  var h = '<div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_390px] gap-4 items-start">';
  h += '<div class="' + UI.card + ' overflow-hidden min-w-0"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2">' +
    '<label class="relative block"><span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">' + icon('search') + '</span><input id="invPosSearch" type="search" value="' + esc(invPosQ) + '" oninput="invPosQ=this.value;invPaintPosGrid()" onkeydown="if(event.key===\'Enter\')invPosEnter()" placeholder="Search name or SKU, Enter adds the first match" class="' + FIELD + ' !h-10 !pl-8"></label>' +
    '<div class="flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1">' + cats.map(function (c) {
      var on = invPosCat === c[0];
      return '<button onclick="invPosCat=\'' + c[0] + '\';renderInv()" class="h-8 px-2.5 rounded-md text-[12.5px] whitespace-nowrap ' + (on ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800') + '">' + esc(c[1]) + '</button>';
    }).join('') + '</div></div><div id="invPosGrid" class="p-3"></div></div>';
  h += '<div id="invCart" class="lg:sticky lg:top-0"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  invPaintPosGrid(); invPaintCart();
}
function invPosProducts() {
  return invActiveProducts().filter(function (p) {
    if (invPosCat !== 'all' && p.catId !== invPosCat) return false;
    return invMatch(invPosQ, p.name + ' ' + p.sku + ' ' + invCat(p.catId).name);
  });
}
function invPaintPosGrid() {
  var el = document.getElementById('invPosGrid'); if (!el) return;
  var loc = invPosLocation(), rows = invPosProducts();
  if (!rows.length) { el.innerHTML = invEmpty('No products match.'); return; }
  el.innerHTML = '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2">' + rows.map(function (p) {
    var q = invQty(loc, p.id) - invCartQty(p.id), out = q <= 0;
    return '<button ' + (out ? 'disabled' : '') + ' onclick="invCartAdd(\'' + p.id + '\')" class="text-left rounded-md border p-3 min-h-[104px] flex flex-col transition ' +
      (out ? 'border-slate-200 dark:border-slate-800 opacity-45 cursor-not-allowed' : 'border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:shadow-sm active:scale-[.99]') + '">' +
      '<span class="text-[11px] text-slate-400 font-mono">' + esc(p.sku) + '</span><span class="text-[13px] font-medium leading-snug mt-0.5 line-clamp-2">' + esc(p.name) + '</span>' +
      '<span class="mt-auto pt-2 flex items-end justify-between gap-2"><span class="font-semibold tabular-nums text-[14px]">' + invMoney(p.price) + '</span>' +
      '<span class="text-[11.5px] tabular-nums ' + (out ? 'text-red-600' : q <= invReorder(p) ? 'text-amber-600' : 'text-slate-500') + '">' + (out ? 'Out' : q + ' left') + '</span></span></button>';
  }).join('') + '</div>';
}
function invPosEnter() { var r = invPosProducts().filter(function (p) { return invQty(invPosLocation(), p.id) - invCartQty(p.id) > 0; }); if (r.length) { invCartAdd(r[0].id); invPosQ = ''; var s = document.getElementById('invPosSearch'); if (s) s.value = ''; invPaintPosGrid(); } }
function invCartQty(prodId) { var l = invCart.lines.filter(function (x) { return x.prodId === prodId; })[0]; return l ? l.qty : 0; }
function invCartAdd(prodId) {
  if (!invGuard('sell')) return;
  var avail = invQty(invPosLocation(), prodId), l = invCart.lines.filter(function (x) { return x.prodId === prodId; })[0];
  if ((l ? l.qty : 0) + 1 > avail) { toast('No more ' + invProd(prodId).name + ' in this stock.', 'red'); return; }
  if (l) l.qty++; else invCart.lines.push({ prodId: prodId, qty: 1 });
  invPaintPosGrid(); invPaintCart();
}
function invCartSet(prodId, qty) {
  qty = Math.floor(Number(qty) || 0);
  var avail = invQty(invPosLocation(), prodId);
  if (qty > avail) { toast('Only ' + avail + ' on hand.', 'red'); qty = avail; }
  invCart.lines = invCart.lines.map(function (x) { if (x.prodId === prodId) x.qty = qty; return x; }).filter(function (x) { return x.qty > 0; });
  invPaintPosGrid(); invPaintCart();
}
function invCartTotals() {
  var sub = invCart.lines.reduce(function (a, l) { return a + l.qty * invProd(l.prodId).price; }, 0);
  var disc = Math.min(sub, Math.max(0, Number(invCart.discount) || 0)), total = invR2(sub - disc);
  var cash = Number(invCart.cash) || 0, v = invVat(total);
  return { sub: sub, disc: disc, total: total, net: v.net, vat: v.vat, cash: cash, change: invR2(cash - total) };
}
function invPaintCart() {
  var el = document.getElementById('invCart'); if (!el) return;
  var n = 0; invCart.lines.forEach(function (l) { n += l.qty; });
  var h = '<div class="' + UI.card + ' flex flex-col"><div class="' + UI.head + '"><span class="' + UI.title + '">Current sale' + (n ? ' · ' + n + ' item' + (n === 1 ? '' : 's') : '') + '</span>' +
    (invCart.lines.length ? '<button onclick="invCartClear()" class="' + UI.link + '">Clear</button>' : '') + '</div>';
  if (!invCart.lines.length) h += '<div class="px-4 py-10 text-center text-[13px] text-slate-500">' + icon('receipt', '!w-6 !h-6 mx-auto mb-2 text-slate-300') + 'Tap a product to add it.</div>';
  else {
    h += '<div class="divide-y divide-slate-100 dark:divide-slate-800 max-h-[42vh] overflow-y-auto">';
    invCart.lines.forEach(function (l) {
      var p = invProd(l.prodId);
      h += '<div class="flex items-center gap-2 px-4 py-2"><div class="flex-1 min-w-0"><div class="text-[13px] truncate">' + esc(p.name) + '</div><div class="text-[11.5px] text-slate-500 tabular-nums">' + invMoney(p.price) + ' each</div></div>' +
        '<div class="flex items-center rounded-md border border-slate-200 dark:border-slate-700"><button onclick="invCartSet(\'' + p.id + '\',' + (l.qty - 1) + ')" class="w-8 h-8 grid place-items-center text-slate-500" aria-label="One less">−</button>' +
        '<input value="' + l.qty + '" inputmode="numeric" onchange="invCartSet(\'' + p.id + '\',this.value)" class="w-10 h-8 text-center text-[13px] tabular-nums bg-transparent border-0 !shadow-none" aria-label="Quantity">' +
        '<button onclick="invCartSet(\'' + p.id + '\',' + (l.qty + 1) + ')" class="w-8 h-8 grid place-items-center text-slate-500" aria-label="One more">+</button></div>' +
        '<div class="w-[84px] text-right tabular-nums text-[13px] font-medium">' + invMoney(l.qty * p.price) + '</div></div>';
    });
    h += '</div>';
  }
  h += '<div class="px-4 py-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">' +
    '<div class="grid grid-cols-2 gap-2"><div><label class="' + LABEL + '">Customer</label><input value="' + esc(invCart.customer) + '" oninput="invCart.customer=this.value" placeholder="Walk-in" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">Discount (₱)</label><input value="' + esc(invCart.discount) + '" inputmode="decimal" oninput="invCart.discount=this.value;invPaintTotals()" placeholder="0" class="' + FIELD + ' tabular-nums"></div></div>' +
    '<div id="invTotalsTop"></div>' +
    '<div><label class="' + LABEL + '">Cash received</label><input id="invCash" value="' + esc(invCart.cash) + '" inputmode="decimal" oninput="invCart.cash=this.value;invPaintTotals()" onkeydown="if(event.key===\'Enter\')invCheckout()" placeholder="0.00" class="' + FIELD + ' !h-10 !text-[15px] tabular-nums"></div>' +
    '<div id="invTotalsBottom" class="space-y-2.5"></div></div></div>';
  el.innerHTML = h;
  invPaintTotals();
}
function invPaintTotals() {
  var top = document.getElementById('invTotalsTop'), bot = document.getElementById('invTotalsBottom'); if (!top || !bot) return;
  var T = invCartTotals(), ok = invCart.lines.length && T.cash >= T.total && T.total > 0;
  var row = function (k, v) { return '<div class="flex justify-between text-[12.5px] py-0.5 text-slate-500"><span>' + k + '</span><span class="tabular-nums">' + v + '</span></div>'; };
  var quick = [T.total, Math.ceil(T.total / 100) * 100, Math.ceil(T.total / 500) * 500, Math.ceil(T.total / 1000) * 1000].filter(function (v, i, a) { return v > 0 && a.indexOf(v) === i; }).slice(0, 4);
  top.innerHTML = row('Subtotal', invMoney(T.sub)) + (T.disc ? row('Discount', '− ' + invMoney(T.disc)) : '') +
    row('VATable sales', invMoney(T.net)) + row('VAT ' + invD().settings.vatRate + '%', invMoney(T.vat)) +
    '<div class="flex justify-between items-baseline pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800"><span class="text-[13.5px] font-semibold">Total</span><span class="text-[22px] font-semibold tabular-nums">' + invMoney(T.total) + '</span></div>';
  bot.innerHTML = (T.total > 0 ? '<div class="flex gap-1.5">' + quick.map(function (v, i) { return '<button onclick="invSetCash(' + v + ')" class="flex-1 h-8 rounded-md border border-slate-200 dark:border-slate-700 text-[12px] tabular-nums hover:bg-slate-50 dark:hover:bg-slate-800">' + (i === 0 ? 'Exact' : invMoney(v).replace(/\.00$/, '')) + '</button>'; }).join('') + '</div>' : '') +
    (T.cash ? '<div class="flex justify-between text-[13.5px] ' + (T.change < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400') + '"><span>' + (T.change < 0 ? 'Short by' : 'Change') + '</span><span class="tabular-nums font-semibold">' + invMoney(Math.abs(T.change)) + '</span></div>' : '') +
    '<button ' + (ok ? '' : 'disabled') + ' onclick="invCheckout()" class="w-full h-11 rounded-md text-white font-medium text-[14.5px] ' + (ok ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed') + '">Charge ' + invMoney(T.total) + '</button>';
}
function invSetCash(v) { invCart.cash = String(v); var c = document.getElementById('invCash'); if (c) c.value = v; invPaintTotals(); }
function invCartClear() { invCart = { lines: [], customer: '', discount: '', cash: '' }; invPaintPosGrid(); invPaintCart(); }
function invCheckout() {
  if (!invGuard('sell')) return;
  var loc = invPosLocation(), T = invCartTotals(), D = invD();
  if (!invCart.lines.length || T.cash < T.total) return;
  for (var i = 0; i < invCart.lines.length; i++) {
    var l = invCart.lines[i];
    if (invQty(loc, l.prodId) < l.qty) { errorDialog('Not enough stock', invProd(l.prodId).name + ' has only ' + invQty(loc, l.prodId) + ' left at ' + invLocName(loc) + '.'); return; }
  }
  var sale = { id: uid(), no: invNo('sale', 'OR', 6), locId: loc, cashier: invMe(), customer: invCart.customer.trim() || 'Walk-in', at: new Date().toISOString(),
    lines: invCart.lines.map(function (l) { var p = invProd(l.prodId); return { prodId: p.id, name: p.name, qty: l.qty, price: p.price, cost: p.cost, returned: 0 }; }),
    subtotal: T.sub, discount: T.disc, total: T.total, net: T.net, vat: T.vat, cash: T.cash, change: T.change, refunded: 0, returns: [] };
  sale.lines.forEach(function (l) { invAddQty(loc, l.prodId, -l.qty); });
  D.sales.push(sale);
  addLog('CREATE', 'Sale', sale.id, sale.no + ' · ' + sale.customer + ' · ' + invMoney(sale.total) + ' at ' + invLocName(loc), { discount: sale.discount });
  invCart = { lines: [], customer: '', discount: '', cash: '' };
  saveState(); refreshInvBadges(); renderInv();
  invOpenReceipt(sale.id);
}

/* Receipt, printable. Reuses the statement viewer's full-screen layer. */
function invReceiptHtml(s) {
  var S = invD().settings, loc = invLoc(s.locId);
  var row = function (k, v, b) { return '<div style="display:flex;justify-content:space-between;' + (b ? 'font-weight:600;font-size:14px' : '') + '"><span>' + k + '</span><span>' + v + '</span></div>'; };
  var h = '<article class="soa-paper" style="max-width:360px;font-family:\'Roboto Mono\',ui-monospace,monospace;font-size:12px;line-height:1.55">' +
    '<div style="text-align:center"><img src="assets/pcbyte-mark.png" alt="" style="width:40px;height:40px;margin:0 auto 6px"><div style="font-weight:600;font-size:13px">' + esc(S.storeName) + '</div>' +
    '<div>' + esc(loc.name) + '</div><div>VAT REG TIN ' + esc(S.tin) + '</div></div>' +
    '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div>' +
    row('OR No.', esc(s.no)) + row('Date', invWhen(s.at)) + row('Cashier', esc(s.cashier)) + row('Customer', esc(s.customer)) +
    '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div>';
  s.lines.forEach(function (l) {
    h += '<div>' + esc(l.name) + '</div>' + row('&nbsp;&nbsp;' + l.qty + ' × ' + invMoney(l.price), invMoney(l.qty * l.price));
    if (l.returned) h += row('&nbsp;&nbsp;Returned ' + l.returned, '');
  });
  h += '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div>' + row('Subtotal', invMoney(s.subtotal)) + (s.discount ? row('Discount', '-' + invMoney(s.discount)) : '') +
    row('TOTAL', invMoney(s.total), true) + row('Cash', invMoney(s.cash)) + row('Change', invMoney(s.change)) +
    '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div>' + row('VATable sales', invMoney(s.net)) + row('VAT ' + S.vatRate + '%', invMoney(s.vat)) +
    (s.refunded ? '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div>' + row('Refunded', '-' + invMoney(s.refunded)) + row('Net after returns', invMoney(s.total - s.refunded), true) : '') +
    '<div style="border-top:1px dashed #94a3b8;margin:10px 0"></div><div style="text-align:center;color:#516f90">' + esc(S.footer) + '</div>' +
    '<div style="text-align:center;color:#94a3b8;margin-top:6px;font-size:10.5px">Demo receipt. Not a BIR-registered official receipt.</div></article>';
  return h;
}
function invOpenReceipt(saleId) {
  var s = invFind(invD().sales, saleId); if (!s) return;
  var el = document.getElementById('soaView');
  if (!el) { el = document.createElement('div'); el.id = 'soaView'; document.body.appendChild(el); }
  el.className = 'soa-view';
  el.innerHTML = '<div class="soa-bar no-print"><button onclick="invCloseReceipt()" class="soa-btn" aria-label="Close">' + icon('x') + '<span class="hidden sm:inline">Close</span></button>' +
    '<div class="flex-1 min-w-0 leading-tight"><div class="text-[13.5px] font-medium truncate">Receipt ' + esc(s.no) + '</div><div class="text-[11.5px] opacity-70 truncate">' + esc(s.customer) + ' · ' + invMoney(s.total) + '</div></div>' +
    (currentPage === 'inv-pos' ? '<button onclick="invCloseReceipt()" class="soa-btn">' + icon('plus') + '<span class="hidden sm:inline">New sale</span></button>' : '') +
    '<button onclick="window.print()" class="soa-btn soa-btn-primary">' + icon('printer') + '<span class="hidden sm:inline">Print</span></button></div>' +
    '<div class="soa-scroll">' + invReceiptHtml(s) + '</div>';
  document.body.classList.add('soa-open');
  document.addEventListener('keydown', invReceiptKey);
}
function invReceiptKey(e) { if (e.key === 'Escape') invCloseReceipt(); }
function invCloseReceipt() {
  var el = document.getElementById('soaView'); if (el) el.remove();
  document.body.classList.remove('soa-open');
  document.removeEventListener('keydown', invReceiptKey);
}

/* ---------- Sales ---------- */
function invSaleStatus(s) {
  if (!s.refunded) return statusDot('emerald', 'Paid');
  return s.refunded >= s.total - 0.005 ? statusDot('slate', 'Refunded') : statusDot('amber', 'Part returned');
}
function invRenderSales() {
  invActions(invBtn('Report', 'invOpenSalesReport()', 'printer') + (invCan('sell') ? invBtn('New sale', "goto('inv-pos')", 'plus', true) : ''));
  var sales = invScopedSales(), t = today(), wk = isoDay(addDays(new Date().toISOString(), -6));
  var counts = { all: sales.length, today: 0, week: 0, returns: 0 };
  sales.forEach(function (s) { var d = isoDay(s.at); if (d === t) counts.today++; if (d >= wk) counts.week++; if (s.refunded) counts.returns++; });
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2">' +
    invTabs('saleTab', [['all', 'All'], ['today', 'Today'], ['week', 'Last 7 days'], ['returns', 'With returns']], counts) +
    '<div class="flex flex-wrap items-center gap-2">' + invSearch('saleQ', 'Receipt no., customer, cashier, product', 'invPaintSales') + '</div></div><div id="invSalesTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  invPaintSales();
}
function invPaintSales() {
  var el = document.getElementById('invSalesTable'); if (!el) return;
  var t = today(), wk = isoDay(addDays(new Date().toISOString(), -6));
  var rows = invScopedSales().filter(function (s) {
    var d = isoDay(s.at);
    if (invFilter.saleTab === 'today' && d !== t) return false;
    if (invFilter.saleTab === 'week' && d < wk) return false;
    if (invFilter.saleTab === 'returns' && !s.refunded) return false;
    return invMatch(invFilter.saleQ, s.no + ' ' + s.customer + ' ' + s.cashier + ' ' + invLocName(s.locId) + ' ' + s.lines.map(function (l) { return l.name; }).join(' '));
  }).sort(function (a, b) { return b.at.localeCompare(a.at); });
  if (!rows.length) { el.innerHTML = invEmpty('No sales match.'); return; }
  var total = rows.reduce(function (a, s) { return a + invSaleNet(s); }, 0), shown = rows.slice(0, 200);
  var h = '<div class="px-4 py-2 text-[12px] text-slate-500 border-b border-slate-100 dark:border-slate-800">' + rows.length + ' receipt' + (rows.length === 1 ? '' : 's') + ' · ' + invMoney(total) + ' after returns' + (rows.length > shown.length ? ' · showing the latest ' + shown.length : '') + '</div>';
  h += '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr>' +
    '<th class="' + INV_TH + ' !pl-4">Receipt</th><th class="' + INV_TH + '">Customer</th><th class="' + INV_TH + ' hidden lg:table-cell">Items</th><th class="' + INV_TH + ' hidden md:table-cell">Account</th><th class="' + INV_TH + ' hidden xl:table-cell">Cashier</th><th class="' + INV_TH + '">Status</th><th class="' + INV_TH + ' text-right !pr-4">Total</th></tr></thead><tbody>';
  shown.forEach(function (s) {
    h += '<tr onclick="invOpenSale(\'' + s.id + '\')" class="' + INV_TR + '"><td class="pl-4 pr-3 py-2.5 whitespace-nowrap"><div class="font-mono text-[12.5px]">' + esc(s.no) + '</div><div class="text-[12px] text-slate-500">' + invWhen(s.at) + '</div></td>' +
      '<td class="px-3 py-2.5">' + esc(s.customer) + '</td><td class="px-3 py-2.5 hidden lg:table-cell text-slate-600 dark:text-slate-300 max-w-[280px] truncate">' + esc(invItemsText(s.lines)) + '</td>' +
      '<td class="px-3 py-2.5 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(invLocName(s.locId)) + '</td><td class="px-3 py-2.5 hidden xl:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(s.cashier) + '</td>' +
      '<td class="px-3 py-2.5 whitespace-nowrap">' + invSaleStatus(s) + '</td><td class="px-3 py-2.5 pr-4 text-right tabular-nums font-medium whitespace-nowrap">' + invMoney(s.total) + '</td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}

/* One drawer shows any record; invOpenDoc remembers which so it repaints after changes */
var invOpenDoc = null;
function invRepaintDoc() {
  if (!invOpenDoc || !drawerIsOpen()) { invOpenDoc = null; return; }
  var parts = invOpenDoc.kind === 'sale' ? invSaleParts(invOpenDoc.id) : invOpenDoc.kind === 'is' ? invIssueParts(invOpenDoc.id) : invOpenDoc.kind === 'prod' ? invProductParts(invOpenDoc.id) : null;
  if (parts) paintDrawer.apply(null, parts);
}
function invDocHead(title, sub, status, buttons) {
  return '<div class="text-[17px] font-semibold truncate">' + title + '</div><div class="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500 mt-0.5">' + sub + (status || '') + '</div>' +
    (buttons ? '<div class="flex flex-wrap gap-2 mt-3">' + buttons + '</div>' : '');
}
function invLinesTable(lines, cols) {
  // cols: [{label, cell(l), right}]
  var h = '<table class="w-full text-[13px]"><thead><tr class="border-b border-slate-200 dark:border-slate-800"><th class="' + INV_TH + ' !pl-5">Product</th>' +
    cols.map(function (c) { return '<th class="' + INV_TH + ' text-right last:!pr-5">' + c.label + '</th>'; }).join('') + '</tr></thead><tbody>';
  lines.forEach(function (l) {
    var p = invProd(l.prodId);
    h += '<tr class="border-b border-slate-100 dark:border-slate-800/70"><td class="pl-5 pr-3 py-2"><div class="truncate max-w-[260px]">' + esc(l.name || p.name) + '</div><div class="text-[11.5px] text-slate-500 font-mono">' + esc(p.sku) + '</div></td>' +
      cols.map(function (c) { return '<td class="px-3 py-2 text-right tabular-nums whitespace-nowrap last:pr-5">' + c.cell(l) + '</td>'; }).join('') + '</tr>';
  });
  return h + '</tbody></table>';
}
function invOpenSale(id) { invOpenDoc = { kind: 'sale', id: id }; openDrawer.apply(null, invSaleParts(id)); }
function invSaleParts(id) {
  var s = invFind(invD().sales, id); if (!s) return ['', '', ''];
  var canReturn = s.lines.some(function (l) { return l.qty - l.returned > 0; });
  var head = invDocHead(esc(s.no) + ' · ' + esc(s.customer), invWhen(s.at) + ' · ' + esc(invLocName(s.locId)) + ' · ' + esc(s.cashier), invSaleStatus(s),
    invBtn('Receipt', "invOpenReceipt('" + s.id + "')", 'printer') + (canReturn && invCan('sell') ? invBtn('Return items', "invOpenReturn('" + s.id + "')", 'arrow') : ''));
  var body = '<div class="py-2">' + invLinesTable(s.lines, [
    { label: 'Qty', cell: function (l) { return l.qty + (l.returned ? ' <span class="text-amber-600">(−' + l.returned + ')</span>' : ''); } },
    { label: 'Price', cell: function (l) { return invMoney(l.price); } },
    { label: 'Amount', cell: function (l) { return invMoney(l.qty * l.price); } }
  ]) + '</div>';
  var row = function (k, v, b) { return '<div class="flex justify-between py-0.5 ' + (b ? 'font-semibold text-[14px]' : 'text-slate-600 dark:text-slate-300') + '"><span>' + k + '</span><span class="tabular-nums">' + v + '</span></div>'; };
  body += '<div class="px-5 pb-4 text-[13px]">' + row('Subtotal', invMoney(s.subtotal)) + (s.discount ? row('Discount', '− ' + invMoney(s.discount)) : '') + row('Total', invMoney(s.total), true) +
    row('VATable sales', invMoney(s.net)) + row('VAT', invMoney(s.vat)) + row('Cash', invMoney(s.cash)) + row('Change', invMoney(s.change)) +
    (s.refunded ? row('Refunded', '− ' + invMoney(s.refunded)) + row('Net after returns', invMoney(s.total - s.refunded), true) : '') + '</div>';
  if (s.returns.length) {
    body += '<div class="px-5 py-4 border-t border-slate-200 dark:border-slate-800"><div class="text-[13px] font-semibold mb-2">Returns</div>';
    s.returns.forEach(function (r) {
      body += '<div class="text-[13px] py-1.5 border-t border-slate-100 dark:border-slate-800/70 first:border-0"><div class="flex justify-between"><span>' + invWhen(r.at) + ' · ' + esc(r.by) + '</span><span class="tabular-nums font-medium">' + invMoney(r.refund) + '</span></div>' +
        '<div class="text-[12px] text-slate-500">' + r.lines.map(function (l) { return l.qty + ' × ' + esc(invProd(l.prodId).name); }).join(', ') + (r.reason ? ' · ' + esc(r.reason) : '') + '</div></div>';
    });
    body += '</div>';
  }
  return [head, body, ''];
}
function invOpenReturn(id) {
  if (!invGuard('sell')) return;
  var s = invFind(invD().sales, id); if (!s) return;
  var body = '<div class="text-[13px] text-slate-500 mb-3">Returned items go back into stock at ' + esc(invLocName(s.locId)) + '. The refund is worked out from the price paid, with any discount shared across the items.</div><div class="space-y-2">';
  s.lines.forEach(function (l, i) {
    var left = l.qty - l.returned; if (left <= 0) return;
    body += '<div class="flex items-center gap-3"><div class="flex-1 min-w-0"><div class="text-[13px] truncate">' + esc(l.name) + '</div><div class="text-[11.5px] text-slate-500">' + left + ' can be returned · ' + invMoney(l.price) + ' each</div></div>' +
      '<input id="invRet' + i + '" type="number" min="0" max="' + left + '" value="0" oninput="invReturnPreview(\'' + s.id + '\')" class="' + FIELD + ' !w-20 text-right tabular-nums"></div>';
  });
  body += '</div><div class="mt-3"><label class="' + LABEL + '">Reason</label><select id="invRetReason" class="' + FIELD + '"><option>Defective</option><option>Wrong item</option><option>Changed mind</option><option>Exchange for another item</option></select></div>' +
    '<div id="invRetPreview" class="mt-3 text-[13.5px] font-medium"></div>';
  openDialog('Return items from ' + s.no, body, dialogButtons('Return and refund', "invSaveReturn('" + s.id + "')"));
  invReturnPreview(id);
}
function invReturnCalc(s) {
  var ratio = s.subtotal ? s.total / s.subtotal : 1, lines = [], refund = 0;
  s.lines.forEach(function (l, i) {
    var el = document.getElementById('invRet' + i); if (!el) return;
    var q = Math.min(l.qty - l.returned, Math.max(0, Math.floor(Number(el.value) || 0)));
    if (q) { lines.push({ idx: i, prodId: l.prodId, qty: q }); refund += q * l.price * ratio; }
  });
  return { lines: lines, refund: invR2(Math.min(refund, s.total - s.refunded)) };
}
function invReturnPreview(id) { var s = invFind(invD().sales, id), c = invReturnCalc(s), el = document.getElementById('invRetPreview'); if (el) el.innerHTML = c.lines.length ? 'Refund ' + invMoney(c.refund) : '<span class="text-slate-500 font-normal">Enter how many of each item came back.</span>'; }
function invSaveReturn(id) {
  if (!invGuard('sell')) return;
  var s = invFind(invD().sales, id), c = invReturnCalc(s);
  if (!c.lines.length) { toast('Enter at least one item to return.', 'red'); return; }
  c.lines.forEach(function (x) { s.lines[x.idx].returned += x.qty; invAddQty(s.locId, x.prodId, x.qty); });
  s.refunded = invR2(s.refunded + c.refund);
  s.returns.push({ at: new Date().toISOString(), by: invMe(), reason: val('invRetReason'), lines: c.lines.map(function (x) { return { prodId: x.prodId, qty: x.qty }; }), refund: c.refund });
  addLog('UPDATE', 'Sale', s.id, s.no + ' return, refund ' + invMoney(c.refund));
  closeDialog(); invSave('Returned. Refund ' + invMoney(c.refund) + '.');
}

/* ---------- Stock ---------- */
function invRenderStock() {
  invActions(invBtn('Count sheet', 'invOpenStockReport()', 'printer') + (invCan('stock') ? invBtn('Adjust count', 'invOpenAdjust()', 'edit') + invBtn('Receive delivery', 'invOpenDelivery()', 'download', true) : ''));
  var low = invActiveProducts().filter(function (p) { return invIsLow(p); }).length;
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' +
    '<div class="flex flex-wrap items-center gap-2">' + invSearch('q', 'Product, SKU or supplier', 'invPaintStock') +
    '<select onchange="invFilter.cat=this.value;invPaintStock()" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px]"><option value="all">Every category</option>' +
    invD().categories.map(function (c) { return '<option value="' + c.id + '"' + (invFilter.cat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
    '<label class="flex items-center gap-2 text-[13px] h-8 px-1 whitespace-nowrap cursor-pointer">' + switchBtn(invFilter.low, 'invFilter.low=!invFilter.low;renderInv()', 'Low stock only') + 'Low stock only <span class="text-slate-400 tabular-nums">' + low + '</span></label>' +
    '</div></div><div id="invStockTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  invPaintStock();
}
function invPaintStock() {
  var el = document.getElementById('invStockTable'); if (!el) return;
  var locs = invScopeLocs(), reoCls = locs.length > 2 ? '2xl:table-cell' : 'md:table-cell';
  var rows = invD().products.filter(function (p) {
    if (invFilter.cat !== 'all' && p.catId !== invFilter.cat) return false;
    if (invFilter.low && !(p.active && invIsLow(p))) return false;
    return invMatch(invFilter.q, p.name + ' ' + p.sku + ' ' + p.supplier + ' ' + invCat(p.catId).name);
  }).sort(function (a, b) { return invCat(a.catId).name.localeCompare(invCat(b.catId).name) || a.name.localeCompare(b.name); });
  if (!rows.length) { el.innerHTML = invEmpty(invFilter.low ? 'Nothing is low on stock.' : 'No products match.'); return; }
  var h = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">Product</th><th class="' + INV_TH + ' hidden 2xl:table-cell">Category</th>' +
    locs.map(function (l) { return '<th class="' + INV_TH + ' text-right whitespace-nowrap" title="' + esc(invLocName(l.id)) + '">' + esc(invHolder(l.id)) + '</th>'; }).join('') +
    (locs.length > 1 ? '<th class="' + INV_TH + ' text-right">Total</th>' : '') + '<th class="' + INV_TH + ' text-right hidden ' + reoCls + '">Reorder at</th><th class="' + INV_TH + ' text-right hidden xl:table-cell !pr-4">Value at cost</th></tr></thead><tbody>';
  var lastCat = null, sum = 0;
  rows.forEach(function (p) {
    if (p.catId !== lastCat) { lastCat = p.catId; h += '<tr><td colspan="' + (locs.length + 5) + '" class="px-4 py-1.5 bg-slate-50 dark:bg-slate-800/50 text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">' + esc(invCat(p.catId).name) + '</td></tr>'; }
    var tot = 0;
    h += '<tr onclick="invOpenProduct(\'' + p.id + '\')" class="' + INV_TR + (p.active ? '' : ' opacity-50') + '"><td class="pl-4 pr-3 py-2.5"><div class="font-medium truncate max-w-[300px]">' + esc(p.name) + '</div><div class="text-[12px] text-slate-500"><span class="font-mono">' + esc(p.sku) + '</span>' + (p.active ? '' : ' · Disabled') + '</div></td>' +
      '<td class="px-3 py-2.5 hidden 2xl:table-cell text-slate-600 dark:text-slate-300 whitespace-nowrap">' + esc(invCat(p.catId).name) + '</td>' +
      locs.map(function (l) { var q = invQty(l.id, p.id); tot += q; var lo = q <= invReorder(p); return '<td class="px-3 py-2.5 text-right tabular-nums ' + (q === 0 ? 'text-red-600 dark:text-red-400 font-semibold' : lo ? 'text-amber-600 dark:text-amber-400 font-semibold' : '') + '">' + q + '</td>'; }).join('');
    sum += tot * p.cost;
    if (locs.length > 1) h += '<td class="px-3 py-2.5 text-right tabular-nums font-semibold">' + tot + '</td>';
    h += '<td class="px-3 py-2.5 text-right tabular-nums text-slate-500 hidden ' + reoCls + '">' + invReorder(p) + '</td><td class="px-3 py-2.5 pr-4 text-right tabular-nums text-slate-600 dark:text-slate-300 hidden xl:table-cell">' + invMoney(tot * p.cost) + '</td></tr>';
  });
  h += '</tbody></table></div><div class="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[12.5px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1"><span>' + rows.length + ' product' + (rows.length === 1 ? '' : 's') + '</span><span>Value at cost ' + invMoney(sum) + '</span>' +
    '<span class="flex items-center gap-1.5">' + statusDot('amber') + 'At or below reorder level, per account</span><span class="flex items-center gap-1.5">' + statusDot('red') + 'Out of stock</span></div>';
  el.innerHTML = h;
}
function invOpenProduct(id) { invOpenDoc = { kind: 'prod', id: id }; openDrawer.apply(null, invProductParts(id)); }
function invProductParts(id) {
  var p = invFind(invD().products, id); if (!p) return ['', '', ''];
  var head = invDocHead(esc(p.name), '<span class="font-mono">' + esc(p.sku) + '</span> · ' + esc(invCat(p.catId).name) + ' · ' + esc(p.supplier), p.active ? '' : statusDot('slate', 'Disabled', true),
    (invCan('stock') ? invBtn('Edit', "invOpenProductForm('" + p.id + "')", 'edit') + invBtn('Receive', "invOpenDelivery('" + p.id + "')", 'download') : '') + (invCan('move') ? invBtn('Request transfer', "invOpenTransferForm('" + p.id + "')", 'arrow') : '') + (invCan('stock') ? invBtn('Adjust', "invOpenAdjust('" + p.id + "')", 'sliders') : ''));
  var body = '<div class="grid grid-cols-3 gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 text-[13px]">' +
    [['Selling price', invMoney(p.price)], ['Cost', invMoney(p.cost)], ['Margin', p.price ? Math.round((p.price - p.cost) / p.price * 100) + '%' : '—']].map(function (x) { return '<div><div class="text-[12px] text-slate-500">' + x[0] + '</div><div class="font-semibold tabular-nums mt-0.5">' + x[1] + '</div></div>'; }).join('') + '</div>';
  body += '<div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800"><div class="text-[13px] font-semibold mb-2">On hand</div>';
  invD().locations.forEach(function (l) {
    var q = invQty(l.id, p.id), lo = q <= invReorder(p);
    body += '<div class="flex items-center justify-between py-1.5 text-[13px]"><span class="flex items-center gap-2">' + icon('user', 'text-slate-400') + esc(invLocName(l.id)) + '</span><span class="tabular-nums font-semibold ' + (q === 0 ? 'text-red-600' : lo ? 'text-amber-600' : '') + '">' + q + '</span></div>';
  });
  body += '<div class="text-[12px] text-slate-500 mt-1">Reorder when an account has ' + invReorder(p) + ' or fewer.</div></div>';
  var mv = invMoves().filter(function (m) { return m.prodId === p.id; }).slice(0, 12);
  body += '<div class="py-3"><div class="px-5 text-[13px] font-semibold mb-1">Recent movements</div>';
  if (!mv.length) body += '<div class="px-5 text-[13px] text-slate-500 py-2">No movements yet.</div>';
  mv.forEach(function (m) {
    body += '<div class="flex items-center gap-3 px-5 py-1.5 text-[13px]"><span class="w-[118px] shrink-0 text-[12px] text-slate-500">' + invWhen(m.at) + '</span><span class="flex-1 min-w-0 truncate">' + esc(m.label) + ' <span class="text-slate-400">· ' + esc(invLocName(m.locId)) + '</span></span>' +
      '<span class="tabular-nums font-medium ' + (m.qty < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400') + '">' + (m.qty > 0 ? '+' : '') + m.qty + '</span></div>';
  });
  return [head, body + '</div>', ''];
}

/* Line editor shared by delivery, transfer, issue and removal forms */
var invFormLines = [];
function invLineEditor(opts) {
  // opts: { locField: id of the location select whose stock caps qty, cost: bool }
  invLineOpts = opts || {};
  return '<div id="invLines"></div><button type="button" onclick="invFormLines.push({prodId:\'\',qty:1});invPaintLines()" class="mt-2 ' + UI.link + '">+ Add another product</button>';
}
var invLineOpts = {};
function invPaintLines() {
  var el = document.getElementById('invLines'); if (!el) return;
  var capLoc = invLineOpts.capLoc ? val(invLineOpts.capLoc) : null;
  el.innerHTML = invFormLines.map(function (l, i) {
    var opts = '<option value="">Choose a product</option>' + invActiveProducts().map(function (p) {
      return '<option value="' + p.id + '"' + (l.prodId === p.id ? ' selected' : '') + '>' + esc(p.name) + (capLoc ? ' (' + invQty(capLoc, p.id) + ' on hand)' : '') + '</option>';
    }).join('');
    return '<div class="flex items-center gap-2 mb-2"><select onchange="invFormLines[' + i + '].prodId=this.value;' + (invLineOpts.cost ? 'invFormLines[' + i + '].cost=invProd(this.value).cost;' : '') + 'invPaintLines()" class="' + FIELD + ' flex-1 min-w-0">' + opts + '</select>' +
      '<input type="number" min="1" value="' + l.qty + '" oninput="invFormLines[' + i + '].qty=this.value" class="' + FIELD + ' !w-20 text-right tabular-nums" aria-label="Quantity">' +
      (invLineOpts.cost ? '<input type="number" min="0" step="0.01" value="' + (l.cost != null ? l.cost : '') + '" oninput="invFormLines[' + i + '].cost=this.value" placeholder="Cost" class="' + FIELD + ' !w-24 text-right tabular-nums" aria-label="Unit cost">' : '') +
      '<button type="button" onclick="invFormLines.splice(' + i + ',1);invPaintLines()" class="w-8 h-8 grid place-items-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Remove line">' + icon('x') + '</button></div>';
  }).join('') || '<div class="text-[13px] text-slate-500">No products yet.</div>';
}
/* Clean lines: merge repeats, drop blanks. capLoc checks stock. Returns null and toasts on error. */
function invReadLines(capLoc) {
  var m = {}, out = [];
  invFormLines.forEach(function (l) {
    var q = Math.floor(Number(l.qty) || 0); if (!l.prodId || q <= 0) return;
    if (!m[l.prodId]) { m[l.prodId] = { prodId: l.prodId, qty: 0, cost: l.cost != null && l.cost !== '' ? Number(l.cost) : invProd(l.prodId).cost }; out.push(m[l.prodId]); }
    m[l.prodId].qty += q;
  });
  if (!out.length) { toast('Add at least one product with a quantity.', 'red'); return null; }
  if (capLoc) for (var i = 0; i < out.length; i++) {
    var have = invQty(capLoc, out[i].prodId);
    if (out[i].qty > have) { toast(invProd(out[i].prodId).name + ': only ' + have + ' at ' + invLocName(capLoc) + '.', 'red'); return null; }
  }
  return out;
}
function invLocOptions(sel, filter) { return invAccOptions(sel, invMyLocs().filter(filter || function () { return true; })); }
function invDefaultLoc() {
  if (!invSeesAll()) return invMyAccId();
  if (invFilter.loc !== 'all') return invFilter.loc;
  return invMyAccId() || invD().locations[0].id;
}

/* Receive a supplier delivery (the PHP "Add stocks" with a DR number) */
function invOpenDelivery(prodId) {
  if (!invGuard('stock')) return;
  invFormLines = [{ prodId: prodId || '', qty: 1, cost: prodId ? invProd(prodId).cost : null }];
  var sup = prodId ? invProd(prodId).supplier : '';
  var suppliers = {}; invD().products.forEach(function (p) { suppliers[p.supplier] = 1; });
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"><div><label class="' + LABEL + '">Receive into</label><select id="invDlLoc" class="' + FIELD + '">' + invLocOptions(invDefaultLoc()) + '</select></div>' +
    '<div><label class="' + LABEL + '">Delivery receipt no.</label><input id="invDlNo" placeholder="Supplier DR number" class="' + FIELD + '"></div>' +
    '<div class="sm:col-span-2"><label class="' + LABEL + '">Supplier</label><input id="invDlSup" list="invSupList" value="' + esc(sup) + '" class="' + FIELD + '"><datalist id="invSupList">' + Object.keys(suppliers).map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist></div></div>' +
    '<div class="' + LABEL + '">Products, quantity and unit cost</div>' + invLineEditor({ cost: true });
  openDialog('Receive delivery', body, dialogButtons('Add to stock', 'invSaveDelivery()'), true);
  invPaintLines();
}
function invSaveDelivery() {
  if (!invGuard('stock')) return;
  var lines = invReadLines(); if (!lines) return;
  var loc = val('invDlLoc'), D = invD();
  var d = { id: uid(), no: val('invDlNo') || invNo('dr', 'DR', 5), locId: loc, supplier: val('invDlSup') || 'Supplier', at: new Date().toISOString(), by: invMe(), lines: lines };
  lines.forEach(function (l) { invAddQty(loc, l.prodId, l.qty); var p = invProd(l.prodId); if (l.cost > 0 && l.cost !== p.cost) p.cost = l.cost; });
  D.deliveries.push(d);
  addLog('CREATE', 'Delivery', d.id, d.no + ' from ' + d.supplier + ' into ' + invLocName(loc) + ', ' + lines.length + ' product' + (lines.length === 1 ? '' : 's'));
  closeDialog(); invSave('Delivery ' + d.no + ' added to ' + invLocName(loc) + '.');
}
/* Count adjustment after a physical count */
function invOpenAdjust(prodId) {
  if (!invGuard('stock')) return;
  var loc = invDefaultLoc();
  var body = '<div class="space-y-3"><div><label class="' + LABEL + '">Account</label><select id="invAdjLoc" onchange="invAdjHint()" class="' + FIELD + '">' + invLocOptions(loc) + '</select></div>' +
    '<div><label class="' + LABEL + '">Product</label><select id="invAdjProd" onchange="invAdjHint()" class="' + FIELD + '"><option value="">Choose a product</option>' + invD().products.map(function (p) { return '<option value="' + p.id + '"' + (p.id === prodId ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
    '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">Counted on the shelf</label><input id="invAdjQty" type="number" min="0" class="' + FIELD + ' tabular-nums"></div><div><label class="' + LABEL + '">In the system</label><div id="invAdjHint" class="h-9 flex items-center text-[13.5px] tabular-nums text-slate-500">—</div></div></div>' +
    '<div><label class="' + LABEL + '">Reason</label><input id="invAdjWhy" placeholder="Monthly count, found in back room…" class="' + FIELD + '"></div></div>';
  openDialog('Adjust stock count', body, dialogButtons('Save count', 'invSaveAdjust()'));
  invAdjHint();
}
function invAdjHint() { var el = document.getElementById('invAdjHint'), p = val('invAdjProd'); if (!el) return; el.textContent = p ? invQty(val('invAdjLoc'), p) : '—'; var q = document.getElementById('invAdjQty'); if (q && p && q.value === '') q.value = invQty(val('invAdjLoc'), p); }
function invSaveAdjust() {
  if (!invGuard('stock')) return;
  var loc = val('invAdjLoc'), prod = val('invAdjProd'), q = Math.floor(Number(val('invAdjQty')));
  if (!prod) { toast('Choose a product.', 'red'); return; }
  if (!(q >= 0)) { toast('Enter the counted quantity.', 'red'); return; }
  var was = invQty(loc, prod), diff = q - was;
  if (!diff) { closeDialog(); toast('Count matches the system. Nothing changed.', 'green'); return; }
  if (!val('invAdjWhy')) { toast('Say why the count changed.', 'red'); return; }
  invAddQty(loc, prod, diff);
  invD().adjustments.push({ id: uid(), no: invNo('adj', 'ADJ'), locId: loc, prodId: prod, qty: diff, from: was, to: q, reason: val('invAdjWhy'), at: new Date().toISOString(), by: invMe() });
  addLog('UPDATE', 'Stock', prod, invProd(prod).name + ' at ' + invLocName(loc) + ': ' + was + ' → ' + q + ' (' + val('invAdjWhy') + ')');
  closeDialog(); invSave('Count saved: ' + (diff > 0 ? '+' : '') + diff + '.');
}

/* ---------- Products ---------- */
function invRenderProducts() {
  invActions(invBtn('Price list', 'invOpenPriceReport()', 'printer') + (isAdmin() ? invBtn('Receipt & tax', 'invOpenSettings()', 'sliders') : '') + (invCan('stock') ? invBtn('Categories', 'invOpenCategories()', 'tag') + invBtn('Add product', 'invOpenProductForm()', 'plus', true) : ''));
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800"><div class="flex flex-wrap items-center gap-2">' + invSearch('prodQ', 'Product, SKU or supplier', 'invPaintProducts') +
    '<select onchange="invFilter.prodCat=this.value;invPaintProducts()" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px]"><option value="all">Every category</option>' +
    invD().categories.map(function (c) { return '<option value="' + c.id + '"' + (invFilter.prodCat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div></div><div id="invProdTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  invPaintProducts();
}
function invPaintProducts() {
  var el = document.getElementById('invProdTable'); if (!el) return;
  var rows = invD().products.filter(function (p) {
    if (invFilter.prodCat !== 'all' && p.catId !== invFilter.prodCat) return false;
    return invMatch(invFilter.prodQ, p.name + ' ' + p.sku + ' ' + p.supplier + ' ' + invCat(p.catId).name);
  }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  if (!rows.length) { el.innerHTML = invEmpty('No products match.'); return; }
  var h = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">Product</th><th class="' + INV_TH + ' hidden md:table-cell">Category</th><th class="' + INV_TH + ' hidden lg:table-cell">Supplier</th>' +
    '<th class="' + INV_TH + ' text-right">Cost</th><th class="' + INV_TH + ' text-right">Price</th><th class="' + INV_TH + ' text-right hidden sm:table-cell">Margin</th><th class="' + INV_TH + ' text-right hidden md:table-cell">On hand</th><th class="' + INV_TH + ' text-center !pr-4">For sale</th></tr></thead><tbody>';
  rows.forEach(function (p) {
    var m = p.price ? Math.round((p.price - p.cost) / p.price * 100) : 0;
    h += '<tr onclick="' + (invCan('stock') ? 'invOpenProductForm' : 'invOpenProduct') + '(\'' + p.id + '\')" class="' + INV_TR + '"><td class="pl-4 pr-3 py-2.5"><div class="font-medium truncate max-w-[300px] ' + (p.active ? '' : 'text-slate-400') + '">' + esc(p.name) + '</div><div class="text-[12px] text-slate-500 font-mono">' + esc(p.sku) + '</div></td>' +
      '<td class="px-3 py-2.5 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(invCat(p.catId).name) + '</td><td class="px-3 py-2.5 hidden lg:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(p.supplier) + '</td>' +
      '<td class="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">' + invMoney(p.cost) + '</td><td class="px-3 py-2.5 text-right tabular-nums font-medium">' + invMoney(p.price) + '</td>' +
      '<td class="px-3 py-2.5 text-right tabular-nums hidden sm:table-cell ' + (m < 15 ? 'text-amber-600' : 'text-slate-600 dark:text-slate-300') + '">' + m + '%</td><td class="px-3 py-2.5 text-right tabular-nums hidden md:table-cell">' + invTotalQty(p.id) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 text-center" onclick="event.stopPropagation()">' + (invCan('stock') ? switchBtn(p.active, "invToggleProduct('" + p.id + "')", 'For sale: ' + p.name) : (p.active ? '<span class="inline-flex text-blue-600" title="For sale">' + icon('check') + '</span>' : '<span class="text-slate-400">Off</span>')) + '</td></tr>';
  });
  el.innerHTML = h + '</tbody></table></div>';
}
function invToggleProduct(id) {
  if (!invGuard('stock')) return;
  var p = invFind(invD().products, id); p.active = !p.active;
  addLog('UPDATE', 'Product', p.id, (p.active ? 'Enabled ' : 'Disabled ') + p.name);
  invSave((p.active ? 'Enabled ' : 'Disabled ') + p.name + '.');
}
function invOpenProductForm(id) {
  if (!invGuard('stock')) return;
  var p = id ? invFind(invD().products, id) : { name: '', sku: 'PCB-' + (1001 + invD().seq.sku), catId: invD().categories[0].id, supplier: '', cost: '', price: '', reorder: INV_LOW_DEFAULT, active: true };
  if (drawerIsOpen()) closeDrawer();
  var f = function (lbl, idn, v, type, extra) { return '<div' + (extra || '') + '><label class="' + LABEL + '">' + lbl + '</label><input id="' + idn + '" ' + (type ? 'type="' + type + '" step="any" min="0"' : '') + ' value="' + esc(v) + '" class="' + FIELD + (type ? ' tabular-nums' : '') + '"></div>'; };
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' + f('Product name', 'invPfName', p.name, '', ' class="sm:col-span-2"') + f('SKU', 'invPfSku', p.sku) +
    '<div><label class="' + LABEL + '">Category</label><select id="invPfCat" class="' + FIELD + '">' + invD().categories.map(function (c) { return '<option value="' + c.id + '"' + (c.id === p.catId ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>' +
    f('Supplier', 'invPfSup', p.supplier, '', ' class="sm:col-span-2"') + f('Cost (₱)', 'invPfCost', p.cost, 'number') + f('Selling price (₱, VAT included)', 'invPfPrice', p.price, 'number') +
    f('Reorder at (per account)', 'invPfReorder', p.reorder, 'number') + '</div>';
  openDialog(id ? 'Edit ' + p.name : 'Add product', body, dialogButtons(id ? 'Save' : 'Add product', "invSaveProduct('" + (id || '') + "')"), true);
}
function invSaveProduct(id) {
  if (!invGuard('stock')) return;
  var name = val('invPfName'), cost = Number(val('invPfCost')), price = Number(val('invPfPrice'));
  if (!name) { toast('Enter a product name.', 'red'); return; }
  if (!(price > 0)) { toast('Enter a selling price.', 'red'); return; }
  var sku = val('invPfSku'), D = invD();
  if (D.products.some(function (x) { return x.sku.toLowerCase() === sku.toLowerCase() && x.id !== id; })) { toast('Another product already uses SKU ' + sku + '.', 'red'); return; }
  var p = id ? invFind(D.products, id) : { id: uid(), active: true, createdAt: today() };
  p.name = name; p.sku = sku || 'PCB-' + (1001 + D.seq.sku); p.catId = val('invPfCat'); p.supplier = val('invPfSup') || '—'; p.cost = cost >= 0 ? cost : 0; p.price = price;
  p.reorder = Math.max(0, Math.floor(Number(val('invPfReorder')) || 0));
  if (!id) { D.products.push(p); D.seq.sku++; }
  if (p.cost > p.price) toast('Heads up: cost is higher than the selling price.', 'red');
  addLog(id ? 'UPDATE' : 'CREATE', 'Product', p.id, (id ? 'Updated ' : 'Added ') + p.name + ' · ' + invMoney(p.price));
  closeDialog(); invSave(id ? 'Saved.' : p.name + ' added. Receive a delivery to put it in stock.');
}
function invOpenCategories() {
  if (!invGuard('stock')) return;
  var D = invD(), used = {}; D.products.forEach(function (p) { used[p.catId] = (used[p.catId] || 0) + 1; });
  var body = '<div class="space-y-2">' + D.categories.map(function (c) {
    return '<div class="flex items-center gap-2"><input value="' + esc(c.name) + '" onchange="invRenameCat(\'' + c.id + '\',this.value)" class="' + FIELD + ' flex-1"><span class="text-[12px] text-slate-500 w-20 text-right">' + (used[c.id] || 0) + ' product' + (used[c.id] === 1 ? '' : 's') + '</span>' +
      '<button onclick="invDeleteCat(\'' + c.id + '\')" ' + (used[c.id] ? 'disabled title="Move its products first"' : '') + ' class="w-8 h-8 grid place-items-center rounded-md ' + (used[c.id] ? 'text-slate-300 dark:text-slate-700' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800') + '" aria-label="Delete ' + esc(c.name) + '">' + icon('x') + '</button></div>';
  }).join('') + '</div><div class="flex gap-2 mt-4"><input id="invNewCat" placeholder="New category" class="' + FIELD + '" onkeydown="if(event.key===\'Enter\')invAddCat()">' + invBtn('Add', 'invAddCat()', 'plus') + '</div>';
  openDialog('Categories', body, '<button onclick="closeDialog()" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">Done</button>');
}
function invAddCat() { if (!invGuard('stock')) return; var n = val('invNewCat'); if (!n) return; invD().categories.push({ id: uid(), name: n }); addLog('CREATE', 'Category', '', 'Added category ' + n); saveState(); invOpenCategories(); renderInv(); }
function invRenameCat(id, n) { if (!invGuard('stock')) return; n = String(n || '').trim(); if (!n) return; var c = invFind(invD().categories, id); addLog('UPDATE', 'Category', id, c.name + ' → ' + n); c.name = n; saveState(); renderInv(); toast('Renamed.', 'green'); }
async function invDeleteCat(id) {
  if (!invGuard('stock')) return;
  var c = invFind(invD().categories, id);
  if (invD().products.some(function (p) { return p.catId === id; })) return;
  if (!(await confirmDialog('Delete ' + c.name + '?', 'No products use it.'))) return;
  invD().categories = invD().categories.filter(function (x) { return x.id !== id; });
  addLog('DELETE', 'Category', id, 'Deleted category ' + c.name); saveState(); invOpenCategories(); renderInv();
}
function invOpenSettings() {
  if (!requireAdmin()) return;
  var S = invD().settings;
  var body = '<div class="space-y-3"><div><label class="' + LABEL + '">Name on receipts</label><input id="invSetName" value="' + esc(S.storeName) + '" class="' + FIELD + '"></div>' +
    '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">VAT reg. TIN</label><input id="invSetTin" value="' + esc(S.tin) + '" class="' + FIELD + '"></div><div><label class="' + LABEL + '">VAT rate (%)</label><input id="invSetVat" type="number" min="0" max="30" value="' + S.vatRate + '" class="' + FIELD + '"></div></div>' +
    '<div><label class="' + LABEL + '">Receipt footer</label><textarea id="invSetFoot" rows="3" class="' + FIELD_AREA + '">' + esc(S.footer) + '</textarea></div>' +
    '<div class="text-[12.5px] text-slate-500">Prices are VAT-inclusive, as in the PHP system: VAT is worked out of each total.</div></div>';
  openDialog('Receipt and tax', body, dialogButtons('Save', 'invSaveSettings()'));
}
function invSaveSettings() {
  if (!requireAdmin()) return;
  var S = invD().settings, v = Number(val('invSetVat'));
  if (!(v >= 0 && v <= 30)) { toast('VAT rate must be between 0 and 30.', 'red'); return; }
  S.storeName = val('invSetName') || S.storeName; S.tin = val('invSetTin'); S.vatRate = v; S.footer = val('invSetFoot');
  addLog('UPDATE', 'Settings', '', 'Inventory receipt and tax settings'); closeDialog(); invSave('Saved.');
}

/* ---------- Transfers (the PHP stock requests) ----------
   Stock moves between people's accounts, in the same branch or across
   branches. The person asked (or an admin) approves and decides how many
   to send; the stock leaves their account then. The person who asked can
   change or cancel the request until it is approved, and marks it received
   when it arrives, which adds it to their account. */
function invScopedTransfers() { return invD().transfers.filter(function (t) { return invInScope(t.fromLocId) || invInScope(t.toLocId); }); }
function invAccCell(id) {
  var me = invMyAccId() === id;
  return '<div class="font-medium whitespace-nowrap">' + esc(invHolder(id)) + (me ? ' <span class="text-slate-400 font-normal">(you)</span>' : '') + '</div><div class="text-[12px] text-slate-500 whitespace-nowrap">' + esc(invAccBranch(id) || '—') + '</div>';
}
function invRenderTransfers() {
  invActions(invCan('move') ? invBtn('Request stock', 'invOpenTransferForm()', 'plus', true) : '');
  var all = invScopedTransfers(), c = { all: all.length };
  all.forEach(function (t) { c[t.status] = (c[t.status] || 0) + 1; });
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' +
    invTabs('trTab', [['pending', 'Needs approval'], ['approved', 'In transit'], ['received', 'Received'], ['denied', 'Denied'], ['all', 'All']], c) + '</div><div id="invTrTable"></div></div>';
  h = demoNote('Each person holds their own stock. Ask anyone, in your branch or another, for stock. The person you ask approves and can change how many to send; it leaves their stock then, and lands in yours when you mark it received.') + h;
  document.getElementById('contentInner').innerHTML = h;
  var rows = all.filter(function (t) { return invFilter.trTab === 'all' || t.status === invFilter.trTab || (invFilter.trTab === 'denied' && t.status === 'cancelled'); }).sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });
  var el = document.getElementById('invTrTable');
  if (!rows.length) { el.innerHTML = invEmpty('Nothing here.'); return; }
  var tbl = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">Request</th><th class="' + INV_TH + '">From</th><th class="' + INV_TH + '">To</th><th class="' + INV_TH + ' hidden xl:table-cell">Items</th><th class="' + INV_TH + ' !pr-4">Status</th></tr></thead><tbody>';
  rows.forEach(function (t) {
    var st = INV_TR_STATUS[t.status], mode = invTrMode(t);
    var me = invMyAccId(), yours = mode === 'give' && me === t.fromLocId ? 'Waiting on you' : mode === 'receive' && me === t.toLocId ? 'Mark it received' : '';
    tbl += '<tr onclick="invOpenTransfer(\'' + t.id + '\')" class="' + INV_TR + '"><td class="pl-4 pr-3 py-2.5 whitespace-nowrap"><div class="font-mono text-[12.5px]">' + esc(t.no) + '</div><div class="text-[12px] text-slate-500">' + invWhen(t.createdAt) + '</div></td>' +
      '<td class="px-3 py-2.5">' + invAccCell(t.fromLocId) + '</td><td class="px-3 py-2.5">' + invAccCell(t.toLocId) + '</td>' +
      '<td class="px-3 py-2.5 hidden xl:table-cell text-slate-600 dark:text-slate-300 max-w-[300px] truncate">' + esc(invItemsText(t.lines)) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 whitespace-nowrap">' + statusDot(st.color, st.label) + (yours ? '<div class="text-[12px] font-medium text-blue-700 dark:text-blue-300 mt-0.5">' + yours + '</div>' : '') + '</td></tr>';
  });
  el.innerHTML = tbl + '</tbody></table></div>';
}
function invOpenTransferForm(prodId) {
  if (!invGuard('move')) return;
  if (drawerIsOpen()) closeDrawer();
  var L = invD().locations, mine = invMyAccId();
  var to = invSeesAll() ? (invFilter.loc !== 'all' ? invFilter.loc : (mine || L[0].id)) : mine;
  var from = (L.filter(function (l) { return l.id !== to; })[0] || L[0]).id;
  invFormLines = [{ prodId: prodId || '', qty: 1 }];
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"><div><label class="' + LABEL + '">Stock for</label><select id="invTrTo" class="' + FIELD + '">' + invLocOptions(to) + '</select></div>' +
    '<div><label class="' + LABEL + '">Ask</label><select id="invTrFrom" onchange="invPaintLines()" class="' + FIELD + '">' + invAccOptions(from) + '</select></div></div>' +
    '<div class="' + LABEL + '">Products and quantity (stock shown is what the person you ask has)</div>' + invLineEditor({ capLoc: 'invTrFrom' }) +
    '<div class="mt-3"><label class="' + LABEL + '">Note</label><input id="invTrNote" placeholder="Optional" class="' + FIELD + '"></div>';
  openDialog('Request stock', body, dialogButtons('Send request', 'invSaveTransfer()'), true);
  invPaintLines();
}
function invSaveTransfer() {
  if (!invGuard('move')) return;
  var from = val('invTrFrom'), to = val('invTrTo');
  if (from === to) { toast('Pick someone else to ask.', 'red'); return; }
  if (!invHolds(to)) { toast('You can only ask for stock for your own account.', 'red'); return; }
  var lines = invReadLines(); if (!lines) return;
  var t = { id: uid(), no: invNo('tr', 'TR'), fromLocId: from, toLocId: to, lines: lines.map(function (l) { return { prodId: l.prodId, qty: l.qty, given: 0 }; }), status: 'pending', note: val('invTrNote'), requestedBy: invMe(), createdAt: new Date().toISOString() };
  invD().transfers.push(t);
  addLog('CREATE', 'Transfer', t.id, t.no + ': ' + invLocName(to) + ' asks ' + invLocName(from) + ' for ' + invItemsText(t.lines));
  closeDialog(); invFilter.trTab = 'pending'; invSave('Request ' + t.no + ' sent to ' + invHolder(from) + '.');
}
/* What the signed-in person can do with a transfer:
   give (the one asked approves), ask (the requester edits), receive, or view. */
function invTrMode(t) {
  if (!invCan('move')) return 'view';
  if (t.status === 'pending') { if (invHolds(t.fromLocId)) return 'give'; if (invHolds(t.toLocId)) return 'ask'; }
  if (t.status === 'approved' && invHolds(t.toLocId)) return 'receive';
  return 'view';
}
function invTrParty(id, role) {
  var l = invLoc(id);
  return '<div class="min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5"><div class="text-[11px] font-semibold uppercase tracking-[.06em] text-slate-500 mb-1.5">' + role + '</div>' +
    '<div class="flex items-center gap-2.5 min-w-0">' + avatar(invHolder(id), 30) + '<div class="min-w-0"><div class="text-[13.5px] font-semibold truncate">' + esc(invHolder(id)) + (invMyAccId() === id ? ' <span class="font-normal text-slate-400">(you)</span>' : '') + '</div>' +
    '<div class="text-[12px] text-slate-500 truncate">' + esc(invAccBranch(id) || 'No branch') + '</div></div></div></div>';
}
function invOpenTransfer(id) {
  var t = invFind(invD().transfers, id); if (!t) return;
  if (drawerIsOpen()) closeDrawer();
  invOpenDoc = null;
  var mode = invTrMode(t), st = INV_TR_STATUS[t.status], NUM = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap';
  var me = invMyAccId(), giverMe = me === t.fromLocId, askerMe = me === t.toLocId, first = function (id) { return esc(invHolder(id).split(' ')[0]); };
  var inp = function (i, v, max) { return '<input id="invTq' + i + '" type="number" min="0"' + (max != null ? ' max="' + max + '"' : '') + ' value="' + v + '" oninput="invTrTotal()" class="' + FIELD + ' !w-20 !h-8 !py-0 text-right tabular-nums ml-auto" aria-label="Quantity">'; };
  var cols = mode === 'give' ? ['Asked', giverMe ? 'You have' : first(t.fromLocId) + ' has', 'Send'] : mode === 'ask' ? [first(t.fromLocId) + ' has', 'Ask for'] : ['Asked', 'Sent'];
  var body = '<div class="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 mb-4">' + invTrParty(t.fromLocId, 'Sends') +
    '<div class="hidden sm:grid place-items-center text-slate-400">' + icon('swap') + '</div>' + invTrParty(t.toLocId, 'Asked for it') + '</div>' +
    '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] mb-3">' + statusDot(st.color, st.label) + '<span class="text-slate-500">Asked by ' + esc(t.requestedBy) + ' · ' + invWhen(t.createdAt) + '</span></div>' +
    (t.note ? '<div class="text-[13px] rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2 mb-3"><span class="text-slate-500">Note:</span> ' + esc(t.note) + '</div>' : '') +
    '<div class="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"><table class="w-full text-[13px]"><thead class="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">Product</th>' +
    cols.map(function (c) { return '<th class="' + INV_TH + ' text-right">' + c + '</th>'; }).join('') + '</tr></thead><tbody>';
  t.lines.forEach(function (l, i) {
    var p = invProd(l.prodId), have = invQty(t.fromLocId, l.prodId);
    body += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><td class="pl-4 pr-3 py-2.5"><div class="font-medium">' + esc(p.name) + '</div><div class="text-[12px] text-slate-500 font-mono">' + esc(p.sku) + '</div></td>';
    if (mode === 'give') body += '<td class="' + NUM + '">' + l.qty + '</td><td class="' + NUM + (have < l.qty ? ' text-amber-600' : '') + '">' + have + '</td><td class="px-3 py-2 pr-4">' + inp(i, Math.min(l.qty, have), have) + '</td>';
    else if (mode === 'ask') body += '<td class="' + NUM + '">' + have + '</td><td class="px-3 py-2 pr-4">' + inp(i, l.qty) + '</td>';
    else body += '<td class="' + NUM + '">' + l.qty + '</td><td class="' + NUM + ' pr-4">' + (t.status === 'pending' || t.status === 'denied' || t.status === 'cancelled' ? '<span class="text-slate-400">—</span>' : l.given < l.qty ? '<span class="text-amber-600">' + l.given + '</span>' : l.given) + '</td>';
    body += '</tr>';
  });
  body += '</tbody></table></div>';
  if (mode === 'give') body += '<div class="text-[12.5px] text-slate-500 mt-3">Change any quantity, or set it to 0 to leave a product out. What is sent leaves ' + (giverMe ? 'your stock' : esc(invHolder(t.fromLocId)) + '\'s stock') + ' now and lands in ' + esc(invHolder(t.toLocId)) + '\'s when they mark it received. <span id="invTrSum" class="font-medium text-slate-700 dark:text-slate-200"></span></div>';
  if (mode === 'ask') body += '<div class="text-[12.5px] text-slate-500 mt-3">You can change the quantities until ' + esc(invHolder(t.fromLocId)) + ' approves. Set one to 0 to drop it. <span id="invTrSum" class="font-medium text-slate-700 dark:text-slate-200"></span></div>';
  var hist = [];
  if (t.editedAt) hist.push('Changed by ' + esc(t.editedBy) + ', ' + invWhen(t.editedAt));
  if (t.decidedAt) hist.push((t.status === 'denied' ? 'Denied' : t.status === 'cancelled' ? 'Cancelled' : 'Approved') + ' by ' + esc(t.decidedBy) + ', ' + invWhen(t.decidedAt));
  if (t.receivedAt) hist.push('Received by ' + esc(t.receivedBy || t.requestedBy) + ', ' + invWhen(t.receivedAt));
  if (hist.length) body += '<div class="text-[12.5px] text-slate-500 mt-3 space-y-0.5">' + hist.map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>';
  var B = function (label, fn, kind, left) { return '<button onclick="' + fn + '" class="' + UI.btn + ' ' + (kind === 'primary' ? UI.primary : UI.ghost) + ' !h-8 !px-3' + (kind === 'danger' ? ' !text-red-600 dark:!text-red-400' : '') + (left ? ' mr-auto' : '') + '">' + esc(label) + '</button>'; };
  var foot = mode === 'give' ? B('Deny', "invDenyTransfer('" + t.id + "')", 'danger', true) + B('Close', 'closeDialog()') + B('Approve and send', "invSaveApprove('" + t.id + "')", 'primary') :
    mode === 'ask' ? B('Cancel request', "invCancelTransfer('" + t.id + "')", 'danger', true) + B('Close', 'closeDialog()') + B('Save changes', "invSaveTransferEdit('" + t.id + "')", 'primary') :
    mode === 'receive' ? B('Close', 'closeDialog()') + B('Mark received', "invReceiveTransfer('" + t.id + "')", 'primary') : B('Close', 'closeDialog()');
  openDialog(t.no + ' · ' + (mode === 'give' ? (giverMe ? 'Request for you' : 'Request to ' + invHolder(t.fromLocId)) : mode === 'ask' && askerMe ? 'Your request' : 'Stock request'), body, foot, true);
  invTrTotal();
}
function invTrTotal() {
  var el = document.getElementById('invTrSum'); if (!el) return;
  var n = 0, i = 0, f; while ((f = document.getElementById('invTq' + i))) { n += Math.max(0, Math.floor(Number(f.value) || 0)); i++; }
  el.textContent = n + ' item' + (n === 1 ? '' : 's') + ' in all.';
}
function invTrReadQty(t, cap) {
  var out = [];
  for (var i = 0; i < t.lines.length; i++) {
    var q = Math.max(0, Math.floor(Number(val('invTq' + i)) || 0));
    if (cap) { var have = invQty(t.fromLocId, t.lines[i].prodId); if (q > have) { toast(invProd(t.lines[i].prodId).name + ': only ' + have + ' in ' + invHolder(t.fromLocId) + '\'s stock.', 'red'); return null; } }
    out.push(q);
  }
  return out;
}
function invTrCheck(t, side, what) {
  if (!t || t.status !== (what === 'receive' ? 'approved' : 'pending')) { toast('This request has already moved on.', 'red'); closeDialog(); renderInv(); return false; }
  var loc = side === 'from' ? t.fromLocId : t.toLocId;
  if (!invHolds(loc)) { toast('Only ' + invHolder(loc) + ' or an admin can ' + what + ' this.', 'red'); return false; }
  return true;
}
function invSaveApprove(id) {
  if (!invGuard('move')) return;
  var t = invFind(invD().transfers, id); if (!invTrCheck(t, 'from', 'approve')) return;
  var q = invTrReadQty(t, true); if (!q) return;
  var total = q.reduce(function (a, b) { return a + b; }, 0);
  if (!total) { toast('Send at least one item, or deny the request.', 'red'); return; }
  t.lines.forEach(function (l, i) { l.given = q[i]; invAddQty(t.fromLocId, l.prodId, -l.given); });
  t.status = 'approved'; t.decidedBy = invMe(); t.decidedAt = new Date().toISOString();
  addLog('UPDATE', 'Transfer', t.id, t.no + ' approved, ' + total + ' item' + (total === 1 ? '' : 's') + ' sent from ' + invLocName(t.fromLocId) + ' to ' + invLocName(t.toLocId));
  closeDialog(); invSave(t.no + ' approved. ' + total + ' item' + (total === 1 ? '' : 's') + ' on the way to ' + invHolder(t.toLocId) + '.');
}
function invSaveTransferEdit(id) {
  if (!invGuard('move')) return;
  var t = invFind(invD().transfers, id); if (!invTrCheck(t, 'to', 'change')) return;
  var q = invTrReadQty(t, false); if (!q) return;
  if (!q.some(function (x) { return x > 0; })) { toast('Ask for at least one item, or cancel the request.', 'red'); return; }
  var was = invItemsText(t.lines);
  t.lines = t.lines.map(function (l, i) { return { prodId: l.prodId, qty: q[i], given: 0 }; }).filter(function (l) { return l.qty > 0; });
  t.editedBy = invMe(); t.editedAt = new Date().toISOString();
  addLog('UPDATE', 'Transfer', t.id, t.no + ' changed: ' + was + ' → ' + invItemsText(t.lines));
  closeDialog(); invSave(t.no + ' updated.');
}
async function invCancelTransfer(id) {
  if (!invGuard('move')) return;
  var t = invFind(invD().transfers, id); if (!invTrCheck(t, 'to', 'cancel')) return;
  if (!(await confirmDialog('Cancel ' + t.no + '?', invHolder(t.fromLocId) + ' will no longer see it as waiting. No stock moves.', { danger: true, confirmText: 'Cancel request' }))) return;
  t.status = 'cancelled'; t.decidedBy = invMe(); t.decidedAt = new Date().toISOString();
  addLog('UPDATE', 'Transfer', t.id, t.no + ' cancelled');
  closeDialog(); invSave(t.no + ' cancelled.');
}
async function invDenyTransfer(id) {
  if (!invGuard('move')) return;
  var t = invFind(invD().transfers, id); if (!invTrCheck(t, 'from', 'deny')) return;
  if (!(await confirmDialog('Deny ' + t.no + '?', invHolder(t.toLocId) + ' will see that the request was denied. No stock moves.', { danger: true, confirmText: 'Deny' }))) return;
  t.status = 'denied'; t.decidedBy = invMe(); t.decidedAt = new Date().toISOString();
  addLog('UPDATE', 'Transfer', t.id, t.no + ' denied');
  closeDialog(); invSave(t.no + ' denied.');
}
function invReceiveTransfer(id) {
  if (!invGuard('move')) return;
  var t = invFind(invD().transfers, id); if (!invTrCheck(t, 'to', 'receive')) return;
  t.lines.forEach(function (l) { invAddQty(t.toLocId, l.prodId, l.given); });
  t.status = 'received'; t.receivedAt = new Date().toISOString(); t.receivedBy = invMe();
  addLog('UPDATE', 'Transfer', t.id, t.no + ' received by ' + invLocName(t.toLocId));
  closeDialog(); invSave(t.no + ' received. Stock added to ' + invHolder(t.toLocId) + '.');
}

/* ---------- Issued to staff (the PHP "area" dispatch) ---------- */
function invIssueOut(x) { return x.lines.reduce(function (a, l) { return a + l.qty - l.returned; }, 0); }
function invRenderIssued() {
  invActions(invBtn('Report', 'invOpenIssueReport()', 'printer') + (invCan('move') ? invBtn('Issue materials', 'invOpenIssueForm()', 'plus', true) : ''));
  var all = invD().issues.filter(function (x) { return invInScope(x.locId); }), c = { all: all.length, out: 0, closed: 0 };
  all.forEach(function (x) { c[x.status]++; });
  var h = demoNote('Materials a technician takes out for installs or repairs. Record what comes back; when the job is done, close it and the rest counts as used.') +
    '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' + invTabs('isTab', [['out', 'Out'], ['closed', 'Closed'], ['all', 'All']], c) + '</div><div id="invIsTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  var rows = all.filter(function (x) { return invFilter.isTab === 'all' || x.status === invFilter.isTab; }).sort(function (a, b) { return b.at.localeCompare(a.at); });
  var el = document.getElementById('invIsTable');
  if (!rows.length) { el.innerHTML = invEmpty('Nothing here.'); return; }
  var tbl = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">Issue</th><th class="' + INV_TH + '">Staff</th><th class="' + INV_TH + ' hidden lg:table-cell">Job</th><th class="' + INV_TH + ' hidden md:table-cell">From</th><th class="' + INV_TH + ' hidden lg:table-cell">Items</th><th class="' + INV_TH + ' !pr-4">Status</th></tr></thead><tbody>';
  rows.forEach(function (x) {
    var d = invDaysSince(x.at);
    tbl += '<tr onclick="invOpenIssue(\'' + x.id + '\')" class="' + INV_TR + '"><td class="pl-4 pr-3 py-2.5 whitespace-nowrap"><div class="font-mono text-[12.5px]">' + esc(x.no) + '</div><div class="text-[12px] text-slate-500">' + invWhen(x.at) + '</div></td>' +
      '<td class="px-3 py-2.5"><div class="flex items-center gap-2">' + avatar(x.staff, 24) + '<span class="truncate">' + esc(x.staff) + '</span></div></td><td class="px-3 py-2.5 hidden lg:table-cell text-slate-600 dark:text-slate-300 max-w-[220px] truncate">' + esc(x.job || '—') + '</td>' +
      '<td class="px-3 py-2.5 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(invLocName(x.locId)) + '</td><td class="px-3 py-2.5 hidden lg:table-cell text-slate-600 dark:text-slate-300 max-w-[240px] truncate">' + esc(invItemsText(x.lines)) + '</td>' +
      '<td class="px-3 py-2.5 pr-4 whitespace-nowrap">' + (x.status === 'out' ? statusDot(d > 3 ? 'red' : 'purple', 'Out · ' + (d ? d + 'd' : 'today')) : statusDot('emerald', 'Closed')) + '</td></tr>';
  });
  el.innerHTML = tbl + '</tbody></table></div>';
}
function invOpenIssueForm() {
  if (!invGuard('move')) return;
  var staff = state.employees.filter(function (e) { return e.status !== 'archived' && e.status !== 'inactive'; });
  invFormLines = [{ prodId: '', qty: 1 }];
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"><div><label class="' + LABEL + '">Take from</label><select id="invIsLoc" onchange="invPaintLines()" class="' + FIELD + '">' + invLocOptions(invDefaultLoc()) + '</select></div>' +
    '<div><label class="' + LABEL + '">Issued to</label><input id="invIsStaff" list="invStaffList" placeholder="Name of the technician" class="' + FIELD + '"><datalist id="invStaffList">' + staff.map(function (e) { return '<option value="' + esc(e.name) + '">' + esc(e.position || '') + '</option>'; }).join('') + '</datalist></div>' +
    '<div class="sm:col-span-2"><label class="' + LABEL + '">Job or ticket</label><input id="invIsJob" placeholder="e.g. Fiber install, ACC-10012" class="' + FIELD + '"></div></div>' +
    '<div class="' + LABEL + '">Products and quantity</div>' + invLineEditor({ capLoc: 'invIsLoc' });
  openDialog('Issue materials', body, dialogButtons('Issue', 'invSaveIssue()'), true);
  invPaintLines();
}
function invSaveIssue() {
  if (!invGuard('move')) return;
  var loc = val('invIsLoc'), who = val('invIsStaff');
  if (!who) { toast('Who is taking the materials?', 'red'); return; }
  var lines = invReadLines(loc); if (!lines) return;
  var x = { id: uid(), no: invNo('is', 'IS'), locId: loc, staff: who, job: val('invIsJob'), at: new Date().toISOString(), by: invMe(), status: 'out', lines: lines.map(function (l) { return { prodId: l.prodId, qty: l.qty, returned: 0 }; }), returns: [] };
  x.lines.forEach(function (l) { invAddQty(loc, l.prodId, -l.qty); });
  invD().issues.push(x);
  addLog('CREATE', 'Issue', x.id, x.no + ': ' + invItemsText(x.lines) + ' issued to ' + who + ' from ' + invLocName(loc));
  closeDialog(); invFilter.isTab = 'out'; invSave(x.no + ' issued to ' + who + '.');
}
function invOpenIssue(id) { invOpenDoc = { kind: 'is', id: id }; openDrawer.apply(null, invIssueParts(id)); }
function invIssueParts(id) {
  var x = invFind(invD().issues, id); if (!x) return ['', '', ''];
  var head = invDocHead(esc(x.no) + ' · ' + esc(x.staff), esc(x.job || 'No job noted') + ' · from ' + esc(invLocName(x.locId)) + ' · ' + invWhen(x.at), x.status === 'out' ? statusDot('purple', 'Out') : statusDot('emerald', 'Closed'),
    x.status === 'out' && invCan('move') ? invBtn('Record return', "invOpenIssueReturn('" + x.id + "',false)", 'arrow') + invBtn('Close job', "invOpenIssueReturn('" + x.id + "',true)", 'check', true) : '');
  var body = '<div class="py-2">' + invLinesTable(x.lines, [
    { label: 'Issued', cell: function (l) { return l.qty; } }, { label: 'Returned', cell: function (l) { return l.returned || '—'; } },
    { label: x.status === 'out' ? 'Still out' : 'Used', cell: function (l) { return l.qty - l.returned; } }
  ]) + '</div>';
  if (x.returns.length) body += '<div class="px-5 py-3 text-[12.5px] text-slate-500 space-y-1 border-t border-slate-200 dark:border-slate-800">' + x.returns.map(function (r) { return '<div>' + invWhen(r.at) + ' · ' + esc(r.by) + ' took back ' + r.lines.map(function (l) { return l.qty + ' × ' + esc(invProd(l.prodId).name); }).join(', ') + '</div>'; }).join('') + '</div>';
  return [head, body, ''];
}
function invOpenIssueReturn(id, close) {
  if (!invGuard('move')) return;
  var x = invFind(invD().issues, id);
  var body = '<div class="text-[13px] text-slate-500 mb-3">' + (close ? 'Enter what came back unused. Everything else is counted as used on the job, and the issue closes.' : 'Enter what came back. It goes back into stock at ' + esc(invLocName(x.locId)) + '.') + '</div><div class="space-y-2">' +
    x.lines.map(function (l, i) {
      var left = l.qty - l.returned;
      return '<div class="flex items-center gap-3"><div class="flex-1 min-w-0"><div class="text-[13px] truncate">' + esc(invProd(l.prodId).name) + '</div><div class="text-[11.5px] text-slate-500">' + left + ' still out</div></div>' +
        '<input id="invIr' + i + '" type="number" min="0" max="' + left + '" value="0" ' + (left ? '' : 'disabled') + ' class="' + FIELD + ' !w-20 text-right tabular-nums" aria-label="Returned"></div>';
    }).join('') + '</div>';
  openDialog((close ? 'Close ' : 'Return to stock, ') + x.no, body, dialogButtons(close ? 'Close job' : 'Save return', "invSaveIssueReturn('" + id + "'," + close + ")"));
}
function invSaveIssueReturn(id, close) {
  if (!invGuard('move')) return;
  var x = invFind(invD().issues, id), back = [];
  x.lines.forEach(function (l, i) { var q = Math.min(l.qty - l.returned, Math.max(0, Math.floor(Number(val('invIr' + i)) || 0))); if (q) back.push({ l: l, q: q }); });
  if (!back.length && !close) { toast('Enter at least one returned item.', 'red'); return; }
  back.forEach(function (b) { b.l.returned += b.q; invAddQty(x.locId, b.l.prodId, b.q); });
  if (back.length) x.returns.push({ at: new Date().toISOString(), by: invMe(), lines: back.map(function (b) { return { prodId: b.l.prodId, qty: b.q }; }) });
  if (close) { x.status = 'closed'; x.closedAt = new Date().toISOString(); }
  addLog('UPDATE', 'Issue', x.id, x.no + (back.length ? ': ' + back.reduce(function (a, b) { return a + b.q; }, 0) + ' returned to stock' : '') + (close ? ', closed' : ''));
  closeDialog(); invSave(close ? x.no + ' closed.' : 'Return saved.');
}

/* ---------- Defects: removals (admin approves) and supplier returns ---------- */
function invRenderDefects() {
  var rem = invD().removals.filter(function (x) { return invInScope(x.locId); }), sr = invD().supplierReturns.filter(function (x) { return invInScope(x.locId); });
  invActions(invFilter.defTab === 'removals' ? (invCan('move') ? invBtn('Report defective stock', 'invOpenRemovalForm()', 'plus', true) : '') : (invCan('stock') ? invBtn('Return to supplier', 'invOpenSupplierReturn()', 'plus', true) : ''));
  var c = { removals: rem.filter(function (x) { return x.status === 'pending'; }).length, supplier: sr.filter(function (x) { return x.status !== 'replaced'; }).length };
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">' + invTabs('defTab', [['removals', 'Removals'], ['supplier', 'Supplier returns']], c) + '</div>';
  var tbl = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr>';
  if (invFilter.defTab === 'removals') {
    h = demoNote('Stock that cannot be sold comes off the books only when an admin approves the removal.' + (isAdmin() ? '' : ' You can report it; an admin decides.')) + h;
    var rows = rem.sort(function (a, b) { return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.at.localeCompare(a.at); });
    tbl += '<th class="' + INV_TH + ' !pl-4">Removal</th><th class="' + INV_TH + '">Items</th><th class="' + INV_TH + ' hidden md:table-cell">Account</th><th class="' + INV_TH + ' hidden lg:table-cell">Reason</th><th class="' + INV_TH + '">Status</th><th class="' + INV_TH + ' text-right !pr-4"></th></tr></thead><tbody>';
    rows.forEach(function (x) {
      var st = x.status === 'pending' ? statusDot('amber', 'Waiting for admin') : x.status === 'approved' ? statusDot('emerald', 'Removed') : statusDot('slate', 'Denied');
      tbl += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><td class="pl-4 pr-3 py-2.5 whitespace-nowrap"><div class="font-mono text-[12.5px]">' + esc(x.no) + '</div><div class="text-[12px] text-slate-500">' + invWhen(x.at) + ' · ' + esc(x.requestedBy) + '</div></td>' +
        '<td class="px-3 py-2.5 max-w-[260px]"><div class="truncate">' + esc(invItemsText(x.lines)) + '</div>' + (x.note ? '<div class="text-[12px] text-slate-500 truncate">' + esc(x.note) + '</div>' : '') + '</td>' +
        '<td class="px-3 py-2.5 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(invLocName(x.locId)) + '</td><td class="px-3 py-2.5 hidden lg:table-cell">' + statusTag(x.reason === 'Lost' ? 'slate' : 'red', x.reason) + '</td>' +
        '<td class="px-3 py-2.5 whitespace-nowrap">' + st + '</td><td class="px-3 py-2.5 pr-4 text-right whitespace-nowrap">' +
        (x.status === 'pending' && isAdmin() ? '<div class="flex justify-end gap-1.5">' + invBtn('Deny', "invDecideRemoval('" + x.id + "',false)") + invBtn('Approve', "invDecideRemoval('" + x.id + "',true)", 'check', true) + '</div>' : x.decidedBy ? '<span class="text-[12px] text-slate-500">' + esc(x.decidedBy) + ', ' + shortDate(x.decidedAt) + '</span>' : '') + '</td></tr>';
    });
    if (!rows.length) tbl += '<tr><td colspan="6">' + invEmpty('No removals.') + '</td></tr>';
  } else {
    h = demoNote('Defective stock sent back to the supplier leaves stock right away. Record the replacement units when they arrive.') + h;
    var rs = sr.sort(function (a, b) { return (a.status === 'replaced' ? 1 : 0) - (b.status === 'replaced' ? 1 : 0) || b.at.localeCompare(a.at); });
    tbl += '<th class="' + INV_TH + ' !pl-4">Return</th><th class="' + INV_TH + '">Product</th><th class="' + INV_TH + ' hidden md:table-cell">Supplier</th><th class="' + INV_TH + ' text-right">Sent</th><th class="' + INV_TH + ' text-right">Replaced</th><th class="' + INV_TH + '">Status</th><th class="' + INV_TH + ' text-right !pr-4"></th></tr></thead><tbody>';
    rs.forEach(function (x) {
      var st = x.status === 'replaced' ? statusDot('emerald', 'Replaced') : x.replaced ? statusDot('blue', 'Part replaced') : statusDot('amber', 'With supplier · ' + invDaysSince(x.at) + 'd');
      tbl += '<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><td class="pl-4 pr-3 py-2.5 whitespace-nowrap"><div class="font-mono text-[12.5px]">' + esc(x.no) + '</div><div class="text-[12px] text-slate-500">' + invWhen(x.at) + ' · ' + esc(invLocName(x.locId)) + '</div></td>' +
        '<td class="px-3 py-2.5 max-w-[260px]"><div class="truncate">' + esc(invProd(x.prodId).name) + '</div>' + (x.note ? '<div class="text-[12px] text-slate-500 truncate">' + esc(x.note) + '</div>' : '') + '</td>' +
        '<td class="px-3 py-2.5 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(x.supplier) + '</td><td class="px-3 py-2.5 text-right tabular-nums">' + x.qty + '</td><td class="px-3 py-2.5 text-right tabular-nums">' + x.replaced + '</td>' +
        '<td class="px-3 py-2.5 whitespace-nowrap">' + st + '</td><td class="px-3 py-2.5 pr-4 text-right">' + (x.status !== 'replaced' && invCan('stock') ? invBtn('Record replacement', "invOpenReplacement('" + x.id + "')", 'download') : '') + '</td></tr>';
    });
    if (!rs.length) tbl += '<tr><td colspan="7">' + invEmpty('No supplier returns.') + '</td></tr>';
  }
  document.getElementById('contentInner').innerHTML = h + tbl + '</tbody></table></div></div>';
}
function invOpenRemovalForm() {
  if (!invGuard('move')) return;
  invFormLines = [{ prodId: '', qty: 1 }];
  var body = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4"><div><label class="' + LABEL + '">Account</label><select id="invRmLoc" onchange="invPaintLines()" class="' + FIELD + '">' + invLocOptions(invDefaultLoc()) + '</select></div>' +
    '<div><label class="' + LABEL + '">Reason</label><select id="invRmWhy" class="' + FIELD + '">' + INV_REMOVAL_REASONS.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="' + LABEL + '">Products and quantity</div>' + invLineEditor({ capLoc: 'invRmLoc' }) +
    '<div class="mt-3"><label class="' + LABEL + '">What happened</label><input id="invRmNote" placeholder="e.g. No power on unboxing" class="' + FIELD + '"></div>';
  openDialog('Report defective stock', body, dialogButtons(isAdmin() ? 'Remove from stock' : 'Send to admin', 'invSaveRemoval()'), true);
  invPaintLines();
}
function invSaveRemoval() {
  if (!invGuard('move')) return;
  var loc = val('invRmLoc'), lines = invReadLines(loc); if (!lines) return;
  var x = { id: uid(), no: invNo('rm', 'RM'), locId: loc, lines: lines.map(function (l) { return { prodId: l.prodId, qty: l.qty }; }), reason: val('invRmWhy'), note: val('invRmNote'), status: 'pending', requestedBy: invMe(), at: new Date().toISOString() };
  invD().removals.push(x);
  addLog('CREATE', 'Removal', x.id, x.no + ': ' + x.reason + ', ' + invItemsText(x.lines) + ' at ' + invLocName(loc));
  closeDialog();
  if (isAdmin()) { invApplyRemoval(x, true); invSave(x.no + ': removed from stock.'); }
  else invSave(x.no + ' sent to an admin for approval.');
}
function invApplyRemoval(x, ok) {
  x.status = ok ? 'approved' : 'denied'; x.decidedBy = invMe(); x.decidedAt = new Date().toISOString();
  if (ok) x.lines.forEach(function (l) { l.removed = Math.min(l.qty, invQty(x.locId, l.prodId)); invAddQty(x.locId, l.prodId, -l.removed); });
}
async function invDecideRemoval(id, ok) {
  if (!requireAdmin()) return;
  var x = invFind(invD().removals, id);
  if (!ok && !(await confirmDialog('Deny ' + x.no + '?', 'The stock stays on the books at ' + invLocName(x.locId) + '.', { danger: true, confirmText: 'Deny' }))) return;
  invApplyRemoval(x, ok);
  addLog('UPDATE', 'Removal', x.id, x.no + (ok ? ' approved' : ' denied'));
  invSave(x.no + (ok ? ' approved. Stock removed.' : ' denied.'));
}
function invOpenSupplierReturn() {
  if (!invGuard('stock')) return;
  var loc = invDefaultLoc();
  var body = '<div class="space-y-3"><div><label class="' + LABEL + '">From</label><select id="invSrLoc" onchange="invSrHint()" class="' + FIELD + '">' + invLocOptions(loc) + '</select></div>' +
    '<div><label class="' + LABEL + '">Product</label><select id="invSrProd" onchange="document.getElementById(\'invSrSup\').value=invProd(this.value).supplier;invSrHint()" class="' + FIELD + '"><option value="">Choose a product</option>' + invActiveProducts().map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '</select></div>' +
    '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">Quantity <span id="invSrHint" class="text-slate-400 font-normal"></span></label><input id="invSrQty" type="number" min="1" value="1" class="' + FIELD + ' tabular-nums"></div><div><label class="' + LABEL + '">Supplier</label><input id="invSrSup" class="' + FIELD + '"></div></div>' +
    '<div><label class="' + LABEL + '">Note</label><input id="invSrNote" placeholder="Warranty claim, failed test…" class="' + FIELD + '"></div></div>';
  openDialog('Return to supplier', body, dialogButtons('Send back', 'invSaveSupplierReturn()'));
}
function invSrHint() { var el = document.getElementById('invSrHint'), p = val('invSrProd'); if (el) el.textContent = p ? '(' + invQty(val('invSrLoc'), p) + ' on hand)' : ''; }
function invSaveSupplierReturn() {
  if (!invGuard('stock')) return;
  var loc = val('invSrLoc'), prod = val('invSrProd'), q = Math.floor(Number(val('invSrQty')) || 0);
  if (!prod || q <= 0) { toast('Choose a product and quantity.', 'red'); return; }
  if (q > invQty(loc, prod)) { toast('Only ' + invQty(loc, prod) + ' at ' + invLocName(loc) + '.', 'red'); return; }
  var x = { id: uid(), no: invNo('sr', 'SR'), locId: loc, prodId: prod, qty: q, supplier: val('invSrSup') || invProd(prod).supplier, note: val('invSrNote'), at: new Date().toISOString(), by: invMe(), replaced: 0, status: 'returned', replacements: [] };
  invAddQty(loc, prod, -q); invD().supplierReturns.push(x);
  addLog('CREATE', 'Supplier return', x.id, x.no + ': ' + q + ' × ' + invProd(prod).name + ' to ' + x.supplier);
  closeDialog(); invSave(x.no + ' recorded. ' + q + ' taken out of stock.');
}
function invOpenReplacement(id) {
  if (!invGuard('stock')) return;
  var x = invFind(invD().supplierReturns, id), left = x.qty - x.replaced;
  openDialog('Replacement for ' + x.no, '<div class="text-[13px] text-slate-500 mb-3">' + esc(x.supplier) + ' owes ' + left + ' × ' + esc(invProd(x.prodId).name) + '. Units received go into stock at ' + esc(invLocName(x.locId)) + '.</div>' +
    '<label class="' + LABEL + '">Units received</label><input id="invRpQty" type="number" min="1" max="' + left + '" value="' + left + '" class="' + FIELD + ' tabular-nums">', dialogButtons('Add to stock', "invSaveReplacement('" + id + "')"));
}
function invSaveReplacement(id) {
  if (!invGuard('stock')) return;
  var x = invFind(invD().supplierReturns, id), left = x.qty - x.replaced, q = Math.floor(Number(val('invRpQty')) || 0);
  if (q <= 0 || q > left) { toast('Enter between 1 and ' + left + '.', 'red'); return; }
  x.replaced += q; x.replacements.push({ at: new Date().toISOString(), qty: q, by: invMe() }); x.status = x.replaced >= x.qty ? 'replaced' : 'partial';
  invAddQty(x.locId, x.prodId, q);
  addLog('UPDATE', 'Supplier return', x.id, x.no + ': ' + q + ' replacement unit' + (q === 1 ? '' : 's') + ' received');
  closeDialog(); invSave(q + ' added to stock.');
}

/* ---------- Movements: every change to stock, derived from the records ---------- */
var INV_MOVE_KINDS = { sale: 'Sale', sale_return: 'Sale return', delivery: 'Delivery', transfer_out: 'Transfer out', transfer_in: 'Transfer in', issue: 'Issued', issue_return: 'Issue return', removal: 'Removal', supplier_return: 'Supplier return', replacement: 'Replacement', adjust: 'Count adjustment' };
function invMoves() {
  var D = invD(), out = [];
  var push = function (kind, at, locId, prodId, qty, ref, by, note, open) { if (qty) out.push({ kind: kind, at: at, locId: locId, prodId: prodId, qty: qty, ref: ref, by: by, label: INV_MOVE_KINDS[kind] + (note ? ' · ' + note : ''), note: note || '', open: open || '' }); };
  D.sales.forEach(function (s) {
    var o = "invOpenSale('" + s.id + "')";
    s.lines.forEach(function (l) { push('sale', s.at, s.locId, l.prodId, -l.qty, s.no, s.cashier, s.customer, o); });
    s.returns.forEach(function (r) { r.lines.forEach(function (l) { push('sale_return', r.at, s.locId, l.prodId, l.qty, s.no, r.by, r.reason, o); }); });
  });
  D.deliveries.forEach(function (d) { d.lines.forEach(function (l) { push('delivery', d.at, d.locId, l.prodId, l.qty, d.no, d.by, d.supplier); }); });
  D.transfers.forEach(function (t) {
    var o = "invOpenTransfer('" + t.id + "')";
    if (t.status === 'approved' || t.status === 'received') t.lines.forEach(function (l) { push('transfer_out', t.decidedAt, t.fromLocId, l.prodId, -l.given, t.no, t.decidedBy, 'to ' + invLocName(t.toLocId), o); });
    if (t.status === 'received') t.lines.forEach(function (l) { push('transfer_in', t.receivedAt, t.toLocId, l.prodId, l.given, t.no, t.receivedBy || t.requestedBy, 'from ' + invLocName(t.fromLocId), o); });
  });
  D.issues.forEach(function (x) {
    var o = "invOpenIssue('" + x.id + "')";
    x.lines.forEach(function (l) { push('issue', x.at, x.locId, l.prodId, -l.qty, x.no, x.by, x.staff, o); });
    x.returns.forEach(function (r) { r.lines.forEach(function (l) { push('issue_return', r.at, x.locId, l.prodId, l.qty, x.no, r.by, x.staff, o); }); });
  });
  D.removals.forEach(function (x) { if (x.status === 'approved') x.lines.forEach(function (l) { push('removal', x.decidedAt, x.locId, l.prodId, -(l.removed != null ? l.removed : l.qty), x.no, x.decidedBy, x.reason); }); });
  D.supplierReturns.forEach(function (x) {
    push('supplier_return', x.at, x.locId, x.prodId, -x.qty, x.no, x.by, x.supplier);
    x.replacements.forEach(function (r) { push('replacement', r.at, x.locId, x.prodId, r.qty, x.no, r.by, x.supplier); });
  });
  D.adjustments.forEach(function (a) { push('adjust', a.at, a.locId, a.prodId, a.qty, a.no, a.by, a.reason); });
  return out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
}
function invRenderMoves() {
  invActions(invBtn('Report', 'invOpenMovesReport()', 'printer'));
  var h = '<div class="' + UI.card + ' overflow-hidden"><div class="card-head px-3 py-2.5 border-b border-slate-200 dark:border-slate-800"><div class="flex flex-wrap items-center gap-2">' + invSearch('moveQ', 'Product, reference, person', 'invPaintMoves') +
    '<select onchange="invFilter.moveKind=this.value;invFilter.moveLimit=150;invPaintMoves()" class="' + FIELD + ' !h-9 md:!h-8 !w-auto !pr-8 !text-[13px]"><option value="all">Every kind</option>' +
    Object.keys(INV_MOVE_KINDS).map(function (k) { return '<option value="' + k + '"' + (invFilter.moveKind === k ? ' selected' : '') + '>' + INV_MOVE_KINDS[k] + '</option>'; }).join('') + '</select></div></div><div id="invMoveTable"></div></div>';
  document.getElementById('contentInner').innerHTML = h;
  invPaintMoves();
}
function invPaintMoves() {
  var el = document.getElementById('invMoveTable'); if (!el) return;
  var rows = invMoves().filter(function (m) {
    if (!invInScope(m.locId)) return false;
    if (invFilter.moveKind !== 'all' && m.kind !== invFilter.moveKind) return false;
    var p = invProd(m.prodId);
    return invMatch(invFilter.moveQ, p.name + ' ' + p.sku + ' ' + m.ref + ' ' + m.by + ' ' + m.note + ' ' + m.label);
  });
  if (!rows.length) { el.innerHTML = invEmpty('No movements match.'); return; }
  var shown = rows.slice(0, invFilter.moveLimit);
  var h = '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead class="border-b border-slate-200 dark:border-slate-800"><tr><th class="' + INV_TH + ' !pl-4">When</th><th class="' + INV_TH + '">Product</th><th class="' + INV_TH + '">What</th><th class="' + INV_TH + ' hidden md:table-cell">Account</th><th class="' + INV_TH + ' hidden lg:table-cell">By</th><th class="' + INV_TH + ' text-right !pr-4">Qty</th></tr></thead><tbody>';
  shown.forEach(function (m) {
    var p = invProd(m.prodId);
    h += '<tr ' + (m.open ? 'onclick="' + m.open + '" class="' + INV_TR + '"' : 'class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"') + '><td class="pl-4 pr-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">' + invWhen(m.at) + '</td>' +
      '<td class="px-3 py-2"><div class="truncate max-w-[240px]">' + esc(p.name) + '</div></td><td class="px-3 py-2"><div class="truncate max-w-[260px]">' + esc(m.label) + '</div><div class="text-[11.5px] text-slate-500 font-mono">' + esc(m.ref) + '</div></td>' +
      '<td class="px-3 py-2 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(invLocName(m.locId)) + '</td><td class="px-3 py-2 hidden lg:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">' + esc(m.by || '—') + '</td>' +
      '<td class="px-3 py-2 pr-4 text-right tabular-nums font-medium ' + (m.qty < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400') + '">' + (m.qty > 0 ? '+' : '') + m.qty + '</td></tr>';
  });
  h += '</tbody></table></div><div class="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[12.5px] text-slate-500 flex items-center justify-between"><span>' + shown.length + ' of ' + rows.length + ' movements</span>' +
    (rows.length > shown.length ? '<button onclick="invFilter.moveLimit+=300;invPaintMoves()" class="' + UI.link + '">Show more</button>' : '') + '</div>';
  el.innerHTML = h;
}

/* ---------- Badges and search ---------- */
function invAttention() {
  if (!state.inv) return 0;
  var D = state.inv;
  return D.transfers.filter(function (t) { return (t.status === 'pending' && invHolds(t.fromLocId)) || (t.status === 'approved' && invHolds(t.toLocId)); }).length + (isAdmin() ? D.removals.filter(function (x) { return x.status === 'pending'; }).length : 0);
}
function refreshInvBadges() {
  if (!state.inv) return;
  invScope();
  var D = state.inv;
  setBadge('invBadgeTransfers', D.transfers.filter(function (t) { return (t.status === 'pending' && invInScope(t.fromLocId)) || (t.status === 'approved' && invInScope(t.toLocId)); }).length);
  setBadge('invBadgeIssued', D.issues.filter(function (x) { return x.status === 'out' && invInScope(x.locId); }).length);
  setBadge('invBadgeDefects', D.removals.filter(function (x) { return x.status === 'pending' && invInScope(x.locId); }).length);
  setBadge('invBadgeLow', invActiveProducts().filter(function (p) { return invIsLow(p); }).length);
  if (typeof renderBottomNav === 'function') renderBottomNav();
}
function invPaletteItems() {
  var out = [];
  if (invCan('sell')) out.push({ icon: '+', label: 'New sale', sub: 'Inventory', run: function () { goto('inv-pos'); } });
  if (invCan('stock')) out.push({ icon: '+', label: 'Receive delivery', sub: 'Inventory', run: function () { goto('inv-stock'); invOpenDelivery(); } });
  if (invCan('move')) out.push({ icon: '+', label: 'Request stock from someone', sub: 'Inventory', run: function () { goto('inv-transfers'); invOpenTransferForm(); } },
    { icon: '+', label: 'Issue materials to a technician', sub: 'Inventory', run: function () { goto('inv-issued'); invOpenIssueForm(); } });
  out.push({ icon: '▤', label: 'Sales report', sub: 'Inventory', run: function () { goto('inv-sales'); invOpenSalesReport(); } });
  invD().products.forEach(function (p) {
    out.push({ icon: '▦', label: p.name, sub: p.sku + ' · ' + invCat(p.catId).name + ' · ' + invTotalQty(p.id) + ' on hand · ' + invMoney(p.price), run: function () { goto('inv-stock'); invOpenProduct(p.id); }, person: true });
  });
  return out;
}

/* =================================================================
   REPORTS — printable, with CSV download. The PHP system had print
   pages for sales, inventory, logs and area dispatch; these add date
   ranges, a profit summary, a stock count sheet and a price list.
   ================================================================= */
var invReport = null;
function invRangeDefaults() { var t = today(); return { from: t.slice(0, 8) + '01', to: t }; }
function invInRange(iso, r) { var d = isoDay(iso); return d >= r.from && d <= r.to; }
function invScopeLabel() { var b = invBranchCtx() !== 'all' ? getBranchById(invBranchCtx()) : null; return invFilter.loc === 'all' ? 'All accounts' + (b ? ', ' + b.name : '') : invLocName(invFilter.loc); }
/* Ask for a date range (and an optional extra select), then run the report */
function invAskRange(title, run, extra) {
  var r = invRangeDefaults();
  var body = '<div class="grid grid-cols-2 gap-3"><div><label class="' + LABEL + '">From</label><input id="invRpFrom" type="date" value="' + r.from + '" class="' + FIELD + '"></div>' +
    '<div><label class="' + LABEL + '">To</label><input id="invRpTo" type="date" value="' + r.to + '" class="' + FIELD + '"></div></div>' +
    '<div class="flex flex-wrap gap-1.5 mt-3">' + [['Today', 0], ['Last 7 days', 6], ['Last 30 days', 29]].map(function (x) {
      return '<button type="button" onclick="document.getElementById(\'invRpFrom\').value=isoDay(addDays(new Date().toISOString(),-' + x[1] + '));document.getElementById(\'invRpTo\').value=today()" class="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[12px] hover:bg-slate-50 dark:hover:bg-slate-800">' + x[0] + '</button>';
    }).join('') + '<button type="button" onclick="var t=today();document.getElementById(\'invRpFrom\').value=t.slice(0,8)+\'01\';document.getElementById(\'invRpTo\').value=t" class="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[12px] hover:bg-slate-50 dark:hover:bg-slate-800">This month</button></div>' +
    (extra || '') + '<div class="text-[12.5px] text-slate-500 mt-3">Stock: ' + esc(invScopeLabel()) + (invSeesAll() ? ' (change it in the header)' : '') + '.</div>';
  invAskRun = run;
  openDialog(title, body, dialogButtons('Open report', 'invRunAsked()'));
}
var invAskRun = null;
function invRunAsked() {
  var r = { from: val('invRpFrom'), to: val('invRpTo'), extra: val('invRpExtra') };
  if (!r.from || !r.to || r.from > r.to) { toast('Pick a valid date range.', 'red'); return; }
  closeDialog(); invAskRun(r);
}
function invRangeLabel(r) { return r.from === r.to ? shortDate(r.from) + ', ' + r.from.slice(0, 4) : shortDate(r.from) + ' – ' + shortDate(r.to) + ', ' + r.to.slice(0, 4); }

/* Render a report. rep: { title, sub, summary:[[label, value]], cols:[{h, t:'text'|'money'|'int'|'blank', w}], rows:[[...]], total:[...], csv } */
function invFmtCell(v, t) {
  if (t === 'money') return v === '' || v == null ? '' : invMoney(v);
  if (t === 'int') return v === '' || v == null ? '' : String(v);
  if (t === 'blank') return '';
  return esc(v == null ? '' : v);
}
function invShowReport(rep) {
  invReport = rep;
  var S = invD().settings, wide = rep.cols.length > 7;
  var th = 'text-align:left;padding:6px 8px;border-bottom:1.5px solid #1a2b47;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:#516f90;white-space:nowrap';
  var td = 'padding:5px 8px;border-bottom:1px solid #e5e9f0;vertical-align:top';
  var right = function (c) { return c.t === 'money' || c.t === 'int' || c.t === 'blank' ? ';text-align:right' : ''; };
  var h = (wide ? '<style>@media print { @page { size: A4 landscape; } }</style>' : '') +
    '<article class="soa-paper" style="max-width:' + (wide ? 1100 : 860) + 'px;font-size:12px">' +
    '<header style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:1px solid #dfe3eb;padding-bottom:12px;margin-bottom:14px">' +
    '<div style="display:flex;gap:12px;align-items:center"><img src="assets/pcbyte-mark.png" alt="" style="width:42px;height:42px"><div><div style="font-weight:600;font-size:14px">' + esc(S.storeName) + '</div><div style="font-size:18px;font-weight:600;color:#0b54c4;margin-top:2px">' + esc(rep.title) + '</div></div></div>' +
    '<div style="text-align:right;font-size:11px;color:#516f90;line-height:1.6"><div>' + esc(rep.sub) + '</div><div>' + esc(invScopeLabel()) + '</div><div>Printed ' + invWhen(new Date().toISOString()) + ' by ' + esc(invMe()) + '</div></div></header>';
  if (rep.summary && rep.summary.length) {
    h += '<section style="display:grid;grid-template-columns:repeat(' + Math.min(5, rep.summary.length) + ',minmax(0,1fr));gap:8px;margin-bottom:16px">' + rep.summary.map(function (x) {
      return '<div class="soa-box"><div class="soa-k">' + esc(x[0]) + '</div><div class="soa-v" style="font-size:14px;margin-top:2px">' + x[1] + '</div></div>';
    }).join('') + '</section>';
  }
  h += '<table style="width:100%;border-collapse:collapse"><thead><tr>' + rep.cols.map(function (c) { return '<th style="' + th + right(c) + (c.w ? ';width:' + c.w : '') + '">' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>';
  if (!rep.rows.length) h += '<tr><td colspan="' + rep.cols.length + '" style="' + td + ';text-align:center;color:#7c98b6;padding:24px">Nothing in this range.</td></tr>';
  rep.rows.forEach(function (r) {
    h += '<tr>' + rep.cols.map(function (c, i) { return '<td style="' + td + right(c) + (c.t === 'blank' ? ';border-bottom:1px solid #94a3b8' : '') + '">' + invFmtCell(r[i], c.t) + '</td>'; }).join('') + '</tr>';
  });
  if (rep.total) h += '<tr>' + rep.cols.map(function (c, i) { return '<td style="' + td + right(c) + ';font-weight:600;border-top:1.5px solid #1a2b47;border-bottom:0">' + invFmtCell(rep.total[i], c.t) + '</td>'; }).join('') + '</tr>';
  h += '</tbody></table>' + (rep.note ? '<p style="margin-top:12px;font-size:11px;color:#516f90">' + esc(rep.note) + '</p>' : '') +
    '<footer style="margin-top:18px;padding-top:8px;border-top:1px solid #dfe3eb;font-size:10.5px;color:#94a3b8;display:flex;justify-content:space-between"><span>' + rep.rows.length + ' row' + (rep.rows.length === 1 ? '' : 's') + '</span><span>Byte Plus Inventory · demo document</span></footer></article>';
  var el = document.getElementById('soaView');
  if (!el) { el = document.createElement('div'); el.id = 'soaView'; document.body.appendChild(el); }
  el.className = 'soa-view';
  el.innerHTML = '<div class="soa-bar no-print"><button onclick="invCloseReceipt()" class="soa-btn" aria-label="Close">' + icon('x') + '<span class="hidden sm:inline">Close</span></button>' +
    '<div class="flex-1 min-w-0 leading-tight"><div class="text-[13.5px] font-medium truncate">' + esc(rep.title) + '</div><div class="text-[11.5px] opacity-70 truncate">' + esc(rep.sub) + ' · ' + esc(invScopeLabel()) + '</div></div>' +
    '<button onclick="invDownloadCsv()" class="soa-btn">' + icon('download') + '<span class="hidden sm:inline">CSV</span></button>' +
    '<button onclick="window.print()" class="soa-btn soa-btn-primary">' + icon('printer') + '<span class="hidden sm:inline">Print / PDF</span></button></div>' +
    '<div class="soa-scroll">' + h + '</div>';
  document.body.classList.add('soa-open');
  document.addEventListener('keydown', invReceiptKey);
}
function invDownloadCsv() {
  var rep = invReport; if (!rep) return;
  var cell = function (v, t) { if (t === 'blank') return ''; if (t === 'money' && v !== '' && v != null) v = Number(v).toFixed(2); v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var lines = [rep.cols.map(function (c) { return cell(c.h); }).join(',')];
  rep.rows.forEach(function (r) { lines.push(rep.cols.map(function (c, i) { return cell(r[i], c.t); }).join(',')); });
  if (rep.total) lines.push(rep.cols.map(function (c, i) { return cell(rep.total[i], c.t); }).join(','));
  var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = rep.csv + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  addLog('EXPORT', 'Report', '', rep.title + ' CSV, ' + rep.sub);
}

/* Sales: by receipt, by product or by day, with a profit summary */
function invOpenSalesReport() {
  invAskRange('Sales report', invRunSalesReport, '<div class="mt-3"><label class="' + LABEL + '">Show</label><select id="invRpExtra" class="' + FIELD + '"><option value="receipts">Every receipt</option><option value="products">Totals by product</option><option value="days">Totals by day</option></select></div>');
}
function invRunSalesReport(r) {
  var sales = invScopedSales().filter(function (s) { return invInRange(s.at, r); }).sort(function (a, b) { return a.at.localeCompare(b.at); });
  var sum = function (fn) { return sales.reduce(function (a, s) { return a + fn(s); }, 0); };
  var gross = sum(function (s) { return s.subtotal; }), disc = sum(function (s) { return s.discount; }), refunds = sum(function (s) { return s.refunded; }), net = sum(invSaleNet);
  var vat = invVat(net), cost = sum(invSaleCost), profit = vat.net - cost;
  var rep = { title: 'Sales report', sub: invRangeLabel(r), csv: 'sales-' + r.extra + '-' + r.from + '-to-' + r.to,
    summary: [['Receipts', sales.length], ['Net sales', invMoney(net)], ['VAT included', invMoney(vat.vat)], ['Cost of goods', invMoney(cost)], ['Gross profit', invMoney(profit) + (vat.net ? ' <span style="color:#7c98b6;font-weight:400">(' + Math.round(profit / vat.net * 100) + '%)</span>' : '')]] };
  if (r.extra === 'products') {
    var by = {};
    sales.forEach(function (s) { s.lines.forEach(function (l) { var q = l.qty - l.returned; if (!q) return; var k = l.prodId, o = by[k] || (by[k] = { q: 0, amt: 0, cost: 0 }); o.q += q; o.amt += q * l.price * (s.subtotal ? s.total / s.subtotal : 1); o.cost += q * l.cost; }); });
    var keys = Object.keys(by).sort(function (a, b) { return by[b].amt - by[a].amt; });
    rep.cols = [{ h: 'SKU', t: 'text' }, { h: 'Product', t: 'text' }, { h: 'Category', t: 'text' }, { h: 'Qty sold', t: 'int' }, { h: 'Sales', t: 'money' }, { h: 'Cost', t: 'money' }, { h: 'Profit before VAT', t: 'money' }];
    rep.rows = keys.map(function (k) { var p = invProd(k), o = by[k]; return [p.sku, p.name, invCat(p.catId).name, o.q, invR2(o.amt), o.cost, invR2(invVat(o.amt).net - o.cost)]; });
    rep.total = ['', 'Total', '', keys.reduce(function (a, k) { return a + by[k].q; }, 0), invR2(keys.reduce(function (a, k) { return a + by[k].amt; }, 0)), cost, invR2(keys.reduce(function (a, k) { return a + invVat(by[k].amt).net - by[k].cost; }, 0))];
    rep.note = 'Quantities are net of returns. Discounts are shared across the items on each receipt.';
  } else if (r.extra === 'days') {
    var days = {};
    sales.forEach(function (s) { var d = isoDay(s.at), o = days[d] || (days[d] = { n: 0, gross: 0, disc: 0, ref: 0, net: 0 }); o.n++; o.gross += s.subtotal; o.disc += s.discount; o.ref += s.refunded; o.net += invSaleNet(s); });
    rep.cols = [{ h: 'Day', t: 'text' }, { h: 'Receipts', t: 'int' }, { h: 'Gross', t: 'money' }, { h: 'Discounts', t: 'money' }, { h: 'Refunds', t: 'money' }, { h: 'Net sales', t: 'money' }, { h: 'VAT', t: 'money' }];
    rep.rows = Object.keys(days).sort().map(function (d) { var o = days[d]; return [d, o.n, o.gross, o.disc, o.ref, invR2(o.net), invVat(o.net).vat]; });
    rep.total = ['Total', sales.length, gross, disc, refunds, invR2(net), vat.vat];
  } else {
    rep.cols = [{ h: 'Date', t: 'text' }, { h: 'OR no.', t: 'text' }, { h: 'Customer', t: 'text' }, { h: 'Account', t: 'text' }, { h: 'Cashier', t: 'text' }, { h: 'Items', t: 'int' }, { h: 'Discount', t: 'money' }, { h: 'Total', t: 'money' }, { h: 'Refunded', t: 'money' }, { h: 'Net', t: 'money' }];
    rep.rows = sales.map(function (s) { return [invWhen(s.at), s.no, s.customer, invLocName(s.locId), s.cashier, s.lines.reduce(function (a, l) { return a + l.qty; }, 0), s.discount, s.total, s.refunded, invR2(invSaleNet(s))]; });
    rep.total = ['Total', '', '', '', '', rep.rows.reduce(function (a, x) { return a + x[5]; }, 0), disc, sum(function (s) { return s.total; }), refunds, invR2(net)];
  }
  invShowReport(rep);
}
/* Stock: a count sheet with blank columns to write the physical count on */
function invOpenStockReport() {
  var locs = invScopeLocs();
  var rows = invD().products.filter(function (p) {
    if (invFilter.cat !== 'all' && p.catId !== invFilter.cat) return false;
    if (invFilter.low && !(p.active && invIsLow(p))) return false;
    return invMatch(invFilter.q, p.name + ' ' + p.sku + ' ' + p.supplier + ' ' + invCat(p.catId).name);
  }).sort(function (a, b) { return invCat(a.catId).name.localeCompare(invCat(b.catId).name) || a.name.localeCompare(b.name); });
  var single = locs.length === 1, units = 0, value = 0;
  var cols = [{ h: 'SKU', t: 'text' }, { h: 'Product', t: 'text' }, { h: 'Category', t: 'text' }].concat(locs.map(function (l) { return { h: single ? 'In system' : l.name.replace(/ store$/, ''), t: 'int' }; }));
  if (!single) cols.push({ h: 'Total', t: 'int' });
  cols.push({ h: 'Value at cost', t: 'money' });
  if (single) cols.push({ h: 'Counted', t: 'blank', w: '80px' }, { h: 'Difference', t: 'blank', w: '80px' });
  var data = rows.map(function (p) {
    var qs = locs.map(function (l) { return invQty(l.id, p.id); }), tot = qs.reduce(function (a, q) { return a + q; }, 0);
    units += tot; value += tot * p.cost;
    var r = [p.sku, p.name + (p.active ? '' : ' (disabled)'), invCat(p.catId).name].concat(qs);
    if (!single) r.push(tot);
    r.push(tot * p.cost);
    if (single) r.push('', '');
    return r;
  });
  invShowReport({ title: single ? 'Stock count sheet' : 'Inventory report', sub: 'As of ' + invWhen(new Date().toISOString()), csv: 'stock-' + today(), cols: cols, rows: data,
    summary: [['Products', rows.length], ['Units on hand', units], ['Value at cost', invMoney(value)], ['Low stock', rows.filter(function (p) { return p.active && invIsLow(p); }).length]],
    note: single ? 'Write the shelf count in Counted. Enter differences with Adjust count on the Stock page.' : 'Pick one account in the header to print a count sheet with blank Counted columns.' });
}
function invOpenPriceReport() {
  var full = invCan('stock'), rows = invD().products.filter(function (p) { return p.active; }).sort(function (a, b) { return invCat(a.catId).name.localeCompare(invCat(b.catId).name) || a.name.localeCompare(b.name); });
  var cols = [{ h: 'SKU', t: 'text' }, { h: 'Product', t: 'text' }, { h: 'Category', t: 'text' }, { h: 'Price (VAT incl.)', t: 'money' }];
  if (full) cols.push({ h: 'Cost', t: 'money' }, { h: 'Margin', t: 'text' }, { h: 'Supplier', t: 'text' });
  invShowReport({ title: 'Price list', sub: 'As of ' + shortDate(today()) + ', ' + today().slice(0, 4), csv: 'price-list-' + today(), cols: cols,
    rows: rows.map(function (p) { var r = [p.sku, p.name, invCat(p.catId).name, p.price]; if (full) r.push(p.cost, (p.price ? Math.round((p.price - p.cost) / p.price * 100) : 0) + '%', p.supplier); return r; }) });
}
/* Movements: the PHP logs report, for stock */
function invOpenMovesReport() {
  invAskRange('Stock movements report', invRunMovesReport, '<div class="mt-3"><label class="' + LABEL + '">Kind</label><select id="invRpExtra" class="' + FIELD + '"><option value="all">Every kind</option>' +
    Object.keys(INV_MOVE_KINDS).map(function (k) { return '<option value="' + k + '"' + (invFilter.moveKind === k ? ' selected' : '') + '>' + INV_MOVE_KINDS[k] + '</option>'; }).join('') + '</select></div>');
}
function invRunMovesReport(r) {
  var rows = invMoves().filter(function (m) { return invInScope(m.locId) && invInRange(m.at, r) && (r.extra === 'all' || m.kind === r.extra); }).reverse();
  var inQ = 0, outQ = 0; rows.forEach(function (m) { if (m.qty > 0) inQ += m.qty; else outQ -= m.qty; });
  invShowReport({ title: 'Stock movements', sub: invRangeLabel(r) + (r.extra !== 'all' ? ' · ' + INV_MOVE_KINDS[r.extra] : ''), csv: 'movements-' + r.from + '-to-' + r.to,
    summary: [['Movements', rows.length], ['Units in', '+' + inQ], ['Units out', '−' + outQ]],
    cols: [{ h: 'When', t: 'text' }, { h: 'Ref', t: 'text' }, { h: 'SKU', t: 'text' }, { h: 'Product', t: 'text' }, { h: 'What', t: 'text' }, { h: 'Account', t: 'text' }, { h: 'By', t: 'text' }, { h: 'Qty', t: 'int' }],
    rows: rows.map(function (m) { var p = invProd(m.prodId); return [invWhen(m.at), m.ref, p.sku, p.name, m.label, invLocName(m.locId), m.by || '', (m.qty > 0 ? '+' : '') + m.qty]; }) });
}
/* Issued to staff: the PHP area report */
function invOpenIssueReport() { invAskRange('Materials issued report', invRunIssueReport); }
function invRunIssueReport(r) {
  var list = invD().issues.filter(function (x) { return invInScope(x.locId) && invInRange(x.at, r); }).sort(function (a, b) { return a.at.localeCompare(b.at); });
  var rows = [], tq = 0, tr = 0, tv = 0;
  list.forEach(function (x) { x.lines.forEach(function (l) { var p = invProd(l.prodId), left = l.qty - l.returned; tq += l.qty; tr += l.returned; tv += left * p.cost;
    rows.push([x.no, invWhen(x.at), x.staff, x.job || '', invLocName(x.locId), p.name, l.qty, l.returned, left, x.status === 'out' ? 'Still out' : 'Used']); }); });
  invShowReport({ title: 'Materials issued to staff', sub: invRangeLabel(r), csv: 'issued-' + r.from + '-to-' + r.to,
    summary: [['Issues', list.length], ['Still out', list.filter(function (x) { return x.status === 'out'; }).length], ['Units issued', tq], ['Units returned', tr], ['Not returned, at cost', invMoney(tv)]],
    cols: [{ h: 'Issue', t: 'text' }, { h: 'Date', t: 'text' }, { h: 'Staff', t: 'text' }, { h: 'Job', t: 'text' }, { h: 'From', t: 'text' }, { h: 'Product', t: 'text' }, { h: 'Issued', t: 'int' }, { h: 'Returned', t: 'int' }, { h: 'Out / used', t: 'int' }, { h: 'Status', t: 'text' }],
    rows: rows, total: ['Total', '', '', '', '', '', tq, tr, tq - tr, ''] });
}
