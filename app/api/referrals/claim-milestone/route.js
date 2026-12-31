import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

const MILESTONES = {
  3: {
    discount_type: 'fixed',
    discount_amount_ngn: 5000,
    discount_percent: null,
    codePrefix: 'REF5K',
    source_course_title: 'Referral Milestone (3 Verified Sofians)',
    expiryDays: 30,
  },
  10: {
    discount_type: 'percentage',
    discount_amount_ngn: null,
    discount_percent: 50,
    codePrefix: 'REF50',
    source_course_title: 'Referral Milestone (10 Verified Sofians)',
    expiryDays: 30,
  },
};

export async function POST(req) {
  const actor = await verifySignedInUser(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const milestone = Number(body.milestone);
  const spec = MILESTONES[milestone];
  if (!spec) {
    return NextResponse.json({ error: 'Invalid milestone (use 3 or 10).' }, { status: 400 });
  }

  try {
    const voucherId = `${actor.uid}_ref_m${milestone}`;
    const voucherRef = adminDb.collection('tuition_vouchers').doc(voucherId);
    const existing = await voucherRef.get();
    if (existing.exists) {
      return NextResponse.json({
        ok: true,
        alreadyClaimed: true,
        voucher: { id: existing.id, ...existing.data() },
      });
    }

    // Count real email-verified referrals strictly server-side
    const referredUsersSnap = await adminDb
      .collection('users')
      .where('referred_by', '==', actor.uid)
      .limit(200)
      .get();

    const verifiedUids = new Set();
    referredUsersSnap.docs.forEach((d) => {
      const u = d.data() || {};
      if (u.email_verified === true || u.emailVerified === true) {
        verifiedUids.add(d.id);
      }
    });

    const verifiedCount = verifiedUids.size;
    if (verifiedCount < milestone) {
      return NextResponse.json(
        {
          error: `You currently have ${verifiedCount} verified referral${verifiedCount === 1 ? '' : 's'}. Reach ${milestone} verified referrals to claim this tuition credit.`,
          verifiedCount,
          required: milestone,
        },
        { status: 400 }
      );
    }

    const codeSuffix = actor.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    const code = `${spec.codePrefix}-${codeSuffix}`;
    const expiresAt = new Date(Date.now() + spec.expiryDays * 86400000);

    const payload = {
      id: voucherId,
      user_id: actor.uid,
      code,
      source_type: 'referral_milestone',
      source_milestone: milestone,
      source_course_id: '',
      source_course_title: spec.source_course_title,
      discount_type: spec.discount_type,
      discount_amount_ngn: spec.discount_amount_ngn,
      discount_percent: spec.discount_percent,
      non_withdrawable: true,
      status: 'active',
      expires_at: expiresAt,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };

    await voucherRef.set(payload, { merge: false });

    return NextResponse.json({
      ok: true,
      verifiedCount,
      voucher: {
        ...payload,
        expires_at: expiresAt.toISOString(),
        created_at: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('[api/referrals/claim-milestone] error:', err?.message || err);
    return NextResponse.json({ error: err?.message || 'Failed to claim milestone voucher.' }, { status: 500 });
  }
}
