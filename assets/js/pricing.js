// =========================================================
// DSNA — حاسبة السعر التقديري (من عرض أسعار الشركة)
// الأسعار بالريال لكل 1000 حبة، أكواب جدار مزدوج (دابل)، + ضريبة القيمة المضافة 15%، بدون كليشة
// لتعديل الأسعار: غيّر الجدول تحت فقط
// =========================================================

// شرائح الكمية: [من, إلى]
export const TIERS = [
  [1, 2999],        // من 1 إلى 3 آلاف (أقل طلب = سعر هذي الشريحة)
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

// أسعار الأغطية لكل 1000 غطاء حسب المقاس. تُباع بمضاعفات الألف فقط (1000، 2000، ...) والحد الأدنى 1000
export const LID_PRICES = {
  4: { white: 70, black: 70, clear: 70, premium: 180 },
  7: { white: 80, black: 80, clear: 80, premium: 190 },
  9: { white: 90, black: 90, clear: 90, premium: 200 },
  12: { white: 100, black: 100, clear: 100, premium: 210 },
};
export const LID_PACK = 1000;
export const LID_NAMES = { white: 'غطاء أبيض', black: 'غطاء أسود', clear: 'غطاء شفاف', premium: 'غطاء فاخر' };

export const VAT = 0.15;     // ضريبة القيمة المضافة
export const SAMPLE = 100;   // سعر العينة: يُخصم من مبلغ البيع
export const MIN_QTY = 1;
export const BIG_QTY = 100000;

const nf = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

// كمية الأغطية: لازم تكون 1000 أو مضاعفاتها (0 / فاضي = ما يبي أغطية)
export function lidQtyError(v) {
  const n = Math.floor(Number(v) || 0);
  if (!n) return '';
  if (n < LID_PACK) return 'ما ينفع، الحد الأدنى للأغطية 1,000 غطاء';
  if (n % LID_PACK) return 'ما ينفع، الأغطية تُباع بالألف فقط: 1,000 أو 2,000 أو 3,000 وهكذا';
  return '';
}
// العدد المعتمد للأغطية (0 إذا فاضي أو غير صحيح)
export const lidCount = (v) => {
  const n = Math.floor(Number(v) || 0);
  return n && !lidQtyError(n) ? n : 0;
};

// qty = كمية الأكواب، lidQty = كمية الأغطية (منفصلة)
export function estimate(type, size, qty, lid = 'none', lidQty = 0) {
  qty = Math.floor(Number(qty) || 0);
  const lids = lid && lid !== 'none' ? lidCount(lidQty) : 0;
  if (qty < 1 && !lids) return { status: 'empty' };
  const out = { qty, cup: null, lid: null, notes: [] };

  if (qty < 1) { /* أغطية فقط */ }
  else if (!PRICED_TYPES.includes(type)) out.notes.push('type');
  else if (!PRICES[size]) out.notes.push('size');
  else {
    const i = TIERS.findIndex(([a, b]) => qty >= a && qty <= b);
    const perK = PRICES[size][i];
    out.cup = { perK, perCup: perK / 1000, amount: perK / 1000 * qty };
  }

  if (lids) {
    const perK = LID_PRICES[size]?.[lid];
    if (perK) out.lid = { kind: lid, perK, count: lids, amount: perK * lids / LID_PACK };
    else out.notes.push('lid');
  }

  if (!out.cup && !out.lid) return { status: out.notes[0] || 'type', size, notes: out.notes };
  out.subtotal = (out.cup?.amount || 0) + (out.lid?.amount || 0);
  out.vat = out.subtotal * VAT;
  out.total = out.subtotal + out.vat;
  out.status = 'ok';
  out.big = qty > BIG_QTY;
  return out;
}

// نص مختصر للملخص ورسالة واتساب
export function estimateText(est) {
  if (est.status !== 'ok') return 'يحدده فريق دسنا';
  const parts = [];
  if (est.cup) parts.push(`أكواب ${nf(est.cup.amount, 2)}`);
  if (est.lid) parts.push(`${nf(est.lid.count)} ${LID_NAMES[est.lid.kind]} ${nf(est.lid.amount, 2)}`);
  const missing = est.notes.length ? ' + باقي البنود يحددها فريق دسنا' : '';
  return `${nf(est.total, 2)} ريال شامل الضريبة: ${parts.join(' + ')}${missing}`;
}

const NOTE_TEXT = (n, size) => ({
  type: 'سعر الأكواب لهذا النوع يرسله لك فريق دسنا، والأسعار المعلنة لأكواب <b>الجدار المزدوج</b>.',
  size: `سعر أكواب مقاس ${size} أونصة يرسله لك فريق دسنا.`,
  lid: `سعر الغطاء لمقاس ${size} أونصة يرسله لك فريق دسنا.`,
}[n]);

// صندوق السعر تحت خانة الكمية
export function renderPriceBox(box, est, size) {
  const row = (k, v, cls = '') => `<div class="pb-row ${cls}"><span>${k}</span><b>${v}</b></div>`;
  let html;
  if (est.status === 'empty') {
    html = `<p class="pb-hint">اكتب كمية الأكواب أو الأغطية ويطلع لك السعر تلقائيًا.</p>`;
  } else if (est.status !== 'ok') {
    html = (est.notes || [est.status]).map(n => `<p class="pb-hint">${NOTE_TEXT(n, size)}</p>`).join('');
  } else {
    const c = est.cup, l = est.lid;
    html = `<div class="pb-head">السعر</div>`
      + (c ? row('سعر الكوب الواحد', `${nf(c.perCup, 2)} ريال`)
           + row(`${nf(est.qty)} كوب`, `${nf(c.amount, 2)} ريال`) : '')
      + (l ? row(`${nf(l.count)} ${LID_NAMES[l.kind]}`, `${nf(l.amount, 2)} ريال`) : '')
      + row('ضريبة القيمة المضافة 15%', `${nf(est.vat, 2)} ريال`)
      + row('الإجمالي شامل الضريبة', `${nf(est.total, 2)} ريال`, 'pb-total')
      + (est.notes.length ? est.notes.map(n => `<p class="pb-hint pb-missing">${NOTE_TEXT(n, size)}</p>`).join('') : '')
      + `<p class="pb-note">${l ? 'الأغطية تُباع بالألف فقط، والحد الأدنى 1,000 غطاء. ' : ''}العينة ${SAMPLE} ريال وتنخصم من قيمة الطلب.${est.big ? ' للكميات فوق 100 ألف تواصل معنا لسعر خاص.' : ''}</p>`;
  }
  box.innerHTML = html;
  box.dataset.status = est.status;
}
