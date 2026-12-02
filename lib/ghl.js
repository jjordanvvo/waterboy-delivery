/* lib/ghl.js: GoHighLevel (LeadConnector) contact upsert + notes, with a
   generic webhook fallback for leads. All functions no-op without env and
   never throw. Env: GHL_API_KEY + GHL_LOCATION_ID, or GHL_WEBHOOK_URL. */
const { toE164 } = require('./sms');

const BASE = 'https://services.leadconnectorhq.com';
const hdrs = () => ({ Authorization: 'Bearer ' + process.env.GHL_API_KEY, Version: '2021-07-28', 'Content-Type': 'application/json', Accept: 'application/json' });
const hasApi = () => !!(process.env.GHL_API_KEY && process.env.GHL_LOCATION_ID);
const hasWebhook = () => !!process.env.GHL_WEBHOOK_URL;

async function post(url, body, headers) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal });
    let data = null; try { data = await r.json(); } catch (_) {}
    return { ok: r.ok, status: r.status, data };
  } finally { clearTimeout(t); }
}

/* c: {name, phone, email, zip, address, source, tags[], note} -> {ok, id?, reason?} */
async function upsertContact(c) {
  if (!hasApi()) return { ok: false, reason: 'not_configured' };
  try {
    const parts = String(c.name || '').trim().split(/\s+/);
    const body = {
      locationId: process.env.GHL_LOCATION_ID,
      firstName: parts[0] || '', lastName: parts.slice(1).join(' '), name: c.name || '',
      source: c.source || 'Website', tags: c.tags || []
    };
    const ph = toE164(c.phone); if (ph) body.phone = ph;
    if (c.email) body.email = c.email;
    if (c.zip) body.postalCode = c.zip;
    if (c.address) body.address1 = c.address;
    const r = await post(BASE + '/contacts/upsert', body, hdrs());
    if (!r.ok) return { ok: false, reason: 'ghl_' + r.status };
    const id = r.data && ((r.data.contact && r.data.contact.id) || r.data.id);
    if (id && c.note) await post(BASE + '/contacts/' + id + '/notes', { body: c.note }, hdrs());
    return { ok: true, id };
  } catch (_) { return { ok: false, reason: 'request_failed' }; }
}

async function sendWebhook(payload) {
  if (!hasWebhook()) return { ok: false, reason: 'not_configured' };
  try {
    const r = await post(process.env.GHL_WEBHOOK_URL, payload, { 'Content-Type': 'application/json' });
    return { ok: r.ok };
  } catch (_) { return { ok: false, reason: 'request_failed' }; }
}

module.exports = { upsertContact, sendWebhook, hasApi, hasWebhook };
