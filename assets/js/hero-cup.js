// كوب ثلاثي الأبعاد يلف على قاعدة دوّارة في واجهة الصفحة الرئيسية
// (جدار مزدوج بلون كريمي، قاعدة الكوب الداخلي فيروزية، وحافة بيضاء ملفوفة)
import * as THREE from '../vendor/three/three.module.min.js';

const stage = document.querySelector('.cup-stage');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = {
  paper: '#F0E8C6',   // الجدار الخارجي
  base: '#46A6B6',    // الكوب الداخلي الظاهر تحت
  rim: '#F8F7F2',
  inside: '#F4F1E6',
  ink: '#2E3192',     // لون الطباعة (هوية دسنا)
  ink2: '#0F9BD7',
  stand: '#2B2F38',
};

// أبعاد الكوب (من الفيديو تقريبًا: القاعدة ≈ 60% من الفوهة، الارتفاع ≈ 1.36 × القطر)
const R = 0.5, r = 0.3, H = 1.36, Y0 = H * 0.11;
const radiusAt = (y) => r + (R - r) * (y / H);

const LOGO_PATH = 'M36 182 H490 C700 182 815 300 815 450 C815 625 690 710 470 710 H165 C105 710 75 703 62 692 C36 660 31 600 41 535 L270 530 C302 530 316 546 332 575 C362 628 402 665 428 665 C455 665 522 612 545 540 C560 495 560 405 545 360 C522 292 458 222 428 222 C400 222 357 262 332 308 C316 338 302 355 270 355 L36 352 Z';

function drawLabel() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const x = c.getContext('2d');
  // ورق كريمي مع تدرّج خفيف جدًا
  x.fillStyle = COLORS.paper; x.fillRect(0, 0, c.width, c.height);
  const g = x.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.05)');
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);

  // خط اللصق (درزة الجدار الخارجي) في الخلف
  x.fillStyle = 'rgba(120,110,80,.22)'; x.fillRect(0, 0, 3, c.height);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(3, 0, 2, c.height);

  // الشعار في الأمام (منتصف النسيج = وجه الكوب)
  const cx = c.width / 2, lw = 270, lh = lw * 536 / 790, top = 330;
  x.save();
  x.translate(cx - lw / 2, top);
  x.scale(lw / 790, lh / 536);
  x.translate(-30, -178);
  x.fillStyle = COLORS.ink;
  x.fill(new Path2D(LOGO_PATH));
  x.restore();
  x.fillStyle = COLORS.ink;
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.font = '800 92px Montserrat, Arial, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '8px';
  x.fillText('DSNA', cx, top + lh + 110);

  // في الخلف: موقع دسنا (مكان رمز QR في الفيديو)
  const bx = c.width * 0.16;
  x.fillStyle = COLORS.ink2;
  x.font = '700 40px Montserrat, Arial, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '2px';
  x.fillText('dsna.net', bx, 470);
  x.fillStyle = COLORS.ink;
  x.font = '700 34px Tajawal, Arial, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '0px';
  x.direction = 'rtl';
  x.fillText('مصنع دسنا للمنتجات الورقية', bx, 530);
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
  cup.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0 })));

  // الكوب الداخلي الفيروزي الظاهر تحت الجدار المزدوج
  const baseGeo = new THREE.CylinderGeometry(radiusAt(Y0) * 0.965, r * 0.95, Y0 + 0.01, 96, 1, true);
  baseGeo.translate(0, (Y0 + 0.01) / 2 - 0.005, 0);
  cup.add(new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ color: COLORS.base, roughness: 0.5 })));
  // حافة سفلية صغيرة للقاعدة
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(r * 0.95, 0.008, 8, 96),
    new THREE.MeshStandardMaterial({ color: '#3B93A2', roughness: 0.5 })
  );
  lip.rotation.x = Math.PI / 2; lip.position.y = 0.004;
  cup.add(lip);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 64), new THREE.MeshStandardMaterial({ color: COLORS.base }));
  bottom.rotation.x = Math.PI / 2;
  cup.add(bottom);

  // الجدار الداخلي وقاع الكوب من فوق
  const innerGeo = new THREE.CylinderGeometry(R * 0.985, r * 0.94, H, 96, 1, true);
  innerGeo.translate(0, H / 2, 0);
  cup.add(new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ color: COLORS.inside, roughness: 0.9, side: THREE.BackSide })));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 64), new THREE.MeshStandardMaterial({ color: '#E9E4D4', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = H * 0.06;
  cup.add(floor);

  // الحافة البيضاء الملفوفة
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(R + 0.006, 0.018, 16, 160),
    new THREE.MeshStandardMaterial({ color: COLORS.rim, roughness: 0.45 })
  );
  rim.rotation.x = Math.PI / 2; rim.position.y = H;
  cup.add(rim);
  return cup;
}

function softShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,.55)');
  grad.addColorStop(0.45, 'rgba(0,0,0,.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

async function init() {
  if (!stage) return;
  // ننتظر الخطوط عشان كتابة "DSNA" تطلع بالخط الصحيح على الكوب
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch { /* */ }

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
  scene.add(new THREE.HemisphereLight('#fffaf0', '#8a8478', 1.9));
  const key = new THREE.DirectionalLight('#fff8ec', 2.2);
  key.position.set(-2.2, 2.6, 3); scene.add(key);
  const fill = new THREE.DirectionalLight('#f2f5ff', 1.0);
  fill.position.set(2.5, 1, 1.5); scene.add(fill);
  const back = new THREE.DirectionalLight('#ffffff', 0.7);
  back.position.set(0, 2, -3); scene.add(back);

  const spinner = new THREE.Group();
  const cup = buildCup(renderer.capabilities.getMaxAnisotropy());
  spinner.add(cup);

  // القاعدة الدوّارة (مثل الفيديو)
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.66, 0.68, 0.06, 96),
    new THREE.MeshStandardMaterial({ color: COLORS.stand, roughness: 0.95 })
  );
  stand.position.y = -0.03;
  spinner.add(stand);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.0015;
  scene.add(shadow);
  scene.add(spinner);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0, 1.55, 4.6);
  camera.lookAt(0, 0.62, 0);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // نضبط المسافة عشان الكوب والقاعدة يتسعون في المساحة
    const fitH = 1.95, fitW = 1.6;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const dist = Math.max(fitH / 2 / Math.tan(vfov / 2), fitW / 2 / (Math.tan(vfov / 2) * camera.aspect));
    camera.position.set(0, 0.62 + dist * 0.11, dist);
    camera.lookAt(0, 0.62, 0);
    camera.updateProjectionMatrix();
  }

  // تحريك: لفة كاملة كل 14 ثانية، والمستخدم يقدر يلفه بالسحب
  const SPEED = (Math.PI * 2) / 14;
  let angle = -0.5, vel = 0, dragging = false, lastX = 0, visible = true, last = performance.now();
  spinner.rotation.y = angle;

  canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; vel = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const d = (e.clientX - lastX) * 0.012; lastX = e.clientX;
    angle += d; vel = d * 60;
  });
  const end = () => { dragging = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!dragging) {
      vel *= Math.pow(0.04, dt);           // التباطؤ بعد السحب
      angle += (reduced ? 0 : SPEED) * dt + vel * dt;
    }
    spinner.rotation.y = angle;
    renderer.render(scene, camera);
    if (visible) requestAnimationFrame(frame);
  }

  stage.appendChild(canvas);
  new ResizeObserver(resize).observe(canvas);
  resize();
  renderer.render(scene, camera);
  stage.classList.add('is-3d');

  // نوقف الرسم لما الكوب يطلع من الشاشة (توفير بطارية)
  new IntersectionObserver(([en]) => {
    const was = visible; visible = en.isIntersecting;
    if (visible && !was) { last = performance.now(); requestAnimationFrame(frame); }
  }).observe(stage);
  requestAnimationFrame(frame);
}

init();
