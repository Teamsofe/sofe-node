import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';
import { sanitizePublicEvent, toIsoString } from '@/lib/eventsHelper';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const [ticketsSnap, hostedSnap] = await Promise.all([
      adminDb.collection('event_tickets').where('user_id', '==', actor.uid).limit(100).get(),
      adminDb.collection('events').where('host_uid', '==', actor.uid).limit(100).get(),
    ]);

    const tickets = ticketsSnap.docs
      .map((d) => {
        const t = d.data() || {};
        return {
          id: d.id,
          ticket_code: t.ticket_code || '',
          qr_token: t.qr_token || '',
          event_slug: t.event_slug || '',
          event_title: t.event_title || 'Event',
          event_start_at: toIsoString(t.event_start_at),
          event_cover_image: t.event_cover_image || '',
          event_city: t.event_city || '',
          tier_id: t.tier_id || '',
          tier_name: t.tier_name || 'General Admission',
          total_paid_ngn: Number(t.total_paid_ngn || 0),
          payment_method: t.payment_method || 'free',
          status: t.status || 'confirmed',
          checked_in: Boolean(t.checked_in),
          checked_in_at: toIsoString(t.checked_in_at),
          created_at: toIsoString(t.created_at),
        };
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    const hostedEvents = hostedSnap.docs
      .map((d) => {
        const raw = d.data() || {};
        return {
          ...sanitizePublicEvent(d.id, raw),
          revenue_ngn: Number(raw.revenue_ngn || 0),
          platform_fees_ngn: Number(raw.platform_fees_ngn || 0),
        };
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    return NextResponse.json({
      success: true,
      tickets,
      hosted_events: hostedEvents,
    });
  } catch (err) {
    console.error('[GET /api/events/my] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to load your events and tickets.' }, { status: 500 });
  }
}
