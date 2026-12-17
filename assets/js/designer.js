// =========================================================
// DSNA — مصمم الكوب ثلاثي الأبعاد
// يلف تصميم العميل على كوب ورقي مخروطي بدون تمطيط للشعار
// =========================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { estimate, estimateText, renderPriceBox, lidCount, lidQtyError } from './pricing.js?v=6';

// ---------- الإعدادات (عدّلها من هنا) ----------
const WA_NUMBER = '966590180000';
const MAX_FILE_MB = 15;
const LOW_RES_PX = 600;          // أقل من كذا نعطي تنبيه دقة
const MAX_TEXTURE_SRC = 2048;    // نصغّر الصور الكبيرة لهذا الحد

// أبعاد تقريبية بالمليمتر: قطر الفتحة، قطر القاعدة، الارتفاع
const SIZES = {
  4: { top: 62, bottom: 46, h: 62 },
  7: { top: 76, bottom: 54, h: 86 },
  9: { top: 80, bottom: 56, h: 95 },
  12: { top: 90, bottom: 60, h: 110 },
};
const LABELS = {
  type: { single: 'جدار واحد', double: 'جدار مزدوج', ripple: 'جدار مموّج' },
  mode: { front: 'شعار أمامي', both: 'أمامي وخلفي', wrap: 'تغليف كامل', file: 'ملف تصميم كامل PDF' },
  lid: { white: 'غطاء أبيض', black: 'غطاء أسود', clear: 'غطاء شفاف', premium: 'غطاء فاخر', none: 'بدون غطاء' },
  color: {
    '#ffffff': 'أبيض', '#c9a47c': 'كرافت', '#1f2228': 'أسود', '#2e3192': 'كحلي',
    '#0f9bd7': 'سماوي', '#2e7d4f': 'أخضر', '#c62f3a': 'أحمر',
  },
};
const PAPER_COLOR = '#f3efe6';

const state = {
  mode: 'front', type: 'single', size: 12, color: '#ffffff', lid: 'black',
  scale: 0.45, posY: 0.5, rot: 0,
  image: null, imageName: '', autoRotate: true,
  source: 'logo',          // logo = شعار/صورة، pdf = ملف تصميم كامل (مروحة)
  fan: null, pdfFile: null, pdfDoc: null,
};

// ---------- عناصر الصفحة ----------
const $ = (id) => document.getElementById(id);
const viewer = $('viewer');
const ui = {
  loading: $('viewerLoading'), error: $('viewerError'),
  file: $('fileInput'), drop: $('dropzone'), fileRow: $('fileRow'), thumb: $('fileThumb'),
  fileName: $('fileName'), fileMeta: $('fileMeta'), fileWarn: $('fileWarn'), fileError: $('fileError'),
  remove: $('btnRemoveFile'), sliders: $('logoSliders'),
  scale: $('rngScale'), posY: $('rngPosY'), rot: $('rngRot'),
  outScale: $('outScale'), outPosY: $('outPosY'), outRot: $('outRot'),
  custom: $('customColor'), qty: $('qty'), lidQty: $('lidQty'), lidQtyWrap: $('lidQtyWrap'), errLidQty: $('errLidQty'), summary: $('summary'),
  send: $('btnSend'), download: $('btnDownload'),
  btnRotate: $('btnRotate'), btnReset: $('btnResetView'), toast: $('toast'),
};

// ---------- المشهد ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
} catch (err) {
  ui.loading.hidden = true;
  ui.error.hidden = false;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
viewer.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', 'معاينة الكوب ثلاثية الأبعاد');
renderer.domElement.setAttribute('role', 'img');

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
keyLight.position.set(2.5, 4, 3);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xdbeeff, 0.6);
rimLight.position.set(-3, 2, -2);
scene.add(rimLight);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 1.2;
controls.maxDistance = 9;
controls.minPolarAngle = Math.PI * 0.12;
controls.maxPolarAngle = Math.PI * 0.6;
controls.autoRotate = true;
controls.autoRotateSpeed = 2.2;
// في الجوال: السحب الأفقي يلف الكوب، والسحب العمودي يمرر الصفحة
renderer.domElement.style.touchAction = 'pan-y';

// ---------- نسيج التصميم ----------
const designCanvas = document.createElement('canvas');
const dctx = designCanvas.getContext('2d');
let designTexture = null;
let geo = null; // أبعاد الكوب الحالي: R, r, H, y0
let cup = null;
let shadow = null;

const lerp = (a, b, t) => a + (b - a) * t;
const radiusAt = (y) => lerp(geo.r, geo.R, y / geo.H);

function dims() {
  const d = SIZES[state.size];
  const R = d.top / 200, r = d.bottom / 200, H = d.h / 100;
  const y0 = state.type === 'double' ? H * 0.04 : 0; // الجدار الخارجي للمزدوج يبدأ أعلى بقليل
  return { R, r, H, y0 };
}

function setupCanvas() {
  const slant = Math.hypot(geo.H - geo.y0, geo.R - radiusAt(geo.y0));
  const W = 2048;
  const Hc = Math.round(W * slant / (2 * Math.PI * geo.R));
  designCanvas.width = W;
  designCanvas.height = Math.max(256, Math.min(2048, Hc));
  if (designTexture) designTexture.dispose();
  designTexture = new THREE.CanvasTexture(designCanvas);
  designTexture.colorSpace = THREE.SRGBColorSpace;
  designTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  designTexture.wrapS = designTexture.wrapT = THREE.ClampToEdgeWrapping;
}

