/* =================================================================
   Shared UI for the Tickets and Internet systems: a right-hand
   drawer, a centred dialog, chips, switches, avatars and the metric
   strip. Same flat look as the payroll pages. Loaded before
   tickets.js, isp.js and app.js.
   ================================================================= */
var FIELD = 'w-full h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[13.5px]';
var FIELD_AREA = 'w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[13.5px]';
var LABEL = 'block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1';

function sysEnsureLayer(id, kind) {
  var el = document.getElementById(id);
  if (el) return el;
  el = document.createElement('div');
  el.id = id;
  if (kind === 'drawer') {
    el.className = 'overlay hidden-fade fixed inset-0 z-40 bg-slate-950/40 hidden justify-end';
    el.innerHTML = '<div class="modal-panel h-full w-full max-w-[620px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-xl flex flex-col" id="' + id + 'Panel"></div>';
  } else {
    el.className = 'overlay hidden-fade fixed inset-0 z-50 bg-slate-950/40 hidden items-center justify-center p-4';
    el.innerHTML = '<div class="modal-panel w-full max-w-lg max-h-[92vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col" id="' + id + 'Panel"></div>';
  }
  el.addEventListener('click', function (e) { if (e.target === el) closeModal(id); });
  document.body.appendChild(el);
  return el;
}

/* Right-hand drawer for a record: header, scrolling body, optional footer */
function openDrawer(head, body, foot) {
  sysEnsureLayer('sysDrawer', 'drawer');
  paintDrawer(head, body, foot);
  openModal('sysDrawer');
}
function paintDrawer(head, body, foot) {
  var p = document.getElementById('sysDrawerPanel'); if (!p) return;
  var keep = p.querySelector('[data-scroll]'), top = keep ? keep.scrollTop : 0;
  p.innerHTML =
    '<div class="card-head flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0"><div class="min-w-0 flex-1">' + head + '</div>' +
    '<button onclick="closeDrawer()" class="w-8 h-8 -mr-1 grid place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">' + icon('x') + '</button></div>' +
    '<div data-scroll class="flex-1 overflow-y-auto">' + body + '</div>' +
    (foot ? '<div class="px-5 py-3 border-t border-slate-200 dark:border-slate-800 shrink-0">' + foot + '</div>' : '');
  var s = p.querySelector('[data-scroll]'); if (s) s.scrollTop = top;
}
function closeDrawer() { closeModal('sysDrawer'); }
function drawerIsOpen() { var d = document.getElementById('sysDrawer'); return !!(d && !d.classList.contains('hidden')); }

/* Centred dialog for forms */
function openDialog(title, body, foot, wide) {
  sysEnsureLayer('sysDialog', 'dialog');
  var p = document.getElementById('sysDialogPanel');
  p.className = 'modal-panel w-full ' + (wide ? 'max-w-2xl' : 'max-w-lg') + ' max-h-[92vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col';
  p.innerHTML =
    '<div class="card-head flex items-center justify-between gap-3 px-5 h-14 border-b border-slate-200 dark:border-slate-800 rounded-t-xl shrink-0"><div class="font-semibold text-[15px]">' + esc(title) + '</div>' +
    '<button onclick="closeDialog()" class="w-8 h-8 -mr-1 grid place-items-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">' + icon('x') + '</button></div>' +
    '<div class="flex-1 overflow-y-auto p-5">' + body + '</div>' +
    '<div class="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0">' + foot + '</div>';
  openModal('sysDialog');
  setTimeout(function () { var f = p.querySelector('input:not([type=hidden]),textarea,select'); if (f) f.focus(); }, 40);
}
function closeDialog() { closeModal('sysDialog'); }
function dialogButtons(saveLabel, saveFn) {
  return '<button onclick="closeDialog()" class="' + UI.btn + ' ' + UI.ghost + ' !h-8 !px-3">Cancel</button>' +
    '<button onclick="' + saveFn + '" class="' + UI.btn + ' ' + UI.primary + ' !h-8 !px-3">' + esc(saveLabel) + '</button>';
}
function val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }

