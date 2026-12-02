/* lib/calendar.js: Google Calendar events for deliveries + next-delivery math.
   Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN,
   GOOGLE_CALENDAR_ID (default 'primary'). Without them everything no-ops.
   Event times are sent as Pacific local time (the old code built them in the
   server's UTC clock, which shifted events by 7-8 hours). */
const WB = require('../prices.js');
const D = require('./dates');

const TZ = 'America/Los_Angeles';
const configured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);
const calendarId = () => process.env.GOOGLE_CALENDAR_ID || 'primary';

async function getAccessToken() {
  if (!configured()) return null;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token'
    })
  });
  const d = await r.json();
  if (!d.access_token) throw new Error('Google token error: ' + (d.error || 'unknown'));
  return d.access_token;
}

const REMINDERS = { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }, { method: 'popup', minutes: 15 }] };
const pad = (n) => String(n).padStart(2, '0');

/* date 'YYYY-MM-DD', window = WB.store.windows entry -> {start,end} for the API */
function slot(date, win) {
  const w = win || WB.store.windows[0];
  return {
    start: { dateTime: date + 'T' + pad(w.start) + ':00:00', timeZone: TZ },
    end: { dateTime: date + 'T' + pad(w.end) + ':00:00', timeZone: TZ }
  };
}
const windowById = (id) => WB.store.windows.find((w) => w.id === id) || WB.store.windows[0];
const windowLabel = (w) => w.label + ' (' + w.time + ')';

/* One-time order event (same summary/description format as the old browser call).
   o: {orderId, name, phone, email, address, items, date, asap, windowId, notes} */
function buildOrderEvent(o) {
  const win = windowById(o.windowId);
  return Object.assign({
    summary: (o.asap ? '⚡ ASAP' : '📅 Delivery') + ' — ' + (o.name || '') + ' — ' + (o.address || ''),
    description: [
      'DELIVER TO: ' + (o.address || '—'), 'NAME: ' + (o.name || '—'), 'PHONE: ' + (o.phone || '—'),
      'EMAIL: ' + (o.email || '—'), 'ORDER: ' + (o.items || '—'), 'WINDOW: ' + windowLabel(win),
      'ORDER ID: ' + (o.orderId || '—')
    ].concat(o.notes ? ['NOTES: ' + o.notes] : []).join('\n'),
    location: o.address || '', colorId: '7', reminders: REMINDERS
  }, slot(o.date, win));
}

/* Subscription delivery event. o: {first, name, phone, email, address, plan, amount, invoiceId, date, windowId} */
function buildSubscriptionEvent(o) {
  const win = windowById(o.windowId);
  return Object.assign({
    summary: (o.first ? '🔁 New Subscription' : '🔁 Subscription Renewal') + ' — ' + (o.name || '') + (o.address ? ' — ' + o.address : ''),
    description: [
      'PLAN: ' + (o.plan || '—'), 'NAME: ' + (o.name || '—'), 'PHONE: ' + (o.phone || '—'), 'EMAIL: ' + (o.email || '—'),
      'DELIVER TO: ' + (o.address || '— not captured at signup, contact customer —'),
      'WINDOW: ' + windowLabel(win), 'AMOUNT: $' + (o.amount || 0).toFixed(2), 'INVOICE: ' + o.invoiceId
    ].join('\n'),
    location: o.address || '', colorId: '9', reminders: REMINDERS
  }, slot(o.date, win));
}

/* Inserts an event. Returns {ok, eventId} / {ok:false, reason}. Never throws. */
async function createEvent(event) {
  if (!configured()) return { ok: false, reason: 'not_configured' };
  try {
    const token = await getAccessToken();
    const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendarId()) + '/events', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(event)
    });
    const d = await r.json();
    if (!r.ok) return { ok: false, reason: (d.error && d.error.message) || 'calendar_error' };
    return { ok: true, eventId: d.id };
  } catch (e) { return { ok: false, reason: e.message }; }
}

/* ---------- subscription delivery-date math ---------- */

/* Weekday index (0-6) a subscription delivers on, from subscription metadata.
   Uses deliveryDay (weekday name or ISO date), else firstDate. -1 if unknown. */
function weekdayOf(meta) {
  let i = D.WEEKDAYS.indexOf(meta.deliveryDay);
  if (i >= 0) return i;
  const iso = D.isValidISO(meta.firstDate) ? meta.firstDate : (D.isValidISO(meta.deliveryDay) ? meta.deliveryDay : '');
  return iso ? D.dow(iso) : -1;
}
const firstDateOf = (meta) => D.isValidISO(meta.firstDate) ? meta.firstDate : (D.isValidISO(meta.deliveryDay) ? meta.deliveryDay : '');

/* Delivery date for the invoice just paid. First invoice: the customer's
   chosen date (if not in the past). Renewals: the delivery weekday on or after
   the billing date, so a week-1/2/4 cadence stays exact (billing and delivery
   both advance by interval_count weeks). `baseDate` = Pacific date invoice was paid. */
function deliveryDateForInvoice(meta, isFirst, baseDate) {
  const first = firstDateOf(meta);
  if (isFirst && first && first >= D.addDays(baseDate, -1)) return first;
  const idx = weekdayOf(meta);
  return idx >= 0 ? D.onOrAfterWeekday(baseDate, idx) : D.addDays(baseDate, 3);
}

/* Customer-facing "next delivery" for an active Stripe subscription object.
   Rentals (meta.plan === 'rent') have no recurring deliveries -> ''. */
function nextDeliveryForSub(sub, todayStr) {
  const meta = sub.metadata || {};
  if (meta.plan === 'rent') return '';
  const first = firstDateOf(meta);
  if (first && first >= todayStr) return first;
  const idx = weekdayOf(meta);
  if (idx < 0 || !sub.current_period_end) return D.addDays(todayStr, 3);
  const start = sub.current_period_start ? D.pacificDateOf(sub.current_period_start) : todayStr;
  const thisPeriod = D.onOrAfterWeekday(start, idx);
  if (thisPeriod >= todayStr && (!first || thisPeriod > first)) return thisPeriod;
  return D.onOrAfterWeekday(D.pacificDateOf(sub.current_period_end), idx);
}

/* Legacy resolver kept for the admin audit endpoint (old behaviour). */
function correctDeliveryDate(deliveryDay, isFirstDelivery) {
  if (isFirstDelivery && D.isValidISO(deliveryDay) && deliveryDay >= D.addDays(D.todayPacific(), -1)) return deliveryDay;
  let idx = D.WEEKDAYS.indexOf(deliveryDay);
  if (idx < 0 && D.isValidISO(deliveryDay)) idx = D.dow(deliveryDay);
  const today = D.todayPacific();
  return idx >= 0 ? D.addDays(today, ((idx - D.dow(today) + 7) % 7) || 7) : D.addDays(today, 3);
}

module.exports = {
  configured, calendarId, getAccessToken, createEvent, buildOrderEvent, buildSubscriptionEvent, slot, windowById, windowLabel,
  weekdayOf, deliveryDateForInvoice, nextDeliveryForSub, correctDeliveryDate, TZ
};