// صورة افتراضية "شعارك هنا"
function makePlaceholder() {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 420;
  const x = c.getContext('2d');
  const dark = luminance(state.color) < 0.5;
  const ink = dark ? 'rgba(255,255,255,.9)' : '#2E3192';
  x.strokeStyle = ink; x.lineWidth = 8; x.setLineDash([26, 18]);
  roundRect(x, 12, 12, 616, 396, 48); x.stroke();
  x.setLineDash([]);
  x.fillStyle = ink;
  x.save();
  x.translate(320, 150); x.scale(0.16, 0.16); x.translate(-425, -446);
  x.fill(new Path2D('M36 182 H490 C700 182 815 300 815 450 C815 625 690 710 470 710 H165 C105 710 75 703 62 692 C36 660 31 600 41 535 L270 530 C302 530 316 546 332 575 C362 628 402 665 428 665 C455 665 522 612 545 540 C560 495 560 405 545 360 C522 292 458 222 428 222 C400 222 357 262 332 308 C316 338 302 355 270 355 L36 352 Z'));
  x.restore();
  x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '800 78px Tajawal, sans-serif';
  x.fillText('شعارك هنا', 320, 290);
  return c;
}

function roundRect(x, l, t, w, h, r) {
  x.beginPath();
  x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// يرسم الشعار سطرًا سطرًا حتى يظهر بنسبته الحقيقية على المخروط
function drawLogo(src, angleDeg, maxWidthFrac) {
  const CW = designCanvas.width, CH = designCanvas.height;
  const sw = src.width, sh = src.height;
  const aspect = sw / sh;
  const minCirc = CW * radiusAt(geo.y0) / geo.R; // محيط أضيق نقطة بوحدات البكسل
  let lh = state.scale * CH;
  let lw = lh * aspect;
  const maxW = minCirc * maxWidthFrac;
  if (lw > maxW) { lw = maxW; lh = lw / aspect; }
  const top = (1 - state.posY) * (CH - lh);
  const rows = Math.ceil(lh);
  const phi = angleDeg / 360;
  for (let i = 0; i < rows; i++) {
    const cy = Math.floor(top + i);
    const v = 1 - (cy + 0.5) / CH;
    const rr = radiusAt(lerp(geo.y0, geo.H, v));
    const circ = CW * rr / geo.R;
    const cx = CW / 2 + phi * circ;
    const syTop = (i / lh) * sh;
    const syH = Math.max(sh / lh, 0.5);
    for (const k of [-1, 0, 1]) {
      dctx.drawImage(src, 0, syTop, sw, syH, cx - lw / 2 + k * circ, cy, lw, 1.6);
    }
  }
}

// تغليف كامل: الصورة تغطي محيط الكوب بالكامل
function drawWrap(src) {
  const CW = designCanvas.width, CH = designCanvas.height;
  const avgCirc = CW * (radiusAt(geo.y0) + geo.R) / (2 * geo.R);
  const target = avgCirc / CH;
  let sx = 0, sy = 0, sw = src.width, sh = src.height;
  if (sw / sh > target) { const nw = sh * target; sx = (sw - nw) / 2; sw = nw; }
  else { const nh = sw / target; sy = (sh - nh) / 2; sh = nh; }
  for (let cy = 0; cy < CH; cy++) {
    const v = 1 - (cy + 0.5) / CH;
    const rr = radiusAt(lerp(geo.y0, geo.H, v));
    const circ = CW * rr / geo.R;
    dctx.drawImage(src, sx, sy + (cy / CH) * sh, sw, Math.max(sh / CH, 0.5), CW / 2 - circ / 2, cy, circ, 1.6);
  }
}

// ملف PDF: التصميم المفرود يغطي محيط الكوب بالكامل (كل صف = محيط ذاك الارتفاع)
function drawFan(src) {
  const CW = designCanvas.width, CH = designCanvas.height;
  // نقص هامش القص ومنطقة اللصق من الأطراف (مثل القص الفعلي في المصنع)
  const tx = state.fanIsArc ? 0.022 : 0, ty = state.fanIsArc ? 0.035 : 0;
  const sx = src.width * tx, sw = src.width * (1 - 2 * tx);
  const sy0 = src.height * ty, sh = src.height * (1 - 2 * ty);
  for (let cy = 0; cy < CH; cy++) {
    const v = 1 - (cy + 0.5) / CH;
    const rr = radiusAt(lerp(geo.y0, geo.H, v));
    const circ = CW * rr / geo.R;
    dctx.drawImage(src, sx, sy0 + (cy / CH) * sh, sw, Math.max(sh / CH, 0.5), CW / 2 - circ / 2, cy, circ, 1.6);
  }
}

function drawDesign() {
  const CW = designCanvas.width, CH = designCanvas.height;
  dctx.clearRect(0, 0, CW, CH);
  if (state.source === 'pdf' && state.fan) {
    dctx.fillStyle = '#ffffff'; dctx.fillRect(0, 0, CW, CH);
    dctx.imageSmoothingEnabled = true; dctx.imageSmoothingQuality = 'high';
    drawFan(state.fan);
    designTexture.needsUpdate = true;
    return;
  }
  dctx.fillStyle = state.color;
  dctx.fillRect(0, 0, CW, CH);
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';

  const src = state.image || makePlaceholder();
  if (state.image && state.mode === 'wrap') {
    drawWrap(src);
  } else if (state.image && state.mode === 'both') {
    drawLogo(src, state.rot, 0.45);
    drawLogo(src, state.rot + 180, 0.45);
  } else {
    drawLogo(src, state.rot, 0.9);
  }
  designTexture.needsUpdate = true;
}

let drawQueued = false;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; drawDesign(); });
}

