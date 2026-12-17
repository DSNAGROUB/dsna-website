// سيرفر طلبات دسنا
// api.dsna.net   ← استقبال الطلبات من الموقع (عام)
// admin.dsna.net ← لوحة المشرف وواجهتها (محمية بـ Cloudflare Access)
import { sendPush } from './webpush.js';
import { verifyAccess } from './access.js';

const TYPES = ['single', 'double', 'ripple'];
const SIZES = [4, 7, 9, 12];
const LIDS = ['black', 'white', 'clear', 'premium', 'none'];
const MODES = ['front', 'both', 'wrap', 'file'];
const STATUSES = ['new', 'contacted', 'production', 'done', 'cancelled'];
const TYPE_AR = { single: 'جدار واحد', double: 'جدار مزدوج', ripple: 'جدار مموّج' };

const MAX_LOGO = 15 * 1024 * 1024;
const MAX_PREVIEW = 4 * 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf'];

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

const orderNo = (id) => id + 1000;

// ---------- أدوات التحقق ----------
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

// يحوّل أرقام عربية/فارسية إلى إنجليزية
const digits = (s) => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

// يرجع الرقم بصيغة دولية بدون + أو null
export function normalizePhone(raw) {
  let p = digits(String(raw || '')).replace(/[^\d+]/g, '');
  if (p.startsWith('+')) p = p.slice(1);
  else if (p.startsWith('00')) p = p.slice(2);
  else if (/^05\d{8}$/.test(p)) p = '966' + p.slice(1);
  else if (/^5\d{8}$/.test(p)) p = '966' + p;
  if (!/^\d{8,15}$/.test(p)) return null;
  if (p.startsWith('966') && !/^9665\d{8}$/.test(p)) return null;
  return p;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function verifyTurnstile(token, ip, env) {
  if (!env.TURNSTILE_SECRET) return true; // لو ما انضبط بعد
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = await res.json().catch(() => ({}));
  return out.success === true;
}

function sniffImage(bytes, declared) {
  const b = new Uint8Array(bytes.slice(0, 16));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf'; // %PDF-
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  if (declared === 'image/svg+xml') {
    const head = new TextDecoder().decode(bytes.slice(0, 512)).toLowerCase();
    if (head.includes('<svg') || head.includes('<?xml')) return 'image/svg+xml';
  }
  return null;
}

// ---------- استقبال طلب جديد ----------
async function createOrder(request, env, ctx) {
  const cors = corsHeaders(request, env);
  if (!cors['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403);

  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_LOGO + MAX_PREVIEW + 200_000) return json({ error: 'too_large' }, 413, cors);

  let form;
  try { form = await request.formData(); } catch { return json({ error: 'bad_form' }, 400, cors); }

  const ip = request.headers.get('CF-Connecting-IP');
  if (!(await verifyTurnstile(form.get('cf-turnstile-response'), ip, env))) {
    return json({ error: 'captcha' }, 400, cors);
  }

  const name = clean(form.get('name'), 80);
  const city = clean(form.get('city'), 60);
  const notes = clean(form.get('notes'), 1000);
  const phone = normalizePhone(form.get('phone'));
  const type = String(form.get('type'));
  const size = Number(form.get('size'));
  const lid = String(form.get('lid'));
  const mode = String(form.get('mode'));
  const color = String(form.get('color')).toLowerCase();
  const channel = form.get('channel') === 'whatsapp' ? 'whatsapp' : 'site';
  const qtyRaw = parseInt(digits(String(form.get('qty') || '')), 10);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 && qtyRaw <= 10_000_000 ? qtyRaw : null;
  const lidRaw = parseInt(digits(String(form.get('lid_qty') || '')), 10);
  // الأغطية بالألف فقط (1000، 2000، ...)
  const lidQty = lid !== 'none' && Number.isFinite(lidRaw) && lidRaw > 0 ? lidRaw : null;

  const errors = {};
  if (name.length < 2) errors.name = 'required';
  if (!phone) errors.phone = 'invalid';
  if (city.length < 2) errors.city = 'required';
  if (lidQty !== null && (lidQty < 1000 || lidQty % 1000 || lidQty > 10_000_000)) errors.lid_qty = 'invalid';
  if (!TYPES.includes(type) || !SIZES.includes(size) || !LIDS.includes(lid) || !MODES.includes(mode) || !/^#[0-9a-f]{6}$/.test(color)) {
    errors.spec = 'invalid';
  }
  if (Object.keys(errors).length) return json({ error: 'validation', fields: errors }, 400, cors);

  // الصور
  const preview = form.get('preview');
  const logo = form.get('logo');
  let previewBytes = null, logoBytes = null, logoType = null, logoName = null;
  if (preview && typeof preview === 'object' && preview.size) {
    if (preview.size > MAX_PREVIEW) return json({ error: 'too_large' }, 413, cors);
    previewBytes = await preview.arrayBuffer();
    if (sniffImage(previewBytes) !== 'image/png') return json({ error: 'bad_preview' }, 400, cors);
  }
  if (logo && typeof logo === 'object' && logo.size) {
    if (logo.size > MAX_LOGO) return json({ error: 'too_large' }, 413, cors);
    logoBytes = await logo.arrayBuffer();
    logoType = sniffImage(logoBytes, logo.type);
    if (!logoType || !LOGO_TYPES.includes(logoType)) return json({ error: 'bad_logo' }, 400, cors);
    logoName = clean(logo.name, 120) || 'logo';
  }

  const row = await env.DB.prepare(
    `INSERT INTO orders (name, phone, city, notes, cup_type, size_oz, color, lid, print_mode, qty, lid_qty, logo_name, channel)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(name, phone, city, notes, type, size, color, lid, mode, qty, lidQty, logoName, channel).first();
  const id = row.id;

  const keys = {};
  // اسم فريد لكل ملف (حتى لو تكرر رقم الطلب بعد تصفير العداد ما تطلع صورة قديمة من الكاش)
  const tag = crypto.randomUUID().slice(0, 8);
  if (previewBytes) {
    keys.preview = `preview/${id}-${tag}.png`;
    await env.FILES.put(keys.preview, previewBytes, { metadata: { type: 'image/png' } });
  }
  if (logoBytes) {
    keys.logo = `logo/${id}-${tag}`;
    await env.FILES.put(keys.logo, logoBytes, { metadata: { type: logoType, name: logoName } });
  }
  if (keys.preview || keys.logo) {
    await env.DB.prepare('UPDATE orders SET preview_key = ?, logo_key = ? WHERE id = ?')
      .bind(keys.preview || null, keys.logo || null, id).run();
  }

  const no = orderNo(id);
  const qtyText = (qty ? ` • ${qty.toLocaleString('en-US')} كوب` : '') + (lidQty ? ` • ${lidQty.toLocaleString('en-US')} غطاء` : '');
  ctx.waitUntil(notifyAdmins(env, {
    title: channel === 'whatsapp' ? `طلب جديد #${no} (واتساب)` : `طلب جديد #${no}`,
    body: `${name} • ${city}\n${TYPE_AR[type]} • ${size} أونصة${qtyText}`,
    url: `/#/order/${id}`,
    tag: `order-${id}`,
  }));

  return json({ ok: true, order: no }, 201, cors);
}

