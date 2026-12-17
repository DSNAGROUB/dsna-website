// كوب ثلاثي الأبعاد في واجهة الصفحة الرئيسية
// بألوان كوب دسنا الأصلي (كحلي + شريط سماوي وأبيض + شعار أبيض) وحركة الطفو القديمة مع الغطاء
import * as THREE from '../vendor/three/three.module.min.js';

const stage = document.querySelector('.cup-stage');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = {
  body: '#2F33A2',    // كحلي الكوب
  sky: '#0F9BD7',     // الشريط السماوي
  white: '#FFFFFF',
  base: '#F4F5FA',    // أسفل الكوب (أبيض)
  rim: '#E9EDF7',
  inside: '#F4F5FA',
  lid: '#2A2F3B',
  lidHole: '#101319',
};

// أبعاد الكوب
const R = 0.5, r = 0.3, H = 1.36, Y0 = H * 0.05;
const radiusAt = (y) => r + (R - r) * (y / H);

const LOGO_PATH = 'M36 182 H490 C700 182 815 300 815 450 C815 625 690 710 470 710 H165 C105 710 75 703 62 692 C36 660 31 600 41 535 L270 530 C302 530 316 546 332 575 C362 628 402 665 428 665 C455 665 522 612 545 540 C560 495 560 405 545 360 C522 292 458 222 428 222 C400 222 357 262 332 308 C316 338 302 355 270 355 L36 352 Z';

function drawLabel() {
  const c = document.createElement('canvas');
  const W = 2048, Hc = 864; // نفس نسبة محيط الكوب إلى ارتفاعه (عشان الشعار ما يتمطط)
  c.width = W; c.height = Hc;
  const x = c.getContext('2d');
  x.fillStyle = COLORS.body; x.fillRect(0, 0, W, Hc);

  // الشريطان المائلان (يلفّون حول الكوب بشكل متصل، ومائلين من قدّام مثل الرسم الأصلي)
  const band = (from, to, color, alpha = 1) => {
    const A = 0.1; // ميلان الشريط
    x.beginPath();
    for (let i = 0; i <= 256; i++) {
      const u = i / 256;
      x.lineTo(u * W, (from + A * Math.sin(2 * Math.PI * u)) * Hc);
    }
    for (let i = 256; i >= 0; i--) {
      const u = i / 256;
      x.lineTo(u * W, (to + A * Math.sin(2 * Math.PI * u)) * Hc);
    }
    x.closePath();
    x.globalAlpha = alpha; x.fillStyle = color; x.fill(); x.globalAlpha = 1;
  };
  band(0.66, 0.80, COLORS.sky);
  band(0.85, 0.89, COLORS.white, 0.85);

  // الشعار الأبيض في وجه الكوب فقط
  const cx = W / 2, lw = 330, lh = lw * 536 / 790, top = Hc * 0.17;
  x.save();
  x.translate(cx - lw / 2, top);
  x.scale(lw / 790, lh / 536);
  x.translate(-30, -178);
  x.fillStyle = COLORS.white;
  x.fill(new Path2D(LOGO_PATH));
  x.restore();
  x.fillStyle = COLORS.white;
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.font = '800 86px Montserrat, Arial, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '8px';
  x.fillText('DSNA', cx, top + lh + 105);
  return c;
}

function buildCup(maxAniso) {
  const cup = new THREE.Group();

  // الجدار الخارجي المطبوع (θ يبدأ من π عشان منتصف النسيج يكون مواجه للكاميرا)
  const tex = new THREE.CanvasTexture(drawLabel());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  const wallGeo = new THREE.CylinderGeometry(R, radiusAt(Y0), H - Y0, 160, 1, true, Math.PI);
  wallGeo.translate(0, (H + Y0) / 2, 0);
  cup.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0 })));

  // أسفل الكوب
  const baseGeo = new THREE.CylinderGeometry(radiusAt(Y0) * 0.97, r * 0.95, Y0 + 0.01, 96, 1, true);
  baseGeo.translate(0, (Y0 + 0.01) / 2 - 0.005, 0);
  cup.add(new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ color: COLORS.base, roughness: 0.5 })));
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 64), new THREE.MeshStandardMaterial({ color: COLORS.base }));
  bottom.rotation.x = Math.PI / 2;
  cup.add(bottom);

  // الجدار الداخلي والقاع من فوق
  const innerGeo = new THREE.CylinderGeometry(R * 0.985, r * 0.94, H, 96, 1, true);
  innerGeo.translate(0, H / 2, 0);
  cup.add(new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ color: COLORS.inside, roughness: 0.9, side: THREE.BackSide })));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 64), new THREE.MeshStandardMaterial({ color: '#E6E8F2', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = H * 0.06;
  cup.add(floor);

  // الحافة الملفوفة
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(R + 0.006, 0.018, 16, 160),
    new THREE.MeshStandardMaterial({ color: COLORS.rim, roughness: 0.45 })
  );
  rim.rotation.x = Math.PI / 2; rim.position.y = H;
  cup.add(rim);
  return cup;
}