// ---------- بناء الكوب ----------
function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach(m => m.dispose());
  });
}

function buildCup() {
  if (cup) { scene.remove(cup); disposeGroup(cup); }
  geo = dims();
  setupCanvas();
  const { R, r, H, y0 } = geo;
  const ripple = state.type === 'ripple';
  cup = new THREE.Group();

  // الجدار الخارجي (مكان الطباعة)
  const radial = ripple ? 480 : 192;
  const wallGeo = new THREE.CylinderGeometry(R, radiusAt(y0), H - y0, radial, 1, true, Math.PI);
  wallGeo.translate(0, (H + y0) / 2, 0);
  const pos = wallGeo.attributes.position;
  const uv = wallGeo.attributes.uv;
  const FLUTES = 64;
  for (let i = 0; i < pos.count; i++) {
    const u0 = uv.getX(i);
    const y = pos.getY(i);
    const rr = radiusAt(y);
    const theta = (u0 - 0.5) * Math.PI * 2;
    // خريطة بطول القوس: الشعار ما يتمطط بين أعلى وأسفل الكوب
    uv.setXY(i, 0.5 + theta * rr / (2 * Math.PI * R), (y - y0) / (H - y0));
    if (ripple) {
      const amp = R * 0.022;
      const k = (rr + amp * (0.5 - 0.5 * Math.cos(theta * FLUTES))) / rr;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
  }
  uv.needsUpdate = true;
  if (ripple) wallGeo.computeVertexNormals();

  const wallMat = new THREE.MeshStandardMaterial({
    map: designTexture, roughness: ripple ? 0.78 : 0.55, metalness: 0,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  cup.add(wall);

  // الجدار الداخلي
  const innerGeo = new THREE.CylinderGeometry(R * 0.985, r * 0.985, H, 96, 1, true);
  innerGeo.translate(0, H / 2, 0);
  const paper = new THREE.MeshStandardMaterial({ color: PAPER_COLOR, roughness: 0.9, side: THREE.BackSide });
  cup.add(new THREE.Mesh(innerGeo, paper));

  // الكوب الداخلي الظاهر أسفل الجدار المزدوج
  if (y0 > 0) {
    const r0 = r * 0.97;
    const baseGeo = new THREE.CylinderGeometry(radiusAt(y0) * 0.97, r0, y0 + 0.004, 96, 1, true);
    baseGeo.translate(0, (y0 + 0.004) / 2, 0);
    cup.add(new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 })));
  }

  // القاعدة
  const bottomIn = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.98, 64),
    new THREE.MeshStandardMaterial({ color: PAPER_COLOR, roughness: 0.9 })
  );
  bottomIn.rotation.x = -Math.PI / 2;
  bottomIn.position.y = H * 0.05;
  cup.add(bottomIn);
  const bottomOut = new THREE.Mesh(
    new THREE.CircleGeometry(r * (y0 > 0 ? 0.97 : 1), 64),
    new THREE.MeshStandardMaterial({ color: PAPER_COLOR, roughness: 0.9 })
  );
  bottomOut.rotation.x = Math.PI / 2;
  bottomOut.position.y = 0.002;
  cup.add(bottomOut);

  // الحافة الملفوفة
  const rimTube = R * 0.032;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(R + rimTube * 0.25, rimTube, 16, 160),
    new THREE.MeshStandardMaterial({ color: '#f7f6f2', roughness: 0.6 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = H;
  cup.add(rim);

  // الغطاء
  if (state.lid !== 'none') cup.add(buildLid(R, H));

  // ظل ناعم تحت الكوب
  if (!shadow) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    grad.addColorStop(0, 'rgba(20,24,40,.45)');
    grad.addColorStop(0.5, 'rgba(20,24,40,.18)');
    grad.addColorStop(1, 'rgba(20,24,40,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.002;
    scene.add(shadow);
  }
  shadow.scale.setScalar(R * 4.2);

  scene.add(cup);
  drawDesign();
  fitCamera(true);
}

function buildLid(R, H) {
  const g = new THREE.Group();
  const kind = state.lid;
  // المواد حسب نوع الغطاء
  const LID_LOOK = {
    white: { color: '#f2f2f0', hole: '#cfcfcb' },
    black: { color: '#1d1f24', hole: '#08090b' },
    premium: { color: '#141518', hole: '#050506' },
    clear: { color: '#dff1ff', hole: '#b9c6d3' },
  };
  const look = LID_LOOK[kind] || LID_LOOK.black;
  let mat;
  if (kind === 'clear') {
    // بلاستيك شفاف: نشوف حافة الكوب من خلاله
    mat = new THREE.MeshPhysicalMaterial({
      color: look.color, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.2,
      clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, depthWrite: false,
    });
  } else if (kind === 'premium') {
    // غطاء فاخر: لمعة عالية وطبقة لامعة
    mat = new THREE.MeshPhysicalMaterial({
      color: look.color, roughness: 0.18, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide,
    });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.35, metalness: 0, side: THREE.DoubleSide });
  }
  // الفاخر بقبة أعلى وحلقة بارزة
  const P = (kind === 'premium' ? [
    [0, 0.40], [0.50, 0.40], [0.60, 0.39], [0.68, 0.36], [0.74, 0.30], [0.78, 0.22], [0.82, 0.17],
    [0.92, 0.175], [1.02, 0.13], [1.065, 0.09], [1.08, 0.02], [1.07, -0.05], [1.04, -0.065],
  ] : [
    [0, 0.30], [0.60, 0.30], [0.68, 0.285], [0.74, 0.24], [0.79, 0.16], [0.84, 0.13],
    [1.02, 0.12], [1.065, 0.085], [1.08, 0.02], [1.07, -0.05], [1.04, -0.065],
  ]).map(([x, y]) => new THREE.Vector2(x * R, y * R));
  const lid = new THREE.Mesh(new THREE.LatheGeometry(P, 160), mat);
  lid.renderOrder = kind === 'clear' ? 2 : 0;
  g.add(lid);

  // فتحة الشرب
  const topY = kind === 'premium' ? 0.402 : 0.302;
  const hole = new THREE.Mesh(
    new THREE.CapsuleGeometry(R * 0.045, R * 0.17, 6, 16),
    new THREE.MeshStandardMaterial({ color: look.hole, roughness: 0.6, transparent: kind === 'clear', opacity: kind === 'clear' ? 0.6 : 1 })
  );
  hole.rotation.z = Math.PI / 2;
  hole.scale.set(0.25, 1, 1);
  hole.position.set(0, R * topY, R * (kind === 'premium' ? 0.36 : 0.42));
  g.add(hole);

  g.position.y = H;
  return g;
}

