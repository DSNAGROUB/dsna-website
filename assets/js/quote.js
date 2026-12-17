// =========================================================
// DSNA — صفحة طلب عرض السعر: ملف تصميم PDF + بيانات الطلب، ويتسجل كطلب في لوحة الطلبات
// =========================================================
const ORDER_API = 'https://api.dsna.net/orders';
const WA_NUMBER = '966590180000';
const MAX_FILE_MB = 15;
import { estimate, estimateText, renderPriceBox, MIN_QTY, lidCount, lidQtyError } from './pricing.js?v=6';

const LABELS = {
  type: { single: 'جدار واحد', double: 'جدار مزدوج', ripple: 'جدار مموّج' },
  lid: { white: 'غطاء أبيض', black: 'غطاء أسود', clear: 'غطاء شفاف', premium: 'غطاء فاخر', none: 'بدون غطاء' },
};

const $ = (id) => document.getElementById(id);
const state = { type: 'single', size: 12, lid: 'black', pdfFile: null };

const ui = {
  input: $('pdfInput'), drop: $('pdfDrop'), row: $('pdfRow'), name: $('pdfName'), meta: $('pdfMeta'),
  remove: $('btnRemovePdf'), error: $('pdfError'), noFile: $('pdfNoFile'),
  qty: $('qty'), errQty: $('errQty'), lidQty: $('lidQty'), lidQtyWrap: $('lidQtyWrap'), errLidQty: $('errLidQty'),
  name_: $('cName'), phone: $('cPhone'), city: $('cCity'), notes: $('cNotes'),
  errName: $('errName'), errPhone: $('errPhone'), errCity: $('errCity'),
  btn: $('btnOrder'), send: $('btnSend'),
  actions: document.querySelector('.panel-actions'), contact: $('contactStep'),
  done: $('orderDone'), no: $('orderNo'), doneText: $('orderDoneText'), doneWa: $('btnDoneWa'), again: $('btnNewOrder'),
  toast: $('toast'),
};

let toastTimer;
function toast(msg, ms = 4500) {
  ui.toast.textContent = msg;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms);
}

// ---------- الاختيارات ----------
document.querySelectorAll('[data-group]').forEach(groupEl => {
  const group = groupEl.dataset.group;
  groupEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-value]');
    if (!btn) return;
    state[group] = group === 'size' ? Number(btn.dataset.value) : btn.dataset.value;
    groupEl.querySelectorAll('[data-value]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    updatePrice();
  });
});
// من صفحة المنتجات: quote.html?type=ripple&size=12
{
  const q = new URLSearchParams(location.search);
  const pick = (group, v) => {
    const b = document.querySelector(`[data-group="${group}"] [data-value="${v}"]`);
    if (b) b.click();
  };
  if (q.get('type')) pick('type', q.get('type'));
  if (q.get('size')) pick('size', q.get('size'));
}

// ---------- السعر التقديري ----------
function updatePrice() {
  ui.lidQtyWrap.hidden = state.lid === 'none';
  if (typeof checkLidQty === 'function') checkLidQty();
  renderPriceBox($('priceBox'), estimate(state.type, state.size, ui.qty.value, state.lid, ui.lidQty.value), state.size);
}
ui.qty.addEventListener('input', updatePrice);
ui.lidQty.addEventListener('input', updatePrice);
// تنبيه بالأحمر إذا الكمية مو من مضاعفات الألف
function checkLidQty() {
  const msg = state.lid === 'none' ? '' : lidQtyError(ui.lidQty.value);
  ui.errLidQty.textContent = msg;
  ui.errLidQty.hidden = !msg;
  ui.lidQty.setAttribute('aria-invalid', String(!!msg));
  return !msg;
}
ui.lidQty.addEventListener('input', checkLidQty);
function lidQtyBlocked() {
  if (checkLidQty()) return false;
  ui.lidQty.focus({ preventScroll: true });
  ui.lidQty.scrollIntoView({ block: 'center', behavior: 'smooth' });
  toast(ui.errLidQty.textContent);
  return true;
}
function lidQtyText() {
  if (state.lid === 'none') return 'بدون';
  const n = lidCount(ui.lidQty.value);
  return n ? `${n.toLocaleString('en-US')} غطاء` : 'غير محددة';
}
updatePrice();

