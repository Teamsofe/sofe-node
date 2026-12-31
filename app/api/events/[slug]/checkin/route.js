import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser, verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';
import { normalizeRegistrationConfig, toIsoString } from '@/lib/eventsHelper';
import { verifyTicketPayload } from '@/lib/eventsServer';

export const dynamic = 'force-dynamic';

async function authorizeScanner(eventData, actor, request) {
  if (!actor) return false;
  if (eventData.host_uid && eventData.host_uid === actor.uid) return true;
  const staff = Array.isArray(eventData.checkin_staff_emails) ? eventData.checkin_staff_emails : [];
  if (actor.email && staff.includes(actor.email.toLowerCase())) return true;
  const adminActor = await verifyEditorialAdmin(request, false);
  return Boolean(adminActor);
}

export async function GET(request, { params }) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    const evDoc = await adminDb.collection('events').doc(slug).get();
    if (!evDoc.exists) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }
    const ev = evDoc.data() || {};
    const ok = await authorizeScanner(ev, actor, request);
    if (!ok) {
      return NextResponse.json({ success: false, error: 'Only the host or assigned check-in staff can access this scanner.' }, { status: 403 });
    }

    const tixSnap = await adminDb.collection('event_tickets').where('event_slug', '==', slug).get();
    let confirmedCount = 0;
    let pendingCount = 0;
    let checkedInCount = 0;
    let grossRevenue = 0;
    let platformFees = 0;
    let hostNet = 0;

    const attendees = tixSnap.docs
      .map((d) => {
        const t = d.data() || {};
        if (t.status === 'confirmed') {
          confirmedCount += 1;
          grossRevenue += Number(t.total_paid_ngn || 0);
          platformFees += Number(t.platform_fee_ngn || 0);
          hostNet += Number(t.host_net_ngn || t.unit_price_ngn || 0);
        } else if (t.status === 'pending_payment' || t.status === 'pending_approval') {
          pendingCount += 1;
        }
        if (t.checked_in) checkedInCount += 1;
        return {
          id: d.id,
          ticket_code: t.ticket_code || '',
          user_id: t.user_id || '',
          user_name: t.user_name || 'Attendee',
          user_email: t.user_email || '',
          phone: t.phone || '',
          eth_address: t.eth_address || '',
          sol_address: t.sol_address || '',
          registration_answers: t.registration_answers || {},
          tier_name: t.tier_name || 'General Admission',
          unit_price_ngn: Number(t.unit_price_ngn || 0),
          platform_fee_ngn: Number(t.platform_fee_ngn || 0),
          total_paid_ngn: Number(t.total_paid_ngn || 0),
          host_net_ngn: Number(t.host_net_ngn || 0),
          crypto_usd_amount: Number(t.crypto_usd_amount || 0),
          crypto_network: t.crypto_network || '',
          crypto_token: t.crypto_token || '',
          payment_method: t.payment_method || 'free',
          payment_reference: t.payment_reference || '',
          status: t.status || 'confirmed',
          checked_in: Boolean(t.checked_in),
          checked_in_at: toIsoString(t.checked_in_at),
          checked_in_by: t.checked_in_by || '',
          ref_code: t.ref_code || '',
          chapter_slug: t.chapter_slug || '',
          created_at: toIsoString(t.created_at),
        };
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    return NextResponse.json({
      success: true,
      event: {
        slug,
        title: ev.title || 'Event',
        tagline: ev.tagline || '',
        description: ev.description || '',
        cover_image: ev.cover_image || '',
        start_at: toIsoString(ev.start_at),
        end_at: toIsoString(ev.end_at),
        city: ev.city || '',
        venue_name: ev.venue_name || '',
        venue_type: ev.venue_type || 'physical',
        host_name: ev.host_name || 'Sofe Node',
        visibility: ev.visibility === 'private' ? 'private' : 'public',
        require_approval: Boolean(ev.require_approval),
        is_sofe_community_event: Boolean(ev.is_sofe_community_event),
        crypto_payout_wallet: ev.crypto_payout_wallet || null,
        payout_bank: ev.payout_bank || null,
        registration_config: normalizeRegistrationConfig(ev.registration_config),
        ticket_tiers: Array.isArray(ev.ticket_tiers) ? ev.ticket_tiers : [],
      },
      stats: {
        total_rsvps: attendees.filter((a) => a.status !== 'rejected').length,
        confirmed_count: confirmedCount,
        pending_count: pendingCount,
        checked_in_count: checkedInCount,
        gross_revenue_ngn: grossRevenue,
        platform_fees_ngn: platformFees,
        host_net_ngn: hostNet,
      },
      attendees,
    });
  } catch (err) {
    console.error('[GET /api/events/[slug]/checkin] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to load check-in console.' }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    const evRef = adminDb.collection('events').doc(slug);
    const evDoc = await evRef.get();
    if (!evDoc.exists) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }
    const ev = evDoc.data() || {};
    const ok = await authorizeScanner(ev, actor, request);
    if (!ok) {
      return NextResponse.json({ success: false, error: 'Unauthorized scanner account.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    let targetTicketDoc = null;

    if (body.qr_token) {
      const verified = verifyTicketPayload(body.qr_token);
      if (!verified.valid) {
        return NextResponse.json({ success: false, error: verified.error || 'Invalid QR ticket.' }, { status: 400 });
      }
      if (verified.eventSlug !== slug) {
        return NextResponse.json({ success: false, error: 'This QR pass belongs to a different event.' }, { status: 400 });
      }
      const docSnap = await adminDb.collection('event_tickets').doc(verified.ticketId).get();
      if (docSnap.exists) targetTicketDoc = docSnap;
    } else if (body.ticket_id) {
      const docSnap = await adminDb.collection('event_tickets').doc(String(body.ticket_id).trim()).get();
      if (docSnap.exists && docSnap.data()?.event_slug === slug) targetTicketDoc = docSnap;
    } else if (body.ticket_code) {
      const cleanCode = String(body.ticket_code).trim().toUpperCase();
      const qSnap = await adminDb
        .collection('event_tickets')
        .where('event_slug', '==', slug)
        .where('ticket_code', '==', cleanCode)
        .limit(1)
        .get();
      if (!qSnap.empty) targetTicketDoc = qSnap.docs[0];
    }

    if (!targetTicketDoc) {
      return NextResponse.json({ success: false, error: 'Ticket not found for this event.' }, { status: 404 });
    }

    const td = targetTicketDoc.data() || {};
    if (td.status === 'pending_payment' || td.status === 'pending_approval') {
      return NextResponse.json(
        {
          success: false,
          error: td.status === 'pending_approval'
            ? 'Guest registration is pending host approval. Approve them first.'
            : 'Ticket payment is still pending verification. Approve it in the list first.',
        },
        { status: 409 }
      );
    }
    if (td.status === 'rejected') {
      return NextResponse.json({ success: false, error: 'This ticket was rejected or cancelled.' }, { status: 409 });
    }

    if (td.checked_in) {
      return NextResponse.json({
        success: false,
        already_checked_in: true,
        error: `${td.user_name || 'Attendee'} is already checked in (${toIsoString(td.checked_in_at) || 'earlier'}).`,
        attendee: {
          user_name: td.user_name || 'Attendee',
          tier_name: td.tier_name || 'General Admission',
          ticket_code: td.ticket_code || '',
          checked_in_at: toIsoString(td.checked_in_at),
        },
      }, { status: 409 });
    }

    const nowIso = new Date().toISOString();
    const attendeeUid = td.user_id || '';

    // Mark ticket checked in
    await targetTicketDoc.ref.update({
      checked_in: true,
      checked_in_at: nowIso,
      checked_in_by: actor.email || actor.uid,
    });

    await evRef.update({
      checked_in_count: FieldValue.increment(1),
      updated_at: nowIso,
    });

    // Award +5 XP once per event + increment events_attended_count
    let xpAwarded = 0;
    if (attendeeUid) {
      const xpDocId = `event_checkin_${slug}_${attendeeUid}`;
      const xpRef = adminDb.collection('xp').doc(xpDocId);
      const xpExisting = await xpRef.get();
      if (!xpExisting.exists) {
        xpAwarded = 5;
        await Promise.all([
          xpRef.set({
            user_id: attendeeUid,
            action: 'event_checkin',
            xp_earned: 5,
            event_slug: slug,
            description: `Verified IRL Event Check-In: ${ev.title || slug}`,
            created_at: FieldValue.serverTimestamp(),
          }),
          adminDb.collection('users').doc(attendeeUid).set(
            {
              xp_total: FieldValue.increment(5),
              events_attended_count: FieldValue.increment(1),
            },
            { merge: true }
          ),
          adminDb.collection('leaderboard').doc(attendeeUid).set(
            {
              xp_total: FieldValue.increment(5),
              xp_this_period: FieldValue.increment(5),
              updated_at: FieldValue.serverTimestamp(),
            },
            { merge: true }
          ),
        ]);
      }
    }

    return NextResponse.json({
      success: true,
      message: `${td.user_name || 'Attendee'} checked in! ${xpAwarded ? '+5 XP awarded.' : ''}`,
      xp_awarded: xpAwarded,
      attendee: {
        id: targetTicketDoc.id,
        user_name: td.user_name || 'Attendee',
        user_email: td.user_email || '',
        tier_name: td.tier_name || 'General Admission',
        ticket_code: td.ticket_code || '',
        checked_in_at: nowIso,
      },
    });
  } catch (err) {
    console.error('[POST /api/events/[slug]/checkin] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Check-in failed.' }, { status: 500 });
  }
}
