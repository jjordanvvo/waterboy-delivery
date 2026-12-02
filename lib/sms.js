/* lib/sms.js: Twilio SMS via REST (no SDK). Every function no-ops with
   {ok:false, reason:'not_configured'} when TWILIO_* env is missing, and never
   throws. Env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER,
   OWNER_PHONE_NUMBER (owner alerts). */
function toE164(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.length === 10 ? '+1' + d : '+' + d;
}

async function sendSms(to, body) {
  const SID = process.env.TWILIO_ACCOUNT_SID, TOKEN = process.env.TWILIO_AUTH_TOKEN, FROM = process.env.TWILIO_FROM_NUMBER;
  if (!SID || !TOKEN || !FROM) return { ok: false, reason: 'not_configured' };
  const num = toE164(to);
  if (!num) return { ok: false, reason: 'invalid_phone' };
  try {
    const r = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + SID + '/Messages.json', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(SID + ':' + TOKEN).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: num, From: FROM, Body: String(body).slice(0, 600) }).toString()
    });
    const data = await r.json();
    return r.ok ? { ok: true, sid: data.sid } : { ok: false, reason: data.message || 'twilio_error' };
  } catch (_) { return { ok: false, reason: 'request_failed' }; }
}

function smsOwner(body) {
  if (!process.env.OWNER_PHONE_NUMBER) return Promise.resolve({ ok: false, reason: 'not_configured' });
  return sendSms(process.env.OWNER_PHONE_NUMBER, body);
}

module.exports = { toE164, sendSms, smsOwner };
