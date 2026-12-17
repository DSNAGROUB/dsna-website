// لوحة طلبات دسنا
'use strict';

const LABELS = {
  status: { new: 'جديد', contacted: 'تم التواصل', production: 'قيد التنفيذ', done: 'مكتمل', cancelled: 'ملغي' },
  type: { single: 'جدار واحد', double: 'جدار مزدوج', ripple: 'جدار مموّج' },
  mode: { front: 'شعار أمامي', both: 'أمامي وخلفي', wrap: 'تغليف كامل', file: 'ملف تصميم كامل PDF' },
  lid: { white: 'غطاء أبيض', black: 'غطاء أسود', clear: 'غطاء شفاف', premium: 'غطاء فاخر', none: 'بدون غطاء' },
  color: {
    '#ffffff': 'أبيض', '#c9a47c': 'كرافت', '#1f2228': 'أسود', '#2e3192': 'كحلي',
    '#0f9bd7': 'سماوي', '#2e7d4f': 'أخضر', '#c62f3a': 'أحمر',
  },
};
const TABS = ['all', 'new', 'contacted', 'production', 'done', 'cancelled'];

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
  return n;
};

let filter = 'all';
let cache = { orders: [], counts: {} };

// ---------- أدوات ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 403 || res.redirected) { location.reload(); throw new Error('auth'); }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

const fmtNum = (n) => Number(n).toLocaleString('en-US');
function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' });
}
function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'الآن';
  if (s < 3600) return `قبل ${Math.floor(s / 60)} د`;
  if (s < 86400) return `قبل ${Math.floor(s / 3600)} س`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'أمس' : `قبل ${d} يوم`;
}
const colorName = (hex) => LABELS.color[hex] || hex.toUpperCase();
const phoneDisplay = (p) => (p.startsWith('966') ? '0' + p.slice(3) : '+' + p);

function waLink(o) {
  const text = `السلام عليكم ${o.name}، معك فريق مصنع دسنا للمنتجات الورقية بخصوص طلبك رقم #${o.no} (${LABELS.type[o.type]} • ${o.size} أونصة).`;
  return `https://wa.me/${o.phone}?text=${encodeURIComponent(text)}`;
}

const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1-.8 1-.9 1.2-.3.2-.6.1a8.2 8.2 0 0 1-4-3.5c-.3-.5.3-.5.9-1.6.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6a1.1 1.1 0 0 0-.8.4 3.4 3.4 0 0 0-1 2.5 5.9 5.9 0 0 0 1.2 3.1 13.4 13.4 0 0 0 5.2 4.6c1.9.8 2.7.9 3.6.7a3.1 3.1 0 0 0 2-1.4 2.5 2.5 0 0 0 .2-1.4c-.1-.1-.3-.2-.6-.4zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm8.4-18.2A11.8 11.8 0 0 0 1.8 17.8L.1 24l6.4-1.7a11.8 11.8 0 0 0 5.6 1.4 11.8 11.8 0 0 0 8.3-20.1z"/></svg>';

// ---------- القائمة ----------
function renderTabs() {
  const total = Object.values(cache.counts).reduce((a, b) => a + b, 0);
  $('tabs').replaceChildren(...TABS.map(t => el('button', {
    type: 'button', 'aria-pressed': String(filter === t),
    onclick: () => { filter = t; renderTabs(); renderList(); },
  }, t === 'all' ? 'الكل' : LABELS.status[t], el('span', { class: 'n', text: fmtNum(t === 'all' ? total : (cache.counts[t] || 0)) }))));
}

function renderList() {
  const list = filter === 'all' ? cache.orders : cache.orders.filter(o => o.status === filter);
  $('empty').hidden = list.length > 0;
  $('orders').replaceChildren(...list.map(o => el('li', { class: o.status === 'new' ? 'is-new' : null },
    el('a', { href: `#/order/${o.id}` },
      o.preview
        ? el('img', { class: 'thumb', src: o.preview, alt: '', loading: 'lazy', width: 64, height: 64 })
        : el('div', { class: 'thumb none', text: 'بدون تصميم' }),
      el('div', {},
        el('div', { class: 't' }, el('span', { class: 'no', text: `#${o.no}` }), o.name, o.channel === 'whatsapp' ? el('span', { class: 'chip wa', text: 'واتساب' }) : null),
        el('div', { class: 's', text: `${o.city} • ${LABELS.type[o.type]} • ${o.size} أونصة${o.qty ? ' • ' + fmtNum(o.qty) + ' كوب' : ''}${o.lid_qty ? ' • ' + fmtNum(o.lid_qty) + ' غطاء' : ''}` }),
      ),
      el('div', { class: 'side' },
        el('span', { class: `chip ${o.status}`, text: LABELS.status[o.status] }),
        el('span', { class: 'time', text: ago(o.created_at) }),
      ),
    ),
  )));
}