// ---------- الكاميرا ----------
const fit = { target: new THREE.Vector3(), dist: 4, frames: 0 };
const VIEW_DIR = new THREE.Vector3(0, 0.32, 1).normalize();

// المسافة المناسبة حتى يملأ الكوب الإطار
function computeFit(aspect, margin = 1.3) {
  const lidH = state.lid === 'none' ? 0 : geo.R * (state.lid === 'premium' ? 0.4 : 0.3);
  const h = geo.H + lidH;
  const w = geo.R * 2.3;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distV = (h * margin / 2) / t;
  const distH = (w * (margin + 0.05) / 2) / (t * aspect);
  return { dist: Math.max(distV, distH) + geo.R * 0.6, targetY: h * 0.48 };
}

function fitCamera(animate) {
  const f = computeFit(camera.aspect);
  fit.dist = f.dist;
  fit.target.set(0, f.targetY, 0);
  controls.maxDistance = fit.dist * 2.2;
  controls.minDistance = Math.max(0.6, fit.dist * 0.45);
  if (animate && camera.position.lengthSq() > 0) {
    fit.frames = 45;
  } else {
    controls.target.copy(fit.target);
    camera.position.copy(fit.target).addScaledVector(VIEW_DIR, fit.dist);
    controls.update();
  }
}

function resetView() {
  fit.frames = 0;
  fitCamera(false);
}

// ---------- الحلقة والتحجيم ----------
function resize() {
  const w = viewer.clientWidth, h = viewer.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (geo) fitCamera(true);
}
new ResizeObserver(resize).observe(viewer);

function tick() {
  if (fit.frames > 0) {
    fit.frames--;
    controls.target.lerp(fit.target, 0.15);
    const dir = camera.position.clone().sub(controls.target);
    const d = dir.length();
    dir.setLength(d + (fit.dist - d) * 0.15);
    camera.position.copy(controls.target).add(dir);
  }
  controls.update();
  renderer.render(scene, camera);
}

// إيقاف الدوران التلقائي أثناء لمس المستخدم ثم استئنافه
let resumeTimer;
controls.addEventListener('start', () => {
  controls.autoRotate = false;
  fit.frames = 0;
  clearTimeout(resumeTimer);
});
controls.addEventListener('end', () => {
  clearTimeout(resumeTimer);
  if (state.autoRotate) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 3500);
});

// ---------- رفع الصورة ----------
function showError(msg) { ui.fileError.textContent = msg; ui.fileError.hidden = !msg; }
function showWarn(msg) { ui.fileWarn.textContent = msg; ui.fileWarn.hidden = !msg; }

