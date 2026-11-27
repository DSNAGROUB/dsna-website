// DSNA — سكربت الموقع

const nav = document.getElementById('mainNav');

// في الجوال القائمة صف يتمرر أفقيًا: نخلي الرابط النشط في المنتصف دائمًا
function centerActiveLink() {
  const a = nav.querySelector('a.active');
  if (!a || nav.scrollWidth <= nav.clientWidth) return;
  const n = nav.getBoundingClientRect();
  const r = a.getBoundingClientRect();
  nav.scrollBy({ left: (r.left + r.width / 2) - (n.left + n.width / 2), behavior: 'smooth' });
}
centerActiveLink();

// ظل الهيدر عند التمرير
const header = document.querySelector('.site-header');
const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 10);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ظهور العناصر عند التمرير
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    io.unobserve(e.target);
  });
}, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });

document.querySelectorAll('.reveal, .why-cards, .steps-track').forEach((el, i) => {
  // تأخير بسيط متتالي للعناصر المتجاورة
  const siblings = el.parentElement.querySelectorAll(':scope > .reveal');
  const idx = Array.prototype.indexOf.call(siblings, el);
  if (idx > 0) el.style.transitionDelay = `${Math.min(idx, 5) * 90}ms`;
  io.observe(el);
});

// عدّاد الأرقام
const countIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target;
    const target = +el.dataset.count;
    const start = target > 100 ? target - 30 : 0;
    const t0 = performance.now();
    const step = now => {
      const p = Math.min((now - t0) / 1200, 1);
      el.textContent = Math.round(start + (target - start) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    countIO.unobserve(el);
  });
}, { threshold: 0.6 });
document.querySelectorAll('[data-count]').forEach(el => countIO.observe(el));

// الرابط النشط في القائمة حسب القسم
const links = [...nav.querySelectorAll('a')];
// نتابع كل أقسام الصفحة؛ القسم اللي ما له رابط في القائمة يلغي التحديد
// (يشتغل فقط في الصفحة اللي فيها روابط أقسام داخلية مثل الرئيسية)
if (links.some(a => (a.getAttribute('href') || '').startsWith('#'))) {
  const navIO = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const key = e.target.dataset.link || '#' + e.target.id;
      links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === key));
      centerActiveLink();
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main > section').forEach(s => navIO.observe(s));
}

// ---------- معرض الأعمال: التصفية ----------
const galleryGrid = document.getElementById('galleryGrid');
if (galleryGrid) {
  const items = [...galleryGrid.querySelectorAll('.g-item')];
  const filterBtns = document.querySelectorAll('[data-filter]');
  filterBtns.forEach(btn => btn.addEventListener('click', () => {
    const f = btn.dataset.filter;
    filterBtns.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    items.forEach(it => { it.hidden = f !== 'all' && it.dataset.cat !== f; });
  }));

  // ---------- عارض الصور ----------
  const lb = document.getElementById('lightbox');
  const lbImg = document.getElementById('lbImg');
  const lbCaption = document.getElementById('lbCaption');
  const lbCount = document.getElementById('lbCount');
  let list = [];
  let current = 0;
  let opener = null;

  const show = (i) => {
    current = (i + list.length) % list.length;
    const fig = list[current];
    const img = fig.querySelector('img');
    lbImg.src = img.currentSrc || img.src;
    lbImg.alt = img.alt;
    lbCaption.textContent = fig.querySelector('figcaption').textContent;
    lbCount.textContent = `${current + 1} / ${list.length}`;
    // نعيد تشغيل حركة ظهور الصورة
    lbImg.style.animation = 'none'; void lbImg.offsetWidth; lbImg.style.animation = '';
  };

  galleryGrid.addEventListener('click', e => {
    const btn = e.target.closest('.g-open');
    if (!btn) return;
    list = items.filter(it => !it.hidden);
    opener = btn;
    show(list.indexOf(btn.closest('.g-item')));
    lb.showModal();
    document.documentElement.style.overflow = 'hidden';
  });

  lb.addEventListener('close', () => {
    document.documentElement.style.overflow = '';
    lbImg.removeAttribute('src');
    if (opener) opener.focus();
  });

  lb.addEventListener('click', e => {
    const action = e.target.closest('[data-lb]')?.dataset.lb;
    if (action === 'close') lb.close();
    else if (action === 'next') show(current + 1);
    else if (action === 'prev') show(current - 1);
    else if (e.target === lb || e.target.classList.contains('lb-figure')) lb.close(); // ضغط خارج الصورة
  });

  // الأسهم: في العربي "التالي" على اليسار
  lb.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(current + 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); show(current - 1); }
  });

  // السحب في الجوال
  let touchX = null;
  lb.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', e => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) < 45) return;
    show(dx > 0 ? current + 1 : current - 1);
  });
}

// ---------- تطبيق الجوال (PWA) ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* الموقع يشتغل عادي بدونه */ });
  });
}

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();