async function loadList(showSpin) {
  const btn = $('btnRefresh');
  if (showSpin) btn.classList.add('spin');
  try {
    cache = await api('/api/orders');
    renderTabs(); renderList();
    updateBadge();
  } catch (e) {
    if (e.message !== 'auth') toast('تعذر تحميل الطلبات، تأكد من الاتصال');
  } finally { btn.classList.remove('spin'); }
}

function updateBadge() {
  const n = cache.counts.new || 0;
  document.title = n ? `(${n}) طلبات دسنا` : 'طلبات دسنا';
  if ('setAppBadge' in navigator) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- السعر التقديري (نفس جدول الموقع: assets/js/pricing.js) ----------
const PRICE_TIERS = [[1, 2999], [3000, 5999], [6000, 10999], [11000, 20999], [21000, 50999], [51000, Infinity]];
const PRICES = { 4: [290, 250, 200, 190, 180, 175], 7: [350, 290, 250, 240, 230, 225], 9: [450, 380, 340, 330, 320, 310], 12: [550, 450, 410, 390, 380, 370] };
const LID_PRICES = {
  4: { white: 70, black: 70, clear: 70, premium: 180 },
  7: { white: 80, black: 80, clear: 80, premium: 190 },
  9: { white: 90, black: 90, clear: 90, premium: 200 },
  12: { white: 100, black: 100, clear: 100, premium: 210 },
};
const VAT = 0.15;
function priceText(o) {
  const q = Number(o.qty) || 0;
  const lq = Number(o.lid_qty) || 0;
  if (!q && !lq) return 'الكمية غير محددة';
  const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const parts = []; const missing = [];
  let sub = 0;
  if (!q) { /* أغطية فقط */ }
  else if (o.type === 'double' && PRICES[o.size]) {
    const i = PRICE_TIERS.findIndex(([a, b]) => q >= a && q <= b);
    const perK = PRICES[o.size][i];
    sub += perK * q / 1000;
    parts.push(`أكواب ${perK}/ألف × ${fmtNum(q)} = ${money(perK * q / 1000)}`);
  } else missing.push('الأكواب');
  if (o.lid && o.lid !== 'none' && lq) {
    const perK = LID_PRICES[o.size]?.[o.lid];
    if (perK) {
      const n = Math.max(1000, Math.ceil(lq / 1000) * 1000);
      sub += perK * n / 1000;
      parts.push(`${fmtNum(n)} ${LABELS.lid[o.lid]} ${perK}/ألف = ${money(perK * n / 1000)}`);
    } else missing.push('الغطاء');
  }
  const miss = missing.length ? ` • غير مسعّر: ${missing.join(' و')}` : '';
  if (!parts.length) return `غير موجود في عرض الأسعار${miss}`;
  return `${money(sub * (1 + VAT))} ريال شامل الضريبة (${parts.join(' + ')} + ضريبة 15%)${miss}`;
}

// ---------- تفاصيل الطلب ----------
async function showOrder(id) {
  $('viewList').hidden = true; $('viewOrder').hidden = false;
  const box = $('order');
  box.replaceChildren(el('p', { class: 'empty', text: 'جاري التحميل…' }));
  window.scrollTo(0, 0);
  let o;
  try { o = await api(`/api/orders/${id}`); } catch (e) {
    box.replaceChildren(el('p', { class: 'empty', text: 'ما لقينا هذا الطلب.' })); return;
  }
  renderOrder(o);
}

function renderOrder(o) {
  const box = $('order');
  const waBtn = el('a', { class: 'btn btn-wa', href: waLink(o), target: '_blank', rel: 'noopener' });
  waBtn.innerHTML = WA_ICON + '<span>تواصل مع العميل واتساب</span>';

  const statusRow = el('div', { class: 'status-row' }, ...Object.entries(LABELS.status).map(([k, v]) =>
    el('button', { type: 'button', 'aria-pressed': String(o.status === k), onclick: () => update(o, { status: k }) }, v)));

  const note = el('textarea', { id: 'note', placeholder: 'ملاحظات داخلية (السعر المتفق عليه، موعد التسليم…)' });
  note.value = o.admin_note || '';

  const specs = el('dl', { class: 'specs' },
    el('dt', { text: 'نوع الكوب' }), el('dd', { text: LABELS.type[o.type] }),
    el('dt', { text: 'المقاس' }), el('dd', { text: `${o.size} أونصة` }),
    el('dt', { text: 'لون الكوب' }), el('dd', {}, colorName(o.color), el('span', { class: 'swatch', style: `background:${o.color}` })),
    el('dt', { text: 'الغطاء' }), el('dd', { text: LABELS.lid[o.lid] }),
    el('dt', { text: 'الطباعة' }), el('dd', { text: o.logo ? LABELS.mode[o.mode] : 'بدون شعار مرفوع' }),
    el('dt', { text: 'كمية الأكواب' }), el('dd', { text: o.qty ? `${fmtNum(o.qty)} كوب` : 'غير محددة' }),
    el('dt', { text: 'كمية الأغطية' }), el('dd', { text: o.lid === 'none' ? 'بدون' : (o.lid_qty ? `${fmtNum(o.lid_qty)} غطاء` : 'غير محددة') }),
    el('dt', { text: 'السعر التقديري' }), el('dd', { text: priceText(o) }),
  );

  box.replaceChildren(
    el('div', { class: 'card full order-head' },
      el('div', {}, el('h1', {}, 'طلب ', el('span', { text: `#${o.no}` })), el('time', { datetime: o.created_at, text: fmtDate(o.created_at) + (o.channel === 'whatsapp' ? ' • العميل كمّل عبر واتساب' : ' • من الموقع') })),
      el('span', { class: `chip ${o.status}`, text: LABELS.status[o.status] }),
    ),
    el('div', { class: 'card' },
      el('h2', { text: 'العميل' }),
      el('div', { class: 'customer' },
        el('span', { class: 'name', text: o.name }),
        el('span', { class: 'phone', text: phoneDisplay(o.phone) }),
        el('span', { text: `📍 ${o.city}` }),
      ),
      el('div', { class: 'actions' }, waBtn, el('a', { class: 'btn btn-ghost', href: `tel:+${o.phone}`, text: 'اتصال' })),
      o.notes ? el('div', {}, el('h2', { style: 'margin-top:16px', text: 'ملاحظات العميل' }), el('p', { class: 'notes', text: o.notes })) : null,
    ),
    el('div', { class: 'card' },
      el('h2', { text: 'التصميم' }),
      o.preview
        ? el('div', { class: 'preview zoomable', role: 'button', tabindex: '0', 'aria-label': 'تكبير المعاينة', onclick: () => openViewer(o.preview) }, el('img', { src: o.preview, alt: 'معاينة الكوب' }))
        : el('p', { class: 'empty', style: 'padding:10px 0', text: 'العميل ما أرفق معاينة.' }),
      o.logo ? el('div', { class: 'logo-box' },
        o.mode === 'file'
          ? el('button', { class: 'pdf-badge pdf-open', type: 'button', 'aria-label': 'فتح ملف PDF', onclick: () => openPdf(o.logo, o.logo_name || `طلب-${o.no}.pdf`) }, 'PDF')
          : el('div', { class: 'zoomable', role: 'button', tabindex: '0', 'aria-label': 'تكبير الشعار', onclick: () => openViewer(o.logo) }, el('img', { src: o.logo, alt: 'شعار العميل' })),
        el('div', {}, el('small', { text: o.mode === 'file' ? 'ملف التصميم الكامل (PDF)' : 'ملف الشعار الأصلي' }), el('b', { text: o.logo_name || 'logo' })),
        o.mode === 'file'
          ? el('button', { class: 'btn', type: 'button', onclick: () => openPdf(o.logo, o.logo_name || `طلب-${o.no}.pdf`) }, 'فتح الملف')
          : el('a', { class: 'btn btn-ghost', href: `${o.logo}?download`, text: 'تحميل' }),
      ) : null,
      o.preview ? el('div', { class: 'files' }, el('a', { class: 'btn btn-ghost', href: `${o.preview}?download`, text: 'تحميل المعاينة' })) : null,
    ),
    el('div', { class: 'card' }, el('h2', { text: 'المواصفات' }), specs),
    el('div', { class: 'card full' },
      el('h2', { text: 'حالة الطلب' }), statusRow,
      el('h2', { style: 'margin-top:18px', text: 'ملاحظات داخلية' }), note,
      el('div', { class: 'note-row' }, el('button', { class: 'btn', type: 'button', onclick: () => update(o, { admin_note: note.value }) }, 'حفظ الملاحظة')),
    ),
  );
}

async function update(o, patch) {
  try {
    const next = await api(`/api/orders/${o.id}`, { method: 'PATCH', body: patch });
    renderOrder(next);
    toast(patch.status ? `صارت حالة الطلب: ${LABELS.status[next.status]}` : 'انحفظت الملاحظة');
    loadList(false);
  } catch { toast('ما انحفظ التغيير، حاول مرة ثانية'); }
}

// ---------- التنقل ----------
let fromList = false; // هل وصلنا للصفحة الحالية من القائمة؟ (عشان الرجوع يرجع لنفس المكان)
function route() {
  closeViewer(true);
  const m = location.hash.match(/^#\/order\/(\d+)/);
  $('btnBack').hidden = !m;
  $('pushCard').classList.toggle('off-page', !!m);
  if (m) showOrder(m[1]);
  else { $('viewOrder').hidden = true; $('viewList').hidden = false; renderList(); }
}
window.addEventListener('hashchange', (e) => {
  fromList = !/#\/order\//.test(new URL(e.oldURL).hash);
  route();
});
$('btnBack').addEventListener('click', () => {
  if (fromList && history.length > 1) history.back();
  else location.hash = '#/';
});
$('btnRefresh').addEventListener('click', () => {
  loadList(true);
  const m = location.hash.match(/^#\/order\/(\d+)/);
  if (m) showOrder(m[1]);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadList(false); });
setInterval(() => { if (!document.hidden) loadList(false); }, 60_000);

// ---------- الإشعارات ----------
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let swReg = null;

function b64ToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

let pushOn = false;
async function pushState() {
  const card = $('pushCard');
  const bell = $('btnBell');
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) {
    if (isIOS && !standalone) {
      card.hidden = false;
      $('pushTitle').textContent = 'أضف اللوحة للشاشة الرئيسية';
      $('pushText').textContent = 'في الآيفون: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتح اللوحة من الأيقونة عشان تقدر تفعّل الإشعارات.';
      $('btnPush').hidden = true;
    }
    return;
  }
  const sub = swReg && await swReg.pushManager.getSubscription();
  const on = Notification.permission === 'granted' && !!sub;
  pushOn = on;
  bell.hidden = false;
  bell.classList.toggle('on', on);
  bell.setAttribute('aria-label', on ? 'الإشعارات مفعّلة' : 'تفعيل الإشعارات');
  bell.title = on ? 'الإشعارات مفعّلة' : 'تفعيل الإشعارات';
  if (on) { card.hidden = true; return; }
  card.hidden = false;
  $('btnPush').hidden = false;
  if (Notification.permission === 'denied') {
    $('pushTitle').textContent = 'الإشعارات مقفلة';
    $('pushText').textContent = 'فعّلها من إعدادات المتصفح أو الجوال لهذا الموقع، ثم ارجع هنا.';
    $('btnPush').hidden = true;
  }
}

async function enablePush() {
  const btn = $('btnPush');
  btn.disabled = true;
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('ما تم السماح بالإشعارات'); return; }
    const { key } = await api('/api/push/key');
    const sub = await swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    await api('/api/push/subscribe', { method: 'POST', body: sub.toJSON() });
    toast('تم تفعيل الإشعارات على هذا الجهاز ✅');
  } catch (e) {
    toast('تعذر تفعيل الإشعارات: ' + (e.message || e));
  } finally { btn.disabled = false; pushState(); }
}
$('btnPush').addEventListener('click', enablePush);
function toggleMenu(open) {
  const menu = $('bellMenu');
  const show = open ?? menu.hidden;
  menu.hidden = !show;
  $('btnBell').setAttribute('aria-expanded', String(show));
}
$('btnBell').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!pushOn) { enablePush(); return; }
  toggleMenu();
});
document.addEventListener('click', (e) => { if (!e.target.closest('.bell-wrap')) toggleMenu(false); });
$('btnPushOff').addEventListener('click', async () => {
  toggleMenu(false);
  try {
    const sub = await swReg.pushManager.getSubscription();
    if (sub) {
      await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
    toast('انوقفت الإشعارات على هذا الجهاز');
  } catch { toast('تعذر الإيقاف، حاول مرة ثانية'); }
  pushState();
});
$('btnTestPush').addEventListener('click', async () => {
  toggleMenu(false);
  try {
    const r = await api('/api/push/test', { method: 'POST' });
    toast(r.sent ? `انرسل لـ ${r.sent} جهاز` : 'ما فيه أجهزة مفعّلة');
  } catch { toast('تعذر الإرسال'); }
});

navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'new-order') loadList(false);
});

