/* lib/validate.js: shared request validation for the order endpoints, plus the
   delivery config (blocked dates, cutoff) shared with api/delivery-config.js. */
const WB = require('../prices.js');
const { getRedis } = require('./redis');
const D = require('./dates');

const CONFIG_KEY = 'delivery_config';
const DEFAULT_CONFIG = {
  blockedDates: ['2026-12-25', '2027-01-01', '2027-05-31', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24', '2027-12-25'],
  cutoffHour: 14,
  disabledProducts: []
};

/* Stored (admin-edited) config wins; otherwise defaults. Never throws. */
async function getDeliveryConfig() {
  const r = getRedis();
  if (r) {
    try {
      const v = await r.get(CONFIG_KEY);
      if (v) {
        const c = JSON.parse(v);
        return {
          blockedDates: Array.isArray(c.blockedDates) ? c.blockedDates : DEFAULT_CONFIG.blockedDates,
          cutoffHour: Number.isInteger(c.cutoffHour) ? c.cutoffHour : DEFAULT_CONFIG.cutoffHour,
          disabledProducts: Array.isArray(c.disabledProducts) ? c.disabledProducts : []
        };
      }
    } catch (_) { /* fall through to defaults */ }
  }
  return Object.assign({}, DEFAULT_CONFIG);
}

const digits = (s) => String(s == null ? '' : s).replace(/\D/g, '');
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/* 10-digit US phone (strips a leading 1). Returns digits or ''. */
function phone10(s) {
  let d = digits(s);
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d.length === 10 ? d : '';
}

/* Validate delivery.date / window against config. Returns {error} or
   {date:'YYYY-MM-DD', asap:bool, window}. */
function validateDelivery(delivery, cfg, now) {
  delivery = delivery || {};
  const win = WB.store.windows.find((w) => w.id === delivery.window);
  if (!win) return { error: 'Pick a delivery window.' };
  const p = D.pacificParts(now);
  const today = p.date;
  const blocked = cfg.blockedDates || [];
  const cutoff = Number.isInteger(cfg.cutoffHour) ? cfg.cutoffHour : WB.store.cutoffHour;
  const openDay = (s) => D.dow(s) !== 0 && blocked.indexOf(s) < 0;

  let date = delivery.date;
  let asap = false;
  if (date === 'asap') {
    asap = true;
    if (!openDay(today) || p.hour >= cutoff) return { error: 'Same-day delivery is closed right now. Pick a date.' };
    date = today;
  }
  if (!D.isValidISO(date)) return { error: 'Pick a delivery date.' };
  if (date < today) return { error: 'That delivery date has passed.' };
  if (date > D.addDays(today, 90)) return { error: 'Pick a delivery date within the next 90 days.' };
  if (D.dow(date) === 0) return { error: 'We do not deliver on Sundays.' };
  if (blocked.indexOf(date) >= 0) return { error: 'We are closed on that date. Pick another.' };
  if (date === today && !asap && p.hour >= cutoff) return { error: 'Same-day delivery is closed. Pick another date.' };
  return { date, asap, window: win };
}

/* Validate the common order body. Returns {error} or a clean object. */
function validateOrderBody(body, cfg, now) {
  body = body || {};
  const c = body.contact || {}, a = body.address || {};
  const name = clean(c.name, 100);
  const email = clean(c.email, 200).toLowerCase();
  const phone = phone10(c.phone);
  const street = clean(a.street, 150), apt = clean(a.apt, 40);
  const city = clean(a.city, 80) || WB.store.city, state = clean(a.state, 2).toUpperCase() || 'CA';
  const zip = clean(a.zip, 10);
  if (name.length < 2) return { error: 'Enter your name.' };
  if (!phone) return { error: 'Enter a 10-digit phone number.' };
  if (!EMAIL_RE.test(email)) return { error: 'Enter a valid email address.' };
  if (street.length < 3) return { error: 'Enter your street address so we can price delivery.' };
  if (!/^\d{5}$/.test(zip)) return { error: 'Enter a 5-digit ZIP code.' };
  const dv = validateDelivery(body.delivery, cfg, now);
  if (dv.error) return { error: dv.error };
  const u = body.utm || {};
  return {
    name, email, phone, street, apt, city, state, zip,
    fullAddress: street + (apt ? ' ' + apt : '') + ', ' + city + ', ' + state + ' ' + zip,
    placeId: clean(a.placeId, 300),
    clientLat: Number(a.lat), clientLng: Number(a.lng),
    date: dv.date, asap: dv.asap, window: dv.window,
    notes: clean(body.notes, 300),
    utm: { source: clean(u.source, 80), medium: clean(u.medium, 80), campaign: clean(u.campaign, 80), content: clean(u.content, 80) }
  };
}

module.exports = { getDeliveryConfig, DEFAULT_CONFIG, CONFIG_KEY, digits, clean, phone10, EMAIL_RE, validateDelivery, validateOrderBody };
