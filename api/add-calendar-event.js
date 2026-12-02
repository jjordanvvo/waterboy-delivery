/* ============================================================
   add-calendar-event.js: ADMIN ONLY. Customer delivery events are now created
   server-side by /api/stripe-webhook (lib/calendar.js); this endpoint no longer
   accepts anonymous calls. Auth: header x-admin-pass === ADMIN_PASSWORD
   (the audit action also still accepts body.adminPass).

   POST { adminAction: 'audit-subscription-calendar', confirm }
        dry-run by default; confirm:true patches events with a wrong date.
   POST { orderId, customerName, phone, email, address, bundle, deliveryDate,
          windowId } -> manually add a delivery event.
   ============================================================ */
const Stripe = require('stripe');
const cal = require('../lib/calendar');
const { cors } = require('../lib/cors');

function isAdmin(req) {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return false;
  const given = req.headers['x-admin-pass'] || (req.body && req.body.adminPass) || '';
  return given === pass;
}

async function auditSubscriptionCalendar(req, res) {
  if (!cal.configured()) return res.status(500).json({ error: 'Google Calendar is not configured.' });
  const confirm = !!req.body.confirm;
  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const accessToken = await cal.getAccessToken();
  const calId = cal.calendarId();

  const timeMin = new Date(Date.now() - 75 * 86400000).toISOString();
  const timeMax = new Date(Date.now() + 7 * 86400000).toISOString();
  const listRes = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calId) +
    '/events?timeMin=' + encodeURIComponent(timeMin) + '&timeMax=' + encodeURIComponent(timeMax) + '&maxResults=250&singleEvents=true',
    { headers: { Authorization: 'Bearer ' + accessToken } }
  );
  const listData = await listRes.json();
  if (!listRes.ok) throw new Error((listData.error && listData.error.message) || 'Calendar list error');
  const subscriptionEvents = (listData.items || []).filter((ev) => ev.summary && ev.summary.indexOf('🔁') === 0);

  const results = [];
  for (const ev of subscriptionEvents) {
    const desc = ev.description || '';
    const invoiceMatch = desc.match(/INVOICE:\s*(\S+)/);
    const nameMatch = desc.match(/NAME:\s*(.+)/);
    if (!invoiceMatch) { results.push({ eventId: ev.id, summary: ev.summary, skipped: 'no invoice id in description' }); continue; }
    try {
      const invoice = await stripe.invoices.retrieve(invoiceMatch[1]);
      if (!invoice.subscription) { results.push({ eventId: ev.id, summary: ev.summary, skipped: 'invoice has no subscription' }); continue; }
      const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
      const meta = subscription.metadata || {};
      const isFirst = invoice.billing_reason === 'subscription_create';
      const correctDate = cal.correctDeliveryDate(meta.deliveryDay, isFirst);
      const actualDateStr = (ev.start && (ev.start.dateTime || ev.start.date) || '').slice(0, 10);
      const wrong = !!actualDateStr && actualDateStr !== correctDate;
      const row = {
        eventId: ev.id, customerName: (nameMatch && nameMatch[1].trim()) || meta.customerName || '',
        planName: meta.planName || '', currentDate: actualDateStr, correctDate, wrong, fixed: false
      };
      if (wrong && confirm) {
        const startH = (ev.start.dateTime || '').slice(11, 13) || '08';
        const endH = (ev.end.dateTime || '').slice(11, 13) || String(Number(startH) + 4);
        const patchRes = await fetch(
          'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calId) + '/events/' + encodeURIComponent(ev.id),
          {
            method: 'PATCH',
            headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              start: { dateTime: correctDate + 'T' + startH + ':00:00', timeZone: cal.TZ },
              end: { dateTime: correctDate + 'T' + endH + ':00:00', timeZone: cal.TZ }
            })
          }
        );
        row.fixed = patchRes.ok;
        if (!patchRes.ok) { const pd = await patchRes.json(); row.patchError = (pd.error && pd.error.message) || 'unknown'; }
      }
      results.push(row);
    } catch (e) {
      results.push({ eventId: ev.id, summary: ev.summary, skipped: 'error: ' + e.message });
    }
  }
  return res.status(200).json({
    mode: confirm ? 'fix' : 'dry-run', scanned: subscriptionEvents.length,
    wrongCount: results.filter((r) => r.wrong).length, fixedCount: results.filter((r) => r.fixed).length, results
  });
}

module.exports = async function handler(req, res) {
  if (cors(req, res, 'POST, OPTIONS', 'Content-Type, x-admin-pass')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized.' });

  try {
    const b = req.body || {};
    if (b.adminAction === 'audit-subscription-calendar') return await auditSubscriptionCalendar(req, res);
    if (!require('../lib/dates').isValidISO(b.deliveryDate)) return res.status(400).json({ error: 'deliveryDate must be YYYY-MM-DD.' });
    const ev = cal.buildOrderEvent({
      orderId: b.orderId, name: b.customerName, phone: b.phone, email: b.email, address: b.address,
      items: b.bundle, date: b.deliveryDate, asap: false, windowId: b.windowId
    });
    const r = await cal.createEvent(ev);
    return res.status(200).json(r);
  } catch (err) {
    console.error('Calendar admin error:', err.message);
    return res.status(500).json({ error: err.message });
  }
};
