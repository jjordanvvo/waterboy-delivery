/* lib/promo.js: promo code lookup shared by api/validate-promo.js (display)
   and api/create-payment-intent.js (enforcement). Codes live in Redis key
   promo_codes as written by api/promo-codes.js:
   { code, percentOff, productId, active, expires? }. */
const { getRedis } = require('./redis');
const WB = require('../prices.js');

const KEY = 'promo_codes';

/* Product ids a promo code's productId may match for a cart. Add-ons never
   match (the discount applies to the whole subtotal, so it must be tied to
   the main product). Legacy ids from the old site are kept. */
function productIdsForCart(cart) {
  if (!cart) return [];
  if (cart.kind === 'dispenser') return [cart.model, 'dispenser', 'dispensers'].filter(Boolean);
  const w = WB.water[cart.sku];
  if (!w) return [];
  const ids = [cart.sku, w.type];
  if (w.type === 'ro') ids.push('purified', 'ro');
  return ids;
}

/* -> { valid, percentOff, productId, code } or { valid:false, error, unavailable? } */
async function lookupPromo(rawCode, productIds) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { valid: false, error: 'Enter a promo code.' };
  const r = getRedis();
  if (!r) return { valid: false, unavailable: true, error: 'Promo codes are not available right now.' };
  try {
    const raw = await r.get(KEY);
    const codes = raw ? JSON.parse(raw) : [];
    const m = codes.find((c) => c.code === code && c.active);
    if (!m) return { valid: false, error: 'Invalid or expired promo code.' };
    if (m.expires && Date.parse(m.expires) < Date.now()) return { valid: false, error: 'Invalid or expired promo code.' };
    if (m.productId !== 'all' && !(productIds || []).includes(m.productId)) {
      return { valid: false, error: "This code doesn't apply to your order." };
    }
    return { valid: true, percentOff: m.percentOff, productId: m.productId, code: m.code };
  } catch (_) {
    return { valid: false, unavailable: true, error: 'Could not check promo code. Try again.' };
  }
}

/* firstOrder: true only when neither the email nor the phone has ordered
   (fail-open = true if Redis is down, as before). */
async function isFirstOrder(email, phoneDigits) {
  const r = getRedis();
  if (!r) return true;
  try {
    const keys = [];
    if (email) keys.push('wb_orders:' + String(email).trim().toLowerCase());
    if (phoneDigits) keys.push('wb_firstfree:' + phoneDigits);
    for (const k of keys) { if (await r.exists(k)) return false; }
    return true;
  } catch (_) { return true; }
}

module.exports = { lookupPromo, isFirstOrder, productIdsForCart };
