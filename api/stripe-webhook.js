/* ============================================================
   stripe-webhook.js: server-side fulfilment for every paid order.
   Stripe events to subscribe (Dashboard -> Developers -> Webhooks):
     - payment_intent.succeeded    one-time orders (metadata.wb_order === '1')
     - invoice.payment_succeeded   subscription + rental first invoice and renewals
   Signing secret goes in STRIPE_WEBHOOK_SECRET.

   Idempotent: Redis SET NX wb_evt:<event.id> EX 7d. If processing fails the key
   is released and a 500 is returned so Stripe retries.

   payment_intent.succeeded -> order history (wb_orders:<email>), Google Calendar
     event, SMS to owner + customer, GHL contact tagged 'order', and
     wb_firstfree:<phone> when the first-order delivery fee was waived.
   invoice.payment_succeeded -> history + calendar event (rental renewals have
     no delivery, so no event); on the first invoice also SMS + GHL 'subscription'.
   SMS and GHL are best effort and no-op when their env vars are missing.
   ============================================================ */
const Stripe = require('stripe');
const { getRedis } = require('../lib/redis');
const cal = require('../lib/calendar');
const D = require('../lib/dates');
const { sendSms, smsOwner } = require('../lib/sms');
const { upsertContact } = require('../lib/ghl');
const WB = require('../prices.js');

const PHONE = WB.store.phone;

function buffer(readable) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    readable.on('data', (c) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c));
    readable.on('end', () => resolve(Buffer.concat(chunks)));
    readable.on('error', reject);
  });
}

/* Claim an event id. Returns true if this call owns it (or Redis is down). */
async function claim(redis, eventId) {
  if (!redis) return true;
  try { return (await redis.set('wb_evt:' + eventId, '1', 'EX', 604800, 'NX')) === 'OK'; }
  catch (_) { return true; }
}
async function release(redis, eventId) {
  if (!redis) return;
  try { await redis.del('wb_evt:' + eventId); } catch (_) { /* ignore */ }
}

/* ---------- one-time orders ---------- */
async function handlePaymentIntent(pi, redis) {
  const meta = pi.metadata || {};
  if (meta.wb_order !== '1') return { skipped: 'not_wb_order' };
  const email = (meta.email || pi.receipt_email || '').trim().toLowerCase();
  const total = (pi.amount_received != null ? pi.amount_received : pi.amount) / 100;

  // 1. Order history (idempotent hset keyed by PaymentIntent id). Failure -> retry.
  if (email && redis) {
    await redis.hset('wb_orders:' + email, pi.id, JSON.stringify({
      orderId: meta.orderId || pi.id, source: 'one-time', items: meta.items || '', amount: total, status: 'confirmed',
      deliveryDate: meta.deliveryDate || '', deliveryWindow: meta.deliveryWindow || '',
      address: meta.address || '', phone: meta.phone || '', name: meta.name || '',
      placedAt: (pi.created || Math.floor(Date.now() / 1000)) * 1000, ref: pi.id
    }));
  } else if (!redis) {
    console.error('stripe-webhook: no Redis, order history not recorded:', pi.id);
  }

  // 2. Calendar event. A real failure throws so Stripe retries (before any SMS goes out).
  const asap = meta.asap === '1';
  const date = D.isValidISO(meta.date) ? meta.date : D.todayPacific();
  const ev = cal.buildOrderEvent({
    orderId: meta.orderId, name: meta.name, phone: meta.phone, email, address: meta.address,
    items: meta.items, date, asap, windowId: meta.window, notes: meta.notes
  });
  const calRes = await cal.createEvent(ev);
  if (!calRes.ok && calRes.reason !== 'not_configured') throw new Error('Calendar: ' + calRes.reason);

  // 3. Best-effort notifications.
  const win = cal.windowLabel(cal.windowById(meta.window));
  const when = asap ? 'today (ASAP), ' + win : date + ', ' + win;
  await Promise.all([
    smsOwner('New order #' + meta.orderId + ' from ' + meta.name + '. ' + when + '. ' + meta.address + '. $' + total.toFixed(2) + (meta.items ? ' (' + meta.items + ')' : '')),
    sendSms(meta.phone, 'Water Boy Delivery: your order #' + meta.orderId + ' is confirmed for ' + when + '. Questions? Call ' + PHONE + '.'),
    upsertContact({
      name: meta.name, phone: meta.phone, email, address: meta.address, zip: meta.zip, source: 'Website: order', tags: ['order'],
      note: 'Order ' + meta.orderId + ' $' + total.toFixed(2) + ': ' + (meta.items || '') + '\nDelivery: ' + when
    })
  ].map((p) => p.catch(() => null)));

  // 4. First-order fee waiver is once per phone number.
  if (meta.feeWaived === '1' && meta.phone && redis) {
    try { await redis.set('wb_firstfree:' + String(meta.phone).replace(/\D/g, ''), '1'); } catch (_) { /* ignore */ }
  }
  return { recorded: pi.id, eventId: calRes.eventId || null };
}

