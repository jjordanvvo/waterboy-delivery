/* lib/order.js: the server-side pricing pipeline shared by
   api/create-payment-intent.js and api/create-subscription-checkout.js.
   Validates input, resolves a trusted location, and prices the cart with
   WB.quote. The browser never supplies an amount. */
const WB = require('../prices.js');
const { getDeliveryConfig, validateOrderBody, phone10, clean } = require('./validate');
const { resolveLocation } = require('./geo');
const { lookupPromo, isFirstOrder, productIdsForCart } = require('./promo');

/* Lenient version of validateOrderBody for quoteOnly calls (no contact or date yet). */
function looseBody(body) {
  const a = (body && body.address) || {}, c = (body && body.contact) || {};
  const street = clean(a.street, 150), apt = clean(a.apt, 40);
  const city = clean(a.city, 80) || WB.store.city, state = clean(a.state, 2).toUpperCase() || 'CA';
  const zip = clean(a.zip, 10);
  return {
    email: clean(c.email, 200).toLowerCase(), phone: phone10(c.phone), street, zip,
    fullAddress: street + (apt ? ' ' + apt : '') + ', ' + city + ', ' + state + ' ' + zip,
    placeId: clean(a.placeId, 300), clientLat: Number(a.lat), clientLng: Number(a.lng)
  };
}

/* opts: { recurring: true|false|undefined, quoteOnly }.
   Returns { status, error, ... } on failure, else
   { v, loc, miles, firstOrder, promoPercent, promoCode, quote }. */
async function prepare(body, opts) {
  body = body || {};
  opts = opts || {};
  const cart = body.cart;
  if (!cart || typeof cart !== 'object') return { status: 400, error: 'Your cart is empty.' };

  const cfg = await getDeliveryConfig();
  let v;
  if (opts.quoteOnly) {
    v = looseBody(body);
  } else {
    v = validateOrderBody(body, cfg);
    if (v.error) return { status: 400, error: v.error };
  }
  const blockedProduct = cart.kind === 'dispenser' ? cart.model : cart.sku;
  if (blockedProduct && (cfg.disabledProducts || []).indexOf(blockedProduct) >= 0) {
    return { status: 400, error: 'That product is unavailable right now.' };
  }

  const loc = await resolveLocation(v);
  if (loc.error) return { status: 400, error: loc.error, unknown: true };
  const miles = WB.miles(loc.lat, loc.lng);

  const recurringCart = cart.kind === 'dispenser' ? cart.mode === 'rent' : !!(cart.plan && cart.plan !== 'once');
  const isRentCart = cart.kind === 'dispenser' && cart.mode === 'rent';
  // Unknown customer (no email/phone yet) is shown first-order pricing; the real check runs when contact details arrive and again at payment.
  let firstOrder = !isRentCart, promoPercent = 0, promoCode = '';
  const isRent = cart.kind === 'dispenser' && cart.mode === 'rent';
  if (!isRent && (v.email || v.phone)) firstOrder = await isFirstOrder(v.email, v.phone);
  if (!recurringCart) {
    if (body.promo) {
      const p = await lookupPromo(body.promo, productIdsForCart(cart));
      if (p.valid) { promoPercent = Number(p.percentOff) || 0; promoCode = p.code; }
      else if (!opts.quoteOnly) return { status: 400, error: p.error || 'Invalid or expired promo code.', promoError: true };
    }
  }

  const quote = WB.quote(cart, { miles, firstOrder, promoPercent });
  if (!quote.ok) return { status: 400, error: quote.error, outside: !!quote.outside, unknown: !!quote.unknown };
  return { v, loc, miles, firstOrder, promoPercent, promoCode, quote };
}

module.exports = { prepare };