// الغطاء الأسود (نفس شكل غطاء صفحة التصميم)
function buildLid() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: COLORS.lid, roughness: 0.38, metalness: 0, side: THREE.DoubleSide });
  const P = [
    [0, 0.30], [0.60, 0.30], [0.68, 0.285], [0.74, 0.24], [0.79, 0.16], [0.84, 0.13],
    [1.02, 0.12], [1.065, 0.085], [1.08, 0.02], [1.07, -0.05], [1.04, -0.065],
  ].map(([px, py]) => new THREE.Vector2(px * R, py * R));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(P, 160), mat));
  const hole = new THREE.Mesh(
    new THREE.CapsuleGeometry(R * 0.045, R * 0.17, 6, 16),
    new THREE.MeshStandardMaterial({ color: COLORS.lidHole, roughness: 0.6 })
  );
  hole.rotation.z = Math.PI / 2;
  hole.scale.set(0.25, 1, 1);
  hole.position.set(R * 0.15, R * 0.302, R * 0.42);
  g.add(hole);
  return g;
}

function softShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,.5)');
  grad.addColorStop(0.5, 'rgba(0,0,0,.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

async function init() {
  if (!stage) return;
  // ننتظر الخطوط عشان كتابة "DSNA" تطلع بالخط الصحيح على الكوب
  try { await Promise.race([document.fonts.ready, new Promise(res => setTimeout(res, 2500))]); } catch { /* */ }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { return; } // بدون WebGL: يبقى الكوب المرسوم القديم
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'cup-3d';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#5b6078', 1.7));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(-2.2, 2.6, 3); scene.add(key);
  const fill = new THREE.DirectionalLight('#eaf2ff', 0.9);
  fill.position.set(2.5, 1, 1.5); scene.add(fill);
  const back = new THREE.DirectionalLight('#ffffff', 0.7);
  back.position.set(0, 2, -3); scene.add(back);

  // الكوب يميل حول منتصفه (مثل الرسم القديم)
  const cupPivot = new THREE.Group();
  const cup = buildCup(renderer.capabilities.getMaxAnisotropy());
  cup.position.y = -H / 2;
  cupPivot.add(cup);
  cupPivot.position.y = H / 2;
  scene.add(cupPivot);

  const LID_GAP = 0.2;
  const lidPivot = new THREE.Group();
  lidPivot.add(buildLid());
  scene.add(lidPivot);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 1.25),
    new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.09;
  scene.add(shadow);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  const LOOK_Y = 0.92;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const fitH = 2.3, fitW = 1.7;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const dist = Math.max(fitH / 2 / t, fitW / 2 / (t * camera.aspect));
    camera.position.set(0, LOOK_Y + dist * 0.1, dist);
    camera.lookAt(0, LOOK_Y, 0);
    camera.updateProjectionMatrix();
  }

  // حركة الطفو القديمة (دورة 5 ثوانٍ): الكوب يطلع وينزل ويميل شوي، والغطاء يطفو فوقه
  // (1 وحدة ≈ 220px من الرسم القديم)
  const PERIOD = 5;
  const DEG = Math.PI / 180;
  let spin = 0, spinVel = 0, dragging = false, lastX = 0, visible = true;
  const t0 = performance.now();

  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    spin += (e.clientX - lastX) * 0.012; lastX = e.clientX;
  });
  const end = () => { dragging = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const p = reduced ? 0.5 : (1 - Math.cos(2 * Math.PI * ((now - t0) / 1000) / PERIOD)) / 2; // 0 → 1 → 0 بنعومة
    const mix = (a, b) => a + (b - a) * p;

    // بعد السحب يرجع الكوب لوجهه الأمامي بنعومة
    if (!dragging) {
      spinVel += (-spin * 18 - spinVel * 7) * dt;
      spin += spinVel * dt;
    }

    cupPivot.position.y = H / 2 + mix(0, 0.073);
    cupPivot.rotation.set(0, spin, mix(4, 2) * DEG);
    lidPivot.position.set(0.02, H + LID_GAP + mix(0.027, 0.155), 0);
    lidPivot.rotation.set(0, spin, mix(-8, -3) * DEG);
    shadow.scale.set(mix(1, 0.8), 1, 1);
    shadow.material.opacity = mix(0.9, 0.55);

    renderer.render(scene, camera);
    if (visible) requestAnimationFrame(frame);
  }

  stage.appendChild(canvas);
  new ResizeObserver(resize).observe(canvas);
  resize();
  stage.classList.add('is-3d');

  // نوقف الرسم لما الكوب يطلع من الشاشة (توفير بطارية)
  new IntersectionObserver(([en]) => {
    const was = visible; visible = en.isIntersecting;
    if (visible && !was) { last = performance.now(); requestAnimationFrame(frame); }
  }).observe(stage);
  requestAnimationFrame(frame);
}

init();