/* ---------- subscriptions + rentals ---------- */
async function handleInvoice(invoice, redis, stripe) {
  if (!invoice.subscription) return { skipped: 'no_subscription' };
  const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
  const meta = subscription.metadata || {};
  const isFirst = invoice.billing_reason === 'subscription_create';
  const isRent = meta.plan === 'rent';
  const paidAt = (invoice.status_transitions && invoice.status_transitions.paid_at) || invoice.created || Math.floor(Date.now() / 1000);
  const deliveryDate = cal.deliveryDateForInvoice(meta, isFirst, D.pacificDateOf(paidAt));
  const email = (invoice.customer_email || meta.email || '').trim().toLowerCase();
  const amount = (invoice.amount_paid || 0) / 100;

  if (redis && email) {
    try {
      await redis.hset('wb_orders:' + email, 'inv_' + invoice.id, JSON.stringify({
        orderId: invoice.number || invoice.id, source: 'subscription', items: meta.planName || meta.items || 'Water Delivery',
        amount, status: 'confirmed', deliveryDate: isRent && !isFirst ? '' : deliveryDate,
        deliveryWindow: meta.deliveryWindow || '', address: meta.address || '', phone: meta.phone || '',
        name: meta.customerName || meta.name || '', placedAt: (invoice.created || Math.floor(Date.now() / 1000)) * 1000, ref: invoice.id
      }));
    } catch (_) { /* history never blocks the calendar */ }
  }

  // Rental renewals are billing only: nothing is delivered.
  let calRes = { ok: false, reason: 'no_delivery' };
  if (!(isRent && !isFirst)) {
    calRes = await cal.createEvent(cal.buildSubscriptionEvent({
      first: isFirst, name: meta.customerName || meta.name, phone: meta.phone, email, address: meta.address,
      plan: meta.planName, amount, invoiceId: invoice.id, date: deliveryDate, windowId: meta.window
    }));
    if (!calRes.ok && calRes.reason !== 'not_configured') throw new Error('Calendar: ' + calRes.reason);
  }

  if (isFirst && meta.firstCredit && redis && meta.phone) {
    try { await redis.set('wb_firstfree:' + String(meta.phone).replace(/\D/g, ''), '1'); } catch (_) { /* ignore */ }
  }
  if (isFirst) {
    const win = cal.windowLabel(cal.windowById(meta.window));
    await Promise.all([
      smsOwner('New ' + (isRent ? 'rental' : 'subscription') + ': ' + (meta.customerName || meta.name) + ', ' + (meta.planName || '') + ', $' + amount.toFixed(2) + '. First delivery ' + deliveryDate + ', ' + win + '. ' + (meta.address || '')),
      sendSms(meta.phone, 'Water Boy Delivery: your ' + (isRent ? 'dispenser rental' : 'plan') + ' is confirmed. First delivery ' + deliveryDate + ', ' + win + '. Questions? Call ' + PHONE + '.'),
      upsertContact({
        name: meta.customerName || meta.name, phone: meta.phone, email, address: meta.address, zip: meta.zip,
        source: 'Website: subscription', tags: ['subscription'],
        note: (meta.planName || '') + ' $' + amount.toFixed(2) + '. First delivery ' + deliveryDate + ', ' + win
      })
    ].map((p) => p.catch(() => null)));
  }
  return { eventId: calRes.eventId || null };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET is not set.');
    return res.status(500).end();
  }

  let event, stripe;
  try {
    const rawBody = await buffer(req);
    stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    event = stripe.webhooks.constructEvent(rawBody, req.headers['stripe-signature'], webhookSecret);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send('Webhook Error: ' + err.message);
  }

  if (event.type !== 'payment_intent.succeeded' && event.type !== 'invoice.payment_succeeded') {
    return res.status(200).json({ received: true, skipped: event.type });
  }

  const redis = getRedis();
  if (!(await claim(redis, event.id))) return res.status(200).json({ received: true, skipped: 'already_processed' });

  try {
    const out = event.type === 'payment_intent.succeeded'
      ? await handlePaymentIntent(event.data.object, redis)
      : await handleInvoice(event.data.object, redis, stripe);
    return res.status(200).json(Object.assign({ received: true }, out));
  } catch (err) {
    console.error('stripe-webhook ' + event.type + ' error:', err.message);
    await release(redis, event.id); // let Stripe's retry run again
    return res.status(500).json({ error: err.message });
  }
};

module.exports.config = { api: { bodyParser: false } };
