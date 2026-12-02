# Water Boy Delivery API

Vercel serverless functions in `api/` (max 12 on Hobby). Shared code lives in `lib/` (not functions). All amounts are computed on the server with `WB.quote` from `prices.js`. The browser never sends a price.

CORS (create-payment-intent, create-subscription-checkout, lead, create-portal-session, validate-promo, add-calendar-event): `https://www.elkgrovewaterboy.com`, `https://elkgrovewaterboy.com`, `https://waterboy*.vercel.app`, `http://localhost:*`. `OPTIONS` returns 204. Other origins get no `Access-Control-Allow-Origin`.

Errors are `{ error: "message" }` with HTTP 400 (bad input), 401, 404, 405, 429, 500. Show `error` to the customer as is.

## Functions (12)

| File | Purpose |
|---|---|
| create-payment-intent.js | one-time water / dispenser buy |
| create-subscription-checkout.js | water plans + dispenser rent |
| stripe-webhook.js | fulfilment: history, calendar, SMS, GHL |
| lead.js | contact / water-test / softener forms |
| create-portal-session.js | manage plan (email + phone) |
| validate-promo.js | promo display + first-order display |
| delivery-config.js | blocked dates, cutoff (GET public, POST admin) |
| promo-codes.js | admin promo list |
| add-calendar-event.js | admin only (audit / manual event) |
| auth.js | accounts, sessions, order history (unchanged) |
| place-details.js, places-autocomplete.js | Google Places proxies (unchanged) |

## Shared request body (A and B)

```json
{
  "cart": { "kind": "water", "sku": "ro5", "qty": 2, "plan": "once", "addons": { "lmntCan": 1 } },
  "address": { "street": "", "apt": "", "city": "", "state": "CA", "zip": "95758", "lat": 0, "lng": 0, "placeId": "" },
  "contact": { "name": "", "phone": "", "email": "" },
  "delivery": { "date": "YYYY-MM-DD | asap", "window": "am | mid | pm" },
  "promo": "CODE or empty", "notes": "", "quoteOnly": false,
  "utm": { "source": "", "medium": "", "campaign": "", "content": "" }
}
```

Cart shapes: see the comment above `WB.quote` in `prices.js` (`{kind:'water', sku, qty, plan:'once|weekly|biweekly|every4', addons}` or `{kind:'dispenser', model, mode:'buy|rent', qty}`).

Validation (full orders): name, 10-digit phone, valid email, street, 5-digit ZIP, window in `WB.store.windows`, date not Sunday / not blocked / not past / within 90 days. `asap` only on an open day before the cutoff hour (Pacific time). Blocked dates and cutoff come from Redis `delivery_config` (set in admin), else defaults.

Location is resolved server-side: Google Place Details (`placeId`) then Google Geocoding (needs `GOOGLE_MAPS_API_KEY`). With no key, client `lat/lng` is accepted only within 4 miles of the ZIP centroid in `WB.zips` (or any lat/lng if the ZIP is not listed). No usable location returns `400 {error:'Enter your street address so we can price delivery.', unknown:true}`. Outside 9 miles returns `400 {error, outside:true}`.

## A. POST /api/create-payment-intent

