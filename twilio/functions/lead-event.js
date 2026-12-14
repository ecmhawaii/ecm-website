// lead-event (PRIVATE: not reachable by URL). Shared by /after-dial and /voicemail-done.
// Posts one sales line event to the site's lead relay (/api/lead-hook), signed the way the relay
// checks it: an HS256 JWS in X-Webhook-Signature, claims iss "ecm-twilio", sha256 (hex SHA-256 of
// the exact body), iat and exp (5 minutes). Key: LEAD_HOOK_SECRET in this service's environment
// variables, the same value as LEAD_HOOK_TWILIO_SECRET in Netlify. Relay URL: LEAD_HOOK_URL.
// Never logs the body, the caller's number, the transcript, the URL or the key.
const crypto = require('crypto');

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function signBody(body, secret, nowSeconds) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: 'ecm-twilio',
    sha256: crypto.createHash('sha256').update(body).digest('hex'),
    iat: nowSeconds,
    exp: nowSeconds + 300,
  }));
  const sig = b64url(crypto.createHmac('sha256', secret).update(`${header}.${claims}`).digest());
  return `${header}.${claims}.${sig}`;
}

/** Returns true when the relay answered 200. Waits at most 4 seconds; never throws. */
async function postLeadEvent(context, payload, fetchFn = fetch) {
  const url = String(context.LEAD_HOOK_URL || '');
  const secret = String(context.LEAD_HOOK_SECRET || '');
  if (!/^https:\/\//.test(url) || !secret) {
    console.error(`lead-event ${payload.event}: LEAD_HOOK_URL or LEAD_HOOK_SECRET missing`);
    return false;
  }
  const body = JSON.stringify(payload);
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': signBody(body, secret, Math.floor(Date.now() / 1000)) },
      body,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error(`lead-event ${payload.event}: relay ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`lead-event ${payload.event}: ${err && err.name === 'TimeoutError' ? 'timeout' : 'network error'}`);
    return false;
  }
}

module.exports = { postLeadEvent, signBody };
