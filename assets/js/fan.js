// =========================================================
// DSNA — قراءة ملف "مروحة الكوب" PDF وفردها لتصميم مستطيل يلف الكوب
// المروحة = قطاع من حلقة دائرية: الحافة الكبيرة = فوهة الكوب، الصغيرة = القاعدة
// =========================================================

const PDFJS = new URL('../vendor/pdfjs/pdf.min.mjs', import.meta.url).href;
const WORKER = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
let pdfjsLib = null;

async function lib() {
  if (!pdfjsLib) {
    pdfjsLib = await import(PDFJS);
    pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
  }
  return pdfjsLib;
}

export async function openPdf(file) {
  const pdfjs = await lib();
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
}

// نرسم الصفحة على خلفية بيضاء بحيث يكون أطول ضلع ≈ 2400 بكسل
export async function renderPage(pdf, n, longSide = 2400) {
  const page = await pdf.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const scale = longSide / Math.max(v1.width, v1.height);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp, background: '#ffffff' }).promise;
  return c;
}

// ملاءمة دائرة لمجموعة نقاط (طريقة Kåsa)
function fitCircle(pts) {
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  const n = pts.length;
  for (const [x, y] of pts) {
    const z = x * x + y * y;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
  }
  // نحل: [sxx sxy sx; sxy syy sy; sx sy n] [a b c] = [sxz syz sz]
  const M = [[sxx, sxy, sx, sxz], [sxy, syy, sy, syz], [sx, sy, n, sz]];
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let k = 0; k < 3; k++) {
      if (k === i) continue;
      const f = M[k][i] / M[i][i];
      for (let j = i; j < 4; j++) M[k][j] -= f * M[i][j];
    }
  }
  const a = M[0][3] / M[0][0], b = M[1][3] / M[1][1], c = M[2][3] / M[2][2];
  const cx = a / 2, cy = b / 2;
  return { cx, cy, r: Math.sqrt(c + cx * cx + cy * cy) };
}

function rotate180(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.translate(c.width, c.height); x.rotate(Math.PI); x.drawImage(src, 0, 0);
  return c;
}