// ---------- عارض الصور (تكبير / تصغير / سحب) ----------
const V = { scale: 1, x: 0, y: 0, min: 1, max: 6, pointers: new Map(), start: null, open: false };
function applyView() {
  $('viewerImg').style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.scale})`;
  $('vZoom').textContent = Math.round(V.scale * 100) + '%';
}
function clampPan() {
  const img = $('viewerImg'), st = $('viewerStage');
  const w = img.offsetWidth * V.scale, h = img.offsetHeight * V.scale;
  const mx = Math.max(0, (w - st.clientWidth) / 2), my = Math.max(0, (h - st.clientHeight) / 2);
  V.x = Math.min(mx, Math.max(-mx, V.x));
  V.y = Math.min(my, Math.max(-my, V.y));
}
// تكبير حول نقطة معيّنة (عشان المكان اللي تحت إصبعك يبقى ثابت)
function zoomTo(next, cx, cy) {
  const st = $('viewerStage').getBoundingClientRect();
  next = Math.min(V.max, Math.max(V.min, next));
  const px = (cx ?? st.left + st.width / 2) - (st.left + st.width / 2);
  const py = (cy ?? st.top + st.height / 2) - (st.top + st.height / 2);
  const k = next / V.scale;
  V.x = px - (px - V.x) * k;
  V.y = py - (py - V.y) * k;
  V.scale = next;
  if (V.scale === 1) { V.x = 0; V.y = 0; }
  clampPan(); applyView();
}
function openViewer(src) {
  const img = $('viewerImg');
  img.src = src;
  V.scale = 1; V.x = 0; V.y = 0; applyView();
  $('viewer').hidden = false;
  V.open = true;
  document.body.style.overflow = 'hidden';
  history.pushState({ viewer: true }, '');
  $('vClose').focus();
}
function closeViewer(fromNav) {
  if (!V.open) return;
  V.open = false;
  $('viewer').hidden = true;
  document.body.style.overflow = '';
  V.pointers.clear();
  if (!fromNav && history.state?.viewer) history.back();
}
window.addEventListener('popstate', () => { if (V.open) closeViewer(true); });
$('vClose').addEventListener('click', () => closeViewer());
$('vIn').addEventListener('click', () => zoomTo(V.scale * 1.5));
$('vOut').addEventListener('click', () => zoomTo(V.scale / 1.5));
$('vReset').addEventListener('click', () => zoomTo(1));
document.addEventListener('keydown', (e) => {
  if (!V.open) return;
  if (e.key === 'Escape') closeViewer();
  else if (e.key === '+' || e.key === '=') zoomTo(V.scale * 1.25);
  else if (e.key === '-') zoomTo(V.scale / 1.25);
});
const stage = $('viewerStage');
stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(V.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
let lastTap = 0;
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  V.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (V.pointers.size === 1) {
    const now = Date.now();
    if (now - lastTap < 300) zoomTo(V.scale > 1 ? 1 : 2.5, e.clientX, e.clientY); // نقرتين
    lastTap = now;
    V.start = { x: e.clientX - V.x, y: e.clientY - V.y };
    stage.classList.add('dragging');
  } else if (V.pointers.size === 2) {
    const [a, b] = [...V.pointers.values()];
    V.start = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: V.scale };
  }
});
stage.addEventListener('pointermove', (e) => {
  if (!V.pointers.has(e.pointerId)) return;
  V.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (V.pointers.size === 2 && V.start?.dist) {
    const [a, b] = [...V.pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    zoomTo(V.start.scale * d / V.start.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
  } else if (V.pointers.size === 1 && V.start && V.start.x !== undefined && V.scale > 1) {
    V.x = e.clientX - V.start.x; V.y = e.clientY - V.start.y;
    clampPan(); applyView();
  }
});
function endPointer(e) {
  V.pointers.delete(e.pointerId);
  stage.classList.remove('dragging');
  if (V.pointers.size === 1) {
    const p = [...V.pointers.values()][0];
    V.start = { x: p.x - V.x, y: p.y - V.y };
  } else if (!V.pointers.size) V.start = null;
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
// الضغط على الخلفية (بدون تكبير) يقفل العارض
stage.addEventListener('click', (e) => { if (e.target === stage && V.scale === 1) closeViewer(); });

// ---------- التشغيل ----------
(async function init() {
  try { const me = await api('/api/me'); $('me').textContent = me.email; } catch { /* تتم إعادة التحميل */ }
  if ('serviceWorker' in navigator) {
    try { swReg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; } catch { /* بدون إشعارات */ }
  }
  pushState();
  await loadList(false);
  route();
})();


// ---------- عارض PDF داخل التطبيق (رجوع / حفظ / مشاركة) ----------
const P = { open: false, blob: null, name: 'file.pdf', job: 0 };
let pdfjsMod = null;
const loadPdfjs = async () => {
  if (!pdfjsMod) {
    pdfjsMod = await import('/vendor/pdfjs/pdf.min.mjs');
    pdfjsMod.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return pdfjsMod;
};
const safeName = (n) => (/\.pdf$/i.test(n) ? n : n + '.pdf');

async function openPdf(src, name) {
  const job = ++P.job;
  P.open = true; P.blob = null; P.name = safeName(name);
  $('pdfTitle').textContent = P.name;
  const pages = $('pdfPages');
  pages.innerHTML = '<p class="pdfv-msg">جاري فتح الملف…</p>';
  $('pdfv').hidden = false;
  document.body.style.overflow = 'hidden';
  history.pushState({ pdf: true }, '');
  $('pdfBack').focus();
  try {
    const res = await fetch(src, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('fetch');
    const buf = await res.arrayBuffer();
    if (job !== P.job) return;
    P.blob = new Blob([buf], { type: 'application/pdf' });
    const lib = await loadPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    if (job !== P.job) return;
    pages.innerHTML = '';
    const width = Math.min(1000, pages.clientWidth - 20);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      if (job !== P.job) return;
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      c.setAttribute('aria-label', `صفحة ${i} من ${doc.numPages}`);
      pages.append(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  } catch (err) {
    if (job !== P.job) return;
    pages.innerHTML = '<p class="pdfv-msg">ما قدرنا نعرض الملف هنا، تقدر تحفظه أو تشاركه من الأزرار فوق.</p>';
  }
}
function closePdf(fromNav) {
  if (!P.open) return;
  P.open = false; P.job++;
  $('pdfv').hidden = true;
  $('pdfPages').innerHTML = '';
  document.body.style.overflow = '';
  if (!fromNav && history.state?.pdf) history.back();
}
window.addEventListener('popstate', () => { if (P.open) closePdf(true); });
document.addEventListener('keydown', (e) => { if (P.open && e.key === 'Escape') closePdf(); });
$('pdfBack').addEventListener('click', () => closePdf());

async function pdfFile() {
  for (let i = 0; i < 50 && !P.blob && P.open; i++) await new Promise(r => setTimeout(r, 100));
  return P.blob ? new File([P.blob], P.name, { type: 'application/pdf' }) : null;
}
async function sharePdf() {
  const file = await pdfFile();
  if (!file) return toast('الملف لسا ما تحمّل');
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: P.name }); } catch (e) { if (e.name !== 'AbortError') toast('ما قدرنا نشارك الملف'); }
    return true;
  }
  return false;
}
function downloadPdf(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// حفظ: على الآيفون نفتح قائمة المشاركة (فيها «حفظ في الملفات») لأن التنزيل المباشر يطلع من التطبيق
$('pdfSave').addEventListener('click', async () => {
  const file = await pdfFile();
  if (!file) return toast('الملف لسا ما تحمّل');
  if (isIOS && await sharePdf()) return;
  downloadPdf(file);
  toast('تم حفظ الملف');
});
$('pdfShare').addEventListener('click', async () => {
  if (await sharePdf()) return;
  const file = await pdfFile();
  if (file) { downloadPdf(file); toast('المشاركة غير مدعومة هنا، فحفظنا الملف بدلها'); }
});
