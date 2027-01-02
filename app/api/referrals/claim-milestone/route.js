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
    source_course_title: 'Referral Milestone (3 Foundation Graduates)',
    expiryDays: 30,
  },
  10: {
    discount_type: 'percentage',
    discount_amount_ngn: null,
    discount_percent: 50,
    codePrefix: 'REF50',
    source_course_title: 'Referral Milestone (10 Foundation Graduates)',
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

    // Count unique referred users who have COMPLETED the Foundation Course strictly server-side
    const actorSnap = await adminDb.collection('users').doc(actor.uid).get();
    const actorData = actorSnap.exists ? (actorSnap.data() || {}) : {};
    const actorRefCode = String(actorData.referral_code || '').trim();
    const codeCandidates = actorRefCode
      ? Array.from(new Set([actorRefCode, actorRefCode.toUpperCase(), actorRefCode.toLowerCase()]))
      : [];

    const queries = [
      adminDb.collection('referrals').where('referrer_id', '==', actor.uid).limit(300).get(),
    ];
    for (const c of codeCandidates) {
      queries.push(adminDb.collection('referrals').where('referrer_code', '==', c).limit(300).get());
      queries.push(adminDb.collection('users').where('referred_by', '==', c).limit(300).get());
      queries.push(adminDb.collection('users').where('referred_by_code', '==', c).limit(300).get());
    }
    const snaps = await Promise.all(queries);

    const referredMap = new Map(); // referredUid -> { foundationFlag }
    const upsert = (uid, flag = false) => {
      if (!uid || uid === actor.uid) return;
      const prev = referredMap.get(uid) || { foundationFlag: false };
      referredMap.set(uid, { foundationFlag: prev.foundationFlag || flag });
    };

    // Index 0 is referrals by referrer_id; then groups of 3 per code candidate
    snaps[0].docs.forEach((d) => {
      const r = d.data() || {};
      const uid = r.referred_user_id || r.referee_id;
      upsert(uid, r.foundation_complete === true || r.status === 'qualified' || r.status === 'completed');
    });
    let idx = 1;
    for (let i = 0; i < codeCandidates.length; i++) {
      const refByCodeSnap = snaps[idx++];
      const uByRefSnap = snaps[idx++];
      const uByRefCodeSnap = snaps[idx++];
      refByCodeSnap.docs.forEach((d) => {
        const r = d.data() || {};
        const uid = r.referred_user_id || r.referee_id;
        upsert(uid, r.foundation_complete === true || r.status === 'qualified' || r.status === 'completed');
      });
      uByRefSnap.docs.forEach((d) => {
        const u = d.data() || {};
        upsert(d.id, u.foundation_completed === true);
      });
      uByRefCodeSnap.docs.forEach((d) => {
        const u = d.data() || {};
        upsert(d.id, u.foundation_completed === true);
      });
    }

    const graduateUids = new Set();
    const toVerify = [];
    for (const [uid, info] of referredMap.entries()) {
      if (info.foundationFlag) {
        graduateUids.add(uid);
      } else {
        toVerify.push(uid);
      }
    }

    // Double-check users/{uid}.foundation_completed and enrolments/{uid}_foundation in parallel batches
    if (toVerify.length > 0) {
      const checks = await Promise.all(
        toVerify.map(async (uid) => {
          const [uSnap, eSnap] = await Promise.all([
            adminDb.collection('users').doc(uid).get(),
            adminDb.collection('enrolments').doc(`${uid}_foundation`).get(),
          ]);
          const uDone = uSnap.exists && uSnap.data()?.foundation_completed === true;
          const eData = eSnap.exists ? (eSnap.data() || {}) : null;
          const eDone = !!eData && (eData.status === 'completed' || Number(eData.progress_pct || 0) >= 100);
          return uDone || eDone ? uid : null;
        })
      );
      checks.forEach((uid) => {
        if (uid) graduateUids.add(uid);
      });
    }

    const foundationGradCount = graduateUids.size;
    if (foundationGradCount < milestone) {
      return NextResponse.json(
        {
          error: `You currently have ${foundationGradCount} referral${foundationGradCount === 1 ? '' : 's'} who completed the Foundation Course. Reach ${milestone} Foundation graduates to claim this tuition credit.`,
          foundationGradCount,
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
      foundationGradCount,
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
