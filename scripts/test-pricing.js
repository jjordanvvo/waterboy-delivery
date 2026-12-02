/* node scripts/test-pricing.js : offline checks. No network, no Stripe/Redis calls.
   1. WB.quote pricing rules  2. date / delivery validation  3. delivery-date math
   4. CORS whitelist  5. every api/*.js file loads. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const WB = require('../prices.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }
const near = WB.store;                 // 0 miles from store -> first tier
const NEAR = { miles: 0.5, firstOrder: false, promoPercent: 0 };

t('one-time ro5 x2 near store: fee 2.99, total 20.97', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 2, plan: 'once' }, NEAR);
  assert.ok(q.ok); assert.strictEqual(q.subtotal, 17.98); assert.strictEqual(q.fee, 2.99);
  assert.strictEqual(q.feeWaived, false); assert.strictEqual(q.total, 20.97); assert.strictEqual(q.recurring, false);
});
t('first order one-time: fee NOT waived (free delivery is for plans only)', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 2, plan: 'once' }, { miles: 0.5, firstOrder: true });
  assert.strictEqual(q.feeWaived, false); assert.strictEqual(q.total, 20.97); assert.ok(!q.firstCredit);
});
t('first order on a plan: first delivery fee credited once', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 2, plan: 'biweekly' }, { miles: 0.5, firstOrder: true });
  assert.strictEqual(q.firstCredit, 2.99); assert.strictEqual(q.firstTotal, 17.98); assert.strictEqual(q.total, 20.97);
});
t('outside (12 mi) rejected', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 1 }, { miles: 12 });
  assert.strictEqual(q.ok, false); assert.ok(q.outside);
});
t('unknown miles rejected', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 1 }, {});
  assert.strictEqual(q.ok, false); assert.ok(q.unknown);
});
t('hydrogen plan rejected', () => {
  assert.strictEqual(WB.quote({ kind: 'water', sku: 'hyd1', qty: 1, plan: 'weekly' }, NEAR).ok, false);
});
t('biweekly plan: recurring, interval week, count 2', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 2, plan: 'biweekly' }, NEAR);
  assert.ok(q.ok && q.recurring); assert.strictEqual(q.interval, 'week'); assert.strictEqual(q.count, 2);
  assert.strictEqual(q.total, 20.97);
});
t('every4 / weekly counts', () => {
  assert.strictEqual(WB.quote({ kind: 'water', sku: 'ro5', plan: 'every4' }, NEAR).count, 4);
  assert.strictEqual(WB.quote({ kind: 'water', sku: 'ro5', plan: 'weekly' }, NEAR).count, 1);
});
t('first order never waives a plan fee', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 1, plan: 'weekly' }, { miles: 0.5, firstOrder: true });
  assert.strictEqual(q.feeWaived, false); assert.strictEqual(q.total, 11.98);
});
t('dispenser rent 25 / month', () => {
  const q = WB.quote({ kind: 'dispenser', model: 'brioBottom', mode: 'rent' }, NEAR);
  assert.ok(q.recurring); assert.strictEqual(q.total, 25); assert.strictEqual(q.interval, 'month'); assert.strictEqual(q.count, 1);
});
t('dispenser buy with fee', () => {
  const q = WB.quote({ kind: 'dispenser', model: 'brioBottom', mode: 'buy', qty: 1 }, NEAR);
  assert.strictEqual(q.subtotal, 339); assert.strictEqual(q.fee, 2.99); assert.strictEqual(q.total, 341.99);
});
t('promo 10% off subtotal only (fee untouched)', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro5', qty: 2 }, { miles: 0.5, promoPercent: 10 });
  assert.strictEqual(q.discount, 1.8); assert.strictEqual(q.total, WB.round2(17.98 - 1.8 + 2.99));
});
t('addons ignored on plans, counted on one-time', () => {
  const plan = WB.quote({ kind: 'water', sku: 'ro5', qty: 1, plan: 'weekly', addons: { lmntCan: 3 } }, NEAR);
  assert.strictEqual(plan.subtotal, 8.99);
  const once = WB.quote({ kind: 'water', sku: 'ro5', qty: 1, addons: { lmntCan: 3 } }, NEAR);
  assert.strictEqual(once.subtotal, WB.round2(8.99 + 3 * 4.99));
});
t('amount in cents is an integer', () => {
  const q = WB.quote({ kind: 'water', sku: 'ro3', qty: 3, addons: { echo: 1 } }, { miles: 2.5, promoPercent: 15 });
  assert.ok(Number.isInteger(Math.round(q.total * 100)));
});

/* ---- validation + dates ---- */
const D = require('../lib/dates');
const V = require('../lib/validate');
const cal = require('../lib/calendar');
const { isAllowedOrigin } = require('../lib/cors');
const { haversine } = require('../lib/geo');
const cfg = V.DEFAULT_CONFIG;
const noon = (iso, h) => new Date(iso + 'T' + String(h || 12).padStart(2, '0') + ':00:00-08:00'); // winter PST

