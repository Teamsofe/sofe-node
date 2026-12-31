import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifySignedInUser, verifyEditorialAdmin, sanitizeUntrustedText } from '@/lib/aiEditorialAdapter';
import { toIsoString } from '@/lib/eventsHelper';

export const dynamic = 'force-dynamic';

async function canBlast(eventData, actor, request) {
  if (!actor) return false;
  if (eventData.host_uid && eventData.host_uid === actor.uid) return true;
  const adminActor = await verifyEditorialAdmin(request, false);
  return Boolean(adminActor);
}

export async function GET(request, { params }) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });

    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    const evDoc = await adminDb.collection('events').doc(slug).get();
    if (!evDoc.exists) return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });

    const ok = await canBlast(evDoc.data() || {}, actor, request);
    if (!ok) return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });

    const snap = await adminDb.collection('event_blasts').where('event_slug', '==', slug).limit(50).get();
    const blasts = snap.docs
      .map((d) => {
        const b = d.data() || {};
        return {
          id: d.id,
          subject: b.subject || '',
          message: b.message || '',
          audience: b.audience || 'confirmed',
          recipient_count: Number(b.recipient_count || 0),
          sent_by: b.sent_by || '',
          created_at: toIsoString(b.created_at),
        };
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    return NextResponse.json({ success: true, blasts });
  } catch (err) {
    console.error('[GET /api/events/[slug]/blast] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to load blasts.' }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });

    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    const evDoc = await adminDb.collection('events').doc(slug).get();
    if (!evDoc.exists) return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });

    const ev = evDoc.data() || {};
    const ok = await canBlast(ev, actor, request);
    if (!ok) return NextResponse.json({ success: false, error: 'Only the host or admin can send event blasts.' }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const subject = sanitizeUntrustedText(body.subject, 120);
    const message = String(body.message || '').trim().slice(0, 2000);
    const audience = ['confirmed', 'pending', 'checked_in', 'all'].includes(body.audience) ? body.audience : 'confirmed';

    if (!subject || !message) {
      return NextResponse.json({ success: false, error: 'Subject and message are required.' }, { status: 400 });
    }

    const tixSnap = await adminDb.collection('event_tickets').where('event_slug', '==', slug).get();
    const recipientUids = new Set();
    tixSnap.docs.forEach((docSnap) => {
      const t = docSnap.data() || {};
      if (!t.user_id || t.status === 'rejected') return;
      if (audience === 'all') recipientUids.add(t.user_id);
      else if (audience === 'confirmed' && t.status === 'confirmed') recipientUids.add(t.user_id);
      else if (audience === 'pending' && (t.status === 'pending_approval' || t.status === 'pending_payment')) recipientUids.add(t.user_id);
      else if (audience === 'checked_in' && t.checked_in === true) recipientUids.add(t.user_id);
    });

    const uids = Array.from(recipientUids).slice(0, 450);
    const nowIso = new Date().toISOString();

    // Batch write in-app notifications
    if (uids.length > 0) {
      const batch = adminDb.batch();
      uids.forEach((uid) => {
        const nRef = adminDb.collection('notifications').doc();
        batch.set(nRef, {
          user_id: uid,
          type: 'event_blast',
          title: `${ev.title || 'Event Update'}: ${subject}`,
          message,
          body: message,
          link: `/events/${slug}`,
          event_slug: slug,
          read: false,
          created_at: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const blastRef = adminDb.collection('event_blasts').doc();
    const blastDoc = {
      event_slug: slug,
      subject,
      message,
      audience,
      recipient_count: uids.length,
      sent_by: actor.email || actor.uid,
      created_at: nowIso,
    };
    await blastRef.set(blastDoc);

    return NextResponse.json({
      success: true,
      blast: { id: blastRef.id, ...blastDoc },
      recipient_count: uids.length,
    });
  } catch (err) {
    console.error('[POST /api/events/[slug]/blast] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Failed to send event blast.' }, { status: 500 });
  }
}