// ---------- ملف PDF ----------
function pdfError(msg) { ui.error.textContent = msg; ui.error.hidden = !msg; }
const fmtSize = (b) => b / 1024 < 1024 ? `${(b / 1024).toFixed(0)} كيلوبايت` : `${(b / 1048576).toFixed(1)} ميجا`;

async function handlePdf(file) {
  pdfError('');
  if (!file) return;
  if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) { pdfError('لازم يكون الملف بصيغة PDF.'); return; }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    pdfError(`حجم الملف كبير (${(file.size / 1048576).toFixed(1)} ميجا). الحد الأعلى ${MAX_FILE_MB} ميجا.`);
    return;
  }
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') { pdfError('الملف مو PDF صحيح.'); return; }
  state.pdfFile = file;
  ui.name.textContent = file.name;
  ui.meta.textContent = fmtSize(file.size);
  ui.row.hidden = false;
  ui.noFile.hidden = true;
}
ui.input.addEventListener('change', () => handlePdf(ui.input.files[0]));
['dragenter', 'dragover'].forEach(ev => ui.drop.addEventListener(ev, e => { e.preventDefault(); ui.drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach(ev => ui.drop.addEventListener(ev, e => { e.preventDefault(); ui.drop.classList.remove('drag'); }));
ui.drop.addEventListener('drop', e => handlePdf(e.dataTransfer.files[0]));
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());
ui.remove.addEventListener('click', () => {
  state.pdfFile = null; ui.input.value = '';
  ui.row.hidden = true; ui.noFile.hidden = false; pdfError('');
});

// ---------- التحقق ----------
// نفس قواعد صفحة التصميم: أرقام سعودية أو دولية، والأرقام العربية مقبولة
function validPhone(raw) {
  let p = String(raw).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[^\d+]/g, '');
  if (p.startsWith('+')) p = p.slice(1); else if (p.startsWith('00')) p = p.slice(2);
  else if (/^05\d{8}$/.test(p)) p = '966' + p.slice(1);
  else if (/^5\d{8}$/.test(p)) p = '966' + p;
  if (!/^\d{8,15}$/.test(p)) return false;
  return !p.startsWith('966') || /^9665\d{8}$/.test(p);
}
function setErr(input, errEl, bad) {
  errEl.hidden = !bad;
  input.setAttribute('aria-invalid', String(bad));
}
function validate() {
  const qty = parseInt(ui.qty.value, 10);
  const checks = [
    [ui.qty, ui.errQty, !(qty >= MIN_QTY)],
    [ui.name_, ui.errName, ui.name_.value.trim().length < 2],
    [ui.phone, ui.errPhone, !validPhone(ui.phone.value)],
    [ui.city, ui.errCity, ui.city.value.trim().length < 2],
  ];
  let first = null;
  for (const [inp, err, bad] of checks) { setErr(inp, err, bad); if (bad && !first) first = inp; }
  if (first) {
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('كمّل بيانات الطلب أولًا');
    return false;
  }
  return true;
}
[[ui.qty, ui.errQty], [ui.name_, ui.errName], [ui.phone, ui.errPhone], [ui.city, ui.errCity]].forEach(([inp, err]) =>
  inp.addEventListener('input', () => { if (inp.getAttribute('aria-invalid') === 'true') setErr(inp, err, false); }));

function specs() {
  const qty = parseInt(ui.qty.value, 10);
  return [
    ['نوع الكوب', LABELS.type[state.type]],
    ['المقاس', `${state.size} أونصة`],
    ['الغطاء', LABELS.lid[state.lid]],
    ['كمية الأكواب', `${qty.toLocaleString('en-US')} كوب`],
    ['كمية الأغطية', lidQtyText()],
    ['السعر التقديري', estimateText(estimate(state.type, state.size, qty, state.lid, ui.lidQty.value))],
    ['التصميم', state.pdfFile ? 'ملف PDF مرفق' : 'بدون ملف (يحتاج تصميم)'],
  ];
}
function waMessage(orderNo) {
  const lines = [`السلام عليكم، أرسلت طلب عرض سعر من موقع دسنا رقمه ${orderNo}`];
  for (const [k, v] of specs()) lines.push(`• ${k}: ${v}`);
  lines.push(`• الاسم: ${ui.name_.value.trim()}`, `• المدينة: ${ui.city.value.trim()}`);
  return lines.join('\n');
}

// ---------- الإرسال ----------
let sending = false;
async function submitOrder(channel) {
  if (sending) return;
  if (!validate()) return;
  if (lidQtyBlocked()) return;
  const token = document.querySelector('[name="cf-turnstile-response"]')?.value;
  if (!token) {
    $('turnstile').scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('علّم خانة «التحقق من أنك إنسان» ثم اضغط الإرسال');
    return;
  }
  let waWin = null;
  if (channel === 'whatsapp') { try { waWin = window.open('', '_blank'); } catch { waWin = null; } }

  const btn = channel === 'whatsapp' ? ui.send : ui.btn;
  const label = btn.querySelector('span');
  const oldLabel = label.textContent;
  sending = true;
  ui.btn.disabled = true; ui.send.disabled = true;
  btn.classList.add('loading');
  label.textContent = 'جاري تسجيل الطلب';
  try {
    const fd = new FormData();
    fd.append('name', ui.name_.value.trim());
    fd.append('phone', ui.phone.value.trim());
    fd.append('city', ui.city.value.trim());
    const note = ui.notes.value.trim();
    fd.append('notes', `[طلب عرض سعر]${note ? '\n' + note : ''}`);
    fd.append('type', state.type);
    fd.append('size', String(state.size));
    fd.append('color', '#ffffff');
    fd.append('lid', state.lid);
    fd.append('mode', state.pdfFile ? 'file' : 'front');
    fd.append('qty', ui.qty.value);
    fd.append('lid_qty', state.lid === 'none' ? '' : String(lidCount(ui.lidQty.value) || ''));
    fd.append('channel', channel);
    fd.append('cf-turnstile-response', token);
    if (state.pdfFile) fd.append('logo', state.pdfFile, state.pdfFile.name);

    const res = await fetch(ORDER_API, { method: 'POST', body: fd });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      throw new Error({
        captcha: 'انتهت صلاحية التحقق، علّم الخانة مرة ثانية ثم أرسل',
        validation: 'تأكد من بياناتك (الاسم والجوال والمدينة)',
        too_large: 'ملف التصميم كبير جدًا',
        bad_logo: 'ملف التصميم لازم يكون PDF صحيح',
      }[out.error] || 'صار خطأ أثناء الإرسال. جرّب مرة ثانية');
    }
    const no = `#${out.order}`;
    ui.no.textContent = no;
    ui.actions.hidden = true;
    ui.contact.hidden = true;
    ui.done.hidden = false;
    if (channel === 'whatsapp') {
      const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waMessage(no))}`;
      ui.doneText.textContent = 'تم تسجيل طلبك. كمّل المحادثة معنا على واتساب، ورقم طلبك مكتوب في الرسالة.';
      ui.doneWa.href = url;
      ui.doneWa.hidden = false;
      if (waWin && !waWin.closed) waWin.location.href = url;
      else toast('اضغط «كمّل على واتساب» لفتح المحادثة', 7000);
    } else {
      ui.doneText.textContent = 'شكرًا لك! فريق مصنع دسنا بيتواصل معك على واتساب قريبًا بعرض السعر.';
      ui.doneWa.hidden = true;
    }
    ui.done.focus();
    ui.done.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (err) {
    if (waWin && !waWin.closed) waWin.close();
    toast(err.message && !/fetch|network/i.test(err.message) ? err.message : 'تعذر الاتصال. تأكد من الإنترنت وحاول مرة ثانية', 6000);
    window.turnstile?.reset();
  } finally {
    sending = false;
    ui.btn.disabled = false; ui.send.disabled = false;
    btn.classList.remove('loading');
    label.textContent = oldLabel;
  }
}

ui.btn.addEventListener('click', () => submitOrder('site'));
ui.send.addEventListener('click', () => submitOrder('whatsapp'));
ui.again.addEventListener('click', () => {
  ui.done.hidden = true; ui.actions.hidden = false; ui.contact.hidden = false;
  ui.doneWa.hidden = true; ui.notes.value = '';
  ui.remove.click();
  window.turnstile?.reset();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