t('default blocked dates are current', () => {
  ['2026-12-25', '2027-01-01', '2027-07-05', '2027-12-25'].forEach((d) => assert.ok(cfg.blockedDates.includes(d)));
  assert.strictEqual(cfg.cutoffHour, 14);
});
t('delivery: Sunday, blocked, past rejected; Monday ok', () => {
  const now = noon('2026-12-07', 9); // Monday 9 AM Pacific
  assert.ok(V.validateDelivery({ date: '2026-12-13', window: 'am' }, cfg, now).error);          // Sunday
  assert.ok(V.validateDelivery({ date: '2026-12-25', window: 'am' }, cfg, now).error);          // blocked
  assert.ok(V.validateDelivery({ date: '2026-12-06', window: 'am' }, cfg, now).error);          // past
  assert.ok(V.validateDelivery({ date: '2026-12-08', window: 'zzz' }, cfg, now).error);         // bad window
  assert.strictEqual(V.validateDelivery({ date: '2026-12-08', window: 'am' }, cfg, now).date, '2026-12-08');
});
t('asap only before cutoff on an open day', () => {
  assert.ok(V.validateDelivery({ date: 'asap', window: 'pm' }, cfg, noon('2026-12-07', 9)).asap);
  assert.ok(V.validateDelivery({ date: 'asap', window: 'pm' }, cfg, noon('2026-12-07', 15)).error);   // after 2 PM
  assert.ok(V.validateDelivery({ date: 'asap', window: 'pm' }, cfg, noon('2026-12-13', 9)).error);    // Sunday
});
t('phone / email helpers', () => {
  assert.strictEqual(V.phone10('(916) 753-3866'), '9167533866');
  assert.strictEqual(V.phone10('+1 916 753 3866'), '9167533866');
  assert.strictEqual(V.phone10('12345'), '');
  assert.ok(V.EMAIL_RE.test('a@b.co')); assert.ok(!V.EMAIL_RE.test('nope'));
});
t('validateOrderBody accepts a good body and rejects a bad zip', () => {
  const body = { contact: { name: 'Jo Smith', phone: '9165551234', email: 'Jo@x.com' }, address: { street: '1 Main St', zip: '95758', lat: 38.42, lng: -121.43 }, delivery: { date: '2026-12-08', window: 'am' } };
  const v = V.validateOrderBody(body, cfg, noon('2026-12-07', 9));
  assert.ok(!v.error); assert.strictEqual(v.email, 'jo@x.com'); assert.strictEqual(v.phone, '9165551234');
  body.address.zip = '9575';
  assert.ok(V.validateOrderBody(body, cfg, noon('2026-12-07', 9)).error);
});
t('next-delivery math for week intervals and rentals', () => {
  // weekly/biweekly/every4 customer who chose Thursday 2026-12-10 on first order (signed up Mon 12-07)
  const meta = { firstDate: '2026-12-10', deliveryDay: 'Thursday', plan: 'biweekly' };
  assert.strictEqual(cal.deliveryDateForInvoice(meta, true, '2026-12-07'), '2026-12-10');
  // renewal billed 14 days later (Mon 12-21) -> Thursday 12-24; every4 billed 28 days later (Jan 4) -> Jan 7
  assert.strictEqual(cal.deliveryDateForInvoice(meta, false, '2026-12-21'), '2026-12-24');
  assert.strictEqual(cal.deliveryDateForInvoice(meta, false, '2027-01-04'), '2027-01-07');
  // billing day == delivery weekday stays on the same day (no 7-day drift)
  assert.strictEqual(cal.deliveryDateForInvoice({ firstDate: '2026-12-07', deliveryDay: 'Monday' }, false, '2026-12-21'), '2026-12-21');
  // customer card: before first delivery -> first date; after -> next period's weekday
  const sub = { metadata: meta, current_period_start: Date.parse('2026-12-21T18:00:00Z') / 1000, current_period_end: Date.parse('2027-01-04T18:00:00Z') / 1000 };
  assert.strictEqual(cal.nextDeliveryForSub(sub, '2026-12-08'), '2026-12-10');
  assert.strictEqual(cal.nextDeliveryForSub(sub, '2026-12-22'), '2026-12-24');
  assert.strictEqual(cal.nextDeliveryForSub(sub, '2026-12-25'), '2027-01-07');
  assert.strictEqual(cal.nextDeliveryForSub({ metadata: { plan: 'rent', firstDate: '2026-12-10' } }, '2026-12-20'), '');
  assert.strictEqual(D.addDays('2026-12-31', 1), '2027-01-01');
});
t('calendar slot is Pacific local time', () => {
  const s = cal.slot('2026-12-10', cal.windowById('mid'));
  assert.strictEqual(s.start.dateTime, '2026-12-10T12:00:00'); assert.strictEqual(s.end.dateTime, '2026-12-10T16:00:00');
  assert.strictEqual(s.start.timeZone, 'America/Los_Angeles');
});
t('CORS whitelist', () => {
  ['https://www.elkgrovewaterboy.com', 'https://elkgrovewaterboy.com', 'http://localhost:3000', 'https://waterboy-delivery-git-revamp-x.vercel.app'].forEach((o) => assert.ok(isAllowedOrigin(o), o));
  ['https://evil.com', 'https://elkgrovewaterboy.com.evil.com', 'https://notwaterboy.vercel.app', 'http://www.elkgrovewaterboy.com', 'https://waterboy.vercel.app.evil.com', ''].forEach((o) => assert.ok(!isAllowedOrigin(o), o));
});
t('haversine / store distance sanity', () => {
  assert.ok(haversine(WB.store.lat, WB.store.lng, WB.store.lat, WB.store.lng) < 0.001);
  assert.ok(WB.miles(WB.zips['95758'][0], WB.zips['95758'][1]) < 3);
});

/* ---- every api file loads ---- */
const apiDir = path.join(__dirname, '..', 'api');
const files = fs.readdirSync(apiDir).filter((f) => f.endsWith('.js'));
t('api/*.js count <= 12 (' + files.length + ')', () => assert.ok(files.length <= 12));
files.forEach((f) => t('require api/' + f, () => {
  const mod = require(path.join(apiDir, f));
  assert.strictEqual(typeof mod, 'function');
}));
['redis', 'cors', 'geo', 'calendar', 'sms', 'ghl', 'promo', 'validate', 'dates', 'order'].forEach((f) => t('require lib/' + f, () => require('../lib/' + f)));

console.log('\nAll ' + n + ' checks passed.');
process.exit(0); // ioredis may keep handles open
