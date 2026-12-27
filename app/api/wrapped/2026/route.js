import { NextResponse } from 'next/server';
import { adminDb, getAdminAuth, FieldValue } from '@/lib/firebaseAdmin';
import {
  WRAPPED_UNBOX_XP,
  computeEcosystemBenchmarks,
  buildUserWrapped2026,
} from '@/lib/wrapped2026';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = new Set([
  'super_admin',
  'chief_operations',
  'course_manager',
  'finance_admin',
  'community_manager',
  'social_media_manager',
  'admin',
]);

async function resolveCaller(request) {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return { uid: null, isAdmin: false };

  const token = authHeader.slice(7).trim();
  if (!token) return { uid: null, isAdmin: false };

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    const uid = decoded?.uid || null;
    if (!uid) return { uid: null, isAdmin: false };

    let isAdmin = false;
    try {
      const callerDoc = await adminDb.collection('users').doc(uid).get();
      const d = callerDoc.data() || {};
      isAdmin = d.role === 'admin' || ADMIN_ROLES.has(d.admin_role);
    } catch {
      isAdmin = false;
    }

    return { uid, isAdmin };
  } catch {
    return { uid: null, isAdmin: false };
  }
}

async function resolveTargetUser(identifier) {
  const raw = (identifier || '').trim();
  if (!raw) return null;

  // 1. Direct UID if plausible length
  if (raw.length >= 15) {
    const byId = await adminDb.collection('users').doc(raw).get();
    if (byId.exists) return byId;
  }

  // 2. Referral code (uppercase then verbatim)
  const upper = raw.toUpperCase();
  let snap = await adminDb.collection('users').where('referral_code', '==', upper).limit(1).get();
  if (!snap.empty) return snap.docs[0];

  if (upper !== raw) {
    snap = await adminDb.collection('users').where('referral_code', '==', raw).limit(1).get();
    if (!snap.empty) return snap.docs[0];
  }

  // 3. Username (lowercase then verbatim)
  const lower = raw.toLowerCase();
  snap = await adminDb.collection('users').where('username', '==', lower).limit(1).get();
  if (!snap.empty) return snap.docs[0];

  if (lower !== raw) {
    snap = await adminDb.collection('users').where('username', '==', raw).limit(1).get();
    if (!snap.empty) return snap.docs[0];
  }

  // 4. Legacy alias affiliate_code
  snap = await adminDb.collection('users').where('affiliate_code', '==', upper).limit(1).get();
  if (!snap.empty) return snap.docs[0];

  return null;
}

async function getOrRefreshEcosystemBenchmarks() {
  const snap = await adminDb.collection('settings').doc('wrapped_2026').get();
  if (snap.exists) {
    const data = snap.data() || {};
    const generatedMs = data.generatedAt ? new Date(data.generatedAt).getTime() : 0;
    const sixHoursMs = 6 * 60 * 60 * 1000;
    if (generatedMs && Date.now() - generatedMs < sixHoursMs && Array.isArray(data.sortedXpDescending)) {
      return data;
    }
  }

  const [usersSnap, xpSnap, subsSnap, enrolSnap, mpSnap, refsSnap, wtxSnap, commsSnap, bountySnap] =
    await Promise.all([
      adminDb.collection('users').get(),
      adminDb.collection('xp').get(),
      adminDb.collection('session_submissions').get(),
      adminDb.collection('enrolments').get(),
      adminDb.collection('module_progress').get(),
      adminDb.collection('referrals').get(),
      adminDb.collection('wallet_transactions').get(),
      adminDb.collection('commissions').get(),
      adminDb.collection('bounty_earnings').get(),
    ]);

  const benchmarks = computeEcosystemBenchmarks({
    usersDocs: usersSnap.docs,
    xpDocs: xpSnap.docs,
    subsDocs: subsSnap.docs,
    enrolDocs: enrolSnap.docs,
    mpDocs: mpSnap.docs,
    refsDocs: refsSnap.docs,
    wtxDocs: wtxSnap.docs,
    commsDocs: commsSnap.docs,
    bountyDocs: bountySnap.docs,
  });

  await adminDb.collection('settings').doc('wrapped_2026').set(benchmarks, { merge: true }).catch(() => {});
  return benchmarks;
}

