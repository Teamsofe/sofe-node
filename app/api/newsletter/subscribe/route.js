import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { NEWSLETTER_SEGMENTS } from '@/lib/sprint2Data';

export const dynamic = 'force-dynamic';

const VALID_SEGMENTS = new Set(NEWSLETTER_SEGMENTS.map((s) => s.id));

export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
      return NextResponse.json({ error: 'Valid email address required.' }, { status: 400 });
    }

    const rawSegments = Array.isArray(body.segments) ? body.segments : ['daily_market_pulse'];
    const segments = Array.from(
      new Set(rawSegments.map((s) => String(s || '').trim()).filter((s) => VALID_SEGMENTS.has(s)))
    );
    if (!segments.length) segments.push('daily_market_pulse');

    const source = String(body.source || 'web').slice(0, 80);

    await adminDb.collection('newsletter_subscribers').doc(email).set(
      {
        email,
        segments,
        source,
        status: 'active',
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true, email, segments });
  } catch (err) {
    console.error('[newsletter/subscribe]', err?.message || err);
    return NextResponse.json({ error: 'Could not save subscription.' }, { status: 500 });
  }
}
