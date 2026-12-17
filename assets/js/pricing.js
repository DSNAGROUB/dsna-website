// =========================================================
// DSNA — حاسبة السعر التقديري (من عرض أسعار الشركة)
// الأسعار بالريال لكل 1000 حبة، أكواب جدار مزدوج (دابل)، وهي أسعار ابتداءً من (الحد الأدنى)
// لتعديل الأسعار: غيّر الجدول تحت فقط
// =========================================================

// شرائح الكمية: [من, إلى]
export const TIERS = [
  [1000, 2999],     // من 1 إلى 3 آلاف
  [3000, 5999],     // من 3 إلى 5 آلاف
  [6000, 10999],    // من 6 إلى 10 آلاف
  [11000, 20999],   // من 11 إلى 20 ألف
  [21000, 50999],   // من 21 إلى 50 ألف
  [51000, Infinity] // من 51 إلى 100 ألف وأكثر
];

// سعر الألف حبة لكل مقاس حسب الشريحة (نفس ترتيب TIERS)
export const PRICES = {
  4: [290, 250, 200, 190, 180, 175],
  7: [350, 290, 250, 240, 230, 225],
  9: [450, 380, 340, 330, 320, 310],
  12: [550, 450, 410, 390, 380, 370],
};
export const PRICED_TYPES = ['double'];
export const CLICHE = 200;   // سعر الكليشة: مرة وحدة لكل تصميم
export const SAMPLE = 100;   // سعر العينة: يُخصم من مبلغ البيع
export const MIN_QTY = 1000;
export const BIG_QTY = 100000;

const nf = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

// أقل سعر للمقاس (للعرض "يبدأ من")
export const fromPrice = (size) => PRICES[size] ? Math.min(...PRICES[size]) : null;

export function estimate(type, size, qty) {
  qty = Math.floor(Number(qty) || 0);
  if (!qty) return { status: 'empty' };
  if (!PRICED_TYPES.includes(type)) return { status: 'type' };
  if (!PRICES[size]) return { status: 'size', size };
  if (qty < MIN_QTY) return { status: 'min' };
  const i = TIERS.findIndex(([a, b]) => qty >= a && qty <= b);
  const perK = PRICES[size][i];
  const cups = perK / 1000 * qty;
  return { status: 'ok', qty, perK, perCup: perK / 1000, cups, total: cups + CLICHE, big: qty > BIG_QTY };
}

// نص مختصر للملخص ورسالة واتساب
export function estimateText(est) {
  if (est.status !== 'ok') return 'يحدده فريق دسنا';
  return `ابتداءً من ${nf(est.total)} ريال (${nf(est.perCup, 2)} ريال للكوب + كليشة ${CLICHE} ريال)`;
}

// صندوق السعر تحت خانة الكمية
export function renderPriceBox(box, est, size) {
  const row = (k, v, cls = '') => `<div class="pb-row ${cls}"><span>${k}</span><b>${v}</b></div>`;
  let html;
  switch (est.status) {
    case 'empty':
      html = `<p class="pb-hint">اكتب الكمية ويطلع لك السعر التقديري تلقائيًا.</p>`; break;
    case 'min':
      html = `<p class="pb-warn">الحد الأدنى للطلب ${nf(MIN_QTY)} كوب.</p>`; break;
    case 'type':
      html = `<p class="pb-hint">الأسعار المعلنة حاليًا لأكواب <b>الجدار المزدوج</b>. سعر هذا النوع يرسله لك فريق دسنا بعد الطلب.</p>`; break;
    case 'size':
      html = `<p class="pb-hint">سعر مقاس ${size} أونصة يرسله لك فريق دسنا بعد الطلب.</p>`; break;
    default:
      html = `
        <div class="pb-head">السعر التقديري <small>(ابتداءً من)</small></div>
        ${row('سعر الكوب الواحد', `${nf(est.perCup, 2)} ريال`)}
        ${row('سعر الألف كوب', `${nf(est.perK)} ريال`)}
        ${row(`${nf(est.qty)} كوب`, `${nf(est.cups)} ريال`)}
        ${row('الكليشة (مرة وحدة لكل تصميم)', `${nf(CLICHE)} ريال`)}
        ${row('الإجمالي التقديري', `${nf(est.total)} ريال`, 'pb-total')}
        <p class="pb-note">الأسعار ابتداءً من، والسعر النهائي يتأكد مع فريق دسنا. العينة ${SAMPLE} ريال وتنخصم من قيمة الطلب.${est.big ? ' للكميات فوق 100 ألف تواصل معنا لسعر خاص.' : ''}</p>`;
  }
  box.innerHTML = html;
  box.dataset.status = est.status;
}
