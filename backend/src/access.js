// التحقق من دخول المشرف عبر Cloudflare Access (رمز JWT يضيفه Cloudflare لكل طلب)
import { b64urlDecode } from './webpush.js';

let certCache = { at: 0, keys: [] };

async function getKeys(team) {
  if (Date.now() - certCache.at < 3600_000 && certCache.keys.length) return certCache.keys;
  const res = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('certs fetch failed');
  const { keys } = await res.json();
  certCache = { at: Date.now(), keys };
  return keys;
}

const dec = new TextDecoder();

// يرجع بريد المشرف إذا كان الرمز صحيح، وإلا null
export async function verifyAccess(request, env) {
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return null; // مقفل حتى يُضبط Access
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(dec.decode(b64urlDecode(parts[0])));
    const payload = JSON.parse(dec.decode(b64urlDecode(parts[1])));
    const jwk = (await getKeys(env.ACCESS_TEAM)).find(k => k.kid === header.kid);
    if (!jwk || header.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return null;
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(env.ACCESS_AUD)) return null;
    if (payload.iss && payload.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) return null;
    return payload.email || 'admin';
  } catch {
    return null;
  }
}
