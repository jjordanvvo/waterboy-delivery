/* ============================================================
   create-subscription-checkout.js: recurring water plans and dispenser rental.
   POST { cart, address, contact, delivery, notes, quoteOnly, utm }
   -> { url, quote }   (redirect the browser to url: Stripe-hosted Checkout)
   Price and interval come from WB.quote (prices.js): weekly / every 2 weeks /
   every 4 weeks bill on a Stripe week interval, dispenser rental bills monthly.
   The browser never supplies an amount or redirect URL.
   ============================================================ */
const Stripe = require('stripe');
const { cors, safeOrigin } = require('../lib/cors');
const { prepare } = require('../lib/order');
const { windowLabel } = require('../lib/calendar');
const D = require('../lib/dates');
const WB = require('../prices.js');

const m = (v) => String(v == null ? '' : v).slice(0, 500);

module.exports = async (req, res) => {
  if (cors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const body = req.body || {};
    const quoteOnly = !!body.quoteOnly;
    const r = await prepare(body, { quoteOnly });
    if (r.error) return res.status(r.status || 400).json({ error: r.error, outside: !!r.outside, unknown: !!r.unknown });
    const { v, quote, miles } = r;
    if (!quote.recurring) return res.status(400).json({ error: 'Pick a delivery plan or a dispenser rental for subscription checkout.' });
    if (quoteOnly) return res.status(200).json({ quote });
    if (!process.env.STRIPE_SECRET_KEY) return res.status(500).json({ error: 'Payments are not available right now. Call ' + WB.store.phone + '.' });

    const cart = body.cart;
    const isRent = cart.kind === 'dispenser';
    const productName = isRent
      ? quote.lines[0].label
      : quote.lines[0].label + ', ' + String(quote.planLabel || '').toLowerCase();
    const planId = isRent ? 'rent' : cart.plan;
    // asap = today (validated open before cutoff), so the weekday is today's.
    const firstDate = v.date;
    const deliveryDay = D.WEEKDAYS[D.dow(firstDate)];

    // Stored on the Subscription so /api/stripe-webhook can calendar every
    // renewal. Legacy keys (customerName, planName, deliveryWindow) are kept
    // because api/auth.js and the account pages read them.
    const meta = {
      name: m(v.name), customerName: m(v.name), phone: v.phone, email: v.email,
      address: m(v.fullAddress), zip: v.zip,
      window: v.window.id, deliveryWindow: m(windowLabel(v.window)),
      firstDate, deliveryDay, asap: v.asap ? '1' : '0',
      plan: planId, planName: m(productName),
      items: m(quote.lines.map((l) => l.label).join('; ')),
      miles: miles.toFixed(1), fee: String(quote.fee), notes: m(v.notes), firstCredit: quote.firstCredit ? String(quote.firstCredit) : '',
      utm_source: v.utm.source, utm_medium: v.utm.medium, utm_campaign: v.utm.campaign
    };

    const origin = safeOrigin(req);
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    // First delivery of a new plan: credit the delivery fee once (prices.js firstOrderFreeOnPlans).
    let discounts;
    if (quote.firstCredit) {
      const coupon = await stripe.coupons.create({ amount_off: Math.round(quote.firstCredit * 100), currency: 'usd', duration: 'once', name: 'First delivery free', max_redemptions: 1 });
      discounts = [{ coupon: coupon.id }];
    }
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(discounts ? { discounts } : {}),
      payment_method_types: ['card'],
      customer_email: v.email,
      phone_number_collection: { enabled: false },
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: {
            name: productName,
            description: isRent ? 'Waterboy. Billed monthly, delivery and setup included.' : 'Waterboy. Billed each delivery, cancel anytime.'
          },
          unit_amount: Math.round(quote.total * 100),
          recurring: { interval: quote.interval, interval_count: quote.count }
        },
        quantity: 1
      }],
      subscription_data: { metadata: meta },
      metadata: meta,
      ...(discounts ? {} : { allow_promotion_codes: false }),
      success_url: origin + '/thanks?type=sub&v=' + quote.total + '&session_id={CHECKOUT_SESSION_ID}',
      cancel_url: origin + '/order'
    });
    return res.status(200).json({ url: session.url, quote });
  } catch (err) {
    console.error('create-subscription-checkout:', err.message);
    return res.status(500).json({ error: 'Could not start checkout. Please try again or call ' + WB.store.phone + '.' });
  }
};