// يفرد المروحة إلى صورة مستطيلة (العرض = محيط الكوب، الأعلى = الفوهة)
// يرجع null لو ما لقى شكل واضح
export function unwrapFan(srcCanvas, _flipped = false) {
  const W = srcCanvas.width, H = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const px = ctx.getImageData(0, 0, W, H).data;
  const rawInk = (x, y) => {
    const i = (y * W + x) * 4;
    return px[i] < 238 || px[i + 1] < 238 || px[i + 2] < 238;
  };

  // نأخذ أكبر شكل متصل فقط (نتجاهل الكتابات وعلامات القص اللي حول المروحة)
  const G = Math.max(1, Math.round(Math.max(W, H) / 700));
  const gw = Math.ceil(W / G), gh = Math.ceil(H / G);
  const grid = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = Math.min(W - 1, gx * G + (G >> 1)), y = Math.min(H - 1, gy * G + (G >> 1));
    if (rawInk(x, y)) grid[gy * gw + gx] = 1;
  }
  const comp = new Int32Array(gw * gh);
  let best = 0, bestSize = 0, label = 0;
  const stack = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || comp[i]) continue;
    label++; let size = 0;
    stack.push(i); comp[i] = label;
    while (stack.length) {
      const j = stack.pop(); size++;
      const jx = j % gw, jy = (j - jx) / gw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = jx + dx, ny = jy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const k = ny * gw + nx;
        if (grid[k] && !comp[k]) { comp[k] = label; stack.push(k); }
      }
    }
    if (size > bestSize) { bestSize = size; best = label; }
  }
  if (!best) return null;
  // بكسل ينتمي للشكل الرئيسي (مع هامش خلية حوله)
  const inMain = (x, y) => {
    const gx = Math.floor(x / G), gy = Math.floor(y / G);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = gx + dx, ny = gy + dy;
      if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && comp[ny * gw + nx] === best) return true;
    }
    return false;
  };
  const ink = (x, y) => rawInk(x, y) && inMain(x, y);

  // حدود الشكل
  let minX = W, maxX = -1, minY = H, maxY = -1;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    if (ink(x, y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0 || maxX - minX < W * 0.15 || maxY - minY < H * 0.08) return null;
  const bw = maxX - minX;

  // أعلى وأسفل نقطة في كل عمود (من الوسط فقط عشان الزوايا المدوّرة)
  const top = [], bot = [];
  for (let x = Math.round(minX + bw * 0.22); x <= minX + bw * 0.78; x += 3) {
    let t = -1, b = -1;
    for (let y = minY; y <= maxY; y++) if (ink(x, y)) { t = y; break; }
    for (let y = maxY; y >= minY; y--) if (ink(x, y)) { b = y; break; }
    if (t >= 0) { top.push([x, t]); bot.push([x, b]); }
  }
  if (top.length < 20) return null;

  const cTop = fitCircle(top), cBot = fitCircle(bot);
  const midY = (minY + maxY) / 2;

  // مروحة مقلوبة (المركز فوق)؟ نقلب الصفحة ونعيد
  if (cTop && cTop.cy < midY && cTop.r < bw * 20 && !_flipped) return unwrapFan(rotate180(srcCanvas), true);

  // ملف مستطيل عادي (الحواف شبه مستقيمة): نقصه كما هو
  const flat = !cTop || !cBot || cTop.r > bw * 12 || cBot.r > bw * 12 || cTop.cy < midY;
  if (flat) {
    const c = document.createElement('canvas');
    c.width = bw; c.height = maxY - minY;
    c.getContext('2d').drawImage(srcCanvas, minX, minY, bw, maxY - minY, 0, 0, c.width, c.height);
    return { canvas: c, fan: false };
  }

  const cx = (cTop.cx + cBot.cx) / 2, cy = (cTop.cy + cBot.cy) / 2;
  const dist = (p) => Math.hypot(p[0] - cx, p[1] - cy);
  const Ro = top.reduce((s, p) => s + dist(p), 0) / top.length;
  const Ri = bot.reduce((s, p) => s + dist(p), 0) / bot.length;
  if (!(Ro > Ri * 1.05)) return null;

  // الزاوية: نمشي على نصف القطر الأوسط من المنتصف لليمين ولليسار لين ينتهي الحبر
  const rm = (Ro + Ri) / 2;
  const at = (r, t) => [Math.round(cx + r * Math.sin(t)), Math.round(cy - r * Math.cos(t))];
  const inside = (r, t) => { const [x, y] = at(r, t); return x >= 0 && y >= 0 && x < W && y < H && ink(x, y); };
  const step = 0.6 / rm;
  const edge = (dir) => {
    let t = 0, miss = 0, last = 0;
    while (Math.abs(t) < Math.PI * 0.95) {
      t += dir * step;
      if (inside(rm, t) || inside(Ri + (Ro - Ri) * 0.3, t) || inside(Ri + (Ro - Ri) * 0.7, t)) { last = t; miss = 0; }
      else if (++miss > 12) break;
    }
    return last;
  };
  const t0 = edge(-1), t1 = edge(1);
  if (t1 - t0 < 0.1) return null;

  // الفرد: كل عمود = زاوية، كل صف = نصف قطر
  const outW = Math.min(4096, Math.round(rm * (t1 - t0)));
  const outH = Math.min(2048, Math.round(Ro - Ri));
  const out = document.createElement('canvas');
  out.width = outW; out.height = outH;
  const octx = out.getContext('2d');
  const img = octx.createImageData(outW, outH);
  const d = img.data;
  for (let v = 0; v < outH; v++) {
    const r = Ro - (v + 0.5) * (Ro - Ri) / outH;
    for (let u = 0; u < outW; u++) {
      const t = t0 + (u + 0.5) * (t1 - t0) / outW;
      const fx = cx + r * Math.sin(t), fy = cy - r * Math.cos(t);
      // تقريب ثنائي الخط
      const x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
      const ax = fx - x0, ay = fy - y0;
      const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4;
      const o = (v * outW + u) * 4;
      for (let k = 0; k < 3; k++) {
        d[o + k] = (px[i00 + k] * (1 - ax) + px[i10 + k] * ax) * (1 - ay) + (px[i01 + k] * (1 - ax) + px[i11 + k] * ax) * ay;
      }
      d[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return { canvas: out, fan: true };
}