async function handleFile(file) {
  showError(''); showWarn('');
  if (!file) return;
  const okTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
  if (!okTypes.includes(file.type)) {
    showError('صيغة الملف غير مدعومة. ارفع صورة PNG أو JPG أو WEBP أو SVG.');
    return;
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    showError(`حجم الملف كبير (${(file.size / 1048576).toFixed(1)} ميجا). الحد الأعلى ${MAX_FILE_MB} ميجا.`);
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1000, h = img.naturalHeight || 1000;
    // نجهز نسخة مناسبة للنسيج (ونحوّل SVG إلى صورة نقطية)
    const k = Math.min(1, MAX_TEXTURE_SRC / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    state.image = c;
    state.imageName = file.name;
    state.imageFile = file;

    ui.thumb.src = c.toDataURL('image/png');
    ui.fileName.textContent = file.name;
    ui.fileMeta.textContent = `${w}×${h} بكسل • ${(file.size / 1024 < 1024 ? (file.size / 1024).toFixed(0) + ' كيلوبايت' : (file.size / 1048576).toFixed(1) + ' ميجا')}`;
    ui.fileRow.hidden = false;
    if (file.type !== 'image/svg+xml' && Math.min(w, h) < LOW_RES_PX) {
      showWarn('دقة الصورة منخفضة. المعاينة بتشتغل عادي، لكن للطباعة نحتاج ملف بدقة أعلى أو ملف فكتور (AI / PDF / SVG).');
    }
    requestDraw();
    updateSummary();
  } catch {
    showError('ما قدرنا نقرأ الصورة. جرّب ملف ثاني.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

ui.file.addEventListener('change', () => { handleFile(ui.file.files[0]); });
['dragenter', 'dragover'].forEach(ev => ui.drop.addEventListener(ev, e => {
  e.preventDefault(); ui.drop.classList.add('drag');
}));
['dragleave', 'drop'].forEach(ev => ui.drop.addEventListener(ev, e => {
  e.preventDefault(); ui.drop.classList.remove('drag');
}));
ui.drop.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));
// منع المتصفح من فتح الصورة لو أفلتت خارج المنطقة
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

ui.remove.addEventListener('click', () => {
  state.image = null; state.imageName = ''; state.imageFile = null;
  ui.file.value = '';
  ui.fileRow.hidden = true;
  showWarn(''); showError('');
  requestDraw();
  updateSummary();
});

// ---------- ملف تصميم كامل PDF ----------
const pdfUi = {
  input: $('pdfInput'), drop: $('pdfDrop'), row: $('pdfRow'), name: $('pdfName'), meta: $('pdfMeta'),
  remove: $('btnRemovePdf'), pageWrap: $('pdfPageWrap'), page: $('pdfPage'), error: $('pdfError'), noFile: $('pdfNoFile'),
};
let fanMod = null;
const loadFan = () => (fanMod ||= import('./fan.js?v=2'));
function pdfError(msg) { pdfUi.error.textContent = msg; pdfUi.error.hidden = !msg; }

function applySource() {
  const pdf = state.source === 'pdf';
  $('srcLogo').hidden = pdf;
  $('srcPdf').hidden = !pdf;
  $('stepMode').hidden = pdf;    // طريقة الطباعة ولون الكوب يحددها الملف نفسه
  $('stepColor').hidden = pdf;
  // نعيد ترقيم الخطوات الظاهرة
  let n = 0;
  document.querySelectorAll('#designerForm .step').forEach(f => {
    if (f.hidden) return;
    const num = f.querySelector('.step-num');
    if (num) num.textContent = String(++n);
  });
  if (pdf) loadFan().catch(() => {}); // نجهز قارئ PDF مسبقًا
  requestDraw();
}

async function showPdfPage(n) {
  pdfError('');
  pdfUi.meta.textContent = 'جاري قراءة التصميم…';
  try {
    const { renderPage, unwrapFan } = await loadFan();
    const page = await renderPage(state.pdfDoc, n);
    const res = unwrapFan(page);
    if (!res) throw new Error('shape');
    state.fan = res.canvas;
    state.fanIsArc = res.fan;
    const pages = state.pdfDoc.numPages;
    pdfUi.meta.textContent = `${res.fan ? 'تم فرد التصميم على الكوب' : 'تم وضع التصميم على الكوب'}${pages > 1 ? ` • صفحة ${n} من ${pages}` : ''}`;
  } catch {
    state.fan = null;
    pdfUi.meta.textContent = '';
    pdfError('ما قدرنا نتعرف على تصميم الكوب في هذي الصفحة. تأكد إن الملف فيه مروحة الكوب (التصميم المفرود)، أو تواصل معنا واتساب.');
  }
  requestDraw();
  updateSummary();
}

async function handlePdf(file) {
  pdfError('');
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) { pdfError('لازم يكون الملف بصيغة PDF.'); return; }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    pdfError(`حجم الملف كبير (${(file.size / 1048576).toFixed(1)} ميجا). الحد الأعلى ${MAX_FILE_MB} ميجا.`);
    return;
  }
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') { pdfError('الملف مو PDF صحيح.'); return; }

  pdfUi.name.textContent = file.name;
  pdfUi.meta.textContent = 'جاري فتح الملف…';
  pdfUi.row.hidden = false;
  pdfUi.noFile.hidden = true;
  try {
    const { openPdf } = await loadFan();
    state.pdfDoc?.destroy?.();
    state.pdfDoc = await openPdf(file);
  } catch {
    pdfUi.row.hidden = true; pdfUi.noFile.hidden = false;
    pdfError('ما قدرنا نفتح ملف PDF. جرّب ملف ثاني.');
    return;
  }
  state.pdfFile = file;
  const pages = state.pdfDoc.numPages;
  pdfUi.page.replaceChildren(...Array.from({ length: pages }, (_, i) => new Option(`الصفحة ${i + 1}`, String(i + 1))));
  pdfUi.pageWrap.hidden = pages < 2;
  await showPdfPage(1);
}