async function notifyAdmins(env, data) {
  if (!env.VAPID_PRIVATE_JWK) return { sent: 0, failed: 0 };
  const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs').all();
  let sent = 0, failed = 0;
  await Promise.all(results.map(async (sub) => {
    try {
      const status = await sendPush(sub, data, env);
      if (status === 404 || status === 410) {
        await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
        failed++;
      } else if (status >= 200 && status < 300) sent++;
      else failed++;
    } catch { failed++; }
  }));
  return { sent, failed };
}

// ---------- واجهة المشرف ----------
function publicOrder(o) {
  return {
    id: o.id, no: orderNo(o.id), created_at: o.created_at, updated_at: o.updated_at,
    status: o.status, name: o.name, phone: o.phone, city: o.city, notes: o.notes,
    type: o.cup_type, size: o.size_oz, color: o.color, lid: o.lid, mode: o.print_mode, qty: o.qty, lid_qty: o.lid_qty,
    preview: o.preview_key ? `/api/files/${o.preview_key}` : null,
    logo: o.logo_key ? `/api/files/${o.logo_key}` : null,
    logo_name: o.logo_name, admin_note: o.admin_note, channel: o.channel || 'site',
  };
}

async function adminApi(request, env, url, email) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/me') return json({ email });

  if (path === '/api/orders' && method === 'GET') {
    const status = url.searchParams.get('status');
    const stmt = status && STATUSES.includes(status)
      ? env.DB.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 300').bind(status)
      : env.DB.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 300');
    const { results } = await stmt.all();
    const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
    return json({ orders: results.map(publicOrder), counts: Object.fromEntries(counts.results.map(r => [r.status, r.n])) });
  }

  const m = path.match(/^\/api\/orders\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === 'GET') {
      const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
      return o ? json(publicOrder(o)) : json({ error: 'not_found' }, 404);
    }
    if (method === 'PATCH') {
      const body = await request.json().catch(() => ({}));
      const sets = [], vals = [];
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) return json({ error: 'bad_status' }, 400);
        sets.push('status = ?'); vals.push(body.status);
      }
      if (body.admin_note !== undefined) { sets.push('admin_note = ?'); vals.push(clean(body.admin_note, 2000)); }
      if (!sets.length) return json({ error: 'nothing' }, 400);
      sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')");
      const o = await env.DB.prepare(`UPDATE orders SET ${sets.join(', ')} WHERE id = ? RETURNING *`).bind(...vals, id).first();
      return o ? json(publicOrder(o)) : json({ error: 'not_found' }, 404);
    }
  }

  const f = path.match(/^\/api\/files\/((?:preview|logo)\/[\w.-]+)$/);
  if (f && method === 'GET') {
    const { value, metadata } = await env.FILES.getWithMetadata(f[1], { type: 'arrayBuffer' });
    if (!value) return new Response('not found', { status: 404 });
    const headers = {
      'Content-Type': metadata?.type || 'application/octet-stream',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      // ملفات SVG من العملاء: نمنع تشغيل أي سكربت داخلها
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    };
    if (url.searchParams.has('download')) {
      const name = metadata?.name || f[1].replace('/', '-');
      headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    }
    return new Response(value, { headers });
  }

  if (path === '/api/push/key') return json({ key: env.VAPID_PUBLIC || null });

  if (path === '/api/push/subscribe' && method === 'POST') {
    const sub = await request.json().catch(() => null);
    const endpoint = sub?.endpoint, p256dh = sub?.keys?.p256dh, auth = sub?.keys?.auth;
    if (!endpoint || !/^https:\/\//.test(endpoint) || !p256dh || !auth) return json({ error: 'bad_sub' }, 400);
    await env.DB.prepare(
      `INSERT INTO push_subs (endpoint, p256dh, auth, email) VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, email = excluded.email`,
    ).bind(endpoint, p256dh, auth, email).run();
    return json({ ok: true });
  }

  if (path === '/api/push/unsubscribe' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (body.endpoint) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(body.endpoint).run();
    return json({ ok: true });
  }

  if (path === '/api/push/test' && method === 'POST') {
    const r = await notifyAdmins(env, { title: 'تجربة إشعار ✅', body: 'الإشعارات شغالة على هذا الجهاز', url: '/', tag: 'test' });
    return json(r);
  }

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = url.hostname;

    // ----- api.dsna.net -----
    if (host === env.API_HOST) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
      if (url.pathname === '/orders' && request.method === 'POST') {
        try { return await createOrder(request, env, ctx); }
        catch (err) {
          console.error('createOrder', err);
          return json({ error: 'server' }, 500, corsHeaders(request, env));
        }
      }
      if (url.pathname === '/') return json({ ok: true, service: 'dsna-orders' });
      return json({ error: 'not_found' }, 404);
    }

    // ----- admin.dsna.net -----
    if (host === env.ADMIN_HOST) {
      // أيقونات التطبيق وملف manifest عامة (الجوال يجلبها بدون تسجيل دخول عند الإضافة للشاشة الرئيسية)
      if (request.method === 'GET' && (/^\/icons\/[\w.-]+\.(png|svg)$/.test(url.pathname) || url.pathname === '/manifest.webmanifest')) {
        return env.ASSETS.fetch(request);
      }
      const email = await verifyAccess(request, env);
      if (!email) return new Response('غير مصرح', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      if (url.pathname.startsWith('/api/')) {
        try { return await adminApi(request, env, url, email); }
        catch (err) {
          console.error('admin', err);
          return json({ error: 'server' }, 500);
        }
      }
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
