/* ============================================================
   delivery-config.js — Blocked dates + same-day cutoff
   GET  (public)  -> returns { blockedDates, cutoffHour, storageConnected }
   POST (admin)   -> saves config; requires header x-admin-pass === ADMIN_PASSWORD
   Storage: Redis via lib/redis.js. The same config is enforced by /api/create-payment-intent. Falls back to DEFAULT_CONFIG (lib/validate.js) so the
   checkout keeps working even before storage is connected.
   ============================================================ */
const { getRedis, hasRedis } = require('../lib/redis');
const { getDeliveryConfig, CONFIG_KEY } = require('../lib/validate');

async function storeSet(val) {
  const r = getRedis();
  if (!r) return false;
  try { await r.set(CONFIG_KEY, JSON.stringify(val)); return true; } catch (_) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-pass');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    const cfg = await getDeliveryConfig();
    return res.status(200).json({ ...cfg, storageConnected: hasRedis() });
  }

  if (req.method === 'POST') {
    const pass = req.headers['x-admin-pass'] || '';
    if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: 'ADMIN_PASSWORD is not set on the server yet.' });
    if (pass !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Incorrect password.' });
    if (!hasRedis()) return res.status(500).json({ error: 'Storage not connected. Create a Redis store first.' });

    const body = req.body || {};
    const blockedDates = Array.isArray(body.blockedDates)
      ? [...new Set(body.blockedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
      : [];
    let cutoffHour = parseInt(body.cutoffHour, 10);
    if (isNaN(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) cutoffHour = 14;
    const disabledProducts = Array.isArray(body.disabledProducts)
      ? [...new Set(body.disabledProducts.filter((id) => typeof id === 'string' && id.length < 60))]
      : [];

    const ok = await storeSet({ blockedDates, cutoffHour, disabledProducts });
    if (!ok) return res.status(500).json({ error: 'Save failed — check your storage connection.' });
    return res.status(200).json({ ok: true, blockedDates, cutoffHour, disabledProducts });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