async function getArchiveRanksForUser(targetUid) {
  try {
    const archSnap = await adminDb.collection('leaderboard_archive').get();
    const results = await Promise.all(
      archSnap.docs.map(async (periodDoc) => {
        const periodId = periodDoc.id;
        if (!periodId.startsWith('2026-')) return null;

        const periodData = periodDoc.data() || {};
        const entriesSnap = await periodDoc.ref.collection('entries').get();
        if (entriesSnap.empty) return null;

        const sorted = entriesSnap.docs
          .map((d) => ({ uid: d.id, ...(d.data() || {}) }))
          .sort((a, b) => Number(b.xp_this_period || 0) - Number(a.xp_this_period || 0));

        const idx = sorted.findIndex((e) => e.uid === targetUid);
        if (idx < 0) return null;

        const entry = sorted[idx];
        const xpPeriod = Number(entry.xp_this_period || 0);
        if (xpPeriod <= 0 && idx > 9) return null;

        return {
          periodId,
          periodLabel: periodData.period_label || periodId,
          rank: idx + 1,
          xpThisPeriod: xpPeriod,
          totalParticipants: sorted.length,
        };
      })
    );

    return results.filter(Boolean).sort((a, b) => (a.rank || 999) - (b.rank || 999));
  } catch (err) {
    console.warn('[Wrapped API] Archive rank lookup warning:', err.message);
    return [];
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const usernameParam = (searchParams.get('username') || searchParams.get('ref') || '').trim();
    const uidParam = (searchParams.get('uid') || '').trim();

    const caller = await resolveCaller(request);

    let targetDoc = null;
    if (uidParam) {
      targetDoc = await resolveTargetUser(uidParam);
    } else if (usernameParam) {
      targetDoc = await resolveTargetUser(usernameParam);
    } else if (caller.uid) {
      targetDoc = await resolveTargetUser(caller.uid);
    } else {
      return NextResponse.json(
        { success: false, error: 'Authentication required to load your personal 2026 Wrapped.' },
        { status: 401 }
      );
    }

    if (!targetDoc || !targetDoc.exists) {
      return NextResponse.json(
        { success: false, error: 'Sofian builder profile not found.' },
        { status: 404 }
      );
    }

    const targetUid = targetDoc.id;
    const userData = targetDoc.data() || {};
    const isOwner = Boolean(caller.uid && caller.uid === targetUid);
    const includePrivateFinancials = isOwner || caller.isAdmin;

    const [
      ecosystem,
      xpSnap,
      subsSnap,
      enrolSnap,
      mpSnap,
      refsSnap,
      wtxSnap,
      commsSnap,
      bountySnap,
      archiveRanks,
    ] = await Promise.all([
      getOrRefreshEcosystemBenchmarks(),
      adminDb.collection('xp').where('user_id', '==', targetUid).get(),
      adminDb.collection('session_submissions').where('user_id', '==', targetUid).get(),
      adminDb.collection('enrolments').where('user_id', '==', targetUid).get(),
      adminDb.collection('module_progress').where('user_id', '==', targetUid).get(),
      adminDb.collection('referrals').where('referrer_id', '==', targetUid).get(),
      adminDb.collection('wallet_transactions').where('user_id', '==', targetUid).get(),
      adminDb.collection('commissions').where('user_id', '==', targetUid).get(),
      adminDb.collection('bounty_earnings').where('user_id', '==', targetUid).get(),
      getArchiveRanksForUser(targetUid),
    ]);

    const wrapped = buildUserWrapped2026({
      uid: targetUid,
      userData,
      userXpDocs: xpSnap.docs,
      userSubsDocs: subsSnap.docs,
      userEnrolDocs: enrolSnap.docs,
      userMpDocs: mpSnap.docs,
      userRefsDocs: refsSnap.docs,
      userWtxDocs: wtxSnap.docs,
      userCommsDocs: commsSnap.docs,
      userBountyDocs: bountySnap.docs,
      archiveRanks,
      ecosystem,
      includePrivateFinancials,
    });

    return NextResponse.json(
      {
        success: true,
        isOwner,
        wrapped,
      },
      {
        status: 200,
        headers: includePrivateFinancials
          ? { 'Cache-Control': 'no-store' }
          : { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' },
      }
    );
  } catch (err) {
    console.error('[Wrapped 2026 GET] Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const caller = await resolveCaller(request);
    if (!caller.uid) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const uid = caller.uid;
    const xpRef = adminDb.collection('xp').doc(`wrapped_2026_${uid}`);
    const userRef = adminDb.collection('users').doc(uid);
    const lbRef = adminDb.collection('leaderboard').doc(uid);

    const result = await adminDb.runTransaction(async (tx) => {
      const [xpDoc, userDoc, lbDoc] = await Promise.all([
        tx.get(xpRef),
        tx.get(userRef),
        tx.get(lbRef),
      ]);

      const userData = userDoc.exists ? userDoc.data() || {} : {};
      if (xpDoc.exists || userData.wrapped_2026_unboxed) {
        return { alreadyClaimed: true, bonusXp: 0 };
      }

      tx.set(xpRef, {
        user_id: uid,
        xp_earned: WRAPPED_UNBOX_XP,
        bonus_xp: 0,
        source: 'wrapped_2026',
        bonus_label: '2026 Wrapped Unboxed',
        claimed_at: FieldValue.serverTimestamp(),
        created_at: FieldValue.serverTimestamp(),
      });

      if (userDoc.exists) {
        tx.update(userRef, {
          xp_total: FieldValue.increment(WRAPPED_UNBOX_XP),
          xp_this_period: FieldValue.increment(WRAPPED_UNBOX_XP),
          monthly_xp: FieldValue.increment(WRAPPED_UNBOX_XP),
          wrapped_2026_unboxed: true,
          wrapped_2026_unboxed_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });
      }

      if (lbDoc.exists) {
        tx.update(lbRef, {
          xp_total: FieldValue.increment(WRAPPED_UNBOX_XP),
          xp_this_period: FieldValue.increment(WRAPPED_UNBOX_XP),
          updated_at: FieldValue.serverTimestamp(),
        });
      }

      return { alreadyClaimed: false, bonusXp: WRAPPED_UNBOX_XP };
    });

    return NextResponse.json({ success: true, ...result }, { status: 200 });
  } catch (err) {
    console.error('[Wrapped 2026 POST Unbox] Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
