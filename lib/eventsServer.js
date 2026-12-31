import crypto from 'crypto';

function getSigningSecret() {
  return (
    process.env.EVENT_TICKET_SECRET ||
    process.env.SOFE_CHECKOUT_SHARED_SECRET ||
    process.env.QUIZ_SIGNING_SECRET ||
    'sofe-events-signing-fallback-v1'
  );
}

export function randomShortCode(len = 4) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function generateTicketCode() {
  return `SOFE-EVT-${randomShortCode(6)}`;
}

export function signTicketPayload({ ticketId, eventSlug, ticketCode, uid }) {
  const payload = {
    id: String(ticketId || ''),
    s: String(eventSlug || ''),
    c: String(ticketCode || ''),
    u: String(uid || ''),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`SOFEQR1.${encoded}`)
    .digest('base64url')
    .slice(0, 24);
  return `SOFEQR1.${encoded}.${sig}`;
}

export function verifyTicketPayload(token = '') {
  const str = String(token || '').trim();
  const parts = str.split('.');
  if (parts.length !== 3 || parts[0] !== 'SOFEQR1') {
    return { valid: false, error: 'Malformed QR ticket token.' };
  }
  const [, encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`SOFEQR1.${encoded}`)
    .digest('base64url')
    .slice(0, 24);

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, error: 'Invalid QR ticket signature.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed?.id || !parsed?.s || !parsed?.c) {
      return { valid: false, error: 'Incomplete QR ticket payload.' };
    }
    return {
      valid: true,
      ticketId: parsed.id,
      eventSlug: parsed.s,
      ticketCode: parsed.c,
      uid: parsed.u || '',
    };
  } catch {
    return { valid: false, error: 'Corrupt QR ticket payload.' };
  }
}
