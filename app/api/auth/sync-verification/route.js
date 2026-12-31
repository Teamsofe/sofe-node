import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getDb } from '@/lib/firebaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function findReferrerByCode(db, rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed) return null;
  const candidates = Array.from(new Set([trimmed, trimmed.toUpperCase(), trimmed.toLowerCase()]));
  for (const code of candidates) {
    const snap = await db.collection('users')
      .where('referral_code', '==', code)
      .limit(1)
      .get();
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() || {};
      return {
        uid: docSnap.id,
        data,
        canonicalCode: String(data.referral_code || code).trim(),
      };
    }
  }
  return null;
}

async function awardReferralVerificationBonus(db, referredUid, referredUserData = null) {
  if (!referredUid) return { awarded: false, reason: 'missing_uid' };

  let userData = referredUserData;
  if (!userData) {
    const uSnap = await db.collection('users').doc(referredUid).get();
    userData = uSnap.exists ? (uSnap.data() || {}) : {};
  }

  const refSnap = await db.collection('referrals')
    .where('referred_user_id', '==', referredUid)
    .get();
  const existingRefDocs = refSnap.docs;
  const alreadyFlagged = existingRefDocs.some((d) => d.data()?.signup_xp_awarded === true);

  let referrerUid = null;
  let referrerCode = '';
  let canonicalRefDoc = null;
  let duplicateRefDocs = [];

  if (existingRefDocs.length > 0) {
    canonicalRefDoc =
      existingRefDocs.find((d) => d.data()?.signup_xp_awarded === true) ||
      existingRefDocs.find((d) => d.id.includes('_')) ||
      existingRefDocs[0];
    duplicateRefDocs = existingRefDocs.filter((d) => d.ref.path !== canonicalRefDoc.ref.path);

    const refData = canonicalRefDoc.data() || {};
    referrerUid = refData.referrer_id || null;
    referrerCode = String(refData.referrer_code || '').trim();
    if (!referrerUid && referrerCode) {
      const found = await findReferrerByCode(db, referrerCode);
      if (found) {
        referrerUid = found.uid;
        referrerCode = found.canonicalCode;
      }
    }
  }

  if (!referrerUid) {
    const usedCode = String(userData?.referred_by || userData?.referred_by_code || '').trim();
    if (usedCode) {
      const found = await findReferrerByCode(db, usedCode);
      if (found) {
        referrerUid = found.uid;
        referrerCode = found.canonicalCode;
      }
    }
  }

  if (!referrerUid) return { awarded: false, reason: 'no_referrer' };
  if (referrerUid === referredUid) return { awarded: false, reason: 'self_referral' };

  if (!canonicalRefDoc) {
    canonicalRefDoc = { ref: db.collection('referrals').doc(`${referredUid}_${referrerUid}`) };
  }

  const referredName = `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim();
  const referredEmail = userData?.email || '';
  const xpRef = db.collection('xp').doc(`referral_signup_${referredUid}`);
  const referrerRef = db.collection('users').doc(referrerUid);

  const txResult = await db.runTransaction(async (tx) => {
    const [xpSnap, refDocSnap, referrerSnap] = await Promise.all([
      tx.get(xpRef),
      tx.get(canonicalRefDoc.ref),
      tx.get(referrerRef),
    ]);

    const refDocData = refDocSnap.exists ? (refDocSnap.data() || {}) : {};
    const effectiveCode = referrerCode || String(referrerSnap.data()?.referral_code || '').trim();

    if (xpSnap.exists || alreadyFlagged || refDocData.signup_xp_awarded === true) {
      if (refDocSnap.exists && (refDocData.email_verified !== true || refDocData.status !== 'valid' || refDocData.signup_xp_awarded !== true)) {
        tx.set(canonicalRefDoc.ref, {
          email_verified: true,
          status: 'valid',
          signup_xp_awarded: true,
          updated_at: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
      return { awarded: false, reason: 'already_awarded' };
    }

    if (!referrerSnap.exists) {
      return { awarded: false, reason: 'referrer_missing' };
    }

    tx.set(xpRef, {
      user_id: referrerUid,
      referred_user_id: referredUid,
      xp_earned: 5,
      source: 'referral_bonus',
      bonus_label: 'Referral signed up & verified email',
      claimed_at: FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0,
    });

    tx.update(referrerRef, {
      xp_total: FieldValue.increment(5),
      monthly_xp: FieldValue.increment(5),
      xp_this_period: FieldValue.increment(5),
    });

    const refPayload = {
      referrer_id: referrerUid,
      referrer_code: effectiveCode,
      referred_user_id: referredUid,
      referred_email: referredEmail || refDocData.referred_email || '',
      referred_name: referredName || refDocData.referred_name || '',
      status: 'valid',
      email_verified: true,
      signup_xp_awarded: true,
      signup_xp_awarded_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };
    if (!refDocSnap.exists) {
      refPayload.foundation_complete = false;
      refPayload.career_enrolled = false;
      refPayload.commission_amount = 0;
      refPayload.commission_paid = false;
      refPayload.created_at = FieldValue.serverTimestamp();
    }
    tx.set(canonicalRefDoc.ref, refPayload, { merge: true });

    return { awarded: true, referrerUid };
  });

  if (txResult.awarded) {
    if (duplicateRefDocs.length > 0) {
      await Promise.all(duplicateRefDocs.map((d) =>
        d.ref.set({
          email_verified: true,
          status: 'valid',
          signup_xp_awarded: true,
          updated_at: FieldValue.serverTimestamp(),
        }, { merge: true }).catch(() => {})
      ));
    }

    await db.collection('notifications').add({
      user_id: txResult.referrerUid,
      type: 'reward',
      title: '🎉 +5 XP Referral Bonus!',
      message: `${referredName || 'A referred Sofian'} verified their email. +5 XP has been added to your account!`,
      read: false,
      created_at: FieldValue.serverTimestamp(),
    }).catch(() => {});
  }

  return txResult;
}

export async function POST(request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return NextResponse.json({ ok: false, error: 'Missing Authorization token' }, { status: 401 });
    }

    const adminAuth = getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    const uid = decoded.uid;

    const authUser = await adminAuth.getUser(uid);
    if (!authUser.emailVerified) {
      return NextResponse.json({ ok: true, email_verified: false, bonus_awarded: false });
    }

    const db = getDb();
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? (userSnap.data() || {}) : null;

    if (userSnap.exists && userData?.email_verified !== true) {
      await userRef.update({
        email_verified: true,
        updated_at: FieldValue.serverTimestamp(),
      });
    }

    const bonusRes = await awardReferralVerificationBonus(db, uid, userData);
    return NextResponse.json({
      ok: true,
      email_verified: true,
      bonus_awarded: !!bonusRes?.awarded,
    });
  } catch (err) {
    console.error('[api/auth/sync-verification]', err);
    return NextResponse.json({ ok: false, error: err?.message || 'Verification sync failed' }, { status: 500 });
  }
}
