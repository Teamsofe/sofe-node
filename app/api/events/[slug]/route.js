import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser, verifyEditorialAdmin, sanitizeUntrustedText } from '@/lib/aiEditorialAdapter';
import { normalizeEventCover, normalizeRegistrationConfig, sanitizePublicEvent, toIsoString } from '@/lib/eventsHelper';

export const dynamic = 'force-dynamic';

async function checkHostOrAdmin(eventData, actor, request) {
  if (!actor) return { isHost: false, isStaff: false, isAdmin: false };
  const isHost = Boolean(eventData.host_uid && eventData.host_uid === actor.uid);
  const staffList = Array.isArray(eventData.checkin_staff_emails) ? eventData.checkin_staff_emails : [];
  const isStaff = Boolean(actor.email && staffList.includes(actor.email.toLowerCase()));
  const adminActor = await verifyEditorialAdmin(request, false);
  const isAdmin = Boolean(adminActor);
  return { isHost, isStaff, isAdmin };
}

export async function GET(request, { params }) {
  try {
    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    if (!slug) {
      return NextResponse.json({ success: false, error: 'Missing event slug.' }, { status: 400 });
    }

    const evDoc = await adminDb.collection('events').doc(slug).get();
    if (!evDoc.exists) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }
    const raw = evDoc.data() || {};

    // Count non-rejected tickets per tier
    const tixSnap = await adminDb.collection('event_tickets').where('event_slug', '==', slug).get();
    const tierCounts = {};
    tixSnap.docs.forEach((docSnap) => {
      const t = docSnap.data() || {};
      if (t.status === 'rejected') return;
      const tid = String(t.tier_id || 'general');
      tierCounts[tid] = (tierCounts[tid] || 0) + 1;
    });

    const actor = await verifySignedInUser(request);
    let myTicket = null;
    let canManage = false;

    if (actor) {
      const perms = await checkHostOrAdmin(raw, actor, request);
      canManage = perms.isHost || perms.isStaff || perms.isAdmin;

      const mine = tixSnap.docs.find((d) => {
        const td = d.data() || {};
        return td.user_id === actor.uid && td.status !== 'rejected';
      });
      if (mine) {
        const td = mine.data() || {};
        myTicket = {
          id: mine.id,
          ticket_code: td.ticket_code || '',
          qr_token: td.qr_token || '',
          tier_id: td.tier_id || '',
          tier_name: td.tier_name || 'General Admission',
          unit_price_ngn: Number(td.unit_price_ngn || 0),
          platform_fee_ngn: Number(td.platform_fee_ngn || 0),
          total_paid_ngn: Number(td.total_paid_ngn || 0),
          payment_method: td.payment_method || 'free',
          payment_reference: td.payment_reference || '',
          status: td.status || 'confirmed',
          checked_in: Boolean(td.checked_in),
          checked_in_at: toIsoString(td.checked_in_at),
          user_name: td.user_name || '',
          user_email: td.user_email || '',
          created_at: toIsoString(td.created_at),
        };
      }
    }

    const sanitized = sanitizePublicEvent(slug, raw, tierCounts);
    // Unlock meeting_url only for confirmed ticket holders or event managers
    if (canManage || (myTicket && myTicket.status === 'confirmed')) {
      sanitized.meeting_url = String(raw.meeting_url || '');
    }

    return NextResponse.json({
      success: true,
      event: sanitized,
      my_ticket: myTicket,
      can_manage: canManage,
    });
  } catch (err) {
    console.error('[GET /api/events/[slug]] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to load event.' }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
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
    const raw = evDoc.data() || {};
    const perms = await checkHostOrAdmin(raw, actor, request);

    const body = await request.json().catch(() => ({}));

    // Action 1: Approve / reject pending bank-transfer ticket (host, staff, or admin)
    if (body.action === 'approve_ticket' || body.action === 'reject_ticket') {
      if (!perms.isHost && !perms.isStaff && !perms.isAdmin) {
        return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });
      }
      const ticketId = String(body.ticket_id || '').trim();
      if (!ticketId) {
        return NextResponse.json({ success: false, error: 'Missing ticket_id.' }, { status: 400 });
      }
      const tRef = adminDb.collection('event_tickets').doc(ticketId);
      const tDoc = await tRef.get();
      if (!tDoc.exists || tDoc.data()?.event_slug !== slug) {
        return NextResponse.json({ success: false, error: 'Ticket not found for this event.' }, { status: 404 });
      }
      const td = tDoc.data() || {};
      const nowIso = new Date().toISOString();

      if (body.action === 'approve_ticket') {
        if (td.status === 'confirmed') {
          return NextResponse.json({ success: true, status: 'confirmed', already: true });
        }
        await tRef.update({
          status: 'confirmed',
          approved_at: nowIso,
          approved_by: actor.email || actor.uid,
        });
        await evRef.update({
          rsvp_count: FieldValue.increment(1),
          revenue_ngn: FieldValue.increment(Number(td.host_net_ngn || td.unit_price_ngn || 0)),
          platform_fees_ngn: FieldValue.increment(Number(td.platform_fee_ngn || 0)),
          updated_at: nowIso,
        });
        return NextResponse.json({ success: true, status: 'confirmed' });
      }

      await tRef.update({
        status: 'rejected',
        rejected_at: nowIso,
        rejected_by: actor.email || actor.uid,
      });
      if (td.status === 'confirmed') {
        await evRef.update({
          rsvp_count: FieldValue.increment(-1),
          updated_at: nowIso,
        });
      }
      return NextResponse.json({ success: true, status: 'rejected' });
    }

    // Action 2: Edit event metadata (host or admin only)
    if (!perms.isHost && !perms.isAdmin) {
      return NextResponse.json({ success: false, error: 'Only the event host or admin can edit event details.' }, { status: 403 });
    }

    const updates = { updated_at: new Date().toISOString() };
    if (body.title) updates.title = sanitizeUntrustedText(body.title, 140);
    if (typeof body.tagline === 'string') updates.tagline = sanitizeUntrustedText(body.tagline, 180);
    if (typeof body.description === 'string') updates.description = body.description.trim().slice(0, 12000);
    if (typeof body.cover_image === 'string') updates.cover_image = normalizeEventCover(body.cover_image);
    if (typeof body.venue_name === 'string') updates.venue_name = sanitizeUntrustedText(body.venue_name, 120);
    if (typeof body.venue_address === 'string') updates.venue_address = sanitizeUntrustedText(body.venue_address, 220);
    if (typeof body.city === 'string') updates.city = sanitizeUntrustedText(body.city, 60);
    if (typeof body.meeting_url === 'string') updates.meeting_url = body.meeting_url.trim().slice(0, 500);
    if (body.fee_mode === 'pass' || body.fee_mode === 'absorb') updates.fee_mode = body.fee_mode;
    if (body.visibility === 'public' || body.visibility === 'private') updates.visibility = body.visibility;
    if (typeof body.require_approval === 'boolean') updates.require_approval = body.require_approval;
    if (body.is_sofe_community_event !== undefined && perms.isAdmin) {
      updates.is_sofe_community_event = Boolean(body.is_sofe_community_event);
    }
    if (body.registration_config !== undefined) {
      updates.registration_config = normalizeRegistrationConfig(body.registration_config);
    }
    if (body.crypto_payout_wallet !== undefined) {
      const addr = String(body.crypto_payout_wallet?.address || '').trim().slice(0, 120);
      updates.crypto_payout_wallet = addr
        ? {
            network: sanitizeUntrustedText(body.crypto_payout_wallet?.network || 'Solana', 30),
            token: body.crypto_payout_wallet?.token === 'USDC' ? 'USDC' : 'USDT',
            address: addr,
          }
        : null;
    }
    if (body.payout_bank !== undefined) {
      updates.payout_bank = body.payout_bank?.account_number
        ? {
            bank_name: sanitizeUntrustedText(body.payout_bank.bank_name, 80),
            account_number: String(body.payout_bank.account_number).replace(/[^0-9]/g, '').slice(0, 20),
            account_name: sanitizeUntrustedText(body.payout_bank.account_name, 100),
            paystack_subaccount_code: sanitizeUntrustedText(body.payout_bank.paystack_subaccount_code || '', 60),
          }
        : null;
    }
    if (body.status === 'published' || body.status === 'draft' || body.status === 'cancelled') updates.status = body.status;
    if (body.start_at) {
      const sd = new Date(body.start_at);
      if (!Number.isNaN(sd.getTime())) updates.start_at = sd.toISOString();
    }
    if (body.end_at) {
      const ed = new Date(body.end_at);
      if (!Number.isNaN(ed.getTime())) updates.end_at = ed.toISOString();
    }
    if (body.checkin_staff_emails !== undefined) {
      const arr = Array.isArray(body.checkin_staff_emails)
        ? body.checkin_staff_emails
        : String(body.checkin_staff_emails).split(/[,\n;]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@'));
      updates.checkin_staff_emails = Array.from(new Set(arr)).slice(0, 20);
    }

    await evRef.update(updates);
    const updatedSnap = await evRef.get();
    return NextResponse.json({
      success: true,
      event: sanitizePublicEvent(slug, updatedSnap.data() || {}),
    });
  } catch (err) {
    console.error('[PATCH /api/events/[slug]] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to update event.' }, { status: 500 });
  }
}