pdfUi.input.addEventListener('change', () => handlePdf(pdfUi.input.files[0]));
['dragenter', 'dragover'].forEach(ev => pdfUi.drop.addEventListener(ev, e => { e.preventDefault(); pdfUi.drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach(ev => pdfUi.drop.addEventListener(ev, e => { e.preventDefault(); pdfUi.drop.classList.remove('drag'); }));
pdfUi.drop.addEventListener('drop', e => handlePdf(e.dataTransfer.files[0]));
pdfUi.page.addEventListener('change', () => showPdfPage(Number(pdfUi.page.value)));
pdfUi.remove.addEventListener('click', () => {
  state.pdfDoc?.destroy?.();
  state.pdfDoc = null; state.pdfFile = null; state.fan = null;
  pdfUi.input.value = '';
  pdfUi.row.hidden = true; pdfUi.pageWrap.hidden = true; pdfUi.noFile.hidden = false;
  pdfError('');
  requestDraw();
  updateSummary();
});

// ---------- أزرار الاختيار ----------
function setPressed(group, value) {
  document.querySelectorAll(`[data-group="${group}"] [data-value]`).forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.value === String(value)));
  });
}

document.querySelectorAll('[data-group]').forEach(groupEl => {
  const group = groupEl.dataset.group;
  groupEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-value]');
    if (!btn) return;
    const raw = btn.dataset.value;
    const value = group === 'size' ? Number(raw) : raw;
    if (state[group] === value) return;
    state[group] = value;
    setPressed(group, raw);
    if (group === 'color') ui.custom.closest('.swatch-custom').classList.remove('active');
    onChange(group);
  });
});

ui.custom.addEventListener('input', () => {
  state.color = ui.custom.value.toLowerCase();
  setPressed('color', '__none__');
  ui.custom.closest('.swatch-custom').classList.add('active');
  onChange('color');
});

function onChange(group) {
  if (group === 'source') applySource();
  if (group === 'size' || group === 'type' || group === 'lid') buildCup();
  else requestDraw();
  if (group === 'mode') syncSliders();
  updateSummary();
}

// ---------- المنزلقات ----------
function syncSliders() {
  ui.sliders.classList.toggle('disabled', state.mode === 'wrap' && !!state.image);
  ui.outScale.textContent = Math.round(state.scale * 100) + '%';
  ui.outPosY.textContent = state.posY > 0.66 ? 'أعلى' : state.posY < 0.34 ? 'أسفل' : 'الوسط';
  ui.outRot.textContent = state.rot + '°';
}
ui.scale.addEventListener('input', () => { state.scale = +ui.scale.value; syncSliders(); requestDraw(); });
ui.posY.addEventListener('input', () => { state.posY = +ui.posY.value; syncSliders(); requestDraw(); });
ui.rot.addEventListener('input', () => { state.rot = +ui.rot.value; syncSliders(); requestDraw(); });

// ---------- الملخص ----------
function colorName(hex) { return LABELS.color[hex] || hex.toUpperCase(); }
function specs() {
  const qty = parseInt(ui.qty.value, 10);
  return [
    ['نوع الكوب', LABELS.type[state.type]],
    ['المقاس', `${state.size} أونصة`],
    ['لون الكوب', state.source === 'pdf' ? 'حسب ملف التصميم' : colorName(state.color)],
    ['الغطاء', LABELS.lid[state.lid]],
    ['الطباعة', state.source === 'pdf'
      ? (state.pdfFile ? LABELS.mode.file : 'ملف PDF (لم يُرفع بعد)')
      : (state.image ? LABELS.mode[state.mode] : 'بدون تصميم بعد')],
    ['كمية الأكواب', qty > 0 ? `${qty.toLocaleString('en-US')} كوب` : 'غير محددة'],
    ['كمية الأغطية', lidQtyText()],
    ['السعر التقديري', estimateText(estimate(state.type, state.size, qty, state.lid, ui.lidQty.value))],
  ];
}
function updateSummary() {
  ui.lidQtyWrap.hidden = state.lid === 'none';
  if (typeof checkLidQty === 'function') checkLidQty();
  renderPriceBox($('priceBox'), estimate(state.type, state.size, ui.qty.value, state.lid, ui.lidQty.value), state.size);
  ui.summary.innerHTML = '';
  for (const [k, v] of specs()) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    ui.summary.append(dt, dd);
  }
}
ui.qty.addEventListener('input', updateSummary);
ui.lidQty.addEventListener('input', updateSummary);
// الأغطية بالألف: نقرّب لأعلى عند الخروج من الخانة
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

