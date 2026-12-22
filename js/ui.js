/* =========================================================
   Zoh OS: formatting, icons, toast/undo, sheets and charts
   ========================================================= */

function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
const esc = escapeHtml;
function compact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return Math.round(n).toLocaleString('en-GB');
}
function gbp(n, full) { return (n < 0 ? '-' : '') + '£' + (full ? Math.round(Math.abs(n)).toLocaleString('en-GB') : compact(Math.abs(n))); }
function gbp2(n) { return '£' + n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function usd(n, full) { return (n < 0 ? '-' : '') + '$' + (full ? Math.round(Math.abs(n)).toLocaleString('en-GB') : compact(Math.abs(n))); }
function fmtDay(ts) {
  const d = new Date(ts), now = new Date();
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  const diff = (now - d) / DAY;
  if (diff < 6 && diff > 0) return d.toLocaleDateString('en-GB', { weekday: 'long' });
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}
function fmtDate(ts) { const d = new Date(ts); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
function fmtMonthYear(ts) { const d = new Date(ts); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

/* ---------- icons ---------- */
function icon(name, cls = '') { return '<svg viewBox="0 0 24 24" class="ico ' + cls + '" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; }
const PILLAR_META = {
  gym: { name: 'Gym', color: 'var(--gym)', icon: 'gym' },
  bjj: { name: 'BJJ', color: 'var(--bjj)', icon: 'bjj' },
  career: { name: 'Gartner', color: 'var(--career)', icon: 'career' },
  money: { name: 'Money', color: 'var(--money)', icon: 'money' },
  sales: { name: 'Sales', color: 'var(--money)', icon: 'sales' },
  rest: { name: 'Check-in', color: 'var(--rest)', icon: 'moon' },
  review: { name: 'Review', color: 'var(--text)', icon: 'review' },
  life: { name: 'Life', color: 'var(--life)', icon: 'win' },
};
function pm(p) { return PILLAR_META[p] || PILLAR_META.life; }
function liIcon(p, name) { return '<div class="li-icon" style="--c:' + pm(p).color + '">' + icon(name || pm(p).icon) + '</div>'; }

function sectionLink(act, label, attrs = '') {
  return `<button class="card-link" data-act="${act}" ${attrs}>${esc(label)}${icon('right')}</button>`;
}

/* ---------- toast with undo ---------- */
let toastTimer = null, undoFn = null;
function toast(msg, opts = {}) {
  const t = document.getElementById('toast');
  t.classList.toggle('raised', !!draft);
  t.querySelector('.msg').textContent = msg;
  undoFn = opts.undo || null;
  t.classList.toggle('has-action', !!undoFn);
  // A one-tap log has no rating yet. Ask while it is fresh, without a form.
  const rate = t.querySelector('.toast-rate');
  if (rate) rate.innerHTML = opts.rate ? `<span>How was it?</span>${[1, 2, 3, 4, 5].map(n => `<button data-act="toast-rate" data-kind="${opts.rate.kind}" data-id="${esc(opts.rate.id)}" data-v="${n}" aria-label="${n} of 5">${n}</button>`).join('')}` : '';
  t.classList.toggle('rating', !!opts.rate);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); undoFn = null; }, opts.rate ? 9000 : undoFn ? 6000 : 2200);
}
function runUndo() {
  if (!undoFn) return;
  const f = undoFn; undoFn = null;
  f();
}
function savedToast(label,before,rate=null) {
  const after=JSON.stringify(state);
  toast(label,{rate,undo:()=>{
    if(after!==JSON.stringify(state))return toast('Your records changed. Undo skipped.');
    state=JSON.parse(before);
    if(saveState()){render();if(['meeting','settings'].includes(draft?.kind))rerenderSheet();toast('Undone');}
  }});
}
function withUndo(label,mutate,rate=null) {
  const before=JSON.stringify(state);
  mutate();
  if(!saveState())return false;
  render();savedToast(label,before,rate);
  return true;
}

let sheetOnClose=null, restoreFocus=null;
function openSheet(html,onClose){
  hideTip();
  const sheet=document.getElementById('sheet');
  if(!sheetOnClose)restoreFocus=document.activeElement;
  undoFn=null;
  document.getElementById('toast').classList.remove('show');
  sheet.innerHTML='<div class="grabber"></div>'+html;
  document.getElementById('sheetBg').classList.add('open');
  document.getElementById('workspace').inert=true;
  document.body.style.overflow='hidden';
  sheetOnClose=onClose;
  sheet.scrollTop=0;
  const first=sheet.querySelector('input[data-f="title"],input[data-f="name"]');
  (first||sheet).focus({preventScroll:true});
}
function closeSheet() {
  document.getElementById('toast').classList.remove('raised');
  document.getElementById('sheetBg').classList.remove('open');
  document.getElementById('workspace').inert=false;
  document.body.style.overflow = '';
  if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});
  restoreFocus=null;
  document.getElementById('sheet').replaceChildren();
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); queueMicrotask(() => { if(!draft)syncDevice(); }); }
}
function sheetHead(title, back) {
  return (back ? '<button class="back" data-act="' + back + '">' + icon('left') + 'Back</button>' : '') +
    '<div class="sheet-head"><div id="sheet-title" class="sheet-title">' + esc(title) + '</div>' +
    '<button class="sheet-close" data-act="sheet-close" aria-label="Close">' + icon('close') + '</button></div>';
}

/* ---------- tooltip (tap or hover on chart marks) ---------- */
function showTip(el, x, y) {
  const tip = document.getElementById('tip');
  tip.innerHTML = el.getAttribute('data-tip');
  tip.classList.add('show');
  const r = tip.getBoundingClientRect();
  let left = x - r.width / 2, top = y - r.height - 14;
  left = Math.max(8, Math.min(window.innerWidth - r.width - 8, left));
  if (top < 8) top = y + 18;
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
}
function hideTip() { document.getElementById('tip').classList.remove('show'); }

/* ---------- charts ---------- */
function tipRows(title, rows) {
  return '<b>' + esc(title) + '</b>' + rows.map(r => '<div class="tr"><span>' + (r.color ? '<i style="--c:' + r.color + '"></i>' : '') + esc(r.label) + '</span><span>' + esc(r.value) + '</span></div>').join('');
}
function bar(pct, color, cls = '') {
  return '<div class="bar ' + cls + '" style="--c:' + color + '"><i style="width:' + (Math.max(0, Math.min(1, pct)) * 100).toFixed(1) + '%"></i></div>';
}
function gradeBadge(g) { return `<span class="grade g${g || 'none'}">${g || '–'}</span>`; }
function deltaHtml(cur, prev, fmt = v => String(v), higherIsGood = true) {
  if (prev == null || cur == null) return '<span class="delta flat">–</span>';
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return '<span class="delta flat">same</span>';
  const good = (d > 0) === higherIsGood;
  return '<span class="delta ' + (good ? 'up' : 'down') + '">' + (d > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(d)) + '</span>';
}