/* Small pieces */
var CHIP = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
  ink: 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
};
function chip(text, tone, ico) {
  if (tone === 'ink') return '<span class="inline-flex items-center gap-1 h-[22px] px-2 rounded-[5px] text-[11.5px] font-medium whitespace-nowrap ' + CHIP.ink + '">' + (ico ? icon(ico, '!w-3.5 !h-3.5') : '') + esc(text) + '</span>';
  return '<span class="st st-' + statusTone(tone) + '">' + (ico ? icon(ico, '!w-3.5 !h-3.5') : '') + '<b>' + esc(text) + '</b></span>';
}
function avatar(name, size) {
  size = size || 26;
  if (!name) return '<span class="inline-grid place-items-center rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-slate-400 shrink-0" style="width:' + size + 'px;height:' + size + 'px" title="Unassigned">' + icon('user', '!w-3.5 !h-3.5') + '</span>';
  var hues = ['#4c52cc', '#1f7f4b', '#b86513', '#a62a2a', '#3f3f46', '#36398d', '#1b653e'];
  var n = 0; for (var i = 0; i < name.length; i++) n = (n * 31 + name.charCodeAt(i)) >>> 0;
  return '<span class="inline-grid place-items-center rounded-full text-white font-semibold shrink-0" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.4) + 'px;background:' + hues[n % hues.length] + '" title="' + esc(name) + '">' + esc(initials(name)) + '</span>';
}
function switchBtn(on, onclick, label) {
  return '<button role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label || 'Toggle') + '" onclick="' + onclick + '" class="relative w-9 h-5 rounded-full shrink-0 transition-colors ' + (on ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600') + '">' +
    '<span class="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ' + (on ? 'left-[18px]' : 'left-0.5') + '"></span></button>';
}
/* cells: [{label, value, note, hero}] */
function metricStrip(cells) {
  var h = '<div class="' + UI.card + ' metric-strip mb-4" style="--cols:' + cells.length + '">';
  cells.forEach(function (c) {
    h += '<div class="min-w-0' + (c.hero ? ' metric-hero' : '') + '"><div class="text-[12px] text-slate-500">' + esc(c.label) + '</div>' +
      '<div class="text-[18px] xl:text-[22px] font-semibold tracking-tight leading-tight mt-1 whitespace-nowrap">' + c.value + '</div>' +
      '<div class="text-[12px] text-slate-400 mt-1 leading-snug">' + (c.note || '&nbsp;') + '</div></div>';
  });
  return h + '</div>';
}
function cardOpen(title, right, extra) {
  return '<div class="' + UI.card + ' min-w-0 ' + (extra || '') + '"><div class="' + UI.head + '"><span class="' + UI.title + '">' + title + '</span>' + (right || '') + '</div>';
}
function demoNote(text) {
  return '<div class="flex items-start gap-2.5 px-3.5 py-2.5 mb-4 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-[12.5px] text-amber-800 dark:text-amber-200">' +
    icon('alert', 'mt-px') + '<span>' + text + '</span></div>';
}
/* Horizontal bars: [{label, value, display}] */
function hBars(items, tone) {
  var max = 0; items.forEach(function (i) { max = Math.max(max, i.value); }); max = max || 1;
  var h = '<div class="space-y-2.5">';
  items.forEach(function (i) {
    h += '<div><div class="flex justify-between text-[12.5px] mb-1"><span class="truncate text-slate-700 dark:text-slate-300">' + esc(i.label) + '</span><span class="tabular-nums text-slate-500 ml-2">' + esc(i.display != null ? i.display : i.value) + '</span></div>' +
      '<div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div class="h-full rounded-full ' + (tone || 'bg-blue-600') + '" style="width:' + Math.max(2, Math.round(i.value / max * 100)) + '%"></div></div></div>';
  });
  return h + '</div>';
}
function setTopbarActions(html) {
  var el = document.getElementById('topbarActions'); if (el) el.innerHTML = html;
}
function addDays(iso, n) { var d = new Date(iso); d.setDate(d.getDate() + n); return d.toISOString(); }
function isoDay(d) { d = new Date(d); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function shortDate(iso) { if (!iso) return '—'; var d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso); return MONTHS[d.getMonth()] + ' ' + d.getDate(); }
function seeded(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