// ---------- صورة المعاينة ----------
function snapshotCanvas() {
  const S = 1200, BAR = 130, AREA = S - BAR - 10;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const x = c.getContext('2d');
  const bg = x.createRadialGradient(S / 2, S * 0.35, 50, S / 2, S * 0.4, S * 0.8);
  bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#e4e9f1');
  x.fillStyle = bg; x.fillRect(0, 0, S, S);

  // نرسم لقطة مربعة من نفس زاوية العرض الحالية، والكوب يملأ الإطار
  const prevSize = renderer.getSize(new THREE.Vector2());
  const prevPR = renderer.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevPos = camera.position.clone();
  // زاوية ثابتة من الأمام دائمًا (الشعار مواجه)، مهما كان العميل مدوّر الكوب
  const dir = VIEW_DIR.clone();
  const f = computeFit(1, 1.28);
  const target = new THREE.Vector3(0, f.targetY, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(AREA, AREA, false);
  camera.aspect = 1;
  camera.updateProjectionMatrix();
  camera.position.copy(target).addScaledVector(dir, f.dist);
  camera.lookAt(target);
  renderer.render(scene, camera);
  x.drawImage(renderer.domElement, (S - AREA) / 2, 5, AREA, AREA);
  // نرجع العارض كما كان
  renderer.setPixelRatio(prevPR);
  renderer.setSize(prevSize.x, prevSize.y, false);
  camera.aspect = prevAspect;
  camera.updateProjectionMatrix();
  camera.position.copy(prevPos);
  camera.lookAt(controls.target);
  renderer.render(scene, camera);
  // شريط سفلي بالمواصفات
  x.fillStyle = '#2E3192'; x.fillRect(0, S - 130, S, 130);
  x.fillStyle = '#0F9BD7'; x.fillRect(0, S - 136, S, 6);
  x.fillStyle = '#fff';
  x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'middle';
  x.font = '800 40px Tajawal, sans-serif';
  x.fillText('معاينة تصميم الكوب', S - 50, S - 86);
  x.font = '500 28px Tajawal, sans-serif';
  const s = specs();
  x.fillText(`${s[0][1]} • ${s[1][1]} • ${s[2][1]} • ${s[3][1]}`, S - 50, S - 40);
  x.direction = 'ltr'; x.textAlign = 'left';
  x.font = '800 44px Montserrat, sans-serif';
  x.fillText('DSNA', 50, S - 66);
  return c;
}

function downloadDataURL(dataURL, name) {
  const a = document.createElement('a');
  a.href = dataURL; a.download = name;
  document.body.append(a); a.click(); a.remove();
}

let toastTimer;
function toast(msg, ms = 4500) {
  ui.toast.textContent = msg;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms);
}

const FILE_NAME = 'dsna-cup-preview.png';

ui.download.addEventListener('click', () => {
  downloadDataURL(snapshotCanvas().toDataURL('image/png'), FILE_NAME);
  toast('تم تحميل صورة المعاينة');
});

// ---------- إرسال الطلب (من الموقع أو عبر واتساب) ----------
// الزرّين يسجلون الطلب في النظام أولًا؛ زر واتساب بعدها يفتح محادثة دسنا برقم الطلب
const ORDER_API = 'https://api.dsna.net/orders';
const form = {
  name: $('cName'), phone: $('cPhone'), city: $('cCity'), notes: $('cNotes'),
  errName: $('errName'), errPhone: $('errPhone'), errCity: $('errCity'),
  btn: $('btnOrder'), done: $('orderDone'), no: $('orderNo'), again: $('btnNewOrder'),
  doneText: $('orderDoneText'), doneWa: $('btnDoneWa'),
  actions: document.querySelector('.panel-actions'), step: $('contactStep'),
};

const toLatinDigits = (s) => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function validPhone(raw) {
  let p = toLatinDigits(raw).replace(/[^\d+]/g, '');
  if (p.startsWith('+')) p = p.slice(1); else if (p.startsWith('00')) p = p.slice(2);
  else if (/^05\d{8}$/.test(p)) p = '966' + p.slice(1);
  else if (/^5\d{8}$/.test(p)) p = '966' + p;
  if (!/^\d{8,15}$/.test(p)) return false;
  return !p.startsWith('966') || /^9665\d{8}$/.test(p);
}