- `quoteOnly:true` (no Stripe call, contact/date optional): `200 { quote, firstOrder, promoPercent }`. An invalid promo is ignored here (promoPercent 0).
- Otherwise: `200 { clientSecret, orderId, quote }`. `orderId` = `WB-<base36 time>`.
- `quote` = the `WB.quote` result: `{ ok, lines:[{label,amount}], subtotal, fee, feeWaived, discount, total, miles, recurring }`.
- Recurring carts return `400 'Use subscription checkout...'`. An invalid/expired promo on a real order returns `400 { error, promoError:true }`.
- `firstOrder` is true only if neither `wb_orders:<email>` nor `wb_firstfree:<phone digits>` exists in Redis (true if Redis is down). It waives the delivery fee once.
- Promo: Redis `promo_codes` (active, optional `expires`, productId `all` or the cart's sku / water type / dispenser model; add-ons never match). Percent applies to the subtotal only.

## B. POST /api/create-subscription-checkout

Same body. Cart must be recurring (plan weekly / biweekly / every4, or dispenser rent). Returns `200 { url, quote }`; redirect the browser to `url`. Billing: Stripe interval `week` with `interval_count` 1 / 2 / 4, rent = monthly. No promo, no promotion-code box, first-order fee waiver does not apply. `success_url` = `<origin>/thanks?type=sub&v=<total>&session_id={CHECKOUT_SESSION_ID}`, `cancel_url` = `<origin>/order`. Origin is the request origin if whitelisted, else `https://www.elkgrovewaterboy.com`. Subscription metadata: name, phone, email, address, zip, window, firstDate, deliveryDay (weekday name of firstDate; for asap, today's weekday and `firstDate` = today), plan (`weekly|biweekly|every4|rent`), planName, items, miles, fee, notes, utm_*, plus legacy keys `customerName` and `deliveryWindow`.

## C. POST /api/stripe-webhook

Raw body, signature checked with `STRIPE_WEBHOOK_SECRET`. Idempotent per event id (`wb_evt:<id>`, 7 days). On a failure the key is released and 500 is returned so Stripe retries.

- `payment_intent.succeeded` (metadata `wb_order:'1'`): order history, Google Calendar event, SMS to owner and customer, GHL contact tagged `order`, sets `wb_firstfree:<phone>` if the fee was waived.
- `invoice.payment_succeeded`: history + calendar event. First delivery uses `firstDate`; renewals use the delivery weekday on or after the billing date (works for week intervals 1/2/4). Rental renewals (`plan:'rent'`) create no event. On `subscription_create`: SMS + GHL tag `subscription`.

## D. POST /api/lead

Body `{ type:'water-test'|'softener'|'contact', name, phone, email, zip, address, message, page, utm, company:'' }`. `company` is a honeypot (any value returns `200 {ok:true}` and does nothing). Name required; phone required (contact form: phone or email). Rate limit 6 per IP per hour (`429`). Saved to Redis list `wb_leads` (capped 2000), sent to GHL (API upsert + note, else `GHL_WEBHOOK_URL`), owner SMS if Twilio is set. Success `200 { ok:true }`. If nothing could store or send it: `500 { error:'Could not send. Call (916) 753-3866.' }`.

## E. POST /api/create-portal-session

Body `{ email, phone, skipPortal? }`. Both required (`400` otherwise). The last 4 phone digits must match the Stripe customer phone or a subscription's metadata phone, else `404 { error:"We couldn't find a plan with that email and phone." }`. Success `200 { url, subscriptions:[{ planName, plan, deliveryWindow, address, nextDeliveryDate, nextBillingDate }] }`. `url` is null when `skipPortal` is true. Rentals have `nextDeliveryDate: ''`.

## F. add-calendar-event (admin only)

Header `x-admin-pass: <ADMIN_PASSWORD>` required (the audit action also accepts `body.adminPass`); any other call returns `401`. Customer events are created by the webhook, not the browser. Actions: `{adminAction:'audit-subscription-calendar', confirm}` or a manual `{orderId, customerName, phone, email, address, bundle, deliveryDate, windowId}`.

## validate-promo (display only)

`{code, productIds}` returns `{valid, percentOff, productId, code}` or `{valid:false, error}`. `{firstOrderCheck:true, email, phone}` returns `{checked, firstOrder}`. Enforcement is in A.

## Environment variables

| Variable | Used by | Notes |
|---|---|---|
| STRIPE_SECRET_KEY | A, B, C, E, auth, audit | required |
| STRIPE_WEBHOOK_SECRET | C | required |
| REDIS_URL / KV_URL / UPSTASH_REDIS_URL | all | first one set is used; features degrade without it |
| ADMIN_PASSWORD | delivery-config, promo-codes, add-calendar-event | required for admin |
| GOOGLE_MAPS_API_KEY | A, B, place-details, places-autocomplete | server geocoding; recommended |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_CALENDAR_ID | C, F | calendar; no-op if unset |
| TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER, OWNER_PHONE_NUMBER | C, D | SMS; no-op if unset |
| GHL_API_KEY, GHL_LOCATION_ID (NEW) | C, D | contact upsert + notes |
| GHL_WEBHOOK_URL (NEW) | D | fallback when no GHL API creds |

## Stripe webhook events to subscribe

`payment_intent.succeeded` and `invoice.payment_succeeded` on `https://www.elkgrovewaterboy.com/api/stripe-webhook`.

## Tests

`node scripts/test-pricing.js` (offline): pricing rules, date/delivery validation, delivery-date math, CORS whitelist, and that every `api/*.js` loads.
