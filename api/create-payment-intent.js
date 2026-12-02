/* ============================================================
   create-payment-intent.js: one-time water or dispenser BUY.
   POST { cart, address, contact, delivery, promo, notes, quoteOnly, utm }
   -> { clientSecret, orderId, quote }   (quoteOnly: { quote, firstOrder, promoPercent })
   The amount is ALWAYS computed here with WB.quote from prices.js.
   Owner notifications happen in /api/stripe-webhook, not the browser.
   ============================================================ */
const Stripe = require('stripe');
const { cors } = require('../lib/cors');
const { prepare } = require('../lib/order');
const { windowLabel } = require('../lib/calendar');
const WB = require('../prices.js');

/* Stripe metadata values max 500 chars. */
const m = (v) => String(v == null ? '' : v).slice(0, 500);

module.exports = async (req, res) => {
  if (cors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const body = req.body || {};
    const quoteOnly = !!body.quoteOnly;
    const r = await prepare(body, { quoteOnly });
    if (r.error) return res.status(r.status || 400).json({ error: r.error, outside: !!r.outside, unknown: !!r.unknown });
    const { v, quote, miles, firstOrder, promoPercent, promoCode } = r;

    // Quotes work for every cart (plans included) so the checkout can show server-checked prices.
    if (quoteOnly) return res.status(200).json({ quote, firstOrder, promoPercent });
    if (quote.recurring) return res.status(400).json({ error: 'Use subscription checkout for recurring plans and rentals.' });
    if (!process.env.STRIPE_SECRET_KEY) return res.status(500).json({ error: 'Payments are not available right now. Call ' + WB.store.phone + '.' });

    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const orderId = 'WB-' + Date.now().toString(36).toUpperCase();
    const items = quote.lines.map((l) => l.label).join('; ');
    const dateLabel = v.asap ? 'As Soon As Possible' : v.date;
    const winLabel = windowLabel(v.window);

    const pi = await stripe.paymentIntents.create({
      amount: Math.round(quote.total * 100),
      currency: 'usd',
      receipt_email: v.email,
      description: 'Water Boy Delivery order ' + orderId + ' for ' + v.name,
      payment_method_types: ['card'],  // matches the card-only Payment Element (wallets ride on card)
      // wb_order:'1' tells /api/stripe-webhook to record, calendar and notify.
      metadata: {
        wb_order: '1',
        orderId,
        email: v.email,
        name: m(v.name),
        phone: v.phone,
        items: m(items),
        fee: String(quote.fee),
        feeWaived: quote.feeWaived ? '1' : '0',
        discount: String(quote.discount),
        miles: miles.toFixed(1),
        promo: m(promoCode),
        date: v.date,
        asap: v.asap ? '1' : '0',
        window: v.window.id,
        deliveryDate: dateLabel,
        deliveryWindow: m(winLabel),
        address: m(v.fullAddress),
        zip: v.zip,
        notes: m(v.notes),
        utm_source: v.utm.source, utm_medium: v.utm.medium, utm_campaign: v.utm.campaign, utm_content: v.utm.content
      }
    });
    return res.status(200).json({ clientSecret: pi.client_secret, orderId, quote });
  } catch (err) {
    console.error('create-payment-intent:', err.message);
    return res.status(500).json({ error: 'Could not start checkout. Please try again or call ' + WB.store.phone + '.' });
  }
};