function setFieldError(input, errEl, bad) {
  input.setAttribute('aria-invalid', String(bad));
  errEl.hidden = !bad;
  return bad;
}
function validateContact() {
  const bad = [
    setFieldError(form.name, form.errName, form.name.value.trim().length < 2) && form.name,
    setFieldError(form.phone, form.errPhone, !validPhone(form.phone.value)) && form.phone,
    setFieldError(form.city, form.errCity, form.city.value.trim().length < 2) && form.city,
  ].filter(Boolean);
  if (bad.length) {
    bad[0].focus();
    bad[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('كمّل بياناتك للتواصل أولًا');
  }
  return bad.length === 0;
}
[[form.name, form.errName], [form.phone, form.errPhone], [form.city, form.errCity]].forEach(([inp, err]) =>
  inp.addEventListener('input', () => { if (inp.getAttribute('aria-invalid') === 'true') setFieldError(inp, err, false); }));

const canvasToBlob = (c) => new Promise(r => c.toBlob(r, 'image/png'));

function waMessage(orderNo) {
  const lines = [`السلام عليكم، أرسلت طلب من موقع دسنا رقمه ${orderNo}`];
  for (const [k, v] of specs()) lines.push(`• ${k}: ${v}`);
  lines.push(`• الاسم: ${form.name.value.trim()}`, `• المدينة: ${form.city.value.trim()}`);
  lines.push('', 'التصميم وصلكم مع الطلب في النظام.');
  return lines.join('\n');
}

let sending = false;
async function submitOrder(channel) {
  if (sending) return;
  if (state.source === 'pdf' && !state.pdfFile) {
    const box = $('pdfNoFile');
    $('srcPdf').scrollIntoView({ block: 'center', behavior: 'smooth' });
    box.classList.remove('pulse'); void box.offsetWidth; box.classList.add('pulse');
    toast('ارفع ملف التصميم PDF، أو تواصل معنا واتساب ونصمم لك');
    return;
  }
  if (lidQtyBlocked()) return;
  if (!validateContact()) return;
  const token = document.querySelector('[name="cf-turnstile-response"]')?.value;
  if (!token) {
    $('turnstile').scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('علّم خانة «التحقق من أنك إنسان» ثم اضغط الإرسال');
    return;
  }

  // نفتح نافذة واتساب الحين (أثناء الضغطة) عشان المتصفح ما يحجبها، ونوجهها بعد ما يتسجل الطلب
  let waWin = null;
  if (channel === 'whatsapp') {
    try { waWin = window.open('', '_blank'); } catch { waWin = null; }
  }

  const btn = channel === 'whatsapp' ? ui.send : form.btn;
  const label = btn.querySelector('span');
  const oldLabel = label.textContent;
  sending = true;
  form.btn.disabled = true; ui.send.disabled = true;
  btn.classList.add('loading');
  label.textContent = 'جاري تسجيل الطلب';
  try {
    const fd = new FormData();
    fd.append('name', form.name.value.trim());
    fd.append('phone', form.phone.value.trim());
    fd.append('city', form.city.value.trim());
    fd.append('notes', form.notes.value.trim());
    fd.append('type', state.type);
    fd.append('size', String(state.size));
    fd.append('color', state.color);
    fd.append('lid', state.lid);
    fd.append('mode', state.source === 'pdf' ? 'file' : state.mode);
    fd.append('qty', ui.qty.value);
    fd.append('lid_qty', state.lid === 'none' ? '' : String(lidCount(ui.lidQty.value) || ''));
    fd.append('channel', channel);
    fd.append('cf-turnstile-response', token);
    fd.append('preview', await canvasToBlob(snapshotCanvas()), FILE_NAME);
    if (state.source === 'pdf') fd.append('logo', state.pdfFile, state.pdfFile.name);
    else if (state.imageFile) fd.append('logo', state.imageFile, state.imageFile.name);

    const res = await fetch(ORDER_API, { method: 'POST', body: fd });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      const msg = {
        captcha: 'انتهت صلاحية التحقق، علّم الخانة مرة ثانية ثم أرسل',
        validation: 'تأكد من بياناتك (الاسم والجوال والمدينة)',
        too_large: 'ملف الشعار كبير جدًا',
        bad_logo: 'صيغة ملف الشعار غير مدعومة',
      }[out.error] || 'صار خطأ أثناء الإرسال. جرّب مرة ثانية';
      throw new Error(msg);
    }

    const no = `#${out.order}`;
    form.no.textContent = no;
    form.actions.hidden = true;
    form.step.hidden = true;
    form.done.hidden = false;
    if (channel === 'whatsapp') {
      const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waMessage(no))}`;
      form.doneText.textContent = 'تم تسجيل طلبك بالتصميم. كمّل المحادثة معنا على واتساب، ورقم طلبك مكتوب في الرسالة.';
      form.doneWa.href = url;
      form.doneWa.hidden = false;
      if (waWin && !waWin.closed) waWin.location.href = url;
      else toast('اضغط «كمّل على واتساب» لفتح المحادثة', 7000);
    } else {
      form.doneText.textContent = 'شكرًا لك! فريق مصنع دسنا بيتواصل معك على واتساب قريبًا لتأكيد التفاصيل والسعر.';
      form.doneWa.hidden = true;
    }
    form.done.focus();
    form.done.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (err) {
    if (waWin && !waWin.closed) waWin.close();
    toast(err.message && !/fetch|network/i.test(err.message) ? err.message : 'تعذر الاتصال. تأكد من الإنترنت وحاول مرة ثانية', 6000);
    window.turnstile?.reset();
  } finally {
    sending = false;
    form.btn.disabled = false; ui.send.disabled = false;
    btn.classList.remove('loading');
    label.textContent = oldLabel;
  }
}

form.btn.addEventListener('click', () => submitOrder('site'));
ui.send.addEventListener('click', () => submitOrder('whatsapp'));

form.again.addEventListener('click', () => {
  form.done.hidden = true; form.actions.hidden = false; form.step.hidden = false;
  form.doneWa.hidden = true;
  form.notes.value = '';
  window.turnstile?.reset();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ---------- أدوات العارض ----------
ui.btnRotate.addEventListener('click', () => {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate;
  ui.btnRotate.setAttribute('aria-pressed', String(state.autoRotate));
  ui.btnRotate.title = state.autoRotate ? 'إيقاف الدوران التلقائي' : 'تشغيل الدوران التلقائي';
});
ui.btnReset.addEventListener('click', resetView);

// ---------- التشغيل ----------
// نقرأ الاختيارات من الرابط (مثل design.html?type=ripple&size=12) القادمة من صفحة المنتجات
function applyUrlParams() {
  const q = new URLSearchParams(location.search);
  const type = q.get('type');
  if (type && LABELS.type[type]) { state.type = type; setPressed('type', type); }
  const size = Number(q.get('size'));
  if (SIZES[size]) { state.size = size; setPressed('size', String(size)); }
}

async function init() {
  applyUrlParams();
  // ننتظر الخط العربي حتى يطلع نص "شعارك هنا" صح
  try { await Promise.race([document.fonts.load('800 78px Tajawal'), new Promise(r => setTimeout(r, 2500))]); } catch { /* نكمل بالخط الاحتياطي */ }
  resize();
  buildCup();
  fitCamera(false);
  syncSliders();
  updateSummary();
  renderer.setAnimationLoop(tick);
  ui.loading.classList.add('hide');
}
init();
