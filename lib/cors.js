/* lib/cors.js: origin whitelist + CORS headers.
   Allowed: the two production hosts, https://waterboy*.vercel.app previews,
   and http://localhost:* for development. */
const DEFAULT_ORIGIN = 'https://www.elkgrovewaterboy.com';

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (origin === 'https://www.elkgrovewaterboy.com' || origin === 'https://elkgrovewaterboy.com') return true;
  let u;
  try { u = new URL(origin); } catch (_) { return false; }
  if (u.origin !== origin) return false; // reject anything with a path etc.
  if (u.protocol === 'http:' && u.hostname === 'localhost') return true;
  if (u.protocol === 'https:' && /^waterboy[a-z0-9-]*\.vercel\.app$/.test(u.hostname)) return true;
  return false;
}

/* Origin used to build redirect URLs. Never echoes an untrusted origin. */
function safeOrigin(req) {
  const o = req.headers && req.headers.origin;
  return isAllowedOrigin(o) ? o : DEFAULT_ORIGIN;
}

/* Sets headers; returns true if the request was an OPTIONS preflight that has
   been answered (caller should return). */
function cors(req, res, methods, extraHeaders) {
  const o = req.headers && req.headers.origin;
  if (isAllowedOrigin(o)) res.setHeader('Access-Control-Allow-Origin', o);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', methods || 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', extraHeaders || 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

module.exports = { cors, isAllowedOrigin, safeOrigin, DEFAULT_ORIGIN };
