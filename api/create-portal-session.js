/* ============================================================
   create-portal-session.js: Stripe Billing Portal handoff
   + customer-facing "when's my next delivery" lookup
   POST { email, phone, skipPortal? } -> { url, subscriptions } or { error }

   Both email AND phone are required. The last 4 digits of the phone must
   match the Stripe customer's phone or the phone stored in any of their
   subscriptions' metadata; otherwise a generic 404 is returned (so the
   endpoint cannot be used to learn who is a customer, or to open someone's
   billing portal with only their email).
   `url` opens Stripe's hosted portal (skipped when skipPortal is true).
   `subscriptions` powers the "Your Next Delivery" card.
   ============================================================ */
const Stripe = require('stripe');
const { cors, safeOrigin } = require('../lib/cors');
const { nextDeliveryForSub } = require('../lib/calendar');
const D = require('../lib/dates');
const { digits, EMAIL_RE } = require('../lib/validate');

const NOT_FOUND = "We couldn't find a plan with that email and phone.";

module.exports = async (req, res) => {
  if (cors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const last4 = digits(req.body && req.body.phone).slice(-4);
    const skipPortal = !!(req.body && req.body.skipPortal);
    if (!EMAIL_RE.test(email) || last4.length < 4) {
      return res.status(400).json({ error: 'Enter the email and phone number you used to subscribe.' });
    }
    if (!process.env.STRIPE_SECRET_KEY) return res.status(500).json({ error: 'Could not load your plan. Call (916) 753-3866.' });
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    const customers = await stripe.customers.list({ email, limit: 5 });
    let customer = null, activeSubs = [];
    for (const c of customers.data) {
      const subs = await stripe.subscriptions.list({ customer: c.id, status: 'active', limit: 10 });
      const phoneMatch = digits(c.phone).slice(-4) === last4 ||
        subs.data.some((s) => digits(s.metadata && s.metadata.phone).slice(-4) === last4);
      if (phoneMatch) { customer = c; activeSubs = subs.data; break; }
    }
    if (!customer) return res.status(404).json({ error: NOT_FOUND });

    let url = null;
    if (!skipPortal) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customer.id,
        return_url: safeOrigin(req) + '/my-orders'
      });
      url = session.url;
    }

    const today = D.todayPacific();
    const subscriptions = activeSubs.map((sub) => {
      const meta = sub.metadata || {};
      return {
        planName: meta.planName || 'Water Boy Delivery',
        plan: meta.plan || '',
        deliveryWindow: meta.deliveryWindow || '',
        address: meta.address || '',
        nextDeliveryDate: nextDeliveryForSub(sub, today),
        nextBillingDate: new Date(sub.current_period_end * 1000).toISOString().split('T')[0]
      };
    });

    return res.json({ url, subscriptions });
  } catch (err) {
    console.error('create-portal-session:', err.message);
    return res.status(500).json({ error: 'Could not load your plan. Call (916) 753-3866.' });
  }
};
