/* ============================================================
   validate-promo.js: customer-facing discount code check (DISPLAY ONLY).
   POST { code, productIds: string[] } -> { valid, percentOff, productId, code }
   Real enforcement happens in /api/create-payment-intent, which looks the
   code up again and applies it through WB.quote.

   POST { firstOrderCheck: true, email, phone } -> { checked, firstOrder }
   firstOrder is true only when NEITHER wb_orders:<email> NOR
   wb_firstfree:<phone digits> exists in Redis (same rule as checkout).
   Redis down -> checked:false (display only; the server decides at checkout).
   Looks up ONE code server-side; the full list stays behind the admin
   password in /api/promo-codes.js.
   ============================================================ */
const { cors } = require('../lib/cors');
const { getRedis } = require('../lib/redis');
const { lookupPromo, isFirstOrder } = require('../lib/promo');
const { phone10, EMAIL_RE } = require('../lib/validate');

module.exports = async (req, res) => {
  if (cors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ valid: false, error: 'Method not allowed' });

  const body = req.body || {};

  if (body.firstOrderCheck) {
    const email = String(body.email || '').trim().toLowerCase();
    const phone = phone10(body.phone);
    if (!EMAIL_RE.test(email) && !phone) return res.status(200).json({ checked: false });
    if (!getRedis()) return res.status(200).json({ checked: false });
    return res.status(200).json({ checked: true, firstOrder: await isFirstOrder(EMAIL_RE.test(email) ? email : '', phone) });
  }

  const productIds = Array.isArray(body.productIds) ? body.productIds : [];
  const r = await lookupPromo(body.code, productIds);
  if (!r.valid) return res.status(200).json({ valid: false, error: r.error });
  return res.status(200).json({ valid: true, percentOff: r.percentOff, productId: r.productId, code: r.code });
};
