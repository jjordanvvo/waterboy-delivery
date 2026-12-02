/* ============================================================
   lead.js: contact / water-test / softener form submissions.
   POST { type:'water-test'|'softener'|'contact', name, phone, email, zip,
          address, message, page, utm:{...}, company:'' }  -> { ok:true }
   'company' is a honeypot (bots fill it): returns ok and does nothing.
   Saved to Redis list wb_leads (capped 2000) and sent to GoHighLevel
   (API upsert, else GHL_WEBHOOK_URL). Owner SMS if Twilio is configured.
   ============================================================ */
const { cors } = require('../lib/cors');
const { getRedis } = require('../lib/redis');
const { upsertContact, sendWebhook, hasApi, hasWebhook } = require('../lib/ghl');
const { smsOwner } = require('../lib/sms');
const { phone10, clean, EMAIL_RE } = require('../lib/validate');

const TYPES = ['water-test', 'softener', 'contact'];
const FAIL = 'Could not send. Call (916) 753-3866.';

module.exports = async (req, res) => {
  if (cors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.company) return res.status(200).json({ ok: true }); // honeypot

  const type = TYPES.indexOf(b.type) >= 0 ? b.type : '';
  const name = clean(b.name, 100);
  const phone = phone10(b.phone);
  const email = clean(b.email, 200).toLowerCase();
  const emailOk = EMAIL_RE.test(email);
  if (!type) return res.status(400).json({ error: 'Something went wrong. Call (916) 753-3866.' });
  if (name.length < 2) return res.status(400).json({ error: 'Enter your name.' });
  if (type === 'contact') {
    if (!phone && !emailOk) return res.status(400).json({ error: 'Enter a phone number or email so we can reply.' });
  } else if (!phone) {
    return res.status(400).json({ error: 'Enter a 10-digit phone number.' });
  }
  if (email && !emailOk) return res.status(400).json({ error: 'Enter a valid email address.' });

  const u = b.utm || {};
  const lead = {
    type, name, phone, email: emailOk ? email : '', zip: clean(b.zip, 10), address: clean(b.address, 200),
    message: clean(b.message, 2000), page: clean(b.page, 200),
    utm: { source: clean(u.source, 80), medium: clean(u.medium, 80), campaign: clean(u.campaign, 80), content: clean(u.content, 80) },
    at: new Date().toISOString()
  };

  const redis = getRedis();
  // Rate limit: 6 per IP per hour (skipped without Redis or if Redis errors).
  if (redis) {
    try {
      const ip = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || 'x').split(',')[0].trim();
      const key = 'wb_rl:lead:' + ip + ':' + Math.floor(Date.now() / 3600000);
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, 3700);
      if (n > 6) return res.status(429).json({ error: 'Too many requests. Please call (916) 753-3866.' });
    } catch (_) { /* skip */ }
  }

  let saved = false;
  if (redis) {
    try {
      await redis.lpush('wb_leads', JSON.stringify(lead));
      await redis.ltrim('wb_leads', 0, 1999);
      saved = true;
    } catch (_) { /* fall through */ }
  }

  let sent = false, crmReason = 'not_configured';
  const noteLines = [lead.message, 'Form: ' + type, lead.page ? 'Page: ' + lead.page : '']
    .concat(Object.keys(lead.utm).filter((k) => lead.utm[k]).map((k) => 'utm_' + k + ': ' + lead.utm[k]));
  if (hasApi()) {
    const r = await upsertContact({
      name, phone, email: lead.email, zip: lead.zip, address: lead.address,
      source: 'Website: ' + type, tags: [type, 'website'],
      note: lead.message ? noteLines.filter(Boolean).join('\n') : ''
    });
    sent = r.ok; crmReason = r.ok ? 'ok' : r.reason;
  }
  if (!sent && hasWebhook()) sent = (await sendWebhook(lead)).ok;

  await smsOwner('Water Boy lead (' + type + '): ' + name + (phone ? ' ' + phone : '') + (lead.zip ? ' ' + lead.zip : '') + (lead.message ? ' - ' + lead.message.slice(0, 120) : ''));

  if (!saved && !sent) return res.status(500).json({ error: FAIL });
  return res.status(200).json({ ok: true, crm: sent, crmReason });
};
