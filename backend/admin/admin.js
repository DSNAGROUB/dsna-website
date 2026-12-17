// لوحة طلبات دسنا
'use strict';

const LABELS = {
  status: { new: 'جديد', contacted: 'تم التواصل', production: 'قيد التنفيذ', done: 'مكتمل', cancelled: 'ملغي' },
  type: { single: 'جدار واحد', double: 'جدار مزدوج', ripple: 'جدار مموّج' },
  mode: { front: 'شعار أمامي', both: 'أمامي وخلفي', wrap: 'تغليف كامل' },
  lid: { black: 'غطاء أسود', white: 'غطاء أبيض', none: 'بدون غطاء' },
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
        el('div', { class: 's', text: `${o.city} • ${LABELS.type[o.type]} • ${o.size} أونصة${o.qty ? ' • ' + fmtNum(o.qty) + ' كوب' : ''}` }),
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
    el('dt', { text: 'الكمية' }), el('dd', { text: o.qty ? `${fmtNum(o.qty)} كوب` : 'غير محددة' }),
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
        ? el('a', { class: 'preview', href: o.preview, target: '_blank' }, el('img', { src: o.preview, alt: 'معاينة الكوب' }))
        : el('p', { class: 'empty', style: 'padding:10px 0', text: 'العميل ما أرفق معاينة.' }),
      o.logo ? el('div', { class: 'logo-box' },
        el('img', { src: o.logo, alt: 'شعار العميل' }),
        el('div', {}, el('small', { text: 'ملف الشعار الأصلي' }), el('b', { text: o.logo_name || 'logo' })),
        el('a', { class: 'btn btn-ghost', href: `${o.logo}?download`, text: 'تحميل' }),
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
function route() {
  const m = location.hash.match(/^#\/order\/(\d+)/);
  if (m) showOrder(m[1]);
  else { $('viewOrder').hidden = true; $('viewList').hidden = false; renderList(); }
}
window.addEventListener('hashchange', route);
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

async function pushState() {
  const card = $('pushCard');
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
  $('btnTestPush').hidden = !on;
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
$('btnTestPush').addEventListener('click', async () => {
  try {
    const r = await api('/api/push/test', { method: 'POST' });
    toast(r.sent ? `انرسل لـ ${r.sent} جهاز` : 'ما فيه أجهزة مفعّلة');
  } catch { toast('تعذر الإرسال'); }
});

navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'new-order') loadList(false);
});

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
