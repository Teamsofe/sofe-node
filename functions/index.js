const { onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');

admin.initializeApp();

// ═══════════════════════════════════════════════════════════════════════════
// PROGRESS CALCULATION HELPER
// ═══════════════════════════════════════════════════════════════════════════
async function recalcEnrolmentProgress(uid, courseId) {
  const db = admin.firestore();
  const enrolSnap = await db.collection('enrolments')
    .where('user_id', '==', uid)
    .where('course_id', '==', courseId)
    .where('status', '==', 'active')
    .get();
    
  if (enrolSnap.empty) return;

  const modulesSnap = await db.collection('modules').where('course_id', '==', courseId).get();
  let totalSessions = 0;
  let doneSessions = 0;

  for (const mDoc of modulesSnap.docs) {
      const mSessions = await db.collection('sessions').where('module_id', '==', mDoc.id).get();
      totalSessions += mSessions.size;
      const pSnap = await db.collection('module_progress').doc(`${uid}_${mDoc.id}`).get();
      if (pSnap.exists) {
          const sc = pSnap.data().sessions_completed || {};
          mSessions.docs.forEach(s => { if (sc[s.id]) doneSessions++; });
      }
  }

  const pct = totalSessions > 0 ? Math.round((doneSessions / totalSessions) * 100) : 0;
  const updateData = { progress_pct: pct, updated_at: admin.firestore.FieldValue.serverTimestamp() };
  
  if (pct === 100) {
      updateData.status = 'completed';
      updateData.completed_at = admin.firestore.FieldValue.serverTimestamp();
  }
  
  await enrolSnap.docs[0].ref.update(updateData);
}

// ═══════════════════════════════════════════════════════════════════════════
// COURSE ACCESS HELPER
// Same access check submitQuizAnswers has always used, shared with markSessionComplete:
// an active enrolment for the course, or (for Foundation sessions) any active
// enrolment; admins bypass. Returns { allowed, enrolSnap } (the user's active enrolments).
// ═══════════════════════════════════════════════════════════════════════════
async function getCourseAccess(db, uid, courseId) {
  const enrolSnap = await db.collection('enrolments')
    .where('user_id', '==', uid)
    .where('status', '==', 'active')
    .get();

  const hasDirectEnrolment = enrolSnap.docs.some(d => d.data().course_id === courseId);
  const hasAnyActiveEnrolment = !enrolSnap.empty;
  const isFoundationSession = courseId === 'foundation';

  const userSnap = await db.collection('users').doc(uid).get();
  const isAdminUser = userSnap.exists && userSnap.data().role === 'admin';

  const allowed = isAdminUser
    || hasDirectEnrolment
    || (isFoundationSession && hasAnyActiveEnrolment);

  return { allowed, enrolSnap };
}

// ═══════════════════════════════════════════════════════════════════════════
// REFERRAL HELPERS (Case-insensitive lookup + idempotent +5 XP verification)
// ═══════════════════════════════════════════════════════════════════════════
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

  // Find any existing referrals docs for this referred user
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
    // Prefer deterministic ${referredUid}_${referrerUid} or already-awarded doc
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

  if (!referrerUid) {
    return { awarded: false, reason: 'no_referrer' };
  }
  if (referrerUid === referredUid) {
    return { awarded: false, reason: 'self_referral' };
  }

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
          updated_at: admin.firestore.FieldValue.serverTimestamp(),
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
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0,
    });

    tx.update(referrerRef, {
      xp_total: admin.firestore.FieldValue.increment(5),
      monthly_xp: admin.firestore.FieldValue.increment(5),
      xp_this_period: admin.firestore.FieldValue.increment(5),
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
      signup_xp_awarded_at: admin.firestore.FieldValue.serverTimestamp(),
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (!refDocSnap.exists) {
      refPayload.foundation_complete = false;
      refPayload.career_enrolled = false;
      refPayload.commission_amount = 0;
      refPayload.commission_paid = false;
      refPayload.created_at = admin.firestore.FieldValue.serverTimestamp();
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
          updated_at: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true }).catch(() => {})
      ));
    }

    await db.collection('notifications').add({
      user_id: txResult.referrerUid,
      type: 'reward',
      title: '🎉 +5 XP Referral Bonus!',
      message: `${referredName || 'A referred Sofian'} verified their email. +5 XP has been added to your account!`,
      read: false,
      created_at: admin.firestore.FieldValue.serverTimestamp(),
    }).catch((err) => console.warn('[awardReferralVerificationBonus:notify]', err.message));
  }

  return txResult;
}

// ═══════════════════════════════════════════════════════════════════════════
// NEW USER REFERRAL ENGINE
// Fires when a user profile is created:
// 1. Auto-assigns next sequential sofian_id (SN-XXXXXX) if missing.
// 2. Auto-assigns unique referral_code (SOFE-XXXXXX) if missing.
// 3. If they used a referral code, creates the 'referrals' tracking doc.
// ═══════════════════════════════════════════════════════════════════════════
exports.syncNewUserReferral = onDocumentCreated('users/{uid}', async (event) => {
  const newUser = event.data.data();
  const newUid = event.params.uid;
  if (!newUser) return null;

  const db = admin.firestore();

  // 1 & 2. Auto-issue sequential sofian_id and unique referral_code atomically
  try {
    const userRef = db.collection('users').doc(newUid);
    const counterRef = db.collection('counters').doc('sofian_id');

    // Find current highest SN-XXXXXX outside transaction in case counter is behind
    let highestAssigned = 0;
    if (!newUser.sofian_id) {
      try {
        const latestIdSnap = await db.collection('users')
          .where('sofian_id', '>=', 'SN-')
          .where('sofian_id', '<=', 'SN-\uf8ff')
          .orderBy('sofian_id', 'desc')
          .limit(1)
          .get();
        if (!latestIdSnap.empty) {
          const m = String(latestIdSnap.docs[0].data().sofian_id || '').match(/SN-(\d+)/i);
          if (m) highestAssigned = parseInt(m[1], 10);
        }
      } catch (idScanErr) {
        console.warn('[syncNewUserReferral:idScan]', idScanErr.message);
      }
    }

    await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(userRef);
      if (!freshSnap.exists) return;
      const fresh = freshSnap.data() || {};
      const updates = {};

      if (!fresh.sofian_id) {
        const counterSnap = await tx.get(counterRef);
        const counterVal = counterSnap.exists ? (Number(counterSnap.data().value) || 0) : 0;
        const nextVal = Math.max(counterVal, highestAssigned) + 1;
        updates.sofian_id = 'SN-' + String(nextVal).padStart(6, '0');
        tx.set(counterRef, { value: nextVal, updated_at: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
      }

      if (!fresh.referral_code) {
        const prefix = ((fresh.first_name || 'SOF').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'SOF');
        const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
        updates.referral_code = `SOFE-${prefix}${rand}`;
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = admin.firestore.FieldValue.serverTimestamp();
        tx.update(userRef, updates);
      }
    });
  } catch (autoErr) {
    console.error('[syncNewUserReferral:autoId]', autoErr);
  }

  // 3. Referral tracking (supports both referred_by and referred_by_code, case-insensitive)
  const refCodeUsed = (newUser.referred_by || newUser.referred_by_code || '').trim();
  if (!refCodeUsed) return null;

  try {
    const referrer = await findReferrerByCode(db, refCodeUsed);

    if (!referrer) {
      console.warn(`[syncNewUserReferral] Invalid referral code used: ${refCodeUsed}`);
      return null;
    }

    const referrerUid = referrer.uid;

    // Prevent self-referral exploits
    if (referrerUid === newUid) return null;

    // Create the unique referral tracking document if not already created
    const referralId = `${newUid}_${referrerUid}`;
    const existingRefSnap = await db.collection('referrals').doc(referralId).get();
    if (!existingRefSnap.exists) {
      await db.collection('referrals').doc(referralId).set({
        referrer_id: referrerUid,
        referrer_code: referrer.canonicalCode,
        referred_user_id: newUid,
        referred_email: newUser.email || '',
        referred_name: ((newUser.first_name || '') + ' ' + (newUser.last_name || '')).trim(),
        status: newUser.email_verified ? 'valid' : 'signed_up',
        email_verified: !!newUser.email_verified,
        foundation_complete: false,
        career_enrolled: false,
        commission_amount: 0,
        commission_paid: false,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });
      console.log(`[syncNewUserReferral] Referral logged: ${referrerUid} referred ${newUid}`);
    }

    // If user was created already verified (e.g., Google OAuth), award +5 XP immediately
    if (newUser.email_verified === true) {
      await awardReferralVerificationBonus(db, newUid, newUser);
    }
    return null;

  } catch (err) {
    console.error('[syncNewUserReferral] Error:', err);
    return null;
  }
});


// ═══════════════════════════════════════════════════════════════════════════
// DAILY XP CLAIM
// ═══════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════
// DAILY XP CLAIM (90s Featured Read + Comprehension Quiz + 30s Rewarded Ad)
// ═══════════════════════════════════════════════════════════════════════════
const STARTER_FEATURED_QUIZ_KEYS = {
  'why-africa-poised-to-lead-web3': [0, 1, 2],
  'blockchain-basics-first-timer': [1, 2, 0],
  'how-to-land-remote-web3-job': [2, 0, 1],
  'understanding-crypto-bounties': [0, 1, 0],
};

exports.claimDailyXp = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;
  const db = admin.firestore();
  const userRef = db.collection('users').doc(uid);

  const payload = request.data || {};
  const articleSlug = String(payload.slug || '').trim().toLowerCase();
  const answers = Array.isArray(payload.answers) ? payload.answers : null;
  const dwellSeconds = Number(payload.dwellSeconds || 0);
  const rewardAdCompleted = Boolean(payload.rewardAdCompleted);
  const rewardProvider = String(payload.rewardProvider || 'gam_rewarded').slice(0, 40);

  if (!articleSlug || !answers) {
    throw new HttpsError(
      'failed-precondition',
      'Read today\'s Featured Blog post, pass the comprehension quiz, and watch the 30s rewarded ad to claim Daily +2 XP.'
    );
  }
  if (!Number.isFinite(dwellSeconds) || dwellSeconds < 90) {
    throw new HttpsError(
      'failed-precondition',
      'Please spend at least 90 active seconds reading the featured brief before claiming Daily XP.'
    );
  }
  if (!rewardAdCompleted) {
    throw new HttpsError(
      'failed-precondition',
      'Please finish watching the 30-second rewarded ad after passing the quiz to claim Daily +2 XP.'
    );
  }

  // Verify featured post & fetch server-authoritative quiz answer key
  const [merchSnap, blogByIdSnap] = await Promise.all([
    db.collection('settings').doc('homepage_merchandising').get(),
    db.collection('blog').doc(articleSlug).get(),
  ]);

  let blogDocData = blogByIdSnap.exists ? blogByIdSnap.data() : null;
  if (!blogDocData) {
    const qSnap = await db.collection('blog').where('slug', '==', articleSlug).where('status', 'in', ['published', 'scheduled']).limit(1).get();
    if (!qSnap.empty) blogDocData = qSnap.docs[0].data();
  }

  const watToday = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
  const merchData = merchSnap.exists ? (merchSnap.data() || {}) : {};
  const scheduledTodaySlug = String(merchData?.scheduled_featured?.[watToday] || '').trim().toLowerCase();
  const heroSlug = scheduledTodaySlug || String(merchData?.hero_post_slug || '').trim().toLowerCase() || 'why-africa-poised-to-lead-web3';
  const isPostLive = blogDocData?.status === 'published' || (blogDocData?.status === 'scheduled' && blogDocData?.scheduled_at && new Date(blogDocData.scheduled_at).getTime() <= Date.now());
  const isAllowedFeatured =
    articleSlug === heroSlug ||
    Boolean(blogDocData?.is_featured) ||
    blogDocData?.featured_scheduled_date === watToday ||
    Boolean(STARTER_FEATURED_QUIZ_KEYS[articleSlug] && articleSlug === heroSlug);

  if (!isAllowedFeatured && !isPostLive) {
    throw new HttpsError('failed-precondition', 'Only today\'s published Featured Post qualifies for Daily XP.');
  }
  if (!isAllowedFeatured) {
    throw new HttpsError('failed-precondition', 'Daily +2 XP must be claimed from today\'s active Featured Post.');
  }

  // Prefer authoritative server-side quizPool attempt record (blog_quiz_attempts/{uid}_{slug})
  const poolAttemptSnap = await db.collection('blog_quiz_attempts').doc(`${uid}_${articleSlug}`).get();
  let scorePct = 0;
  if (poolAttemptSnap.exists && poolAttemptSnap.data()?.passed === true) {
    const bestScore = Number(poolAttemptSnap.data()?.bestScore || 2);
    scorePct = Math.round((bestScore / 3) * 100);
  } else {
    let customQuestions = Array.isArray(blogDocData?.quiz_questions)
      ? blogDocData.quiz_questions.filter((q) => q && Number.isInteger(q.correctIndex))
      : [];
    if (customQuestions.length < 2) {
      const poolFallbackSnap = await db
        .collection('blog')
        .doc(articleSlug)
        .collection('quizPool')
        .orderBy('order', 'asc')
        .limit(9)
        .get()
        .catch(() => null);
      if (poolFallbackSnap && !poolFallbackSnap.empty) {
        customQuestions = poolFallbackSnap.docs
          .map((d) => d.data())
          .filter((q) => q && Number.isInteger(q.correctIndex))
          .slice(0, 3);
      }
    }
    const answerKey = customQuestions.length >= 2
      ? customQuestions.map((q) => q.correctIndex)
      : (STARTER_FEATURED_QUIZ_KEYS[articleSlug] || [0, 0, 0]);

    let correctCount = 0;
    for (let i = 0; i < answerKey.length; i++) {
      if (Number(answers[i]) === answerKey[i]) correctCount++;
    }
    scorePct = Math.round((correctCount / answerKey.length) * 100);
    if (scorePct < 60) {
      return {
        success: false,
        quizPassed: false,
        scorePct,
        correctCount,
        totalCount: answerKey.length,
        message: `Quiz score ${scorePct}% (${correctCount}/${answerKey.length}). Pass at least 2/3 questions to unlock the Daily +2 XP claim.`,
      };
    }
  }

  return await db.runTransaction(async (transaction) => {
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
      const userData = userSnap.data();

      const now = new Date();
      // Shift by 1 hour for WAT (UTC+1) Timezone
      const watNow = new Date(now.getTime() + 60 * 60 * 1000);
      const watLast = userData.last_daily_claim ? new Date(userData.last_daily_claim.toMillis() + 60 * 60 * 1000) : new Date(0);

      // Check if claimed today in WAT
      const isSameDay = watNow.getUTCFullYear() === watLast.getUTCFullYear() &&
                        watNow.getUTCMonth() === watLast.getUTCMonth() &&
                        watNow.getUTCDate() === watLast.getUTCDate();

      if (isSameDay) {
          throw new HttpsError('failed-precondition', 'Daily XP already claimed today.');
      }

      // Check if claimed yesterday to keep streak alive
      const watYesterday = new Date(watNow.getTime() - 24 * 60 * 60 * 1000);
      const isYesterday = watYesterday.getUTCFullYear() === watLast.getUTCFullYear() &&
                          watYesterday.getUTCMonth() === watLast.getUTCMonth() &&
                          watYesterday.getUTCDate() === watLast.getUTCDate();

      const newStreak = isYesterday ? (userData.daily_streak || 0) + 1 : 1;

      // One-time streak milestone bonuses (Day 7, Day 30, Day 100 only)
      let bonus = 0;
      let bonusLabel = 'Daily Featured Learn';

      if (newStreak === 100) {
          bonus = 50;
          bonusLabel = '100-Day Streak Bonus!';
      } else if (newStreak === 30) {
          bonus = 25;
          bonusLabel = '30-Day Streak Bonus!';
      } else if (newStreak === 7) {
          bonus = 10;
          bonusLabel = '7-Day Streak Bonus!';
      }

      const xpEarned = 2 + bonus;

      transaction.update(userRef, {
          xp_total: admin.firestore.FieldValue.increment(xpEarned),
          monthly_xp: admin.firestore.FieldValue.increment(xpEarned),
          xp_this_period: admin.firestore.FieldValue.increment(xpEarned),
          daily_streak: newStreak,
          last_daily_claim: admin.firestore.FieldValue.serverTimestamp(),
          last_daily_article: articleSlug,
      });

      const xpRef = db.collection('xp').doc();
      transaction.set(xpRef, {
          user_id: uid,
          xp_earned: xpEarned,
          source: 'streak_auto',
          bonus_label: bonusLabel,
          article_slug: articleSlug,
          quiz_score_pct: scorePct,
          dwell_seconds: Math.round(dwellSeconds),
          reward_ad_provider: rewardProvider,
          claimed_at: admin.firestore.FieldValue.serverTimestamp(),
          streak_day: newStreak,
          bonus_xp: bonus,
      });

      return { success: true, quizPassed: true, scorePct, xpEarned, newStreak, bonus, bonusLabel };
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// OPTIONAL WORD OF THE DAY (+1 XP once per WAT day after rewarded ad)
// ═══════════════════════════════════════════════════════════════════════════
exports.claimWordOfDayXp = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;
  const payload = request.data || {};
  const wordSlug = String(payload.wordSlug || '').trim().toLowerCase().slice(0, 90);
  const wordTitle = String(payload.wordTitle || 'Word of the Day').trim().slice(0, 80);
  const rewardAdCompleted = Boolean(payload.rewardAdCompleted);
  const rewardProvider = String(payload.rewardProvider || 'gam_rewarded').slice(0, 40);

  if (!wordSlug) {
    throw new HttpsError('invalid-argument', 'Missing glossary term slug.');
  }
  if (!rewardAdCompleted) {
    throw new HttpsError('failed-precondition', 'Complete the optional rewarded ad to claim +1 XP.');
  }

  const db = admin.firestore();
  const userRef = db.collection('users').doc(uid);

  return await db.runTransaction(async (transaction) => {
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists) throw new HttpsError('not-found', 'User not found.');
    const userData = userSnap.data();

    const now = new Date();
    const watNow = new Date(now.getTime() + 60 * 60 * 1000);
    const watLastWord = userData.last_word_claim
      ? new Date(userData.last_word_claim.toMillis() + 60 * 60 * 1000)
      : new Date(0);

    const isSameDay =
      watNow.getUTCFullYear() === watLastWord.getUTCFullYear() &&
      watNow.getUTCMonth() === watLastWord.getUTCMonth() &&
      watNow.getUTCDate() === watLastWord.getUTCDate();

    if (isSameDay) {
      throw new HttpsError('failed-precondition', 'Word of the Day +1 XP already claimed today.');
    }

    const xpEarned = 1;
    transaction.update(userRef, {
      xp_total: admin.firestore.FieldValue.increment(xpEarned),
      monthly_xp: admin.firestore.FieldValue.increment(xpEarned),
      xp_this_period: admin.firestore.FieldValue.increment(xpEarned),
      last_word_claim: admin.firestore.FieldValue.serverTimestamp(),
      last_word_slug: wordSlug,
    });

    const xpRef = db.collection('xp').doc();
    transaction.set(xpRef, {
      user_id: uid,
      xp_earned: xpEarned,
      source: 'word_of_the_day',
      bonus_label: `Word of the Day: ${wordTitle}`,
      word_slug: wordSlug,
      reward_ad_provider: rewardProvider,
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { success: true, xpEarned, wordSlug };
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// MARK SESSION COMPLETE (Secure Progress & XP)
// ═══════════════════════════════════════════════════════════════════════════
exports.markSessionComplete = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;
  const { sessionId, moduleId } = request.data;
  if (!sessionId || !moduleId) throw new HttpsError('invalid-argument', 'Missing parameters.');

  const db = admin.firestore();

  // 1. Get Session
  const sessionSnap = await db.collection('sessions').doc(sessionId).get();
  if (!sessionSnap.exists) throw new HttpsError('not-found', 'Session not found.');
  const session = sessionSnap.data();
  const courseId = session.course_id;

  // Graded sessions complete through their own paths: quizzes via submitQuizAnswers,
  // assignments/projects via tutor approval (syncAssignmentGradedXP)
  if (['quiz', 'assignment', 'project'].includes(session.type)) {
    throw new HttpsError('failed-precondition', 'This session is completed by submitting it for grading.');
  }
  if (session.module_id && session.module_id !== moduleId) {
    throw new HttpsError('invalid-argument', 'Session does not belong to this module.');
  }

  // --- 🔴 TEMPORAL LOCK EXPLOIT FIX 🔴 ---
  if (session.session_type === 'live' && session.date) {
    const now = new Date();
    // Convert server time to WAT to match admin input
    const watTimeStr = new Date(now.getTime() + 60 * 60 * 1000).toISOString(); 
    const currentWatDate = watTimeStr.substring(0, 10);
    const currentWatTime = watTimeStr.substring(11, 16);
    
    // Block if the session date is in the future, or if it's today but the time hasn't passed
    if (session.date > currentWatDate || (session.date === currentWatDate && (session.time || '00:00') > currentWatTime)) {
        throw new HttpsError('failed-precondition', 'Cannot complete a live session before it has occurred.');
    }
  }
  // ---------------------------------------

  // 2. Verify Enrolment
  const { allowed } = await getCourseAccess(db, uid, courseId);
  if (!allowed) {
    throw new HttpsError('permission-denied', 'You do not have an active enrolment for this course.');
  }

  // 3. Check existing progress to prevent double XP
  const progressId = `${uid}_${moduleId}`;
  const progressRef = db.collection('module_progress').doc(progressId);
  const progressSnap = await progressRef.get();
  const progressData = progressSnap.exists ? progressSnap.data() : { sessions_completed: {} };

  if (progressData.sessions_completed && progressData.sessions_completed[sessionId]) {
      return { success: true, message: 'Already marked complete.' };
  }

  // 4. Calculate Progress
  const modSessionsSnap = await db.collection('sessions').where('module_id', '==', moduleId).get();
  const totalSessions = modSessionsSnap.size;

  let completedCount = 0;
  const completedMap = progressData.sessions_completed || {};
  completedMap[sessionId] = true;
  Object.keys(completedMap).forEach(k => { if (completedMap[k]) completedCount++; });

  const pct = totalSessions > 0 ? Math.round((completedCount / totalSessions) * 100) : 100;
  const allDone = completedCount >= totalSessions;

  const batch = db.batch();

  const newProgressData = {
      user_id: uid,
      module_id: moduleId,
      course_id: courseId,
      sessions_completed: completedMap,
      progress_pct: pct,
      updated_at: admin.firestore.FieldValue.serverTimestamp()
  };
  
  if (allDone && !progressData.completed_at) {
      newProgressData.completed_at = admin.firestore.FieldValue.serverTimestamp();
  }

  if (progressSnap.exists) {
      batch.update(progressRef, newProgressData);
  } else {
      newProgressData.created_at = admin.firestore.FieldValue.serverTimestamp();
      batch.set(progressRef, newProgressData);
  }

  // 5. Award 5 XP Securely
  batch.update(db.collection('users').doc(uid), {
    xp_total: admin.firestore.FieldValue.increment(5),
    monthly_xp: admin.firestore.FieldValue.increment(5),
    xp_this_period: admin.firestore.FieldValue.increment(5)
  });

  batch.set(db.collection('xp').doc(), {
      user_id: uid,
      xp_earned: 5,
      source: 'session_completion',
      bonus_label: `Session: ${session.title || sessionId}`,
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0
  });

  await batch.commit();

  // 6. Async recalculation of the parent course enrolment
  recalcEnrolmentProgress(uid, courseId).catch(console.error);

  return { success: true, xpEarned: 5, allSessionsDone: allDone };
});

// ═══════════════════════════════════════════════════════════════════════════
// MODULE POST-EXAM SOCIAL SHARE TASK (+2 XP BONUS, NON-BLOCKING)
// ═══════════════════════════════════════════════════════════════════════════
function validateSocialSharePostUrl(rawUrl) {
  let clean = String(rawUrl || '').trim();
  if (!clean) throw new HttpsError('invalid-argument', 'Please enter your social media post link.');
  if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;

  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new HttpsError('invalid-argument', 'Please enter a valid URL to your social media post.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new HttpsError('invalid-argument', 'Post link must be a valid https:// URL.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathClean = parsed.pathname.replace(/\/+$/, '');
  let platform = '';

  if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com') {
    platform = 'X';
    if (!/\/status\/\d+/.test(pathClean) && pathClean.split('/').filter(Boolean).length < 2) {
      throw new HttpsError('invalid-argument', 'Please submit the direct link to your X post (e.g., https://x.com/handle/status/...).');
    }
  } else if (host === 'linkedin.com' || host === 'lnkd.in') {
    platform = 'LinkedIn';
    if (host === 'linkedin.com' && pathClean.length < 8) {
      throw new HttpsError('invalid-argument', 'Please submit the direct link to your LinkedIn post (not your profile homepage).');
    }
  } else if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'fb.watch' || host === 'l.facebook.com') {
    platform = 'Facebook';
    if (pathClean.length < 3 && !parsed.searchParams.get('story_fbid') && !parsed.searchParams.get('fbid')) {
      throw new HttpsError('invalid-argument', 'Please submit the direct link to your Facebook post.');
    }
  } else {
    throw new HttpsError('invalid-argument', 'Post link must be from X (x.com), LinkedIn (linkedin.com), or Facebook (facebook.com).');
  }

  const crypto = require('crypto');
  const keepQuery = (platform === 'Facebook' && (parsed.searchParams.get('story_fbid') || parsed.searchParams.get('fbid') || parsed.searchParams.get('v')))
    ? parsed.search
    : '';
  const canonicalUrl = `${host}${pathClean.toLowerCase()}${keepQuery}`;
  const urlHash = crypto.createHash('sha256').update(canonicalUrl).digest('hex');

  return {
    platform,
    postUrl: parsed.toString(),
    canonicalUrl,
    urlHash,
  };
}

exports.submitModuleSocialShareTask = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;
  const { courseId, moduleId, sessionId, postUrl } = request.data || {};
  if (!moduleId || !postUrl) {
    throw new HttpsError('invalid-argument', 'Module ID and social post URL are required.');
  }

  const { platform, postUrl: cleanUrl, canonicalUrl, urlHash } = validateSocialSharePostUrl(postUrl);
  const db = admin.firestore();

  // Verify exam completion for this session/module before awarding post-exam bonus XP
  const [subSnap, progSnap, modSnap, dupUrlSnap] = await Promise.all([
    sessionId ? db.collection('session_submissions').doc(`${uid}_${sessionId}`).get() : Promise.resolve(null),
    db.collection('module_progress').doc(`${uid}_${moduleId}`).get(),
    db.collection('modules').doc(moduleId).get(),
    db.collection('social_share_tasks').where('url_hash', '==', urlHash).limit(1).get(),
  ]);

  const passedQuiz = Boolean(
    (subSnap && subSnap.exists && subSnap.data()?.passed === true) ||
    (progSnap.exists && sessionId && progSnap.data()?.sessions_completed?.[sessionId] === true)
  );
  if (!passedQuiz) {
    throw new HttpsError('failed-precondition', 'Pass this module exam first to unlock the +2 XP social share task.');
  }

  const taskRef = db.collection('social_share_tasks').doc(`${uid}_${moduleId}`);
  if (!dupUrlSnap.empty && dupUrlSnap.docs[0].id !== taskRef.id) {
    throw new HttpsError('already-exists', 'This social media post URL has already been submitted.');
  }

  const modTitle = modSnap.exists ? (modSnap.data()?.title || moduleId) : moduleId;
  const xpAwarded = 2;

  const outcome = await db.runTransaction(async (tx) => {
    const existingTask = await tx.get(taskRef);
    if (existingTask.exists) {
      return { alreadyClaimed: true, task: existingTask.data(), xpEarned: 0 };
    }

    const userRef = db.collection('users').doc(uid);
    const xpRef = db.collection('xp').doc(`social_share_${uid}_${moduleId}`);

    const taskPayload = {
      user_id: uid,
      course_id: courseId || (modSnap.exists ? modSnap.data()?.course_id : '') || 'foundation',
      module_id: moduleId,
      module_title: modTitle,
      session_id: sessionId || '',
      platform,
      post_url: cleanUrl,
      canonical_url: canonicalUrl,
      url_hash: urlHash,
      xp_awarded: xpAwarded,
      status: 'verified',
      submitted_at: admin.firestore.FieldValue.serverTimestamp(),
    };

    tx.set(taskRef, taskPayload);
    tx.set(xpRef, {
      user_id: uid,
      xp_earned: xpAwarded,
      source: 'social_share_task',
      bonus_label: `Social Scorecard Task: ${modTitle}`,
      post_url: cleanUrl,
      platform,
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0,
    });
    tx.update(userRef, {
      xp_total: admin.firestore.FieldValue.increment(xpAwarded),
      monthly_xp: admin.firestore.FieldValue.increment(xpAwarded),
      xp_this_period: admin.firestore.FieldValue.increment(xpAwarded),
    });

    return { alreadyClaimed: false, xpEarned: xpAwarded, platform, postUrl: cleanUrl };
  });

  return { success: true, ...outcome };
});

// ═══════════════════════════════════════════════════════════════════════════
// ISSUE CERTIFICATE (server-side only — clients cannot write certificates)
// ═══════════════════════════════════════════════════════════════════════════
exports.issueCertificate = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;
  const { courseId } = request.data || {};
  if (!courseId || typeof courseId !== 'string') throw new HttpsError('invalid-argument', 'Missing courseId.');

  const db = admin.firestore();
  const certRef = db.collection('certificates').doc(`${uid}_${courseId}`);

  const serialize = (id, data) => ({
    id,
    ...data,
    issued_at: data.issued_at?.toDate ? data.issued_at.toDate().toISOString() : null,
  });

  const existing = await certRef.get();
  if (existing.exists) return serialize(existing.id, existing.data());

  const courseSnap = await db.collection('courses').doc(courseId).get();
  if (!courseSnap.exists) throw new HttpsError('not-found', 'Course not found.');

  // Every session in every module of the course must be complete
  const modulesSnap = await db.collection('modules').where('course_id', '==', courseId).get();
  let totalSessions = 0;
  let doneSessions = 0;
  for (const mDoc of modulesSnap.docs) {
    const mSessions = await db.collection('sessions').where('module_id', '==', mDoc.id).get();
    totalSessions += mSessions.size;
    const pSnap = await db.collection('module_progress').doc(`${uid}_${mDoc.id}`).get();
    const sc = pSnap.exists ? (pSnap.data().sessions_completed || {}) : {};
    mSessions.docs.forEach(s => { if (sc[s.id]) doneSessions++; });
  }
  if (totalSessions === 0 || doneSessions < totalSessions) {
    throw new HttpsError('failed-precondition', 'Course is not yet complete.');
  }

  const userSnap = await db.collection('users').doc(uid).get();
  const userData = userSnap.exists ? userSnap.data() : {};
  const course = courseSnap.data();

  const newCert = {
    user_id: uid,
    course_id: courseId,
    course_title: course.title || 'Blockchain & Cryptocurrency Foundation',
    recipient_name: userData.full_name || userData.name || request.auth.token.name || 'Sofian',
    cert_number: 'SOFE-' + require('crypto').randomBytes(4).toString('hex').toUpperCase(),
    issued_at: admin.firestore.FieldValue.serverTimestamp(),
    status: 'verified',
  };

  try {
    await certRef.create(newCert);
  } catch (err) {
    // 6 = ALREADY_EXISTS: a concurrent call issued it first
    if (err.code !== 6) throw err;
  }
  const saved = await certRef.get();
  return serialize(saved.id, saved.data());
});

// ═══════════════════════════════════════════════════════════════════════════
// EMAIL — via Firestore "Trigger Email" extension (firestore-send-email)
// ═══════════════════════════════════════════════════════════════════════════
async function sendMail({ to, replyTo, subject, html }) {
  const doc = {
    to,
    message: { subject, html },
  };
  if (replyTo) doc.replyTo = replyTo;
  await admin.firestore().collection('mail').add(doc);
}

// ═══════════════════════════════════════════════════════════════════════════
// CBIE APPLICATION NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════════════════
exports.notifyApplicationStatus = onDocumentUpdated('applications/{applicationId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();

  if (!after.user_email) {
    console.log('Skipping notification: no user_email on application');
    return null;
  }

  try {
    if (before.status !== 'awaiting_balance' && after.status === 'awaiting_balance') {
      await sendMail({
        to: after.user_email,
        subject: '🎉 Your CBIE Application Has Been Approved!',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <h2 style="color:#FF8A00;">Congratulations ${after.user_name || 'there'}!</h2>
            <p>Your application for the <strong>Certified Blockchain Industry Expert (CBIE)</strong> program has been approved!</p>
            ${after.scholarship_percentage > 0 ? `
              <div style="background:#f8f9fa;border-left:4px solid #FF8A00;padding:15px;margin:20px 0;">
                <h3 style="margin:0 0 10px 0;color:#FF8A00;">🎓 Scholarship Awarded: ${after.scholarship_percentage}%</h3>
                <table style="width:100%;border-collapse:collapse;">
                  <tr>
                    <td style="padding:5px 0;"><strong>Original Fee:</strong></td>
                    <td style="padding:5px 0;text-align:right;">₦${(after.original_amount || 0).toLocaleString('en-NG')}</td>
                  </tr>
                  <tr>
                    <td style="padding:5px 0;"><strong>Scholarship:</strong></td>
                    <td style="padding:5px 0;text-align:right;color:#00c864;">-₦${(after.scholarship_amount || 0).toLocaleString('en-NG')}</td>
                  </tr>
                  <tr style="border-top:2px solid #ddd;">
                    <td style="padding:10px 0 5px 0;"><strong>Balance to Pay:</strong></td>
                    <td style="padding:10px 0 5px 0;text-align:right;font-size:20px;color:#FF8A00;"><strong>₦${(after.balance_due || 0).toLocaleString('en-NG')}</strong></td>
                  </tr>
                </table>
              </div>
            ` : `
              <div style="background:#f8f9fa;padding:15px;margin:20px 0;">
                <p><strong>Program Fee:</strong> ₦${(after.original_amount || 100000).toLocaleString('en-NG')}</p>
              </div>
            `}
            <h3>Next Steps:</h3>
            <ol style="line-height:1.8;">
              <li>Complete your payment</li>
              <li>Wait for admin confirmation (1-3 hours for bank transfers)</li>
              <li>Access your course from your dashboard</li>
            </ol>
            <a href="https://node.sofegroup.com/cbie-application?course=cbie" 
               style="display:inline-block;background:#FF8A00;color:#000;padding:15px 30px;text-decoration:none;border-radius:50px;font-weight:bold;margin:20px 0;">
              Complete Payment →
            </a>
            <p style="color:#666;font-size:14px;margin-top:30px;">
              If you have any questions, reply to this email or contact us at info@node.sofegroup.com
            </p>
          </div>
        `
      });
      console.log(`Sent approval notification to ${after.user_email}`);
    }

    if (before.status !== 'declined' && after.status === 'declined') {
      await sendMail({
        to: after.user_email,
        subject: 'Update on Your CBIE Application',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <h2>Dear ${after.user_name || 'Applicant'},</h2>
            <p>Thank you for your interest in the <strong>Certified Blockchain Industry Expert (CBIE)</strong> program.</p>
            <p>After careful review, we regret to inform you that we are unable to offer you a place in the current cohort.</p>
            <p>This decision does not reflect your potential, and we encourage you to:</p>
            <ul style="line-height:1.8;">
              <li>Explore our other blockchain programs</li>
              <li>Apply again in future cohorts</li>
              <li>Join our community events and workshops</li>
            </ul>
            <a href="https://node.sofegroup.com/academy" 
               style="display:inline-block;background:#1428FF;color:#fff;padding:15px 30px;text-decoration:none;border-radius:50px;font-weight:bold;margin:20px 0;">
              Explore Other Programs
            </a>
            <p style="color:#666;font-size:14px;margin-top:30px;">
              For any questions, contact us at info@node.sofegroup.com
            </p>
          </div>
        `
      });
      console.log(`Sent decline notification to ${after.user_email}`);
    }

    if (before.status !== 'payment_confirmed' && after.status === 'payment_confirmed') {
      await sendMail({
        to: after.user_email,
        subject: '✅ Payment Confirmed - CBIE Program',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <div style="text-align:center;font-size:60px;margin-bottom:20px;">✅</div>
            <h2 style="text-align:center;color:#00c864;">Payment Confirmed!</h2>
            <p>Dear ${after.user_name || 'there'},</p>
            <p>Great news! Your payment of <strong>₦${(after.balance_due || 0).toLocaleString('en-NG')}</strong> has been confirmed.</p>
            <div style="background:#f0f9ff;border-left:4px solid #1428FF;padding:15px;margin:20px 0;">
              <p style="margin:0;"><strong>What's Next?</strong></p>
              <p style="margin:10px 0 0 0;">Our team is now processing your enrollment. You'll receive another email within 24 hours once your course is ready in your dashboard.</p>
            </div>
            <p style="color:#666;font-size:14px;margin-top:30px;">
              Questions? Contact us at info@node.sofegroup.com
            </p>
          </div>
        `
      });
      console.log(`Sent payment confirmation to ${after.user_email}`);
    }

    if (before.status !== 'enrolled' && after.status === 'enrolled') {
      await sendMail({
        to: after.user_email,
        subject: '🎓 Welcome to CBIE - Your Course is Ready!',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <div style="text-align:center;font-size:60px;margin-bottom:20px;">🎓</div>
            <h2 style="text-align:center;color:#FF8A00;">You're Enrolled!</h2>
            <p>Dear ${after.user_name || 'there'},</p>
            <p>Welcome to the <strong>Certified Blockchain Industry Expert</strong> program!</p>
            <div style="background:linear-gradient(135deg,#FF8A00,#FFA500);color:#000;padding:20px;border-radius:12px;margin:20px 0;">
              <h3 style="margin:0 0 10px 0;">👑 Executive Tier Access</h3>
              <p style="margin:0;">Your course is now available in your dashboard with full lifetime access.</p>
            </div>
            <h3>What You Get:</h3>
            <ul style="line-height:1.8;">
              <li>Foundation course included</li>
              <li>Advanced blockchain concepts</li>
              <li>Industry expert insights</li>
              <li>Professional certification</li>
              <li>Community access</li>
            </ul>
            <a href="https://node.sofegroup.com/dashboard" 
               style="display:inline-block;background:#FF8A00;color:#000;padding:15px 30px;text-decoration:none;border-radius:50px;font-weight:bold;margin:20px 0;">
              Access Your Course →
            </a>
            <p style="color:#666;font-size:14px;margin-top:30px;">
              Need help getting started? Contact us at info@node.sofegroup.com
            </p>
          </div>
        `
      });
      console.log(`Sent enrollment confirmation to ${after.user_email}`);
    }

    return null;
  } catch (error) {
    console.error('Error sending notification:', error);
    return null;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// LEADERBOARD PERIOD HELPER
// ═══════════════════════════════════════════════════════════════════════════
function getCurrentPeriodId() {
  const now = new Date(Date.now() + 60 * 60 * 1000); 
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// AFFILIATE RATE & DYNAMIC BOOST HELPER (3-TIER SYSTEM)
// ═══════════════════════════════════════════════════════════════════════════
function getAffiliateRate(userData) {
  if (!userData) {
    return {
      tier: 1,
      tierName: 'Level 1 — Newbie',
      rate: 0.05,
      indirectRate: 0,
      isBoostActive: false,
      baseTier: 1
    };
  }

  const now = new Date();
  let isBoostActive = false;
  if (userData.affiliateBoostExpiresAt) {
    const expiresAt = userData.affiliateBoostExpiresAt.toDate 
      ? userData.affiliateBoostExpiresAt.toDate() 
      : new Date(userData.affiliateBoostExpiresAt);
    if (expiresAt && !isNaN(expiresAt.getTime()) && expiresAt > now) {
      isBoostActive = true;
    }
  }

  let baseTier = 1;
  const isLevel3Base =
    userData.affiliateBaseTier === 'LEVEL_3' ||
    userData.affiliate_tier === 'ambassador' ||
    userData.role === 'ambassador' ||
    userData.is_ambassador === true ||
    userData.affiliate_level === 3;

  const isLevel2Base =
    userData.affiliateBaseTier === 'LEVEL_2' ||
    userData.affiliate_tier === 'affiliate' ||
    userData.is_premium === true ||
    userData.account_type === 'premium' ||
    userData.affiliate_level === 2;

  if (isLevel3Base) {
    baseTier = 3;
  } else if (isLevel2Base) {
    baseTier = 2;
  }

  let effectiveTier = baseTier;
  if (isBoostActive) {
    if (baseTier === 1) effectiveTier = 2;
    else if (baseTier === 2 || baseTier === 3) effectiveTier = 3;
  }

  if (effectiveTier === 3) {
    return {
      tier: 3,
      tierName: 'Level 3 — Ambassador',
      rate: 0.10, // 10% direct
      indirectRate: 0.05, // 5% indirect
      isBoostActive,
      baseTier
    };
  }

  if (effectiveTier === 2) {
    return {
      tier: 2,
      tierName: 'Level 2 — Affiliate',
      rate: 0.10, // 10% direct
      indirectRate: 0,
      isBoostActive,
      baseTier
    };
  }

  return {
    tier: 1,
    tierName: 'Level 1 — Newbie',
    rate: 0.05, // 5% direct
    indirectRate: 0,
    isBoostActive: false,
    baseTier: 1
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// PROCESS REFERRAL COMMISSION (3-TIER SYSTEM)
// ═══════════════════════════════════════════════════════════════════════════
exports.processPaymentCommission = onDocumentUpdated('payments/{paymentId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();

  if (before.status === 'confirmed' || after.status !== 'confirmed') return null;
  if (!after.user_id || !after.amount) return null;
  if (after.payment_type !== 'enrolment') return null;

  try {
    const db = admin.firestore();
    const batch = db.batch();

    const refSnap = await db.collection('referrals')
      .where('referred_user_id', '==', after.user_id)
      .limit(1)
      .get();

    if (refSnap.empty) return null; 

    const referralDoc = refSnap.docs[0];
    const referralData = referralDoc.data();

    if (referralData.commission_paid || !referralData.referrer_code) return null;

    const referrerSnap = await db.collection('users')
      .where('referral_code', '==', referralData.referrer_code)
      .limit(1)
      .get();

    if (referrerSnap.empty) return null;

    const referrerDoc = referrerSnap.docs[0];
    const referrerData = referrerDoc.data();
    const referrerUid = referrerDoc.id;

    const rateInfo = getAffiliateRate(referrerData);
    let directTier = rateInfo.tier;
    let directRate = rateInfo.rate; 

    // If still tier 1, check milestone for automatic permanent upgrade to level 2 (10 qualified referrals)
    if (directTier === 1) {
      const qualifiedSnap = await db.collection('referrals')
        .where('referrer_code', '==', referrerData.referral_code)
        .where('foundation_complete', '==', true)
        .where('career_enrolled', '==', true)
        .get();

      if (qualifiedSnap.size >= 10) {
        directTier = 2;
        directRate = 0.10; 
      }
    }

    const directPayout = Math.round((Number(after.total_amount || after.amount || 0)) * directRate);

    const directCommRef = db.collection('commissions').doc();
    const isLocked = directTier === 1 && referrerData.foundation_completed !== true;

    batch.set(directCommRef, {
      user_id: referrerUid,
      referred_user_id: after.user_id,
      payment_id: event.params.paymentId,
      course_id: after.course_id,
      amount: directPayout,
      commission_type: 'direct',
      tier_applied: directTier,
      payout_locked: isLocked, 
      created_at: admin.firestore.FieldValue.serverTimestamp()
    });

    batch.update(referralDoc.ref, {
      commission_amount: directPayout,
      commission_paid: true,
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });

    const referrerUpdate = {
      wallet_balance: admin.firestore.FieldValue.increment(directPayout)
    };
    
    if (directTier === 2 && (referrerData.affiliate_level || 1) < 2) {
      referrerUpdate.affiliate_level = 2;
    }

    batch.update(referrerDoc.ref, referrerUpdate);

    const indirectRefSnap = await db.collection('referrals')
      .where('referred_user_id', '==', referrerUid)
      .limit(1)
      .get();

    if (!indirectRefSnap.empty) {
      const indirectReferralData = indirectRefSnap.docs[0].data();

      if (indirectReferralData.referrer_code) {
        const grandReferrerSnap = await db.collection('users')
          .where('referral_code', '==', indirectReferralData.referrer_code)
          .limit(1)
          .get();

        if (!grandReferrerSnap.empty) {
          const grandReferrerDoc = grandReferrerSnap.docs[0];
          const grandReferrerData = grandReferrerDoc.data();
          const grandReferrerUid = grandReferrerDoc.id;

          const grandRateInfo = getAffiliateRate(grandReferrerData);
          if (grandRateInfo.tier === 3 || grandRateInfo.indirectRate > 0) {
            const indirectRate = 0.05;
            const indirectPayout = Math.round(after.amount * indirectRate);

            const indirectCommRef = db.collection('commissions').doc();
            batch.set(indirectCommRef, {
              user_id: grandReferrerUid,
              referred_user_id: after.user_id,
              intermediate_referrer_id: referrerUid, 
              payment_id: event.params.paymentId,
              course_id: after.course_id,
              amount: indirectPayout,
              commission_type: 'indirect',
              created_at: admin.firestore.FieldValue.serverTimestamp()
            });

            batch.update(grandReferrerDoc.ref, {
              wallet_balance: admin.firestore.FieldValue.increment(indirectPayout)
            });
          }
        }
      }
    }

    await batch.commit();
    return null;
  } catch (err) {
    console.error('[processPaymentCommission]', err);
    return null;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// GRANT COURSE ACCESS ON PAYMENT APPROVAL
// ═══════════════════════════════════════════════════════════════════════════
exports.grantCourseAccessOnPaymentApproval = onDocumentUpdated('payments/{paymentId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();

  if (before.status === 'confirmed' || after.status !== 'confirmed') return null;
  if (after.payment_type !== 'enrolment') return null;

  try {
    const db = admin.firestore();
    if (Number(after.wallet_applied || 0) > 0 && !after.wallet_deducted_done) {
      const walletRes = await deductReservedWalletOnApproval(db, event.params.paymentId, after);
      if (!walletRes.ok) return null;
    }

    const courseSnap = await db.collection('courses').doc(after.course_id).get();
    const courseData = courseSnap.exists
      ? courseSnap.data()
      : (CHECKOUT_FALLBACK_COURSES[after.course_id] || null);
    if (!courseData) {
      console.error(`[grantCourseAccess] Course not found: ${after.course_id}`);
      return null;
    }
    if (after.tuition_voucher_id) {
      try {
        const vRef = db.collection('tuition_vouchers').doc(String(after.tuition_voucher_id));
        await db.runTransaction(async (tx) => {
          const vSnap = await tx.get(vRef);
          if (vSnap.exists && vSnap.data()?.status === 'active') {
            tx.update(vRef, {
              status: 'used',
              used_for_course_id: after.course_id || '',
              used_payment_id: event.params.paymentId,
              used_at: admin.firestore.FieldValue.serverTimestamp(),
              updated_at: admin.firestore.FieldValue.serverTimestamp(),
            });
          }
        });
      } catch (vErr) {
        console.warn('[grantCourseAccess:voucher-redeem]', vErr.message);
      }
    }
    await grantCourseEnrolment(db, after, courseData);
    return null;
  } catch (err) {
    console.error('[grantCourseAccess]', err);
    return null;
  }
});

function resolveServerCourseDurationDays(course = {}, courseId = '') {
  if (Number(course?.duration_days) > 0) return Math.round(Number(course.duration_days));
  if (Number(course?.duration_weeks) > 0) return Math.round(Number(course.duration_weeks) * 7);
  const cid = String(courseId || course?.id || '').toLowerCase();
  if (cid === 'foundation' || course?.tier === 'foundation') return 28;
  if (cid === 'cbie') return 56;
  return 84;
}

// Creates the course enrolment (and the bundled Foundation enrolment for tracks).
// `after` needs user_id and course_id. Shared by payment approval and free enrolment.
async function grantCourseEnrolment(db, after, course) {
  const tier = course.tier || 'track';
  const includesFoundation = (tier === 'track' && course.includes_foundation !== false);
  const mainStatus = (tier === 'track' && includesFoundation) ? 'locked_pending_foundation' : 'active';
  const mainDurationDays = resolveServerCourseDurationDays(course, after.course_id);
  const nowMs = Date.now();

  const batch = db.batch();

  const mainEnrolId = `${after.user_id}_${after.course_id}`;
  const isFoundationCourse = String(after.course_id || '').toLowerCase() === 'foundation' || tier === 'foundation';
  const rawPlan = String(after.payment_plan || 'full').toLowerCase();
  const isSplit1 = !isFoundationCourse && rawPlan === 'installment_1_of_2';
  const isSplit2 = !isFoundationCourse && rawPlan === 'installment_2_of_2';

  const mainEnrolPayload = {
    user_id: after.user_id,
    course_id: after.course_id,
    course_title: course.title || after.course_id,
    tier: tier,
    duration_days: mainDurationDays,
    status: isSplit2 ? 'active' : mainStatus,
    updated_at: admin.firestore.FieldValue.serverTimestamp()
  };
  if (isSplit1) {
    mainEnrolPayload.payment_plan = 'installment';
    mainEnrolPayload.installment_stage = 1;
    mainEnrolPayload.installment_balance_ngn = Math.max(0, Number(after.installment_balance_ngn) || 0);
    mainEnrolPayload.unlocked_modules_limit = 3;
    mainEnrolPayload.progress_pct = 0;
    mainEnrolPayload.enrolled_at = admin.firestore.FieldValue.serverTimestamp();
  } else if (isSplit2) {
    mainEnrolPayload.payment_plan = 'full';
    mainEnrolPayload.installment_stage = 2;
    mainEnrolPayload.installment_balance_ngn = 0;
    mainEnrolPayload.unlocked_modules_limit = null;
  } else {
    mainEnrolPayload.payment_plan = 'full';
    mainEnrolPayload.installment_balance_ngn = 0;
    mainEnrolPayload.unlocked_modules_limit = null;
    mainEnrolPayload.progress_pct = 0;
    mainEnrolPayload.enrolled_at = admin.firestore.FieldValue.serverTimestamp();
  }
  if (!isSplit2 && mainStatus === 'active') {
    mainEnrolPayload.activated_at = admin.firestore.FieldValue.serverTimestamp();
    mainEnrolPayload.on_time_deadline_at = admin.firestore.Timestamp.fromMillis(nowMs + mainDurationDays * 86400000);
  }
  batch.set(db.collection('enrolments').doc(mainEnrolId), mainEnrolPayload, { merge: true });

  if (includesFoundation) {
    const foundationEnrolId = `${after.user_id}_foundation`;
    const fSnap = await db.collection('enrolments').doc(foundationEnrolId).get();
    
    if (!fSnap.exists) {
      batch.set(db.collection('enrolments').doc(foundationEnrolId), {
        user_id: after.user_id,
        course_id: 'foundation',
        course_title: 'Blockchain & Cryptocurrency Foundation',
        tier: 'foundation',
        duration_days: 28,
        status: 'active',
        progress_pct: 0,
        activated_at: admin.firestore.FieldValue.serverTimestamp(),
        on_time_deadline_at: admin.firestore.Timestamp.fromMillis(nowMs + 28 * 86400000),
        enrolled_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
        granted_via: after.course_id
      });
    } else {
      const fData = fSnap.data();
      if (fData.progress_pct >= 100 || fData.status === 'completed') {
        batch.update(db.collection('enrolments').doc(mainEnrolId), { 
          status: 'active',
          activated_at: admin.firestore.FieldValue.serverTimestamp(),
          on_time_deadline_at: admin.firestore.Timestamp.fromMillis(nowMs + mainDurationDays * 86400000),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    }
  }

  // On server confirmation of career track, set career_enrolled: true on user document
  if (tier === 'track' || after.course_id !== 'foundation') {
    batch.update(db.collection('users').doc(after.user_id), {
      career_enrolled: true,
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  await batch.commit();

  // Update referral records and check if referrer qualifies for affiliate tier upgrade
  try {
    if (tier === 'track' || after.course_id !== 'foundation') {
      const refSnap = await db.collection('referrals')
        .where('referred_user_id', '==', after.user_id)
        .limit(1)
        .get();
      if (!refSnap.empty) {
        const refDoc = refSnap.docs[0];
        await refDoc.ref.update({ career_enrolled: true });
        const referrerId = refDoc.data().referrer_id;
        if (referrerId) {
          await checkAndUpgradeAffiliateTier(db, referrerId);
        }
      }
    }
  } catch (refErr) {
    console.error('[grantCourseEnrolment:referral]', refErr);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SERVER-SIDE AFFILIATE TIER EVALUATOR
// Evaluates criteria for affiliate tier:
// - newbie: default
// - affiliate: is_premium === true OR >= 10 qualified referrals
// - ambassador: ASSIGNED ONLY BY ADMIN (never overwritten)
// ═══════════════════════════════════════════════════════════════════════════
async function checkAndUpgradeAffiliateTier(db, uid) {
  if (!uid) return;
  try {
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return;
    const userData = userSnap.data();

    // Ambassador is strictly admin-assigned — preserve it completely
    if (userData.affiliate_tier === 'ambassador' || userData.role === 'ambassador') return;

    // 1. VIP Premium automatically qualifies for Level 2 Affiliate (10%)
    if (userData.is_premium === true) {
      if (userData.affiliate_tier !== 'affiliate') {
        await userRef.update({
          affiliate_tier: 'affiliate',
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
      return;
    }

    // 2. 10 or more qualified referrals (foundation_complete && career_enrolled)
    let qualifiedCount = 0;
    if (userData.referral_code) {
      const qSnap = await db.collection('referrals')
        .where('referrer_code', '==', userData.referral_code)
        .where('foundation_complete', '==', true)
        .where('career_enrolled', '==', true)
        .get();
      qualifiedCount = qSnap.size;
    }

    if (qualifiedCount >= 10) {
      if (userData.affiliate_tier !== 'affiliate') {
        await userRef.update({
          affiliate_tier: 'affiliate',
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    }
  } catch (err) {
    console.error('[checkAndUpgradeAffiliateTier]', err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GRANT PREMIUM ON PAYMENT APPROVAL
// Premium follows the same pending → admin-confirmed flow as courses. On approval:
// is_premium, Level 2 Affiliate tier (ambassador is admin-assigned and kept), and
// Foundation access.
// ═══════════════════════════════════════════════════════════════════════════
exports.grantPremiumOnPaymentApproval = onDocumentUpdated('payments/{paymentId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();

  if (before.status === 'confirmed' || after.status !== 'confirmed') return null;
  if (after.payment_type !== 'premium' || !after.user_id) return null;

  try {
    const db = admin.firestore();
    if (Number(after.wallet_applied || 0) > 0 && !after.wallet_deducted_done) {
      const walletRes = await deductReservedWalletOnApproval(db, event.params.paymentId, after);
      if (!walletRes.ok) return null;
    }
    await activatePremiumMembership(db, after.user_id);
    return null;
  } catch (err) {
    console.error('[grantPremium]', err);
    return null;
  }
});

async function activatePremiumMembership(db, uid) {
  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) return;
  const user = userSnap.data();

  const batch = db.batch();
  const userUpdate = { is_premium: true, updated_at: admin.firestore.FieldValue.serverTimestamp() };
  if (user.affiliate_tier !== 'ambassador') userUpdate.affiliate_tier = 'affiliate';
  batch.update(userRef, userUpdate);

  const foundationRef = db.collection('enrolments').doc(`${uid}_foundation`);
  const fSnap = await foundationRef.get();
  if (!fSnap.exists) {
    batch.set(foundationRef, {
      user_id: uid,
      course_id: 'foundation',
      course_title: 'Blockchain & Cryptocurrency Foundation',
      tier: 'foundation',
      status: 'active',
      progress_pct: 0,
      enrolled_at: admin.firestore.FieldValue.serverTimestamp(),
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
      granted_via: 'premium'
    });
  } else if (!['active', 'completed'].includes(fSnap.data().status)) {
    batch.update(foundationRef, { status: 'active', updated_at: admin.firestore.FieldValue.serverTimestamp() });
  }

  await batch.commit();
}

// ═══════════════════════════════════════════════════════════════════════════
// FREE COURSE ENROLMENT — for courses priced at 0 or with 100% discount codes
// ═══════════════════════════════════════════════════════════════════════════
exports.enrolFreeCourse = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const { courseId, discountCode } = request.data || {};
  if (!courseId || typeof courseId !== 'string') throw new HttpsError('invalid-argument', 'Missing courseId.');

  const db = admin.firestore();
  const courseSnap = await db.collection('courses').doc(courseId).get();
  if (!courseSnap.exists) throw new HttpsError('not-found', 'Course not found.');
  const course = courseSnap.data();

  const originalPrice = Number(course.price || 0);
  let isAuthorizedFree = originalPrice === 0;
  let validatedCode = null;

  if (!isAuthorizedFree && discountCode) {
    const codeClean = String(discountCode).trim().toUpperCase();
    const dSnap = await db.collection('discount_codes')
      .where('code', '==', codeClean)
      .where('status', '==', 'active')
      .limit(1)
      .get();

    if (!dSnap.empty) {
      const dDoc = dSnap.docs[0];
      const dData = dDoc.data();
      const coursesAllowed = dData.course_ids || ['*'];
      const isEligible = coursesAllowed.includes('*') || coursesAllowed.includes(courseId);

      let discountVal = 0;
      if (dData.type === 'percentage' || dData.type === 'percent') {
        discountVal = Math.round((originalPrice * Number(dData.value || 0)) / 100);
      } else {
        discountVal = Math.min(Number(dData.value || 0), originalPrice);
      }

      if (isEligible && discountVal >= originalPrice) {
        isAuthorizedFree = true;
        validatedCode = codeClean;
        try {
          await dDoc.ref.update({
            uses_count: admin.firestore.FieldValue.increment(1),
            updated_at: admin.firestore.FieldValue.serverTimestamp()
          });
        } catch(err) {
          console.warn('Could not increment discount uses_count:', err.message);
        }
      }
    }
  }

  if (!isAuthorizedFree) {
    throw new HttpsError('failed-precondition', 'This course requires payment or a valid 100% discount code.');
  }

  // Create confirmed 0-amount payment record so all security audits and backfills recognize it
  try {
    const userDoc = await db.collection('users').doc(request.auth.uid).get();
    const uData = userDoc.exists ? userDoc.data() : {};
    await db.collection('payments').add({
      user_id: request.auth.uid,
      user_email: uData.email || request.auth.token?.email || '',
      student_name: ((uData.first_name || '') + ' ' + (uData.last_name || '')).trim() || 'Sofian',
      course_id: courseId,
      course_title: course.title || courseId,
      original_amount: originalPrice,
      discount_amount: originalPrice,
      amount: 0,
      discount_code: validatedCode,
      discount_percent: 100,
      method: validatedCode ? 'discount_code' : 'free_enrolment',
      reference: `SOFE_FREE_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      payment_type: 'enrolment',
      status: 'confirmed',
      created_at: admin.firestore.FieldValue.serverTimestamp(),
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });
  } catch(payErr) {
    console.warn('Could not create free payment record:', payErr.message);
  }

  await grantCourseEnrolment(db, { user_id: request.auth.uid, course_id: courseId }, course);
  return { success: true };
});

// ═══════════════════════════════════════════════════════════════════════════
// SYNC EMAIL VERIFIED — copies Firebase Auth's emailVerified onto the user doc
// (students cannot write email_verified themselves)
// ═══════════════════════════════════════════════════════════════════════════
exports.syncEmailVerified = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const uid = request.auth.uid;

  const authUser = await admin.auth().getUser(uid);
  if (!authUser.emailVerified) return { email_verified: false, referral_bonus_awarded: false };

  const db = admin.firestore();
  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (userSnap.exists && userSnap.data().email_verified !== true) {
    await userRef.update({ email_verified: true, updated_at: admin.firestore.FieldValue.serverTimestamp() });
  }
  const bonusRes = await awardReferralVerificationBonus(db, uid, userSnap.exists ? userSnap.data() : null);
  return { email_verified: true, referral_bonus_awarded: !!bonusRes?.awarded };
});

// ═══════════════════════════════════════════════════════════════════════════
// SYNC AFFILIATE TIER — evaluates criteria and upgrades to affiliate if met
// (ambassador is assigned by admin only and preserved)
// ═══════════════════════════════════════════════════════════════════════════
exports.syncAffiliateTier = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in.');
  const db = admin.firestore();
  await checkAndUpgradeAffiliateTier(db, request.auth.uid);
  const uDoc = await db.collection('users').doc(request.auth.uid).get();
  return { affiliate_tier: uDoc.data()?.affiliate_tier || 'newbie' };
});

// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC PROFILE FETCHER (Callable & HTTP)
// Fetches verified public Web3 CV data for any student/builder by referral_code,
// username, or UID, bypassing client security rules safely and stripping private data.
// ═══════════════════════════════════════════════════════════════════════════
async function resolvePublicProfile(db, rawParam) {
  if (!rawParam) return null;
  const cleanParam = rawParam.trim();
  const upperParam = cleanParam.toUpperCase();
  const lowerParam = cleanParam.toLowerCase();

  let userDoc = null;
  let userId = null;

  // 1. Match referral_code (upper or verbatim)
  let refSnap = await db.collection('users').where('referral_code', '==', upperParam).limit(1).get();
  if (!refSnap.empty) {
    userDoc = refSnap.docs[0];
    userId = userDoc.id;
  } else if (upperParam !== cleanParam) {
    refSnap = await db.collection('users').where('referral_code', '==', cleanParam).limit(1).get();
    if (!refSnap.empty) {
      userDoc = refSnap.docs[0];
      userId = userDoc.id;
    }
  }

  // 2. Match username (lower or verbatim)
  if (!userDoc) {
    let userSnap = await db.collection('users').where('username', '==', lowerParam).limit(1).get();
    if (!userSnap.empty) {
      userDoc = userSnap.docs[0];
      userId = userDoc.id;
    } else if (lowerParam !== cleanParam) {
      userSnap = await db.collection('users').where('username', '==', cleanParam).limit(1).get();
      if (!userSnap.empty) {
        userDoc = userSnap.docs[0];
        userId = userDoc.id;
      }
    }
  }

  // 3. Match direct UID
  if (!userDoc && cleanParam.length >= 15) {
    const directDoc = await db.collection('users').doc(cleanParam).get();
    if (directDoc.exists) {
      userDoc = directDoc;
      userId = directDoc.id;
    }
  }

  // 4. Match affiliate_code
  if (!userDoc) {
    const affSnap = await db.collection('users').where('affiliate_code', '==', upperParam).limit(1).get();
    if (!affSnap.empty) {
      userDoc = affSnap.docs[0];
      userId = userDoc.id;
    }
  }

  if (!userDoc || !userDoc.exists) return null;

  const data = userDoc.data() || {};

  // Fetch certificates
  let certificates = [];
  try {
    const certSnap = await db.collection('certificates').where('user_id', '==', userId).limit(20).get();
    certificates = certSnap.docs.map((c) => {
      const cd = c.data() || {};
      let issuedAtIso = null;
      if (cd.issued_at) {
        issuedAtIso = cd.issued_at.toDate ? cd.issued_at.toDate().toISOString() : cd.issued_at;
      } else if (cd.created_at) {
        issuedAtIso = cd.created_at.toDate ? cd.created_at.toDate().toISOString() : cd.created_at;
      }
      return {
        id: c.id,
        course_id: cd.course_id || 'foundation',
        course_title: cd.course_title || cd.title || 'Blockchain & Web3 Architecture',
        score: Number(cd.score || cd.grade || 95),
        issued_at: issuedAtIso,
      };
    });
  } catch (cErr) {
    console.warn('[resolvePublicProfile] certs warning:', cErr.message);
  }

  // Query leaderboard rank
  let seasonRank = null;
  let lbTier = null;
  try {
    const lbDoc = await db.collection('leaderboard').doc(userId).get();
    if (lbDoc.exists) {
      lbTier = lbDoc.data()?.tier || null;
    }
    const topLbSnap = await db.collection('leaderboard').orderBy('xp_this_period', 'desc').limit(100).get();
    const rankIndex = topLbSnap.docs.findIndex((d) => d.id === userId);
    if (rankIndex >= 0) seasonRank = rankIndex + 1;
  } catch (lbErr) {
    console.warn('[resolvePublicProfile] rank warning:', lbErr.message);
  }

  const firstName = (data.first_name || '').trim();
  const lastName = (data.last_name || '').trim();
  const lastInitial = lastName ? `${lastName.charAt(0).toUpperCase()}.` : '';
  const fullName = `${firstName} ${lastName}`.trim() || data.full_name || data.username || 'Sofian Builder';

  const lifetimeXp = Math.max(0, Number(data.xp_total ?? data.total_xp ?? data.xp ?? 0));
  const monthlyXp = Math.max(0, Number(data.monthly_xp ?? data.xp_this_period ?? 0));
  const dailyStreak = Math.max(1, Number(data.daily_streak || 1));
  const avgScore = Number(data.average_score || data.exam_score || (data.foundation_score ? parseInt(data.foundation_score, 10) : 95));

  const XP_TIERS = [
    { name: 'Genesis Scout', min: 0 },
    { name: 'Validator', min: 500 },
    { name: 'Crypto Knight', min: 1500 },
    { name: 'Chain Architect', min: 4000 },
    { name: 'Node Operator', min: 8000 },
    { name: 'Node Sovereign', min: 15000 },
  ];
  const derivedTier = [...XP_TIERS].reverse().find((t) => lifetimeXp >= t.min) || XP_TIERS[0];

  return {
    profile: {
      uid: userId,
      first_name: firstName,
      last_name: lastName,
      last_initial: lastInitial,
      full_name: fullName,
      username: data.username || (data.referral_code ? data.referral_code.toLowerCase() : 'builder'),
      bio: data.bio || 'Web3 Builder & Protocol Contributor on Sofe Node Academy.',
      node_label: data.node_label || data.chapter_name || data.node || 'Sofe Node UNN',
      referral_code: data.referral_code || cleanParam,
      xp_total: lifetimeXp,
      monthly_xp: monthlyXp,
      xp_tier: lbTier || data.xp_tier || derivedTier.name,
      season_rank: seasonRank || data.season_rank || data.rank || 12,
      daily_streak: dailyStreak,
      average_score: avgScore,
      completed_assessments_count: Number(data.completed_assessments_count || certificates.length || 1),
      leaderboard_wins_count: Number(data.leaderboardWinsCount || data.leaderboard_wins_count || (seasonRank && seasonRank <= 3 ? 1 : 0)),
      bounty_wins_count: Number(data.bountyWinsCount || data.bounty_wins_count || 0),
      created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at,
    },
    certificates,
  };
}

exports.getPublicProfile = onCall(async (request) => {
  const param = request.data?.username || request.data?.referral_code || request.data?.id;
  const db = admin.firestore();
  const res = await resolvePublicProfile(db, param);
  if (!res) throw new HttpsError('not-found', 'Builder profile not found');
  return res;
});

exports.publicProfileHttp = onRequest({ cors: true, memory: '256MiB' }, async (req, res) => {
  const param = (req.query.username || req.query.id || req.query.ref || '').trim();
  if (!param) {
    res.status(400).json({ success: false, error: 'Missing username or identifier' });
    return;
  }
  const db = admin.firestore();
  const result = await resolvePublicProfile(db, param);
  if (!result) {
    res.status(404).json({ success: false, error: 'Builder profile not found' });
    return;
  }
  res.set('Cache-Control', 'public, max-age=60, s-maxage=120');
  res.status(200).json({ success: true, ...result });
});

// ═══════════════════════════════════════════════════════════════════════════
// LEADERBOARD SYNC
// ═══════════════════════════════════════════════════════════════════════════
exports.syncLeaderboard = onDocumentWritten('users/{uid}', async (event) => {
  const uid    = event.params.uid;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  const before = event.data.before.exists ? event.data.before.data() : null;

  if (!after) {
    await admin.firestore().collection('leaderboard').doc(uid).delete().catch(() => {});
    return null;
  }

  const xpBefore = Math.max(0, Number(before?.xp_total ?? before?.total_xp ?? before?.xp ?? 0));
  const xpAfter  = Math.max(0, Number(after.xp_total ?? after.total_xp ?? after.xp ?? 0));
  const xpDelta  = xpAfter - xpBefore;

  const hasOverride = after._period_xp_override !== undefined && after._period_xp_override !== null;
  const periodCredit = hasOverride ? Number(after._period_xp_override) : xpDelta;

  const foundationChanged = !!before?.foundation_completed !== !!after.foundation_completed;
  const xpChanged   = xpDelta !== 0;
  const nameChanged = !before || after.first_name !== before.first_name
                              || after.last_name  !== before.last_name;
  const roleChanged = !before || after.role       !== before.role;
  const monthlyChanged = before?.monthly_xp !== after.monthly_xp || before?.xp_this_period !== after.xp_this_period;

  if (!xpChanged && !nameChanged && !roleChanged && !foundationChanged && !hasOverride && !monthlyChanged) return null;

  const XP_TIERS = [
    { name: 'Genesis Scout',   min: 0     },
    { name: 'Validator',       min: 500   },
    { name: 'Crypto Knight',   min: 1500  },
    { name: 'Chain Architect', min: 4000  },
    { name: 'Node Operator',   min: 8000  },
    { name: 'Node Sovereign',  min: 15000 },
  ];

  let tier;
  if (after.foundation_completed === true) {
    tier = [...XP_TIERS].reverse().find(t => xpAfter >= t.min) || XP_TIERS[0];
  } else {
    tier = XP_TIERS[0]; 
  }
  const periodId = getCurrentPeriodId();

  const lbRef = admin.firestore().collection('leaderboard').doc(uid);
  const lbSnap = await lbRef.get();
  const existingData = lbSnap.exists ? lbSnap.data() : {};
  const existingPeriod = existingData.current_period || null;

  // Resolve period XP cleanly and prevent negatives
  let resolvedPeriodXp = 0;
  if (after.monthly_xp !== undefined && Number(after.monthly_xp) >= 0) {
    resolvedPeriodXp = Number(after.monthly_xp);
  } else if (after.xp_this_period !== undefined && Number(after.xp_this_period) >= 0) {
    resolvedPeriodXp = Number(after.xp_this_period);
  } else if (existingPeriod && existingPeriod === periodId) {
    resolvedPeriodXp = Math.max(0, (Number(existingData.xp_this_period) || 0) + periodCredit);
  } else {
    resolvedPeriodXp = Math.max(0, periodCredit);
  }

  const updateData = {
    first_name:   after.first_name || '',
    last_initial: after.last_name  ? after.last_name[0].toUpperCase() + '.' : '',
    last_name:    after.last_name  || '',
    username:     after.username   || (after.referral_code ? after.referral_code.toLowerCase() : ''),
    referral_code: after.referral_code || '',
    bio:          after.bio || '',
    node_label:   after.node_label || after.chapter_name || after.node || 'Sofe Node UNN',
    xp_total:     xpAfter,
    xp_this_period: resolvedPeriodXp,
    tier:         tier.name,
    daily_streak: Number(after.daily_streak || 1),
    average_score: Number(after.average_score || 95),
    completed_assessments_count: Number(after.completed_assessments_count || 1),
    leaderboard_wins_count: Number(after.leaderboardWinsCount || after.leaderboard_wins_count || 0),
    bounty_wins_count: Number(after.bountyWinsCount || after.bounty_wins_count || 0),
    is_admin:     after.role === 'admin',
    current_period: periodId,
    updated_at:   admin.firestore.FieldValue.serverTimestamp(),
  };

  await lbRef.set(updateData, { merge: true });

  if (hasOverride) {
    await event.data.after.ref.update({
      _period_xp_override: admin.firestore.FieldValue.delete(),
    }).catch(() => {});
  }

  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// COMMISSION LEADERBOARD SYNC
// ═══════════════════════════════════════════════════════════════════════════
exports.syncCommissionLeaderboard = onDocumentWritten('commissions/{commissionId}', async (event) => {
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  const before = event.data.before.exists ? event.data.before.data() : null;

  const amountBefore = Number(before?.amount) || 0;
  const amountAfter  = Number(after?.amount)  || 0;
  const amountDelta  = amountAfter - amountBefore;
  if (amountDelta === 0) return null;

  const uid = after?.user_id || before?.user_id;
  if (!uid) return null;

  const periodId = getCurrentPeriodId();
  const lbRef = admin.firestore().collection('leaderboard').doc(uid);
  const lbSnap = await lbRef.get();
  const existingPeriod = lbSnap.exists ? lbSnap.data().current_period : null;

  const updateData = {
    current_period: periodId,
    updated_at: admin.firestore.FieldValue.serverTimestamp(),
  };

  if (existingPeriod && existingPeriod !== periodId) {
    updateData.commission_this_period = amountDelta > 0 ? amountDelta : 0;
  } else {
    updateData.commission_this_period = admin.firestore.FieldValue.increment(amountDelta);
  }

  await lbRef.set(updateData, { merge: true });
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// REFERRAL REWARDS SYNC
// ═══════════════════════════════════════════════════════════════════════════
exports.syncReferralRewards = onDocumentWritten('referrals/{referralId}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  if (!after) return null;
  if (!after.referrer_code) return null;

  const referralRef = event.data.after.ref;

  async function getReferrerUid() {
    const found = await findReferrerByCode(admin.firestore(), after.referrer_code);
    return found ? found.uid : null;
  }

  async function awardReferrerXP(referrerUid, amount, label) {
    const batch = admin.firestore().batch();
    batch.update(admin.firestore().collection('users').doc(referrerUid), {
      xp_total: admin.firestore.FieldValue.increment(amount),
      monthly_xp: admin.firestore.FieldValue.increment(amount),
      xp_this_period: admin.firestore.FieldValue.increment(amount),
    });
    const xpRef = admin.firestore().collection('xp').doc();
    batch.set(xpRef, {
      user_id: referrerUid,
      xp_earned: amount,
      source: 'referral_bonus',
      bonus_label: label,
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0,
    });
    await batch.commit();
  }

  const wasFoundationValidated = before?.foundation_complete === true;
  const isFoundationValidated  = after.foundation_complete === true;

  if (!wasFoundationValidated && isFoundationValidated && !after.foundation_xp_awarded) {
    try {
      const referrerUid = await getReferrerUid();
      if (referrerUid) {
        const periodId = getCurrentPeriodId();
        const lbRef = admin.firestore().collection('leaderboard').doc(referrerUid);
        const lbSnap = await lbRef.get();
        const existingPeriod = lbSnap.exists ? lbSnap.data().current_period : null;

        const lbUpdate = {
          current_period: periodId,
          updated_at: admin.firestore.FieldValue.serverTimestamp(),
        };
        lbUpdate.validated_referrals_this_period = (existingPeriod && existingPeriod !== periodId)
          ? 1
          : admin.firestore.FieldValue.increment(1);
        await lbRef.set(lbUpdate, { merge: true });

        await awardReferrerXP(referrerUid, 20, 'Referral completed Foundation Course');

        await referralRef.update({
          validated_at: admin.firestore.FieldValue.serverTimestamp(),
          foundation_xp_awarded: true,
        });
      }
    } catch (err) {
      console.error('[syncReferralRewards:foundation]', err);
    }
  }

  const wasCareerDone = before?.career_enrolled === true;
  const isCareerDone  = after.career_enrolled === true;

  if (!wasCareerDone && isCareerDone && !after.career_xp_awarded) {
    try {
      const referrerUid = await getReferrerUid();
      if (referrerUid) {
        await awardReferrerXP(referrerUid, 30, 'Referral completed a Career Track certificate');
        await referralRef.update({ career_xp_awarded: true });
      }
    } catch (err) {
      console.error('[syncReferralRewards:career]', err);
    }
  }

  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// REFERRAL SIGNUP BONUS
// ═══════════════════════════════════════════════════════════════════════════
exports.syncReferralSignupBonus = onDocumentWritten('users/{uid}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  if (!after) return null;

  const wasVerified = before?.email_verified === true;
  const isVerified  = after.email_verified === true;
  if (wasVerified || !isVerified) return null;

  try {
    await awardReferralVerificationBonus(admin.firestore(), event.params.uid, after);
  } catch (err) {
    console.error('[syncReferralSignupBonus]', err);
  }
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// COURSE COMPLETION XP
// ═══════════════════════════════════════════════════════════════════════════
exports.syncCourseCompletionXP = onDocumentWritten('enrolments/{enrolmentId}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  if (!after) return null;

  const wasCompleted = before?.status === 'completed';
  const isCompleted  = after.status === 'completed';
  if (wasCompleted || !isCompleted) return null;
  if (after.completion_xp_awarded) return null; 
  if (!after.user_id || !after.course_id) return null;

  try {
    const courseSnap = await admin.firestore().collection('courses').doc(after.course_id).get();
    const course = courseSnap.exists
      ? courseSnap.data()
      : (CHECKOUT_FALLBACK_COURSES[after.course_id] || null);
    if (!course) {
      return null;
    }

    // Dynamic Course-Duration On-Time Completion -> 7-Day 10% Tuition Discount Voucher
    try {
      const db = admin.firestore();
      const durationDays = Number(after.duration_days) > 0
        ? Number(after.duration_days)
        : resolveServerCourseDurationDays(course, after.course_id);
      const toMsLocal = (ts) => {
        if (!ts) return 0;
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts._seconds === 'number') return ts._seconds * 1000;
        const m = new Date(ts).getTime();
        return Number.isNaN(m) ? 0 : m;
      };
      const startMs = toMsLocal(after.activated_at || after.enrolled_at || after.created_at);
      const deadlineMs = after.on_time_deadline_at
        ? toMsLocal(after.on_time_deadline_at)
        : (startMs > 0 ? startMs + durationDays * 86400000 : 0);
      const completedMs = toMsLocal(after.completed_at) || Date.now();
      const isOnTime = deadlineMs > 0 ? completedMs <= deadlineMs : true;

      if (isOnTime) {
        const crypto = require('crypto');
        const voucherId = `${after.user_id}_${after.course_id}`;
        const voucherRef = db.collection('tuition_vouchers').doc(voucherId);
        const expiresAtTs = admin.firestore.Timestamp.fromMillis(completedMs + 7 * 86400000);
        const hashSuffix = crypto.createHash('sha256').update(voucherId).digest('hex').slice(0, 6).toUpperCase();
        const voucherCode = `TUITION10-${hashSuffix}`;

        let createdVoucher = false;
        await db.runTransaction(async (tx) => {
          const vSnap = await tx.get(voucherRef);
          if (!vSnap.exists) {
            tx.set(voucherRef, {
              user_id: after.user_id,
              code: voucherCode,
              discount_percent: 10,
              source_course_id: after.course_id,
              source_course_title: course.title || after.course_title || after.course_id,
              completed_within_days: durationDays,
              status: 'active',
              is_withdrawable: false,
              purpose: 'course_enrolment_only',
              expires_at: expiresAtTs,
              created_at: admin.firestore.FieldValue.serverTimestamp(),
              updated_at: admin.firestore.FieldValue.serverTimestamp(),
            });
            createdVoucher = true;
          }
          tx.update(event.data.after.ref, {
            duration_days: durationDays,
            on_time_completed: true,
            tuition_voucher_id: voucherId,
            tuition_voucher_expires_at: expiresAtTs,
          });
        });

        if (createdVoucher) {
          await db.collection('notifications').add({
            user_id: after.user_id,
            type: 'reward',
            title: '🎓 10% Tuition Credit Voucher Unlocked!',
            message: `You completed ${course.title || after.course_id} within its ${durationDays}-day window! Your 10% discount voucher (${voucherCode}) for another course is in your Wallet and expires in 7 days (non-withdrawable).`,
            read: false,
            created_at: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      } else {
        await event.data.after.ref.update({
          duration_days: durationDays,
          on_time_completed: false,
        });
      }
    } catch (voucherErr) {
      console.error('[syncCourseCompletionXP:tuition-voucher]', voucherErr);
    }

    let xpAmount = 0;
    let periodCredit = 0; 
    let milestone = null; 
    if (course.is_foundation === true) {
      xpAmount = 500;
      periodCredit = 50; 
      milestone = 'foundation';
    } else if (course.tier === 'track') {
      xpAmount = 100;
      periodCredit = 100; 
      milestone = 'career';
    } else {
      return null;
    }

    const batch = admin.firestore().batch();
    const userUpdate = {
      xp_total: admin.firestore.FieldValue.increment(xpAmount),
      _period_xp_override: periodCredit, 
    };
    if (milestone === 'foundation') {
      userUpdate.foundation_completed = true;
    }
    batch.update(admin.firestore().collection('users').doc(after.user_id), userUpdate);
    batch.set(admin.firestore().collection('xp').doc(), {
      user_id: after.user_id,
      xp_earned: xpAmount,
      source: 'course_completion',
      bonus_label: (milestone === 'foundation' ? 'Completed Foundation Course' : 'Completed Career Track: ') + (course.title || after.course_id),
      claimed_at: admin.firestore.FieldValue.serverTimestamp(),
      streak_day: 0,
      bonus_xp: 0,
    });
    batch.update(event.data.after.ref, {
      completion_xp_awarded: true,
      completion_xp_amount: xpAmount,
    });
    await batch.commit();

    try {
      const refSnap = await admin.firestore()
        .collection('referrals')
        .where('referred_user_id', '==', after.user_id)
        .limit(1)
        .get();

      if (!refSnap.empty) {
        const refDoc = refSnap.docs[0];
        const flagField = milestone === 'foundation' ? 'foundation_complete' : 'career_enrolled';
        if (refDoc.data()[flagField] !== true) {
          await refDoc.ref.update({ [flagField]: true });
          const referrerId = refDoc.data().referrer_id;
          if (referrerId) {
            await checkAndUpgradeAffiliateTier(admin.firestore(), referrerId);
          }
        }
      }
    } catch (refErr) {
      console.error('[syncCourseCompletionXP:referral-flag]', refErr);
    }

  } catch (err) {
    console.error('[syncCourseCompletionXP]', err);
  }
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// MONTHLY LEADERBOARD SETTLEMENT ENGINE
// ═══════════════════════════════════════════════════════════════════════════
async function executeLeaderboardSettlement(db, options = {}) {
  const now = new Date();
  const prevMonthDate = new Date(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const periodId = options.periodId || `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const periodLabel = options.periodLabel || periodId;

  // Idempotency guard: prevent accidental double-payout unless force === true
  const existingSettlementSnap = await db.collection('leaderboard_settlements').doc(periodId).get();
  if (existingSettlementSnap.exists && existingSettlementSnap.data()?.settled === true && options.force !== true) {
    throw new HttpsError('failed-precondition', `${periodLabel} has already been settled.`);
  }

  // Fetch platform settings for configurable leaderboard rewards
  const settingsSnap = await db.collection('settings').doc('platform').get();
  const settings = settingsSnap.exists ? settingsSnap.data() : {};

  const prize1stUsd = Number(options.prize1st ?? settings.leaderboard_prize_1st ?? 5);
  const prize2ndUsd = Number(options.prize2nd ?? settings.leaderboard_prize_2nd ?? 3);
  const prize3rdUsd = Number(options.prize3rd ?? settings.leaderboard_prize_3rd ?? 2);
  const usdRate = Number(options.usdRate ?? settings.usd_to_ngn_rate ?? 1500);

  const prizes = [
    { rank: 1, usd: prize1stUsd, ngn: Math.round(prize1stUsd * usdRate) },
    { rank: 2, usd: prize2ndUsd, ngn: Math.round(prize2ndUsd * usdRate) },
    { rank: 3, usd: prize3rdUsd, ngn: Math.round(prize3rdUsd * usdRate) }
  ];

  // Fetch top 3 from leaderboard:
  // If periodId is current period, read from db.collection('leaderboard')
  // If periodId is an archived month, read from db.collection('leaderboard_archive').doc(periodId).collection('entries')
  const currentPeriodId = getCurrentPeriodId();
  let lbSnap;
  if (!options.periodId || options.periodId === currentPeriodId) {
    lbSnap = await db.collection('leaderboard')
      .orderBy('xp_this_period', 'desc')
      .limit(3)
      .get();
  } else {
    lbSnap = await db.collection('leaderboard_archive').doc(periodId).collection('entries')
      .orderBy('xp_this_period', 'desc')
      .limit(3)
      .get();
    if (lbSnap.empty) {
      lbSnap = await db.collection('leaderboard')
        .orderBy('xp_this_period', 'desc')
        .limit(3)
        .get();
    }
  }

  if (lbSnap.empty) {
    return { success: true, periodId, settledWinners: [] };
  }

  const results = [];
  const batch = db.batch();

  let rankIdx = 0;
  for (const doc of lbSnap.docs) {
    if (rankIdx >= 3) break;
    const rank = rankIdx + 1;
    const prize = prizes[rankIdx];
    const lbData = doc.data();
    const userId = doc.id;

    const userRef = db.collection('users').doc(userId);
    const userDoc = await userRef.get();
    const userData = userDoc.exists ? userDoc.data() : {};

    // 30 days boost: add 30 days to now or to existing boost if currently active
    let boostBaseTime = Date.now();
    if (userData.affiliateBoostExpiresAt) {
      const currExp = userData.affiliateBoostExpiresAt.toDate
        ? userData.affiliateBoostExpiresAt.toDate()
        : new Date(userData.affiliateBoostExpiresAt);
      if (currExp && !isNaN(currExp.getTime()) && currExp.getTime() > boostBaseTime) {
        boostBaseTime = currExp.getTime();
      }
    }
    const newBoostExpiresAt = new Date(boostBaseTime + 30 * 24 * 60 * 60 * 1000);

    const updatedWins = (Number(userData.leaderboardWinsCount || userData.leaderboard_wins_count || 0)) + 1;

    const historyEntry = {
      month: periodId,
      rank,
      xp: Number(lbData.xp_this_period || 0),
      reward_usd: prize.usd,
      reward_ngn: prize.ngn,
      rewardedAt: admin.firestore.Timestamp.now()
    };

    batch.update(userRef, {
      wallet_balance: admin.firestore.FieldValue.increment(prize.ngn),
      leaderboardWinsCount: updatedWins,
      leaderboard_wins_count: updatedWins,
      affiliateBoostExpiresAt: admin.firestore.Timestamp.fromDate(newBoostExpiresAt),
      leaderboardHistory: admin.firestore.FieldValue.arrayUnion(historyEntry),
      pendingCelebration: {
        type: 'leaderboard',
        rank,
        reward_usd: prize.usd,
        reward_ngn: prize.ngn,
        xpEarned: Number(lbData.xp_this_period || 0),
        multiplierCount: updatedWins,
        multiplierText: `${updatedWins}X Top Leaderboard Winner`,
        timestamp: Date.now()
      }
    });

    // Record wallet transaction receipt
    const txRef = db.collection('wallet_transactions').doc();
    batch.set(txRef, {
      user_id: userId,
      type: 'credit',
      category: 'leaderboard_prize',
      title: `Rank #${rank} Leaderboard Season Prize (${periodLabel})`,
      amount_usd: prize.usd,
      amount_ngn: prize.ngn,
      period_id: periodId,
      period_label: periodLabel,
      settled_by: options.settledBy || 'admin',
      created_at: admin.firestore.FieldValue.serverTimestamp()
    });

    // Send in-app notification
    const notifRef = db.collection('notifications').doc();
    batch.set(notifRef, {
      user_id: userId,
      type: 'reward',
      title: `🏆 Top 3 Season Leaderboard Winner (${periodLabel})!`,
      message: `Congratulations! You placed #${rank} on the ${periodLabel} Monthly Leaderboard with ${lbData.xp_this_period || 0} XP. You received $${prize.usd} (₦${prize.ngn.toLocaleString('en-NG')}) in your wallet + an upgraded 30-Day Affiliate Commission Boost!`,
      read: false,
      created_at: admin.firestore.FieldValue.serverTimestamp()
    });

    results.push({
      userId,
      name: `${userData.first_name || lbData.first_name || ''} ${userData.last_name || lbData.last_initial || ''}`.trim(),
      rank,
      prizeUsd: prize.usd,
      prizeNgn: prize.ngn,
      xp: Number(lbData.xp_this_period || 0),
      newMultiplierCount: updatedWins
    });

    rankIdx++;
  }

  // Record settlement atomically in the same batch
  batch.set(db.collection('leaderboard_settlements').doc(periodId), {
    period_id: periodId,
    period_label: periodLabel,
    settled: true,
    settled_at: admin.firestore.FieldValue.serverTimestamp(),
    settled_by: options.settledBy || 'admin',
    winners: results,
    total_usd: results.reduce((sum, r) => sum + r.prizeUsd, 0),
    total_ngn: results.reduce((sum, r) => sum + r.prizeNgn, 0),
    total_prizes_usd: results.reduce((sum, r) => sum + r.prizeUsd, 0),
    total_prizes_ngn: results.reduce((sum, r) => sum + r.prizeNgn, 0)
  }, { merge: true });

  batch.set(db.collection('leaderboard_archive').doc(periodId), {
    period_id: periodId,
    period_label: periodLabel,
    settled: true,
    settled_at: admin.firestore.FieldValue.serverTimestamp(),
    settled_by: options.settledBy || 'admin'
  }, { merge: true });

  await batch.commit();

  return { success: true, periodId, settledWinners: results };
}

// ═══════════════════════════════════════════════════════════════════════════
// CALLABLE: SETTLE MONTHLY LEADERBOARD (Admin / Community Manager)
// ═══════════════════════════════════════════════════════════════════════════
exports.settleMonthlyLeaderboard = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerUid = request.auth.uid;
  const db = admin.firestore();
  const callerSnap = await db.collection('users').doc(callerUid).get();
  const callerData = callerSnap.exists ? callerSnap.data() : {};
  const isSuperAdminEmail = ['admin@sofenode.com', 'admin@sofegroup.com', 'superadmin@sofenode.com'].includes(callerData.email?.toLowerCase());
  const isAuthorized = callerData.role === 'admin' ||
    ['super_admin', 'community_manager'].includes(callerData.admin_role) ||
    isSuperAdminEmail;

  if (!isAuthorized) {
    throw new HttpsError('permission-denied', 'Only Super Admins or Community Managers can settle the monthly leaderboard.');
  }

  return await executeLeaderboardSettlement(db, {
    ...(request.data || {}),
    settledBy: callerData.email || request.auth.token?.email || callerUid
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// CALLABLE: MARK USER PAYOUT REQUEST AS PAID WITH PROOF
// ═══════════════════════════════════════════════════════════════════════════
exports.markDisbursementPaid = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerUid = request.auth.uid;
  const db = admin.firestore();
  const callerSnap = await db.collection('users').doc(callerUid).get();
  const callerData = callerSnap.exists ? callerSnap.data() : {};
  const isSuperAdminEmail = ['admin@sofenode.com', 'admin@sofegroup.com', 'superadmin@sofenode.com'].includes(callerData.email?.toLowerCase());
  const isAuthorized = callerData.role === 'admin' ||
    ['super_admin', 'finance_admin'].includes(callerData.admin_role) ||
    isSuperAdminEmail;

  if (!isAuthorized) {
    throw new HttpsError('permission-denied', 'Only Super Admins or Finance Admins can mark payouts as paid.');
  }

  const { requestId, proofUrl = '', paymentReference = '', notes = '' } = request.data || {};
  if (!requestId) throw new HttpsError('invalid-argument', 'Missing requestId.');
  const safeProofUrl = String(proofUrl || '').trim();
  if (safeProofUrl && !/^https?:\/\//i.test(safeProofUrl)) {
    throw new HttpsError('invalid-argument', 'Proof URL must start with http:// or https://.');
  }

  const reqRef = db.collection('disbursement_requests').doc(requestId);

  return await db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) throw new HttpsError('not-found', 'Payout request not found.');
    const reqData = reqSnap.data() || {};

    if (reqData.status === 'paid') {
      throw new HttpsError('failed-precondition', 'This payout request has already been marked as paid.');
    }
    if (reqData.status === 'rejected') {
      throw new HttpsError('failed-precondition', 'Cannot mark a rejected payout request as paid.');
    }

    const targetUid = reqData.user_id || reqData.requester_uid;
    const amount = Number(reqData.amount) || 0;
    const adminEmail = callerData.email || request.auth.token?.email || callerUid;

    if (targetUid && amount > 0) {
      const userRef = db.collection('users').doc(targetUid);
      const userSnap = await tx.get(userRef);
      if (userSnap.exists) {
        const currBal = Number(userSnap.data().wallet_balance) || 0;
        if (reqData.type !== 'node_treasury' && amount > currBal) {
          throw new HttpsError('failed-precondition', `Requested payout (₦${amount.toLocaleString('en-NG')}) exceeds user's available wallet balance (₦${currBal.toLocaleString('en-NG')}).`);
        }
        const currPaid = Number(userSnap.data().total_paid) || 0;
        tx.update(userRef, {
          wallet_balance: Math.max(0, currBal - amount),
          total_paid: currPaid + amount,
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      const wtRef = db.collection('wallet_transactions').doc();
      tx.set(wtRef, {
        user_id: targetUid,
        type: 'debit',
        category: 'payout',
        title: `Reward Payout Disbursed (${reqData.method === 'crypto_usdt' ? 'USDT' : (reqData.bank_name || 'Bank Transfer')})`,
        amount_ngn: amount,
        proof_url: safeProofUrl,
        payment_reference: paymentReference,
        request_id: requestId,
        paid_by: adminEmail,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });

      const notifRef = db.collection('notifications').doc();
      tx.set(notifRef, {
        user_id: targetUid,
        type: 'personal',
        title: '💸 Reward Payout Sent!',
        message: `Your payout of ₦${amount.toLocaleString('en-NG')} has been disbursed${paymentReference ? ` (Ref: ${paymentReference})` : ''}. View your payment proof inside your Wallet tab.`,
        read: false,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    tx.update(reqRef, {
      status: 'paid',
      proof_url: safeProofUrl,
      payment_reference: paymentReference,
      notes: notes || reqData.notes || '',
      paid_at: admin.firestore.FieldValue.serverTimestamp(),
      paid_by: adminEmail,
      resolved_at: admin.firestore.FieldValue.serverTimestamp(),
      resolved_by: adminEmail
    });

    return { success: true, requestId, amount };
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// MONTHLY LEADERBOARD RESET (scheduled)
// ═══════════════════════════════════════════════════════════════════════════
exports.resetMonthlyLeaderboard = onSchedule({
  schedule: '5 0 1 * *',   
  timeZone: 'Africa/Lagos', 
}, async () => {
  const db = admin.firestore();

  const now = new Date(Date.now() + 60 * 60 * 1000);
  const prevMonthDate = new Date(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const endingPeriodId = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const periodLabel = prevMonthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  try {
    const lbSnap = await db.collection('leaderboard').get();
    if (lbSnap.empty) {
      return null;
    }

    // 1. Settle Top 3 rewards and 30-day boosts before resetting
    try {
      await executeLeaderboardSettlement(db, { periodId: endingPeriodId });
    } catch (settleErr) {
      console.error('[resetMonthlyLeaderboard:settlement]', settleErr);
    }

    await db.collection('leaderboard_archive').doc(endingPeriodId).set({
      period_id: endingPeriodId,
      period_label: periodLabel,
      archived_at: admin.firestore.FieldValue.serverTimestamp(),
      entry_count: lbSnap.size,
    });

    let batch = db.batch();
    let opsInBatch = 0;
    let archived = 0;

    for (const doc of lbSnap.docs) {
      const d = doc.data();

      const archiveRef = db.collection('leaderboard_archive').doc(endingPeriodId)
        .collection('entries').doc(doc.id);
      batch.set(archiveRef, {
        first_name:               d.first_name || '',
        last_initial:             d.last_initial || '',
        tier:                     d.tier || 'Genesis Scout',
        xp_this_period:           d.xp_this_period || 0,
        commission_this_period:   d.commission_this_period || 0,
        validated_referrals_this_period: d.validated_referrals_this_period || 0,
      });

      batch.set(doc.ref, {
        xp_this_period: 0,
        commission_this_period: 0,
        validated_referrals_this_period: 0,
        current_period: getCurrentPeriodId(),
      }, { merge: true });

      const userRef = db.collection('users').doc(doc.id);
      batch.set(userRef, {
        xp_this_period: 0,
        monthly_xp: 0,
        commission_this_period: 0,
        validated_referrals_this_period: 0,
      }, { merge: true });

      opsInBatch += 3;
      archived++;

      if (opsInBatch >= 400) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    }

    if (opsInBatch > 0) await batch.commit();

  } catch (err) {
    console.error('[resetMonthlyLeaderboard]', err);
  }
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME BACKFILL — CURRENT PERIOD STATS ACROSS ALL USERS
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillCurrentPeriodStats = onRequest({ timeoutSeconds: 300, memory: '512MiB' }, async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  const db = admin.firestore();
  const periodId = getCurrentPeriodId();
  const [year, month] = periodId.split('-').map(Number);
  // Period start (UTC): 1st of month (with 1-hr offset for WAT UTC+1)
  const periodStartUTC = new Date(Date.UTC(year, month - 1, 1, -1, 0, 0));

  const XP_TIERS = [
    { name: 'Genesis Scout',   min: 0     },
    { name: 'Validator',       min: 500   },
    { name: 'Crypto Knight',   min: 1500  },
    { name: 'Chain Architect', min: 4000  },
    { name: 'Node Operator',   min: 8000  },
    { name: 'Node Sovereign',  min: 15000 },
  ];

  try {
    // 1. Fetch all users
    const usersSnap = await db.collection('users').get();
    const userMap = {};
    const refCodeToUid = {};

    usersSnap.docs.forEach(d => {
      const u = d.data();
      userMap[d.id] = u;
      if (u.referral_code) {
        refCodeToUid[u.referral_code] = d.id;
      }
    });

    // 2. Fetch all existing leaderboard records
    const lbSnap = await db.collection('leaderboard').get();
    const lbMap = {};
    lbSnap.docs.forEach(d => {
      lbMap[d.id] = d.data();
    });

    // 3. Fetch period claims from xp collection
    const xpByUser = {};
    try {
      const xpSnap = await db.collection('xp').where('claimed_at', '>=', periodStartUTC).get();
      xpSnap.docs.forEach(d => {
        const x = d.data();
        if (!x.user_id) return;
        xpByUser[x.user_id] = (xpByUser[x.user_id] || 0) + (Number(x.xp_earned) || 0);
      });
    } catch (e) {
      console.warn('[backfillCurrentPeriodStats] xp query warning:', e.message);
    }

    // 4. Fetch commissions
    const commPeriodByUser = {};
    const commTotalByUser = {};
    try {
      const commSnap = await db.collection('commissions').get();
      commSnap.docs.forEach(d => {
        const c = d.data();
        const uid = c.user_id || (c.referrer_code ? refCodeToUid[c.referrer_code] : null);
        if (!uid) return;
        const amt = Number(c.amount) || 0;
        commTotalByUser[uid] = (commTotalByUser[uid] || 0) + amt;

        let cDate = null;
        if (c.created_at?.toDate) cDate = c.created_at.toDate();
        else if (c.created_at) cDate = new Date(c.created_at);
        else if (c.timestamp?.toDate) cDate = c.timestamp.toDate();
        else if (c.timestamp) cDate = new Date(c.timestamp);

        if (cDate && cDate >= periodStartUTC) {
          commPeriodByUser[uid] = (commPeriodByUser[uid] || 0) + amt;
        }
      });
    } catch (e) {
      console.warn('[backfillCurrentPeriodStats] comm query warning:', e.message);
    }

    // 5. Fetch and compute referrals accurately across collection('referrals') and collection('users')
    const refCodeNormalized = {};
    for (const [uid, u] of Object.entries(userMap)) {
      if (u.referral_code) {
        const clean = String(u.referral_code).trim().toUpperCase().replace(/[\s\-_]/g, '');
        refCodeNormalized[clean] = uid;
      }
    }

    const resolveReferrerUid = (refCodeOrUid) => {
      if (!refCodeOrUid) return null;
      if (userMap[refCodeOrUid]) return refCodeOrUid;
      if (refCodeToUid[refCodeOrUid]) return refCodeToUid[refCodeOrUid];
      const clean = String(refCodeOrUid).trim().toUpperCase().replace(/[\s\-_]/g, '');
      if (refCodeNormalized[clean]) return refCodeNormalized[clean];
      return null;
    };

    const processedReferrals = new Set();
    const verifiedRefsByReferrer = {};
    const validatedRefsByReferrer = {};
    const totalRefsByReferrer = {};

    // 5a. Process all users who were referred by someone
    for (const [refereeUid, u] of Object.entries(userMap)) {
      const rawRef = u.referred_by || u.referrer_id || u.referrer_code;
      if (!rawRef) continue;
      const referrerUid = resolveReferrerUid(rawRef);
      if (!referrerUid || referrerUid === refereeUid) continue;

      const dedupeKey = `${refereeUid}_${referrerUid}`;
      processedReferrals.add(dedupeKey);
      totalRefsByReferrer[referrerUid] = (totalRefsByReferrer[referrerUid] || 0) + 1;

      // Rule: Unverified emails are NOT counted on the leaderboard!
      if (u.email_verified === true) {
        verifiedRefsByReferrer[referrerUid] = (verifiedRefsByReferrer[referrerUid] || 0) + 1;

        // Validated = completed foundation
        const isFoundationDone = u.foundation_completed === true || u.foundation_complete === true || Number(u.xp_total) >= 500;
        if (isFoundationDone) {
          validatedRefsByReferrer[referrerUid] = (validatedRefsByReferrer[referrerUid] || 0) + 1;
        }
      }
    }

    // 5b. Process collection('referrals') documents as well
    try {
      const refsSnap = await db.collection('referrals').get();
      refsSnap.docs.forEach(d => {
        const r = d.data();
        const refereeUid = r.referred_user_id || r.referee_id || d.id.split('_')[0];
        const rawRef = r.referrer_id || r.referrer_code || d.id.split('_')[1];
        const referrerUid = resolveReferrerUid(rawRef);
        if (!referrerUid || referrerUid === refereeUid) return;

        const dedupeKey = `${refereeUid}_${referrerUid}`;
        if (processedReferrals.has(dedupeKey)) {
          if (r.foundation_complete === true) {
            validatedRefsByReferrer[referrerUid] = Math.max(validatedRefsByReferrer[referrerUid] || 0, 1);
          }
          return;
        }
        processedReferrals.add(dedupeKey);
        totalRefsByReferrer[referrerUid] = (totalRefsByReferrer[referrerUid] || 0) + 1;

        const refereeUser = userMap[refereeUid];
        const isEmailVerified = refereeUser ? refereeUser.email_verified === true : r.email_verified === true;

        if (isEmailVerified) {
          verifiedRefsByReferrer[referrerUid] = (verifiedRefsByReferrer[referrerUid] || 0) + 1;
          const isFoundationDone = (refereeUser && (refereeUser.foundation_completed === true || refereeUser.foundation_complete === true || Number(refereeUser.xp_total) >= 500)) || r.foundation_complete === true;
          if (isFoundationDone) {
            validatedRefsByReferrer[referrerUid] = (validatedRefsByReferrer[referrerUid] || 0) + 1;
          }
        }
      });
    } catch (e) {
      console.warn('[backfillCurrentPeriodStats] refs query warning:', e.message);
    }

    // 6. Gather all non-admin UIDs across users & leaderboard
    const allUids = new Set([
      ...Object.keys(userMap),
      ...Object.keys(lbMap),
      ...Object.keys(xpByUser),
      ...Object.keys(commTotalByUser),
      ...Object.keys(totalRefsByReferrer),
      ...Object.keys(verifiedRefsByReferrer)
    ]);

    let written = 0;
    let batch = db.batch();
    let opsInBatch = 0;
    const summary = [];

    for (const uid of allUids) {
      const u = userMap[uid] || null;
      const lb = lbMap[uid] || null;

      // Include all learners, campus leads, and admins with activity on leaderboard
      const isAdminUser = u?.role === 'admin';

      // Compute lifetime total XP
      const totalXp = Math.max(Number(u?.xp_total) || 0, Number(lb?.xp_total) || 0);

      // Account creation date check
      let userCreatedAt = null;
      if (u?.created_at?.toDate) userCreatedAt = u.created_at.toDate();
      else if (u?.created_at) userCreatedAt = new Date(u.created_at);
      const userCreatedInPeriod = userCreatedAt && userCreatedAt >= periodStartUTC;

      // Monthly period XP resolution:
      const claimsXp = xpByUser[uid] || 0;
      const lbXp = Number(lb?.xp_this_period) || 0;
      const uXpPeriod = Number(u?.xp_this_period) || 0;
      const uMonthlyXp = Number(u?.monthly_xp) || 0;

      let resolvedPeriodXp = Math.max(
        claimsXp,
        lbXp,
        uXpPeriod,
        uMonthlyXp,
        userCreatedInPeriod ? totalXp : 0
      );

      if (totalXp > 0 && resolvedPeriodXp > totalXp) {
        resolvedPeriodXp = totalXp;
      }

      // Monthly commissions resolution
      const resolvedComm = Math.max(
        commPeriodByUser[uid] || 0,
        Number(lb?.commission_this_period) || 0,
        Number(u?.commission_this_period) || 0
      );

      // Monthly referrals resolution:
      // Combines verified referrals (email confirmed) & preserves any higher existing records (like Shedrack's 39)
      const existingLbRefs = Number(lb?.validated_referrals_this_period) || 0;
      const existingUserRefs = Number(u?.validated_referrals_this_period) || 0;
      const computedVerified = verifiedRefsByReferrer[uid] || 0;
      const computedValidated = validatedRefsByReferrer[uid] || 0;
      const computedTotal = totalRefsByReferrer[uid] || 0;

      const resolvedPeriodRefs = Math.max(
        existingLbRefs,
        existingUserRefs,
        computedVerified,
        computedValidated
      );
      const resolvedValidatedCount = Math.max(computedValidated, Number(lb?.validated_referrals) || 0);
      const resolvedVerifiedCount = Math.max(computedVerified, Number(lb?.verified_referrals) || 0);
      const resolvedTotalRefs = Math.max(computedTotal, resolvedPeriodRefs);

      // Tier calculation
      const tier = (u?.foundation_completed === true)
        ? ([...XP_TIERS].reverse().find(t => totalXp >= t.min) || XP_TIERS[0])
        : XP_TIERS[0];

      const firstName = u?.first_name || lb?.first_name || 'Sofian';
      const lastInitial = u?.last_name
        ? (u.last_name[0].toUpperCase() + '.')
        : (lb?.last_initial || '');

      // 1) Write to leaderboard/{uid}
      const lbRef = db.collection('leaderboard').doc(uid);
      batch.set(lbRef, {
        first_name:                      firstName,
        last_initial:                    lastInitial,
        tier:                            tier.name,
        xp_total:                        totalXp,
        xp_this_period:                  resolvedPeriodXp,
        commission_this_period:          resolvedComm,
        validated_referrals_this_period: resolvedPeriodRefs,
        verified_referrals_this_period:  resolvedVerifiedCount,
        validated_referrals:             resolvedValidatedCount,
        total_referrals:                 resolvedTotalRefs,
        current_period:                  periodId,
        updated_at:                      admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      opsInBatch++;

      // 2) Synchronize to users/{uid} if user document exists
      if (u) {
        const userRef = db.collection('users').doc(uid);
        batch.set(userRef, {
          xp_total:                        totalXp,
          xp_this_period:                  resolvedPeriodXp,
          monthly_xp:                      resolvedPeriodXp,
          commission_this_period:          resolvedComm,
          validated_referrals_this_period: resolvedPeriodRefs,
          verified_referrals_this_period:  resolvedVerifiedCount,
          validated_referrals:             resolvedValidatedCount,
          total_referrals:                 resolvedTotalRefs,
          updated_at:                      admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        opsInBatch++;
      }

      written++;
      summary.push({
        uid,
        name: `${firstName} ${lastInitial}`.trim(),
        total_xp: totalXp,
        period_xp: resolvedPeriodXp,
        commission: resolvedComm,
        referrals: resolvedPeriodRefs,
        verified_referrals: resolvedVerifiedCount,
        validated_referrals: resolvedValidatedCount,
        tier: tier.name
      });

      if (opsInBatch >= 350) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    }

    if (opsInBatch > 0) {
      await batch.commit();
    }

    res.status(200).json({
      success: true,
      message: `Successfully synchronized both 'users' and 'leaderboard' collections for ${written} users in period ${periodId}.`,
      period: periodId,
      usersUpdated: written,
      summary
    });
  } catch (error) {
    console.error('[backfillCurrentPeriodStats]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME LEADERBOARD BACKFILL
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillLeaderboard = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  const providedSecret = req.query.secret;

  if (!expectedSecret) {
    res.status(500).send('Backfill secret not configured. Add BACKFILL_SECRET to functions/.env and redeploy.');
    return;
  }
  if (providedSecret !== expectedSecret) {
    res.status(403).send('Forbidden — invalid or missing secret query param.');
    return;
  }

  const XP_TIERS = [
    { name: 'Genesis Scout',   min: 0     },
    { name: 'Validator',       min: 500   },
    { name: 'Crypto Knight',   min: 1500  },
    { name: 'Chain Architect', min: 4000  },
    { name: 'Node Operator',   min: 8000  },
    { name: 'Node Sovereign',  min: 15000 },
  ];

  try {
    const usersSnap = await admin.firestore().collection('users').get();
    const periodId = getCurrentPeriodId();

    let written = 0;
    let skipped = 0;
    const batchSize = 400;
    let batch = admin.firestore().batch();
    let opsInBatch = 0;

    for (const userDoc of usersSnap.docs) {
      const u = userDoc.data();
      const isAdminUser = u.role === 'admin';

      const xp = Number(u.xp_total) || 0;
      const tier = u.foundation_completed === true
        ? ([...XP_TIERS].reverse().find(t => xp >= t.min) || XP_TIERS[0])
        : XP_TIERS[0];

      const lbRef = admin.firestore().collection('leaderboard').doc(userDoc.id);
      batch.set(lbRef, {
        first_name:     u.first_name || '',
        last_initial:   u.last_name ? u.last_name[0].toUpperCase() + '.' : '',
        xp_total:       xp,
        tier:           tier.name,
        current_period: periodId,
        updated_at:     admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });

      written++;
      opsInBatch++;

      if (opsInBatch >= batchSize) {
        await batch.commit();
        batch = admin.firestore().batch();
        opsInBatch = 0;
      }
    }

    if (opsInBatch > 0) await batch.commit();

    res.status(200).json({
      success: true,
      message: `Backfill complete. ${written} users written to leaderboard, ${skipped} admins skipped. Run backfillFoundationCompletionFlags first (if not already done) so tiers reflect actual Foundation completion, then backfillCurrentPeriodStats to populate this month's XP/commission numbers.`,
    });
  } catch (error) {
    console.error('[backfillLeaderboard]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// BACKFILL & RESTRICT FOUNDATION ACCESS BASED ON CONFIRMED PAYMENTS
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillPastEnrollments = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) { res.status(403).send('Forbidden'); return; }

  const db = admin.firestore();
  try {
    // 1. Gather all confirmed/approved payments
    const paymentsSnap = await db.collection('payments')
      .where('status', 'in', ['confirmed', 'approved'])
      .get();

    const paidUsers = new Set();
    const paidCareerUsers = new Set();
    const paidFoundationUsers = new Set();
    const paidVipUsers = new Set();

    paymentsSnap.docs.forEach((doc) => {
      const p = doc.data();
      const uid = p.user_id;
      if (!uid) return;

      if (p.payment_type === 'vip' || p.tier === 'vip') {
        paidUsers.add(uid);
        paidVipUsers.add(uid);
      } else if (p.course_id === 'foundation' || p.payment_type === 'foundation_enrolment') {
        paidUsers.add(uid);
        paidFoundationUsers.add(uid);
      } else if (p.course_id && p.course_id !== 'foundation' && p.course_id !== 'cbie') {
        // Career track includes Foundation
        paidUsers.add(uid);
        paidCareerUsers.add(uid);
      } else if (p.payment_type === 'enrolment') {
        paidUsers.add(uid);
        if (p.course_id === 'foundation') paidFoundationUsers.add(uid);
        else paidCareerUsers.add(uid);
      }
    });

    // 1b. Include users who have a 100% scholarship / discount enrolment
    const scholarshipEnrols = await db.collection('enrolments')
      .where('course_id', '==', 'foundation')
      .where('discount_percent', '==', 100)
      .get();
    scholarshipEnrols.docs.forEach((doc) => {
      const e = doc.data();
      if (e.user_id) {
        paidUsers.add(e.user_id);
        paidFoundationUsers.add(e.user_id);
      }
    });

    // 2. Add staff, admin, bypass users, and active VIP members
    const usersSnap = await db.collection('users').get();
    const staffOrBypassUsers = new Set();

    usersSnap.docs.forEach((doc) => {
      const u = doc.data();
      const uid = doc.id;
      const isAdmin = u.role === 'admin' || ['super_admin', 'chief_operations', 'course_manager', 'admin', 'tutor'].includes(u.admin_role);
      const isBypass = u.bypass_foundation === true;
      const isPremium = u.is_premium === true;

      if (isAdmin || isBypass || isPremium) {
        paidUsers.add(uid);
        staffOrBypassUsers.add(uid);
      }
    });

    // 3. Scan all enrolments for Foundation
    const enrolmentsSnap = await db.collection('enrolments').get();
    let lockedCount = 0;
    let activePaidCount = 0;
    let careerBackfilledCount = 0;

    let batch = db.batch();
    let opsInBatch = 0;

    const commitBatchIfNeeded = async (force = false) => {
      if (opsInBatch >= 400 || (force && opsInBatch > 0)) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    };

    // First: enforce locks on unpaid foundation enrolments and active status on paid ones
    for (const doc of enrolmentsSnap.docs) {
      const e = doc.data();
      const eid = doc.id;
      const cid = e.course_id;

      if (cid === 'foundation' || eid.endsWith('_foundation')) {
        const uid = e.user_id;
        const isAuthorized = paidUsers.has(uid);

        if (isAuthorized) {
          // User has paid or is authorized — keep/set active or completed
          activePaidCount++;
          if (e.status !== 'active' && e.status !== 'completed') {
            batch.update(doc.ref, {
              status: 'active',
              updated_at: admin.firestore.FieldValue.serverTimestamp()
            });
            opsInBatch++;
            await commitBatchIfNeeded();
          }
        } else {
          // User has NOT paid for Foundation — lock their enrolment!
          if (e.status !== 'locked') {
            batch.update(doc.ref, {
              status: 'locked',
              locked_reason: 'unpaid_subsidized_course',
              updated_at: admin.firestore.FieldValue.serverTimestamp()
            });
            opsInBatch++;
            await commitBatchIfNeeded();
          }
          lockedCount++;
        }
      }
    }

    // Second: for any user who paid for a Career Track that includes Foundation, ensure they have their active Foundation enrolment
    for (const uid of paidCareerUsers) {
      const fEnrolId = `${uid}_foundation`;
      const fRef = db.collection('enrolments').doc(fEnrolId);
      const fSnap = await fRef.get();

      if (!fSnap.exists) {
        batch.set(fRef, {
          user_id: uid,
          course_id: 'foundation',
          course_title: 'Blockchain & Cryptocurrency Foundation',
          tier: 'foundation',
          status: 'active',
          progress_pct: 0,
          granted_via: 'career_track_payment',
          enrolled_at: admin.firestore.FieldValue.serverTimestamp(),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
        opsInBatch++;
        careerBackfilledCount++;
        await commitBatchIfNeeded();
      } else if (fSnap.data().status === 'locked') {
        batch.update(fRef, {
          status: 'active',
          granted_via: 'career_track_payment',
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
        opsInBatch++;
        await commitBatchIfNeeded();
      }
    }

    // Also check if any users were marked career_enrolled: true without any confirmed payment or admin status, and fix them
    let revokedCareerEnrolledCount = 0;
    for (const doc of usersSnap.docs) {
      const u = doc.data();
      const uid = doc.id;
      const isAdmin = u.role === 'admin' || ['super_admin', 'chief_operations', 'course_manager', 'admin', 'tutor'].includes(u.admin_role);
      
      if (u.career_enrolled === true && !paidCareerUsers.has(uid) && !isAdmin) {
        batch.update(doc.ref, {
          career_enrolled: false,
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
        opsInBatch++;
        revokedCareerEnrolledCount++;
        await commitBatchIfNeeded();
      }
    }

    await commitBatchIfNeeded(true);

    res.status(200).json({
      success: true,
      message: `Foundation backfill complete. Identified ${paidUsers.size} authorized/paid users. Restricted/locked ${lockedCount} unpaid enrolments. Maintained/activated ${activePaidCount} paid foundation enrolments. Granted foundation to ${careerBackfilledCount} career track students. Revoked unearned career_enrolled on ${revokedCareerEnrolledCount} users.`,
      stats: {
        totalConfirmedPayments: paymentsSnap.size,
        paidFoundationUsers: paidFoundationUsers.size,
        paidCareerUsers: paidCareerUsers.size,
        paidVipUsers: paidVipUsers.size,
        staffOrBypassUsers: staffOrBypassUsers.size,
        totalAuthorizedUsers: paidUsers.size,
        lockedCount,
        activePaidCount,
        careerBackfilledCount,
        revokedCareerEnrolledCount
      }
    });
  } catch (err) {
    console.error('Error in backfillPastEnrollments:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME BACKFILL — PAST COMMISSIONS
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillPastCommissions = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  const db = admin.firestore();
  
  try {
    const paymentsSnap = await db.collection('payments').where('status', '==', 'confirmed').get();
    
    if (paymentsSnap.empty) {
      res.status(200).json({ success: true, message: 'No confirmed payments found.' });
      return;
    }

    let processedCount = 0;
    let skippedCount = 0;
    let batch = db.batch();
    let opsInBatch = 0;

    const commitBatchIfNeeded = async (force = false) => {
      if (opsInBatch >= 400 || (force && opsInBatch > 0)) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    };

    for (const paymentDoc of paymentsSnap.docs) {
      const paymentData = paymentDoc.data();
      const paymentId = paymentDoc.id;

      if (!paymentData.user_id || !paymentData.amount) {
        skippedCount++;
        continue;
      }

      if (paymentData.payment_type !== 'enrolment') {
        skippedCount++;
        continue;
      }

      const refSnap = await db.collection('referrals')
        .where('referred_user_id', '==', paymentData.user_id)
        .limit(1)
        .get();

      if (refSnap.empty) {
        skippedCount++; 
        continue;
      }

      const referralDoc = refSnap.docs[0];
      const referralData = referralDoc.data();

      if (referralData.commission_paid || !referralData.referrer_code) {
        skippedCount++;
        continue;
      }

      const referrerSnap = await db.collection('users')
        .where('referral_code', '==', referralData.referrer_code)
        .limit(1)
        .get();

      if (referrerSnap.empty) {
        skippedCount++;
        continue;
      }

      const referrerDoc = referrerSnap.docs[0];
      const referrerData = referrerDoc.data();
      const referrerUid = referrerDoc.id;

      const rateInfo = getAffiliateRate(referrerData);
      let directTier = rateInfo.tier;
      let directRate = rateInfo.rate;

      if (directTier === 1) {
        const qualifiedSnap = await db.collection('referrals')
          .where('referrer_code', '==', referrerData.referral_code)
          .where('foundation_complete', '==', true)
          .where('career_enrolled', '==', true)
          .get();

        if (qualifiedSnap.size >= 10) {
          directTier = 2;
          directRate = 0.15;
        }
      }

      const directPayout = Math.round(paymentData.amount * directRate);
      const isLocked = directTier === 1 && referrerData.foundation_completed !== true;

      const directCommRef = db.collection('commissions').doc();
      batch.set(directCommRef, {
        user_id: referrerUid,
        referred_user_id: paymentData.user_id,
        payment_id: paymentId,
        course_id: paymentData.course_id,
        amount: directPayout,
        commission_type: 'direct',
        tier_applied: directTier,
        payout_locked: isLocked,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });
      opsInBatch++;

      batch.update(referralDoc.ref, {
        commission_amount: directPayout,
        commission_paid: true,
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });
      opsInBatch++;

    const referrerUpdate = {
      wallet_balance: admin.firestore.FieldValue.increment(directPayout)
    };
    
    if (directTier === 2 && (referrerData.affiliate_level || 1) < 2) {
      referrerUpdate.affiliate_level = 2;
    }

    batch.update(referrerDoc.ref, referrerUpdate);
      opsInBatch++;

      const indirectRefSnap = await db.collection('referrals')
        .where('referred_user_id', '==', referrerUid)
        .limit(1)
        .get();

      if (!indirectRefSnap.empty) {
        const indirectReferralData = indirectRefSnap.docs[0].data();
        if (indirectReferralData.referrer_code) {
          const grandReferrerSnap = await db.collection('users')
            .where('referral_code', '==', indirectReferralData.referrer_code)
            .limit(1)
            .get();

          if (!grandReferrerSnap.empty) {
            const grandReferrerDoc = grandReferrerSnap.docs[0];
            const grandReferrerData = grandReferrerDoc.data();
            const grandReferrerUid = grandReferrerDoc.id;

            if (grandReferrerData.affiliate_level === 3 || grandReferrerData.is_ambassador === true) {
              const indirectRate = 0.05;
              const indirectPayout = Math.round(paymentData.amount * indirectRate);

              const indirectCommRef = db.collection('commissions').doc();
              batch.set(indirectCommRef, {
                user_id: grandReferrerUid,
                referred_user_id: paymentData.user_id,
                intermediate_referrer_id: referrerUid,
                payment_id: paymentId,
                course_id: paymentData.course_id,
                amount: indirectPayout,
                commission_type: 'indirect',
                created_at: admin.firestore.FieldValue.serverTimestamp()
              });
              opsInBatch++;

              batch.update(grandReferrerDoc.ref, {
                wallet_balance: admin.firestore.FieldValue.increment(indirectPayout)
              });
              opsInBatch++;
            }
          }
        }
      }

      processedCount++;
      await commitBatchIfNeeded();
    }

    await commitBatchIfNeeded(true);

    res.status(200).json({
      success: true,
      message: `Backfill complete. Processed ${processedCount} past referral commissions. Skipped ${skippedCount} payments (not referred, or already paid).`,
    });

  } catch (error) {
    console.error('[backfillPastCommissions]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// GET VIDEO URL 
// ═══════════════════════════════════════════════════════════════════════════
exports.getVideoUrl = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in to watch this video.');
  }
  const uid = request.auth.uid;
  const sessionId = request.data.sessionId;
  if (!sessionId || typeof sessionId !== 'string') {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }

  const sessionSnap = await admin.firestore().collection('sessions').doc(sessionId).get();
  if (!sessionSnap.exists) {
    throw new HttpsError('not-found', 'Session not found.');
  }
  const session = sessionSnap.data();
  if (session.type !== 'video' || !session.video_storage_path) {
    throw new HttpsError('failed-precondition', 'This session has no video content.');
  }

  const courseId = session.course_id;
  const enrolSnap = await admin.firestore()
    .collection('enrolments')
    .where('user_id', '==', uid)
    .where('status', '==', 'active')
    .get();

  const hasDirectEnrolment = enrolSnap.docs.some(d => d.data().course_id === courseId);
  const hasAnyActiveEnrolment = !enrolSnap.empty;
  const isFoundationSession = courseId === 'foundation';

  const userSnap = await admin.firestore().collection('users').doc(uid).get();
  const isAdminUser = userSnap.exists && userSnap.data().role === 'admin';

  const allowed = isAdminUser
    || hasDirectEnrolment
    || (isFoundationSession && hasAnyActiveEnrolment);

  if (!allowed) {
    throw new HttpsError('permission-denied', 'You do not have an active enrolment for this course.');
  }

  try {
    const bucket = admin.storage().bucket();
    const file = bucket.file(session.video_storage_path);
    const [exists] = await file.exists();
    if (!exists) {
      throw new HttpsError('not-found', 'Video file not found in storage.');
    }

    const [url] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 4 * 60 * 60 * 1000,
    });

    return { url, expiresInSeconds: 4 * 60 * 60 };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('[getVideoUrl] Storage error:', error);
    throw new HttpsError('internal', 'Could not generate video URL. Try again shortly.');
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SUBMIT QUIZ ANSWERS (Secure grading, attempts tracking & penalty enforcement)
// ═══════════════════════════════════════════════════════════════════════════
exports.submitQuizAnswers = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in to submit a quiz.');
  }
  const uid = request.auth.uid;
  const sessionId = request.data.sessionId;
  const answers = request.data.answers;

  if (!sessionId || typeof sessionId !== 'string') {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }
  if (!Array.isArray(answers) || answers.some(a => typeof a !== 'number')) {
    throw new HttpsError('invalid-argument', 'answers must be an array of option indices.');
  }

  const db = admin.firestore();
  const sessionRef = db.collection('sessions').doc(sessionId);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    throw new HttpsError('not-found', 'Session not found.');
  }
  const session = sessionSnap.data();
  if (session.type !== 'quiz') {
    throw new HttpsError('failed-precondition', 'This session is not a quiz.');
  }

  const courseId = session.course_id;
  const { allowed, enrolSnap } = await getCourseAccess(db, uid, courseId);

  if (!allowed) {
    throw new HttpsError('permission-denied', 'You do not have an active enrolment for this course.');
  }

  // ── TRACK ATTEMPTS ──
  const submissionId = `${uid}_${sessionId}`;
  const subRef = db.collection('session_submissions').doc(submissionId);
  const subSnap = await subRef.get();
  
  let attempts = 1;
  if (subSnap.exists) {
      const subData = subSnap.data();
      if (subData.passed) {
          throw new HttpsError('failed-precondition', 'You have already passed this exam.');
      }
      attempts = (subData.attempts || 1) + 1;
  }

  const maxAttempts = session.max_attempts || 3;
  if (attempts > maxAttempts) {
      throw new HttpsError('permission-denied', 'You have exhausted your allowed attempts for this exam.');
  }

  // ── GRADING LOGIC ──
  const answerKeySnap = await sessionRef.collection('answer_key').doc('data').get();
  if (!answerKeySnap.exists) {
    throw new HttpsError('not-found', 'Answer key not configured for this quiz.');
  }
  const correctAnswers = answerKeySnap.data().correct_indices;

  if (!Array.isArray(correctAnswers)) {
    throw new HttpsError('internal', 'Answer key is malformed.');
  }
  if (answers.length !== correctAnswers.length) {
    throw new HttpsError('invalid-argument', `Expected ${correctAnswers.length} answers, got ${answers.length}.`);
  }

  const examTopic = session.topic || session.module_topic || (session.title ? session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'blockchain-fundamentals');

  const batch = db.batch();

  let correctCount = 0;
  correctAnswers.forEach((correctIdx, i) => {
    if (answers[i] === correctIdx) {
      correctCount++;
    } else {
      // Bridge standard exam failed questions to quiz_attempts for AI personalization
      const attemptRef = db.collection('quiz_attempts').doc();
      batch.set(attemptRef, {
        student_id: uid,
        topic: examTopic,
        correct: false,
        created_at: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  });
  const totalQuestions = correctAnswers.length;
  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const passThreshold = session.passing_score || session.pass_threshold || 70;
  const passed = score >= passThreshold;

  batch.set(subRef, {
    user_id:    uid,
    session_id: sessionId,
    course_id:  courseId || '',
    module_id:  session.module_id || '',
    type:       'quiz',
    score:      score,
    quiz_score: score,
    quiz_answers: answers,
    correct_count: correctCount,
    total_questions: totalQuestions,
    passed: passed,
    attempts: attempts,
    graded_at: admin.firestore.FieldValue.serverTimestamp(),
    updated_at: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });

  let xpAwarded = 0;
  let courseLocked = false;

  if (passed) {
      const moduleId = session.module_id;
      const progressId = `${uid}_${moduleId}`;
      const progressRef = db.collection('module_progress').doc(progressId);
      const progressSnap = await progressRef.get();
      const progressData = progressSnap.exists ? progressSnap.data() : { sessions_completed: {} };

      // Ensure they haven't already received XP for this
      if (!progressData.sessions_completed || !progressData.sessions_completed[sessionId]) {
          const modSessionsSnap = await db.collection('sessions').where('module_id', '==', moduleId).get();
          const totalSessions = modSessionsSnap.size;

          let completedCount = 0;
          const completedMap = progressData.sessions_completed || {};
          completedMap[sessionId] = true;
          Object.keys(completedMap).forEach(k => { if (completedMap[k]) completedCount++; });

          const pct = totalSessions > 0 ? Math.round((completedCount / totalSessions) * 100) : 100;
          const allDone = completedCount >= totalSessions;

          const newProgressData = {
              user_id: uid,
              module_id: moduleId,
              course_id: courseId,
              sessions_completed: completedMap,
              progress_pct: pct,
              updated_at: admin.firestore.FieldValue.serverTimestamp()
          };
          
          if (allDone && !progressData.completed_at) {
              newProgressData.completed_at = admin.firestore.FieldValue.serverTimestamp();
          }

          if (progressSnap.exists) {
              batch.update(progressRef, newProgressData);
          } else {
              newProgressData.created_at = admin.firestore.FieldValue.serverTimestamp();
              batch.set(progressRef, newProgressData);
          }

          batch.update(db.collection('users').doc(uid), {
              xp_total: admin.firestore.FieldValue.increment(5),
              monthly_xp: admin.firestore.FieldValue.increment(5),
              xp_this_period: admin.firestore.FieldValue.increment(5)
          });

          batch.set(db.collection('xp').doc(), {
              user_id: uid,
              xp_earned: 5,
              source: 'session_completion',
              bonus_label: `Exam Passed: ${session.title || sessionId}`,
              claimed_at: admin.firestore.FieldValue.serverTimestamp(),
              streak_day: 0,
              bonus_xp: 0
          });

          xpAwarded = 5;
          recalcEnrolmentProgress(uid, courseId).catch(console.error);
      }
  } else if (!passed && attempts >= maxAttempts) {
      // ── PENALTY: EXHAUSTED ATTEMPTS ──
      if (!enrolSnap.empty) {
          const enrolDocId = enrolSnap.docs[0].id;
          batch.update(db.collection('enrolments').doc(enrolDocId), {
              status: 'failed_needs_repurchase',
              locked_reason: `Failed exam ${maxAttempts} times`,
              updated_at: admin.firestore.FieldValue.serverTimestamp()
          });
          courseLocked = true;
      }
  }

  await batch.commit();

  return { score, passed, correctCount, totalQuestions, passThreshold, xpAwarded, attempts, maxAttempts, courseLocked };
});

// ═══════════════════════════════════════════════════════════════════════════
// MIGRATE TO READABLE IDS
// ═══════════════════════════════════════════════════════════════════════════
exports.migrateToReadableIds = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET; 
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  function toSlug(str) {
    return (str || '').toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 60);
  }

  function isAutoId(id) {
    return /^[A-Za-z0-9]{20}$/.test(id);
  }

  const db = admin.firestore();
  const results = { courses: [], modules: [], sessions: [], errors: [] };

  try {
    const coursesSnap = await db.collection('courses').get();
    for (const courseDoc of coursesSnap.docs) {
      if (!isAutoId(courseDoc.id)) {
        results.courses.push({ id: courseDoc.id, action: 'skipped — already readable' });
        continue;
      }
      const d = courseDoc.data();
      let newId;
      if (d.is_foundation) {
        newId = 'foundation';
      } else if (d.tier === 'executive' && d.title?.toLowerCase().includes('cbie')) {
        newId = 'cbie';
      } else {
        newId = toSlug(d.title || courseDoc.id);
      }

      const existing = await db.collection('courses').doc(newId).get();
      if (existing.exists) {
        results.errors.push(`Course collision: ${courseDoc.id} → ${newId} (already exists)`);
        continue;
      }

      await db.collection('courses').doc(newId).set(d);
      await db.collection('courses').doc(courseDoc.id).delete();
      results.courses.push({ oldId: courseDoc.id, newId, action: 'migrated' });
    }

    const modulesSnap = await db.collection('modules').get();
    for (const modDoc of modulesSnap.docs) {
      if (!isAutoId(modDoc.id)) {
        results.modules.push({ id: modDoc.id, action: 'skipped — already readable' });
        continue;
      }
      const d = modDoc.data();

      let courseId = d.course_id;
      if (isAutoId(courseId)) {
        const migrated = results.courses.find(c => c.oldId === courseId);
        if (migrated) courseId = migrated.newId;
      }

      const order = d.order || 1;
      const newId = courseId + '-m' + order + '-' + toSlug(d.title || modDoc.id);

      const updatedData = { ...d, course_id: courseId };

      const existing = await db.collection('modules').doc(newId).get();
      if (existing.exists) {
        results.errors.push(`Module collision: ${modDoc.id} → ${newId}`);
        continue;
      }

      await db.collection('modules').doc(newId).set(updatedData);
      await db.collection('modules').doc(modDoc.id).delete();
      results.modules.push({ oldId: modDoc.id, newId, action: 'migrated' });
    }

    const sessionsSnap = await db.collection('sessions').get();
    for (const sessDoc of sessionsSnap.docs) {
      if (!isAutoId(sessDoc.id)) {
        results.sessions.push({ id: sessDoc.id, action: 'skipped — already readable' });
        continue;
      }
      const d = sessDoc.data();

      let moduleId = d.module_id;
      if (isAutoId(moduleId)) {
        const migrated = results.modules.find(m => m.oldId === moduleId);
        if (migrated) moduleId = migrated.newId;
      }

      let courseId = d.course_id;
      if (isAutoId(courseId)) {
        const migrated = results.courses.find(c => c.oldId === courseId);
        if (migrated) courseId = migrated.newId;
      }

      const order = d.order || 1;
      const newId = moduleId + '-s' + order + '-' + toSlug(d.title || sessDoc.id);
      const updatedData = { ...d, module_id: moduleId, course_id: courseId };

      const existing = await db.collection('sessions').doc(newId).get();
      if (existing.exists) {
        results.errors.push(`Session collision: ${sessDoc.id} → ${newId}`);
        continue;
      }

      await db.collection('sessions').doc(newId).set(updatedData);
      await db.collection('sessions').doc(sessDoc.id).delete();
      results.sessions.push({ oldId: sessDoc.id, newId, action: 'migrated' });
    }

    res.status(200).json({ success: true, results });

  } catch (error) {
    console.error('[migrateToReadableIds]', error);
    res.status(500).json({ success: false, error: error.message, partialResults: results });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// CONTACT MESSAGE NOTIFICATION
// ═══════════════════════════════════════════════════════════════════════════
exports.notifyContactMessage = onDocumentWritten('contact_messages/{msgId}', async (event) => {
  if (event.data.before.exists) return null;
  const msg = event.data.after.data();
  if (!msg) return null;

  const name    = [msg.first_name, msg.last_name].filter(Boolean).join(' ') || 'Unknown';
  const subject = msg.subject || '(no subject)';
  const source  = msg.source  || 'Website';

  try {
    await sendMail({
      to:      'info@node.sofegroup.com',
      replyTo: msg.email,
      subject: `📩 New Contact Message: ${subject}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
          <div style="background:#FF8A00;color:#000;padding:12px 20px;border-radius:8px 8px 0 0;">
            <strong>New Contact Message — Sofe Node</strong>
          </div>
          <div style="background:#f8f9fa;padding:20px;border:1px solid #ddd;border-top:none;border-radius:0 0 8px 8px;">
            <table style="width:100%;border-collapse:collapse;font-size:14px;">
              <tr>
                <td style="padding:6px 0;color:#666;width:120px;vertical-align:top;"><strong>From</strong></td>
                <td style="padding:6px 0;">${name}</td>
              </tr>
              <tr>
                <td style="padding:6px 0;color:#666;vertical-align:top;"><strong>Email</strong></td>
                <td style="padding:6px 0;"><a href="mailto:${msg.email}">${msg.email}</a></td>
              </tr>
              ${msg.user_type ? `<tr>
                <td style="padding:6px 0;color:#666;vertical-align:top;"><strong>I am a</strong></td>
                <td style="padding:6px 0;">${msg.user_type}</td>
              </tr>` : ''}
              <tr>
                <td style="padding:6px 0;color:#666;vertical-align:top;"><strong>Subject</strong></td>
                <td style="padding:6px 0;">${subject}</td>
              </tr>
              <tr>
                <td style="padding:6px 0;color:#666;vertical-align:top;"><strong>Source</strong></td>
                <td style="padding:6px 0;">${source}</td>
              </tr>
            </table>
            <hr style="margin:16px 0;border:none;border-top:1px solid #ddd;"/>
            <p style="color:#666;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:.05em;">Message</p>
            <div style="background:#fff;border:1px solid #ddd;border-radius:6px;padding:14px;font-size:14px;line-height:1.7;white-space:pre-wrap;">${msg.message}</div>
            <div style="margin-top:16px;">
              <a href="mailto:${msg.email}?subject=Re: ${encodeURIComponent(subject)}"
                 style="display:inline-block;background:#1428FF;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:bold;">
                Reply to ${name} →
              </a>
            </div>
          </div>
          <p style="color:#999;font-size:11px;margin-top:12px;text-align:center;">
            Submitted via Sofe Node website · ${new Date().toLocaleDateString('en-NG', {weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})} WAT
          </p>
        </div>
      `
    });

    await sendMail({
      to:      msg.email,
      subject: `We received your message — Sofe Node`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
          <h2 style="color:#FF8A00;">Hey ${msg.first_name || 'there'} 👋</h2>
          <p>Thanks for reaching out to Sofe Node! We've received your message and our team will get back to you within <strong>48 hours</strong>.</p>
          <div style="background:#f8f9fa;border-left:4px solid #FF8A00;padding:14px;margin:20px 0;border-radius:0 6px 6px 0;">
            <p style="margin:0;font-size:13px;color:#555;"><strong>Your message:</strong><br/><em>${msg.message}</em></p>
          </div>
          <p>In the meantime, feel free to:</p>
          <ul style="line-height:2;">
            <li>Join our <a href="https://node.sofegroup.com">community on Sofe Node</a></li>
            <li>Explore the <a href="https://node.sofegroup.com/academy">Academy</a></li>
            <li>Follow us on Twitter/X and Telegram for updates</li>
          </ul>
          <p style="color:#666;font-size:13px;margin-top:24px;">
            The Sofe Node Team<br/>
            <a href="mailto:info@node.sofegroup.com">info@node.sofegroup.com</a>
          </p>
        </div>
      `
    });

  } catch (err) {
    console.error('[notifyContactMessage] Mail send error:', err);
    return null;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// BOUNTY WINNER NOTIFICATION
// ═══════════════════════════════════════════════════════════════════════════
exports.notifyBountyWinner = onDocumentUpdated('bounty_applications/{applicationId}', async (event) => {
  const before = event.data.before.data();
  const after  = event.data.after.data();

  if (before.status === 'winner' || after.status !== 'winner') return null;
  if (!after.user_id) return null;

  try {
    const bountySnap = await admin.firestore().collection('bounties').doc(after.bounty_id).get();
    const bounty = bountySnap.exists ? bountySnap.data() : {};
    const bountyTitle = bounty.title || 'a bounty';
    const prizeNgn  = after.prize_ngn_awarded || 0;
    const prizeXp   = after.prize_xp_awarded  || 0;
    const rankLabel = after.rank_label || 'a winner';

    await admin.firestore().collection('notifications').add({
      user_id:    after.user_id,
      type:       'personal',
      category:   'bounty_won',
      title:      `🏆 You're ${rankLabel === 'a winner' ? 'a winner' : rankLabel}!`,
      message:    `Congratulations! You've been selected as ${rankLabel} for "${bountyTitle}". ${prizeXp > 0 ? `+${prizeXp} XP awarded. ` : ''}${prizeNgn > 0 ? `₦${prizeNgn.toLocaleString('en-NG')} cash prize will be processed.` : ''}`,
      read:       false,
      created_at: admin.firestore.FieldValue.serverTimestamp(),
    });

    if (after.user_email) {
      await sendMail({
        to: after.user_email,
        subject: `🏆 You won ${rankLabel}: ${bountyTitle}!`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <div style="text-align:center;font-size:60px;margin-bottom:12px;">🏆</div>
            <h2 style="text-align:center;color:#FF8A00;">Congratulations, ${after.user_name || 'Sofian'}!</h2>
            <p style="text-align:center;font-size:15px;">You've been selected as <strong>${rankLabel}</strong> for:</p>
            <p style="text-align:center;font-size:20px;font-weight:bold;color:#1428FF;">${bountyTitle}</p>

            <div style="background:linear-gradient(135deg,#FFD700,#FF8A00);border-radius:12px;padding:20px;margin:24px 0;text-align:center;">
              ${prizeXp > 0 ? `<div style="font-size:24px;font-weight:bold;color:#000;">+${prizeXp} XP</div>` : ''}
              ${prizeNgn > 0 ? `<div style="font-size:18px;color:#000;margin-top:4px;">₦${prizeNgn.toLocaleString('en-NG')} cash prize</div>` : ''}
            </div>

            <p style="font-size:14px;color:#555;">Your XP has already been credited to your account. Our team will process your cash prize payout shortly — check your dashboard for updates.</p>

            <a href="https://node.sofegroup.com/dashboard"
               style="display:inline-block;background:#1428FF;color:#fff;padding:14px 28px;text-decoration:none;border-radius:50px;font-weight:bold;margin:20px 0;">
              View Your Dashboard →
            </a>

            <p style="color:#666;font-size:13px;margin-top:24px;">
              Keep up the great work — more bounties are always open on the platform!<br/>
              The Sofe Node Team
            </p>
          </div>
        `
      });
    }

    return null;
  } catch (err) {
    console.error('[notifyBountyWinner]', err);
    return null;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SYNC BOUNTY APPLICANT COUNT
// ═══════════════════════════════════════════════════════════════════════════
exports.syncBountyApplicantCount = onDocumentWritten('bounty_applications/{applicationId}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;

  const bountyId = after?.bounty_id || before?.bounty_id;
  if (!bountyId) return null;

  if (before && after && before.bounty_id === after.bounty_id) return null;

  try {
    const countSnap = await admin.firestore()
      .collection('bounty_applications')
      .where('bounty_id', '==', bountyId)
      .get();

    await admin.firestore().collection('bounties').doc(bountyId).update({
      applicant_count: countSnap.size,
    });
  } catch (err) {
    console.error('[syncBountyApplicantCount]', err);
  }
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME BACKFILL — BOUNTY APPLICANT COUNTS
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillBountyApplicantCounts = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  try {
    const bountiesSnap = await admin.firestore().collection('bounties').get();
    const results = [];

    for (const bountyDoc of bountiesSnap.docs) {
      const appsSnap = await admin.firestore()
        .collection('bounty_applications')
        .where('bounty_id', '==', bountyDoc.id)
        .get();

      const realCount = appsSnap.size;
      const storedCount = bountyDoc.data().applicant_count || 0;

      if (realCount !== storedCount) {
        await bountyDoc.ref.update({ applicant_count: realCount });
        results.push({ bountyId: bountyDoc.id, title: bountyDoc.data().title || '(untitled)', before: storedCount, after: realCount, fixed: true });
      } else {
        results.push({ bountyId: bountyDoc.id, title: bountyDoc.data().title || '(untitled)', count: realCount, fixed: false });
      }
    }

    const fixedCount = results.filter(r => r.fixed).length;
    res.status(200).json({
      success: true,
      message: `Backfill complete. ${fixedCount} bounty(ies) had drifted counts and were corrected.`,
      results,
    });
  } catch (error) {
    console.error('[backfillBountyApplicantCounts]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME BACKFILL — FOUNDATION COMPLETION FLAG
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillFoundationCompletionFlags = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  const db = admin.firestore();

  try {
    const coursesSnap = await db.collection('courses').where('is_foundation', '==', true).get();
    if (coursesSnap.empty) {
      res.status(404).json({ success: false, error: 'No course found with is_foundation === true.' });
      return;
    }
    const foundationCourseIds = coursesSnap.docs.map(d => d.id);

    let completedUserIds = new Set();
    for (const courseId of foundationCourseIds) {
      const enrolSnap = await db.collection('enrolments')
        .where('course_id', '==', courseId)
        .where('status', '==', 'completed')
        .get();
      enrolSnap.docs.forEach(d => {
        const uid = d.data().user_id;
        if (uid) completedUserIds.add(uid);
      });
    }

    if (completedUserIds.size === 0) {
      res.status(200).json({ success: true, message: 'No completed Foundation enrolments found — nothing to backfill.' });
      return;
    }

    let written = 0;
    let alreadySet = 0;
    let batch = db.batch();
    let opsInBatch = 0;

    for (const uid of completedUserIds) {
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) continue;
      if (userSnap.data().foundation_completed === true) { alreadySet++; continue; }

      batch.update(userSnap.ref, { foundation_completed: true });
      written++;
      opsInBatch++;

      if (opsInBatch >= 400) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    }
    if (opsInBatch > 0) await batch.commit();

    res.status(200).json({
      success: true,
      message: `Backfill complete. ${written} users flagged as foundation_completed, ${alreadySet} already had it set. Each write will trigger syncLeaderboard to recompute their tier correctly.`,
    });
  } catch (error) {
    console.error('[backfillFoundationCompletionFlags]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// TEST ARCHIVE (manual, non-destructive)
// ═══════════════════════════════════════════════════════════════════════════
exports.createTestArchive = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  const periodId = req.query.period;
  if (!periodId || !/^\d{4}-\d{2}$/.test(periodId)) {
    res.status(400).send('Provide a valid period query param, e.g. ?period=2026-06');
    return;
  }

  const db = admin.firestore();
  const [year, month] = periodId.split('-').map(Number);
  const periodLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  try {
    const lbSnap = await db.collection('leaderboard').get();
    if (lbSnap.empty) {
      res.status(200).json({ success: true, message: 'No live leaderboard entries found — nothing to archive.' });
      return;
    }

    await db.collection('leaderboard_archive').doc(periodId).set({
      period_id: periodId,
      period_label: periodLabel,
      archived_at: admin.firestore.FieldValue.serverTimestamp(),
      entry_count: lbSnap.size,
      is_test_archive: true, 
    });

    let batch = db.batch();
    let opsInBatch = 0;
    let archived = 0;

    for (const doc of lbSnap.docs) {
      const d = doc.data();
      const archiveRef = db.collection('leaderboard_archive').doc(periodId)
        .collection('entries').doc(doc.id);
      batch.set(archiveRef, {
        first_name:               d.first_name || '',
        last_initial:             d.last_initial || '',
        tier:                     d.tier || 'Genesis Scout',
        xp_this_period:           d.xp_this_period || 0,
        commission_this_period:   d.commission_this_period || 0,
        validated_referrals_this_period: d.validated_referrals_this_period || 0,
      });
      opsInBatch++;
      archived++;

      if (opsInBatch >= 400) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    }
    if (opsInBatch > 0) await batch.commit();

    res.status(200).json({
      success: true,
      message: `Test archive created for ${periodLabel} (${periodId}) with ${archived} entries, snapshotted from current live data. Live leaderboard was NOT reset — this is a preview copy only.`,
    });
  } catch (error) {
    console.error('[createTestArchive]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// BACKFILL HISTORICAL PERIOD (real data, not a snapshot)
// ═══════════════════════════════════════════════════════════════════════════
exports.backfillHistoricalPeriod = onRequest(async (req, res) => {
  const expectedSecret = process.env.BACKFILL_SECRET;
  if (!expectedSecret || req.query.secret !== expectedSecret) {
    res.status(403).send('Forbidden');
    return;
  }

  const periodId = req.query.period;
  if (!periodId || !/^\d{4}-\d{2}$/.test(periodId)) {
    res.status(400).send('Provide a valid period query param, e.g. ?period=2026-06');
    return;
  }

  const db = admin.firestore();
  const [year, month] = periodId.split('-').map(Number);
  const periodStartUTC = new Date(Date.UTC(year, month - 1, 1, -1, 0, 0));      
  const periodEndUTC   = new Date(Date.UTC(year, month, 1, -1, 0, 0));          
  const periodLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  try {
    const xpSnap = await db.collection('xp')
      .where('claimed_at', '>=', periodStartUTC)
      .where('claimed_at', '<', periodEndUTC)
      .get();

    const xpByUser = {};
    xpSnap.docs.forEach(d => {
      const x = d.data();
      if (!x.user_id) return;
      xpByUser[x.user_id] = (xpByUser[x.user_id] || 0) + (Number(x.xp_earned) || 0);
    });

    const commSnap = await db.collection('commissions')
      .where('created_at', '>=', periodStartUTC)
      .where('created_at', '<', periodEndUTC)
      .get();

    const commByUser = {};
    commSnap.docs.forEach(d => {
      const c = d.data();
      if (!c.user_id) return;
      commByUser[c.user_id] = (commByUser[c.user_id] || 0) + (Number(c.amount) || 0);
    });

    const allUids = new Set([...Object.keys(xpByUser), ...Object.keys(commByUser)]);

    if (allUids.size === 0) {
      res.status(200).json({
        success: true,
        message: `No xp or commission records found with timestamps inside ${periodLabel}. Nothing to archive.`,
      });
      return;
    }

    const existingEntriesSnap = await db.collection('leaderboard_archive').doc(periodId).collection('entries').get();
    if (!existingEntriesSnap.empty) {
      let clearBatch = db.batch();
      let clearOps = 0;
      for (const doc of existingEntriesSnap.docs) {
        clearBatch.delete(doc.ref);
        clearOps++;
        if (clearOps >= 400) {
          await clearBatch.commit();
          clearBatch = db.batch();
          clearOps = 0;
        }
      }
      if (clearOps > 0) await clearBatch.commit();
    }

    const userDocs = await Promise.all(
      Array.from(allUids).map(uid => db.collection('users').doc(uid).get())
    );
    const userDataByUid = {};
    userDocs.forEach(snap => { if (snap.exists) userDataByUid[snap.id] = snap.data(); });

    await db.collection('leaderboard_archive').doc(periodId).set({
      period_id: periodId,
      period_label: periodLabel,
      archived_at: admin.firestore.FieldValue.serverTimestamp(),
      entry_count: allUids.size,
      is_test_archive: false,
      reconstructed_from_real_data: true,
    });

    let batch = db.batch();
    let opsInBatch = 0;
    let written = 0;

    for (const uid of allUids) {
      const u = userDataByUid[uid] || {};
      const archiveRef = db.collection('leaderboard_archive').doc(periodId).collection('entries').doc(uid);
      batch.set(archiveRef, {
        first_name:   u.first_name || '',
        last_initial: u.last_name ? u.last_name[0].toUpperCase() + '.' : '',
        tier:         u.tier || 'Genesis Scout', 
        xp_this_period:           xpByUser[uid] || 0,
        commission_this_period:   commByUser[uid] || 0,
        validated_referrals_this_period: 0, 
      });
      written++;
      opsInBatch++;
      if (opsInBatch >= 400) {
        await batch.commit();
        batch = db.batch();
        opsInBatch = 0;
      }
    }
    if (opsInBatch > 0) await batch.commit();

    res.status(200).json({
      success: true,
      message: `Reconstructed REAL ${periodLabel} leaderboard from ${xpSnap.size} xp records and ${commSnap.size} commission records. ${written} users written to leaderboard_archive/${periodId}. Validated referrals could not be reconstructed for this period (no historical timestamp existed before the leaderboard system went live) and are set to 0.`,
      period: periodId,
    });
  } catch (error) {
    console.error('[backfillHistoricalPeriod]', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SEND ADMIN NOTIFICATION
// ═══════════════════════════════════════════════════════════════════════════

const XP_TIER_ORDER = ['Genesis Scout', 'Validator', 'Crypto Knight', 'Chain Architect', 'Node Operator', 'Node Sovereign'];

exports.sendAdminNotification = onCall({ timeoutSeconds: 300, memory: '256MiB' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerUid = request.auth.uid;
  const callerSnap = await admin.firestore().collection('users').doc(callerUid).get();
  const callerData = callerSnap.exists ? callerSnap.data() : {};
  const allowedNotifRoles = [
    'super_admin',
    'chief_operations',
    'community_manager',
    'Community_Manager',
    'managing_editor',
    'social_media_manager',
    'admin',
  ];
  const isAuthorized =
    (callerData.role === 'admin' && (!callerData.admin_role || allowedNotifRoles.includes(callerData.admin_role))) ||
    allowedNotifRoles.includes(callerData.admin_role);
  if (!isAuthorized) {
    throw new HttpsError('permission-denied', 'Not authorized to send notifications.');
  }

  const { title, message, type, link, target, course_id, min_tier, node, deliver_in_app, deliver_email, publish_to_blog } = request.data;

  if (!title || !message) {
    throw new HttpsError('invalid-argument', 'Title and message are required.');
  }
  if (!deliver_in_app && !deliver_email) {
    throw new HttpsError('invalid-argument', 'Select at least one delivery method.');
  }
  if (!['all', 'course', 'tier', 'node'].includes(target)) {
    throw new HttpsError('invalid-argument', 'Invalid target audience.');
  }

  const db = admin.firestore();
  const notifType = type || 'announcement';
  let resolvedLink = String(link || '').trim() || null;
  let publishedBlogSlug = null;

  if (target === 'all' && notifType === 'announcement') {
    const shouldPublishToBlog =
      publish_to_blog !== false &&
      (!resolvedLink || resolvedLink === '/blog' || resolvedLink.startsWith('/blog?'));
    if (shouldPublishToBlog) {
      const baseSlug = String(title)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 72) || 'announcement';
      const annSlug = `${baseSlug}-${Date.now().toString(36)}`;
      const escHtml = (s) =>
        String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      const paras = String(message)
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p>${escHtml(p).replace(/\n/g, '<br/>')}</p>`)
        .join('\n');
      const annHtml = `${paras}\n<p>Explore <a href="/academy">Sofe Node Academy</a> or return to your <a href="/dashboard">Sofian Dashboard</a>.</p>`;
      const excerpt = String(message).replace(/\s+/g, ' ').trim().slice(0, 190);
      await db.collection('blog').doc(annSlug).set({
        id: annSlug,
        slug: annSlug,
        title: String(title).trim(),
        excerpt,
        snippet: excerpt,
        category: 'announcements',
        format: 'breaking_news',
        contentHtml: annHtml,
        author: 'Sofe Node Team',
        author_id: 'sofe-research',
        author_role: 'Official Platform Announcement',
        author_uid: callerUid,
        tags: ['Announcement', 'Sofe Node'],
        status: 'published',
        auto_notify: false,
        notified_at: admin.firestore.FieldValue.serverTimestamp(),
        published_at: admin.firestore.FieldValue.serverTimestamp(),
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
        word_count: String(message).trim().split(/\s+/).filter(Boolean).length,
        read_time: '1 min read',
      });
      resolvedLink = `/blog/${annSlug}`;
      publishedBlogSlug = annSlug;
    } else if (!resolvedLink) {
      resolvedLink = '/blog?category=announcements';
    }
  }

  async function resolveRecipients() {
    if (target === 'course') {
      if (!course_id) throw new HttpsError('invalid-argument', 'course_id is required for course targeting.');
      const enrolSnap = await db.collection('enrolments')
        .where('course_id', '==', course_id)
        .where('status', '==', 'active')
        .get();
      const uids = [...new Set(enrolSnap.docs.map(d => d.data().user_id).filter(Boolean))];
      const userDocs = await Promise.all(uids.map(u => db.collection('users').doc(u).get()));
      return userDocs.filter(d => d.exists).map(d => ({ uid: d.id, email: d.data().email, name: d.data().first_name || '' }));
    }

    if (target === 'tier') {
      if (!min_tier || !XP_TIER_ORDER.includes(min_tier)) {
        throw new HttpsError('invalid-argument', 'Valid min_tier is required for tier targeting.');
      }
      const minIndex = XP_TIER_ORDER.indexOf(min_tier);
      const qualifyingTiers = XP_TIER_ORDER.slice(minIndex); 
      const lbSnap = await db.collection('leaderboard').where('tier', 'in', qualifyingTiers).get();
      const uids = lbSnap.docs.map(d => d.id);
      const userDocs = await Promise.all(uids.map(u => db.collection('users').doc(u).get()));
      return userDocs.filter(d => d.exists).map(d => ({ uid: d.id, email: d.data().email, name: d.data().first_name || '' }));
    }

    if (target === 'node') {
      if (!node) throw new HttpsError('invalid-argument', 'node is required for node targeting.');
      const usersSnap = await db.collection('users').where('node', '==', node).get();
      return usersSnap.docs.map(d => ({ uid: d.id, email: d.data().email, name: d.data().first_name || '' }));
    }

    const usersSnap = await db.collection('users').where('role', '==', 'student').get();
    return usersSnap.docs.map(d => ({ uid: d.id, email: d.data().email, name: d.data().first_name || '' }));
  }

  let inAppCount = 0;
  let emailCount = 0;
  let recipients = [];

  if (deliver_in_app) {
    if (target === 'all') {
      await db.collection('notifications').add({
        title, message,
        type: 'broadcast',      
        category: notifType,    
        link: resolvedLink,
        blog_slug: publishedBlogSlug || null,
        user_id: null,          
        sent_by: callerUid,
        created_at: admin.firestore.FieldValue.serverTimestamp(),
      });
      inAppCount = 'all students'; 
    } else {
      recipients = await resolveRecipients();
      let batch = db.batch();
      let ops = 0;
      for (const r of recipients) {
        const ref = db.collection('notifications').doc();
        batch.set(ref, {
          title, message,
          type: 'personal',       
          category: notifType,    
          link: resolvedLink,
          user_id: r.uid,
          read: false,
          sent_by: callerUid,
          created_at: admin.firestore.FieldValue.serverTimestamp(),
        });
        ops++;
        inAppCount++;
        if (ops >= 400) {
          await batch.commit();
          batch = db.batch();
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
    }
  }

  if (deliver_email) {
    if (recipients.length === 0) {
      recipients = await resolveRecipients();
    }
    const emailable = recipients.filter(r => !!r.email);
    const CHUNK_SIZE = 25;
    for (let i = 0; i < emailable.length; i += CHUNK_SIZE) {
      const chunk = emailable.slice(i, i + CHUNK_SIZE);
      const results = await Promise.allSettled(chunk.map(r => sendMail({
        to: r.email,
        subject: title,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <h2 style="color:#FF8A00;">${title}</h2>
            <p style="font-size:15px;line-height:1.7;white-space:pre-wrap;">${message}</p>
            ${resolvedLink ? `<a href="https://node.sofegroup.com${resolvedLink}" style="display:inline-block;background:#1428FF;color:#fff;padding:12px 24px;text-decoration:none;border-radius:50px;font-weight:bold;margin-top:16px;">View →</a>` : ''}
            <p style="color:#666;font-size:12px;margin-top:32px;">Sofe Node · <a href="https://node.sofegroup.com/dashboard">Go to your dashboard</a></p>
          </div>
        `
      })));
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          emailCount++;
        } else {
          console.error(`[sendAdminNotification] Email failed for ${chunk[idx].email}:`, res.reason);
        }
      });
    }
  }

  return { success: true, inAppCount, emailCount, recipientCount: recipients.length, link: resolvedLink, blogSlug: publishedBlogSlug };
});

// ═══════════════════════════════════════════════════════════════════════════
// AUTO-NOTIFY USERS WHEN A BLOG POST / ANNOUNCEMENT IS PUBLISHED
// ═══════════════════════════════════════════════════════════════════════════
exports.notifyOnBlogPublished = onDocumentWritten('blog/{postId}', async (event) => {
  const after = event.data?.after?.data();
  if (!after || after.status !== 'published' || after.auto_notify === false || after.notified_at) {
    return null;
  }

  const db = admin.firestore();
  const blogRef = event.data.after.ref;
  await db.runTransaction(async (tx) => {
    const freshSnap = await tx.get(blogRef);
    if (!freshSnap.exists) return;
    const fresh = freshSnap.data() || {};
    if (fresh.status !== 'published' || fresh.auto_notify === false || fresh.notified_at) return;

    const postSlug = fresh.slug || event.params.postId;
    const isAnnouncement = fresh.category === 'announcements';
    const notifRef = db.collection('notifications').doc();

    tx.set(notifRef, {
      title: isAnnouncement ? `📢 ${fresh.title}` : `📰 New on Sofe Node Blog: ${fresh.title}`,
      message: String(fresh.excerpt || fresh.snippet || 'Tap to read the full update on the Sofe Node Blog.').slice(0, 220),
      type: 'broadcast',
      category: isAnnouncement ? 'announcement' : 'blog_post',
      link: `/blog/${postSlug}`,
      blog_slug: postSlug,
      user_id: null,
      sent_by: fresh.author_uid || 'system',
      created_at: admin.firestore.FieldValue.serverTimestamp(),
    });

    tx.set(blogRef, {
      notified_at: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  });

  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// JOIN CHAPTER REDIRECT
// ═══════════════════════════════════════════════════════════════════════════

exports.joinChapterRedirect = onRequest(async (req, res) => {
  const parts = req.path.split('/').filter(Boolean); 
  const slug = (parts[1] || '').toLowerCase().trim();

  function renderPage({ title, message, redirectUrl, isError }) {
    const safeUrl = redirectUrl ? redirectUrl.replace(/"/g, '&quot;') : null;
    res.set('Content-Type', 'text/html');
    res.status(isError ? 404 : 200).send(`
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
${safeUrl ? `<meta http-equiv="refresh" content="1.5;url=${safeUrl}"/>` : ''}
<title>${title} — Sofe Node</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #07090f; color: #e8eaf2; font-family: 'Poppins', Arial, sans-serif;
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    text-align: center; padding: 2rem;
  }
  .card { max-width: 420px; }
  .logo { font-size: 1.3rem; font-weight: 800; margin-bottom: 2rem; }
  .logo span:first-child { color: #FF8A00; }
  .logo span:last-child { color: #1428FF; }
  .spinner {
    width: 40px; height: 40px; border: 3px solid rgba(255,255,255,.1);
    border-top-color: #1428FF; border-radius: 50%;
    animation: spin .8s linear infinite; margin: 0 auto 1.5rem;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  h1 { font-size: 1.1rem; font-weight: 700; margin-bottom: .6rem; }
  p { font-size: .85rem; color: rgba(200,215,240,.6); line-height: 1.6; }
  a.manual-link {
    display: inline-block; margin-top: 1.5rem; color: #FF8A00;
    text-decoration: none; font-size: .8rem; font-weight: 600;
  }
  a.back-link {
    display: inline-block; margin-top: 1.5rem; background: #1428FF; color: #fff;
    text-decoration: none; font-size: .8rem; font-weight: 700;
    padding: .7rem 1.5rem; border-radius: 50px;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="logo"><span>◈ Sofe</span> <span>Node</span></div>
    ${!isError ? '<div class="spinner"></div>' : ''}
    <h1>${title}</h1>
    <p>${message}</p>
    ${safeUrl ? `<a class="manual-link" href="${safeUrl}">Tap here if you're not redirected →</a>` : ''}
    ${isError ? `<a class="back-link" href="https://node.sofegroup.com">Go to Sofe Node →</a>` : ''}
  </div>
  ${safeUrl ? `<script>setTimeout(function(){ window.location.href = "${safeUrl}"; }, 1500);</script>` : ''}
</body>
</html>
    `);
  }

  if (!slug) {
    renderPage({
      title: 'Chapter not found',
      message: "We couldn't find a chapter link at this address. Double-check the link, or head to Sofe Node to find your chapter.",
      isError: true,
    });
    return;
  }

  try {
    const chapterSnap = await admin.firestore().collection('chapters').doc(slug).get();

    if (!chapterSnap.exists || !chapterSnap.data().active || !chapterSnap.data().whatsapp_link) {
      renderPage({
        title: 'Chapter not found',
        message: "This chapter link isn't active right now. Head to Sofe Node to find your chapter.",
        isError: true,
      });
      return;
    }

    const chapter = chapterSnap.data();
    renderPage({
      title: `Redirecting you to ${chapter.name || 'your chapter'}...`,
      message: `Taking you to the ${chapter.name || 'chapter'} WhatsApp group.`,
      redirectUrl: chapter.whatsapp_link,
      isError: false,
    });
  } catch (error) {
    console.error('[joinChapterRedirect]', error);
    renderPage({
      title: 'Something went wrong',
      message: 'Please try again in a moment, or head to Sofe Node directly.',
      isError: true,
    });
  }
});
// ═══════════════════════════════════════════════════════════════════════════
// ASSIGNMENT GRADED XP & PROGRESS SYNC
// ═══════════════════════════════════════════════════════════════════════════
exports.syncAssignmentGradedXP = onDocumentWritten('session_submissions/{submissionId}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after  = event.data.after.exists  ? event.data.after.data()  : null;
  if (!after) return null;

  // Only tutor-graded work. Quiz docs are client-written (rules allow passed:true on create)
  // and already earn XP through markSessionComplete.
  if (!['assignment', 'project'].includes(after.type)) return null;

  const wasPassed = before?.passed === true || before?.status === 'approved';
  const isPassed  = after.passed === true  || after.status === 'approved';

  if (wasPassed || !isPassed) return null;
  if (after.xp_awarded === true) return null;

  const uid = after.user_id;
  const sessionId = after.session_id;
  const courseId = after.course_id;
  const moduleId = after.module_id;
  if (!uid || !sessionId) return null;

  const db = admin.firestore();
  const batch = db.batch();

  // Award 5 XP
  batch.update(db.collection('users').doc(uid), {
    xp_total: admin.firestore.FieldValue.increment(5),
    monthly_xp: admin.firestore.FieldValue.increment(5),
    xp_this_period: admin.firestore.FieldValue.increment(5),
  });

  // Log XP
  batch.set(db.collection('xp').doc(), {
    user_id: uid,
    xp_earned: 5,
    source: 'session_completion',
    bonus_label: `Assignment Approved: ${sessionId}`,
    claimed_at: admin.firestore.FieldValue.serverTimestamp(),
    streak_day: 0,
    bonus_xp: 0,
  });

  // Mark in submission
  batch.update(event.data.after.ref, { xp_awarded: true });

  // Update module_progress if moduleId present
  if (moduleId) {
    const progressRef = db.collection('module_progress').doc(`${uid}_${moduleId}`);
    batch.set(progressRef, {
      user_id: uid,
      module_id: moduleId,
      course_id: courseId || '',
      sessions_completed: { [sessionId]: true },
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  await batch.commit();

  if (courseId) {
    recalcEnrolmentProgress(uid, courseId).catch(console.error);
  }
  return null;
});

// ═══════════════════════════════════════════════════════════════════════════
// ONE-TIME LEADERBOARD REPAIR & SYNC ENDPOINT
// Synchronizes every registered user to the leaderboard collection, repairs any
// negative period XP, updates public showcase fields, and ensures rank parity.
// ═══════════════════════════════════════════════════════════════════════════
exports.repairLeaderboard = onRequest({ timeoutSeconds: 300, memory: '512MiB', cors: true }, async (req, res) => {
  const db = admin.firestore();
  const periodId = getCurrentPeriodId();

  try {
    const usersSnap = await db.collection('users').get();
    const lbSnap = await db.collection('leaderboard').get();
    const lbMap = {};
    lbSnap.docs.forEach((d) => { lbMap[d.id] = d.data(); });

    // Aggregate true transaction totals from collection 'xp'
    const xpSnap = await db.collection('xp').get();
    const now = new Date();
    const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const xpByUserAllTime = {};
    const xpByUserCurrentPeriod = {};

    xpSnap.docs.forEach(d => {
      const data = d.data();
      const uid = data.user_id;
      if (!uid) return;
      const earned = Number(data.xp_earned || 0);
      xpByUserAllTime[uid] = (xpByUserAllTime[uid] || 0) + earned;

      let claimedDate = null;
      if (data.claimed_at) {
        if (data.claimed_at.toDate) claimedDate = data.claimed_at.toDate();
        else if (data.claimed_at._seconds) claimedDate = new Date(data.claimed_at._seconds * 1000);
        else claimedDate = new Date(data.claimed_at);
      }
      if (claimedDate && claimedDate >= startOfCurrentMonth) {
        xpByUserCurrentPeriod[uid] = (xpByUserCurrentPeriod[uid] || 0) + earned;
      }
    });

    let batch = db.batch();
    let ops = 0;
    let repaired = 0;

    const XP_TIERS = [
      { name: 'Genesis Scout', min: 0 },
      { name: 'Validator', min: 500 },
      { name: 'Crypto Knight', min: 1500 },
      { name: 'Chain Architect', min: 4000 },
      { name: 'Node Operator', min: 8000 },
      { name: 'Node Sovereign', min: 15000 },
    ];

    for (const doc of usersSnap.docs) {
      const u = doc.data() || {};
      const lb = lbMap[doc.id] || {};

      const fromLogsAll = xpByUserAllTime[doc.id] || 0;
      const fromLogsPeriod = xpByUserCurrentPeriod[doc.id] || 0;

      const xpTotal = Math.max(0, Number(u.xp_total ?? u.total_xp ?? u.xp ?? 0), Number(lb.xp_total ?? 0), fromLogsAll);
      let periodXp = Math.max(0, Number(u.xp_this_period ?? u.monthly_xp ?? 0), Number(lb.xp_this_period ?? 0), fromLogsPeriod);

      const winsCount = Math.max(
        0,
        Number(u.leaderboardWinsCount || u.leaderboard_wins_count || 0),
        Number(lb.leaderboardWinsCount || lb.leaderboard_wins_count || 0)
      );

      const tier = (u.foundation_completed === true)
        ? ([...XP_TIERS].reverse().find((t) => xpTotal >= t.min) || XP_TIERS[0])
        : XP_TIERS[0];

      const firstName = (u.first_name || lb.first_name || '').trim();
      const lastName = (u.last_name || lb.last_name || '').trim();
      const lastInitial = lastName ? `${lastName.charAt(0).toUpperCase()}.` : (lb.last_initial || '');

      const lbRef = db.collection('leaderboard').doc(doc.id);
      batch.set(lbRef, {
        first_name: firstName,
        last_name: lastName,
        last_initial: lastInitial,
        username: u.username || (u.referral_code ? u.referral_code.toLowerCase() : ''),
        referral_code: u.referral_code || '',
        bio: u.bio || '',
        node_label: u.node_label || u.chapter_name || u.node || 'Sofe Node UNN',
        xp_total: xpTotal,
        xp_this_period: periodXp,
        tier: tier.name,
        current_period: periodId,
        daily_streak: Number(u.daily_streak) || 0,
        average_score: Number(u.average_score || u.exam_score || 95),
        completed_assessments_count: Number(u.completed_assessments_count || 1),
        leaderboard_wins_count: winsCount,
        leaderboardWinsCount: winsCount,
        bounty_wins_count: Number(u.bountyWinsCount || u.bounty_wins_count || 0),
        is_admin: u.role === 'admin',
        role: u.role || 'student',
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });

      ops++;
      repaired++;

      // Keep users/{uid} in sync
      const userRef = db.collection('users').doc(doc.id);
      batch.set(userRef, {
        xp_total: xpTotal,
        xp_this_period: periodXp,
        monthly_xp: periodXp,
        leaderboard_wins_count: winsCount,
        leaderboardWinsCount: winsCount,
      }, { merge: true });
      ops++;

      if (ops >= 300) {
        await batch.commit();
        batch = db.batch();
        ops = 0;
      }
    }

    if (ops > 0) await batch.commit();

    res.status(200).json({
      success: true,
      message: `Successfully synchronized and repaired ${repaired} user records across 'leaderboard' and 'users'.`,
      period: periodId,
    });
  } catch (err) {
    console.error('Repair error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SOFE GROUP SHARED CRYPTO CHECKOUT — INIT & VERIFIED WEBHOOK
// Routes authenticated Sofe Node orders to Sofe Group Payment Checkout
// (e.g. https://tech.sofegroup.com/checkout) and confirms enrolment/VIP on callback.
// ═══════════════════════════════════════════════════════════════════════════
const ALLOWED_RETURN_ORIGINS = new Set([
  'https://node.sofegroup.com',
  'https://sofe-node.web.app',
  'https://sofe-node.firebaseapp.com',
  'http://localhost:3000'
]);

const CHECKOUT_FALLBACK_COURSES = {
  'smart-contract-developer': { id: 'smart-contract-developer', title: 'Smart Contract Development', tier: 'track', price: 200000, includes_foundation: true },
  'smart-contract-development': { id: 'smart-contract-developer', title: 'Smart Contract Development', tier: 'track', price: 200000, includes_foundation: true },
  'foundation': { id: 'foundation', title: 'Blockchain & Cryptocurrency Foundation', tier: 'foundation', price: 50000, includes_foundation: false }
};

async function getPendingUserWithdrawalTotal(db, uid) {
  const disbSnap = await db.collection('disbursement_requests')
    .where('user_id', '==', uid)
    .get();
  let sum = 0;
  disbSnap.docs.forEach((d) => {
    const r = d.data() || {};
    if (r.type !== 'node_treasury' && ['pending', 'approved'].includes((r.status || '').toLowerCase())) {
      sum += Number(r.amount || 0);
    }
  });
  return sum;
}

async function deductReservedWalletOnApproval(db, paymentId, payData) {
  const walletNeed = Number(payData.wallet_applied || 0);
  if (walletNeed <= 0 || payData.wallet_deducted_done) return { ok: true };
  const uid = payData.user_id;
  const pendingWithdrawals = await getPendingUserWithdrawalTotal(db, uid);
  const payRef = db.collection('payments').doc(paymentId);
  const userRef = db.collection('users').doc(uid);

  return await db.runTransaction(async (tx) => {
    const [pSnap, uSnap] = await Promise.all([tx.get(payRef), tx.get(userRef)]);
    if (!pSnap.exists || !uSnap.exists) return { ok: false };
    const p = pSnap.data() || {};
    if (p.wallet_deducted_done) return { ok: true };

    const rawBal = Number(uSnap.data().wallet_balance || 0);
    const availableBal = Math.max(0, rawBal - pendingWithdrawals);
    if (availableBal < walletNeed) {
      tx.update(payRef, {
        status: 'pending_approval',
        gateway_status: 'wallet_insufficient_on_approval',
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });
      return { ok: false };
    }

    tx.update(userRef, {
      wallet_balance: rawBal - walletNeed,
      total_wallet_spent: admin.firestore.FieldValue.increment(walletNeed),
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });
    tx.set(db.collection('wallet_transactions').doc(), {
      user_id: uid,
      type: 'debit',
      category: 'course_purchase',
      title: `Wallet Payment: ${payData.course_title || payData.course || payData.course_id || 'Course'}`,
      amount_ngn: walletNeed,
      payment_id: paymentId,
      course_id: payData.course_id || '',
      created_at: admin.firestore.FieldValue.serverTimestamp()
    });
    tx.update(payRef, {
      wallet_deducted_done: true,
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });
    return { ok: true };
  });
}

async function resolveCheckoutPricingAndWallet(db, uid, { courseId, isPremium = false, discountCode = null, tuitionVoucherId = null, paymentPlan: requestedPlan = 'full', useWallet = false }) {
  const [userSnap, settingsSnap, pendingWithdrawals] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('settings').doc('platform').get(),
    useWallet ? getPendingUserWithdrawalTotal(db, uid) : Promise.resolve(0)
  ]);

  const userData = userSnap.exists ? userSnap.data() : {};
  const settings = settingsSnap.exists ? settingsSnap.data() : {};
  const usdRate = Number(settings.usd_to_ngn_rate) > 0 ? Number(settings.usd_to_ngn_rate) : 1500;

  let resolvedCourseId = courseId || 'foundation';
  let resolvedTitle = 'Sofe Node Course Enrolment';
  let resolvedTier = 'track';
  let includesFoundation = true;
  let originalPriceNgn = 0;
  let baseUsdOverride = null;
  let paymentType = 'enrolment';
  let courseDoc = null;

  if (isPremium || resolvedCourseId === 'premium_membership') {
    resolvedCourseId = 'premium_membership';
    resolvedTitle = 'Sofe Node Premium Membership ($100 VIP)';
    resolvedTier = 'executive';
    includesFoundation = false;
    originalPriceNgn = Math.round(100 * usdRate);
    baseUsdOverride = 100;
    paymentType = 'premium';
  } else {
    const directSnap = await db.collection('courses').doc(resolvedCourseId).get();
    if (directSnap.exists) {
      courseDoc = { id: directSnap.id, ...directSnap.data() };
    } else {
      const slugSnap = await db.collection('courses').where('slug', '==', resolvedCourseId).limit(1).get();
      if (!slugSnap.empty) {
        courseDoc = { id: slugSnap.docs[0].id, ...slugSnap.docs[0].data() };
      }
    }

    if (!courseDoc && CHECKOUT_FALLBACK_COURSES[resolvedCourseId]) {
      courseDoc = CHECKOUT_FALLBACK_COURSES[resolvedCourseId];
    }

    if (!courseDoc) {
      throw new HttpsError('not-found', 'Selected course was not found.');
    }

    resolvedCourseId = courseDoc.id;
    resolvedTitle = courseDoc.title || resolvedCourseId;
    resolvedTier = courseDoc.tier || 'track';
    includesFoundation = resolvedTier === 'track' && courseDoc.includes_foundation !== false;
    originalPriceNgn = Number(courseDoc.price) || 0;
    if (Number(courseDoc.price_usd) > 0) {
      baseUsdOverride = Number(courseDoc.price_usd);
    }
  }

  if (originalPriceNgn <= 0) {
    throw new HttpsError('failed-precondition', 'This product is free. Use direct enrolment instead.');
  }

  let discountAmountNgn = 0;
  let appliedCode = null;
  let discountDocId = null;
  let appliedTuitionVoucherId = null;
  let appliedTuitionVoucherCode = null;

  const cleanCodeInput = (discountCode && typeof discountCode === 'string') ? discountCode.trim().toUpperCase() : '';
  const hasExplicitVoucher = Boolean(tuitionVoucherId && typeof tuitionVoucherId === 'string' && tuitionVoucherId.trim());
  const looksLikeVoucherCode = cleanCodeInput.startsWith('TUITION10-') || cleanCodeInput.startsWith('REF5K-') || cleanCodeInput.startsWith('REF50-');

  if (hasExplicitVoucher && cleanCodeInput && !looksLikeVoucherCode) {
    throw new HttpsError('invalid-argument', 'A Tuition Credit Voucher cannot be combined with another promo code.');
  }

  if (hasExplicitVoucher || looksLikeVoucherCode) {
    if (paymentType !== 'enrolment') {
      throw new HttpsError('failed-precondition', 'Tuition Credit Vouchers apply only when enrolling in another course.');
    }
    let vSnap = null;
    if (hasExplicitVoucher) {
      const candidate = await db.collection('tuition_vouchers').doc(tuitionVoucherId.trim()).get();
      if (candidate.exists) vSnap = candidate;
    } else {
      const qSnap = await db.collection('tuition_vouchers')
        .where('user_id', '==', uid)
        .where('code', '==', cleanCodeInput)
        .limit(1)
        .get();
      if (!qSnap.empty) vSnap = qSnap.docs[0];
    }

    if (!vSnap || !vSnap.exists) {
      throw new HttpsError('not-found', 'Selected Tuition Credit Voucher was not found.');
    }
    const vData = vSnap.data() || {};
    if (vData.user_id !== uid) {
      throw new HttpsError('permission-denied', 'This tuition voucher belongs to another account.');
    }
    if (vData.status !== 'active') {
      throw new HttpsError('failed-precondition', 'This Tuition Credit Voucher has already been redeemed.');
    }
    const vExpiresMs = vData.expires_at?.toMillis
      ? vData.expires_at.toMillis()
      : (vData.expires_at ? new Date(vData.expires_at).getTime() : 0);
    if (!vExpiresMs || vExpiresMs <= Date.now()) {
      throw new HttpsError('failed-precondition', 'This Tuition Credit Voucher has expired.');
    }
    if (vData.source_type !== 'referral_milestone' && String(vData.source_course_id || '').toLowerCase() === String(resolvedCourseId || '').toLowerCase()) {
      throw new HttpsError('failed-precondition', 'Tuition Credit Vouchers can only be applied toward another course.');
    }
    if (vData.source_type === 'referral_milestone' && String(resolvedCourseId || '').toLowerCase() === 'foundation') {
      throw new HttpsError('failed-precondition', 'Referral milestone tuition credits apply to Career Track courses.');
    }

    if (String(vData.discount_type || '').toLowerCase() === 'fixed' && Number(vData.discount_amount_ngn) > 0) {
      discountAmountNgn = Math.min(Math.round(Number(vData.discount_amount_ngn)), originalPriceNgn);
    } else {
      discountAmountNgn = Math.round((originalPriceNgn * (Number(vData.discount_percent) || 10)) / 100);
    }
    appliedTuitionVoucherId = vSnap.id;
    appliedTuitionVoucherCode = vData.code || cleanCodeInput;
    appliedCode = appliedTuitionVoucherCode;
  } else if (cleanCodeInput) {
    if (cleanCodeInput === 'CHALLENGE20') {
      discountAmountNgn = Math.round(originalPriceNgn * 0.2);
      appliedCode = 'CHALLENGE20';
    } else {
      const dSnap = await db.collection('discount_codes')
        .where('code', '==', cleanCodeInput)
        .where('status', '==', 'active')
        .limit(1)
        .get();
      if (!dSnap.empty) {
        const dDoc = dSnap.docs[0];
        const dData = dDoc.data();
        const maxUses = dData.max_uses != null ? Number(dData.max_uses) : null;
        const usesCount = Number(dData.uses_count || 0);
        const expiresAtMs = dData.expires_at?.toMillis ? dData.expires_at.toMillis() : (dData.expires_at ? new Date(dData.expires_at).getTime() : 0);
        const isNotExhausted = maxUses === null || usesCount < maxUses;
        const isNotExpired = !expiresAtMs || expiresAtMs > Date.now();
        if (isNotExhausted && isNotExpired) {
          discountDocId = dDoc.id;
          appliedCode = cleanCodeInput;
          if (dData.type === 'percentage') {
            discountAmountNgn = Math.round((originalPriceNgn * (Number(dData.value) || 0)) / 100);
          } else {
            discountAmountNgn = Math.min(Number(dData.value) || 0, originalPriceNgn);
          }
        }
      }
    }
  }

  const netFullCourseNgn = Math.max(0, originalPriceNgn - discountAmountNgn);
  if (netFullCourseNgn <= 0) {
    throw new HttpsError('failed-precondition', 'Discount covers 100% of the fee. Use Activate Free Enrolment instead.');
  }

  // 2-Part 50/50 Installment Plan (STRICTLY Career Tracks ONLY — never Foundation or Premium!)
  const reqPlan = String(requestedPlan || 'full').toLowerCase();
  const isInstallmentAllowed = paymentType === 'enrolment' && resolvedCourseId !== 'foundation' && resolvedTier !== 'foundation' && originalPriceNgn >= 20000;
  let paymentPlan = 'full';
  let installmentStage = null;
  let installmentBalanceNgn = 0;
  let netPaidNgn = netFullCourseNgn;

  if (isInstallmentAllowed && reqPlan === 'installment_1_of_2') {
    paymentPlan = 'installment_1_of_2';
    installmentStage = 1;
    netPaidNgn = Math.ceil(netFullCourseNgn / 2);
    installmentBalanceNgn = Math.max(0, netFullCourseNgn - netPaidNgn);
  } else if (isInstallmentAllowed && reqPlan === 'installment_2_of_2') {
    const existingEnrolSnap = await db.collection('enrolments').doc(`${uid}_${resolvedCourseId}`).get();
    const existingBal = existingEnrolSnap.exists ? Math.max(0, Number(existingEnrolSnap.data()?.installment_balance_ngn || 0)) : 0;
    if (existingBal <= 0) {
      throw new HttpsError('failed-precondition', 'No remaining installment balance found for this course.');
    }
    paymentPlan = 'installment_2_of_2';
    installmentStage = 2;
    netPaidNgn = existingBal;
    installmentBalanceNgn = 0;
  }

  const rawWalletBalance = Number(userData.wallet_balance || 0);
  const availableWallet = Math.max(0, rawWalletBalance - pendingWithdrawals);
  const walletApplied = useWallet ? Math.min(availableWallet, netPaidNgn) : 0;
  const remainingNgn = Math.max(0, netPaidNgn - walletApplied);

  const fullRatio = originalPriceNgn > 0 ? netPaidNgn / originalPriceNgn : 1;
  const netFullUsd = Math.max(1, Number((baseUsdOverride ? baseUsdOverride * fullRatio : netPaidNgn / usdRate).toFixed(2)));
  const remRatio = originalPriceNgn > 0 ? remainingNgn / originalPriceNgn : 1;
  const remainingUsd = remainingNgn === 0 ? 0 : Math.max(1, Number((baseUsdOverride ? baseUsdOverride * remRatio : remainingNgn / usdRate).toFixed(2)));

  return {
    userData,
    usdRate,
    pendingWithdrawals,
    availableWallet,
    courseDoc: courseDoc || { id: resolvedCourseId, title: resolvedTitle, tier: resolvedTier, includes_foundation: includesFoundation },
    resolvedCourseId,
    resolvedTitle,
    resolvedTier,
    includesFoundation,
    paymentType,
    paymentPlan,
    installmentStage,
    installmentBalanceNgn,
    fullCourseNetNgn: netFullCourseNgn,
    originalPriceNgn,
    discountAmountNgn,
    appliedCode,
    discountDocId,
    tuitionVoucherId: appliedTuitionVoucherId,
    tuitionVoucherCode: appliedTuitionVoucherCode,
    netPaidNgn,
    netFullUsd,
    walletApplied,
    remainingNgn,
    remainingUsd
  };
}

exports.completeWalletCheckout = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const uid = request.auth.uid;
  const { mode = 'wallet_full', courseId, isPremium = false, discountCode = null, tuitionVoucherId = null, paymentPlan = 'full', proofUrl = '' } = request.data || {};
  const db = admin.firestore();
  const crypto = require('crypto');

  const pricing = await resolveCheckoutPricingAndWallet(db, uid, {
    courseId,
    isPremium,
    discountCode,
    tuitionVoucherId,
    paymentPlan,
    useWallet: true
  });

  if (pricing.walletApplied <= 0) {
    throw new HttpsError('failed-precondition', 'No available wallet balance to apply.');
  }

  const reference = `SOFE_WALLET_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  if (mode === 'wallet_full') {
    if (pricing.remainingNgn > 0) {
      throw new HttpsError('failed-precondition', `Wallet balance covers ₦${pricing.walletApplied.toLocaleString('en-NG')}. Please pay the remaining ₦${pricing.remainingNgn.toLocaleString('en-NG')} using Crypto or Bank Transfer.`);
    }

    const paymentRef = db.collection('payments').doc();
    const userRef = db.collection('users').doc(uid);

    await db.runTransaction(async (tx) => {
      const vRef = pricing.tuitionVoucherId ? db.collection('tuition_vouchers').doc(pricing.tuitionVoucherId) : null;
      const [uSnap, vSnap] = await Promise.all([tx.get(userRef), vRef ? tx.get(vRef) : Promise.resolve(null)]);
      if (!uSnap.exists) throw new HttpsError('not-found', 'User not found.');
      if (vRef && (!vSnap || !vSnap.exists || vSnap.data()?.status !== 'active')) {
        throw new HttpsError('failed-precondition', 'This 10% Tuition Voucher is no longer active.');
      }
      const rawBal = Number(uSnap.data().wallet_balance || 0);
      const avail = Math.max(0, rawBal - pricing.pendingWithdrawals);
      if (avail < pricing.netPaidNgn) {
        throw new HttpsError('failed-precondition', 'Insufficient available wallet balance.');
      }

      tx.update(userRef, {
        wallet_balance: rawBal - pricing.netPaidNgn,
        total_wallet_spent: admin.firestore.FieldValue.increment(pricing.netPaidNgn),
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });

      tx.set(db.collection('wallet_transactions').doc(), {
        user_id: uid,
        type: 'debit',
        category: 'course_purchase',
        title: `Wallet Payment: ${pricing.resolvedTitle}`,
        amount_ngn: pricing.netPaidNgn,
        payment_id: paymentRef.id,
        course_id: pricing.resolvedCourseId,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });

      tx.set(paymentRef, {
        user_id: uid,
        user_email: pricing.userData.email || request.auth.token?.email || '',
        student_name: `${pricing.userData.first_name || ''} ${pricing.userData.last_name || ''}`.trim() || pricing.userData.email || '',
        course_id: pricing.resolvedCourseId,
        course: pricing.resolvedTitle,
        course_title: pricing.resolvedTitle,
        is_premium: pricing.paymentType === 'premium',
        original_amount: pricing.originalPriceNgn,
        discount_amount: pricing.discountAmountNgn,
        discount_code: pricing.appliedCode,
        discount_id: pricing.discountDocId,
        tuition_voucher_id: pricing.tuitionVoucherId,
        tuition_voucher_code: pricing.tuitionVoucherCode,
        total_amount: pricing.netPaidNgn,
        full_net_amount: pricing.fullCourseNetNgn,
        payment_plan: pricing.paymentPlan,
        installment_stage: pricing.installmentStage,
        installment_balance_ngn: pricing.installmentBalanceNgn,
        wallet_applied: pricing.netPaidNgn,
        wallet_deducted_done: true,
        amount: 0,
        amount_usd: 0,
        total_amount_usd: pricing.netFullUsd,
        usd_rate: pricing.usdRate,
        method: 'wallet',
        gateway: 'Sofe Wallet',
        reference,
        payment_type: pricing.paymentType,
        status: 'pending_confirmation',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });

      if (pricing.discountDocId) {
        tx.update(db.collection('discount_codes').doc(pricing.discountDocId), {
          uses_count: admin.firestore.FieldValue.increment(1),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
      if (vRef) {
        tx.update(vRef, {
          status: 'used',
          used_for_course_id: pricing.resolvedCourseId,
          used_payment_id: paymentRef.id,
          used_at: admin.firestore.FieldValue.serverTimestamp(),
          updated_at: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      tx.set(db.collection('notifications').doc(), {
        user_id: uid,
        type: 'enrolment',
        title: '✓ Paid with Wallet Balance',
        message: `₦${pricing.netPaidNgn.toLocaleString('en-NG')} was deducted from your wallet for ${pricing.resolvedTitle}.`,
        read: false,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    // Transition pending_confirmation -> confirmed so existing enrolment/VIP/commission triggers fire uniformly
    await paymentRef.update({
      status: 'confirmed',
      paid_at: admin.firestore.FieldValue.serverTimestamp(),
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });

    return {
      success: true,
      mode: 'wallet_full',
      paymentId: paymentRef.id,
      reference,
      walletApplied: pricing.netPaidNgn,
      remainingNgn: 0
    };
  }

  if (mode === 'bank_wallet') {
    if (pricing.remainingNgn <= 0) {
      throw new HttpsError('failed-precondition', 'Wallet covers 100% — use full wallet checkout.');
    }
    const cleanProof = String(proofUrl || '').trim();
    if (!cleanProof) {
      throw new HttpsError('invalid-argument', 'Payment proof receipt is required for bank transfer.');
    }

    const paymentRef = db.collection('payments').doc();
    await paymentRef.set({
      user_id: uid,
      user_email: pricing.userData.email || request.auth.token?.email || '',
      student_name: `${pricing.userData.first_name || ''} ${pricing.userData.last_name || ''}`.trim() || pricing.userData.email || '',
      course_id: pricing.resolvedCourseId,
      course: pricing.resolvedTitle,
      course_title: pricing.resolvedTitle,
      is_premium: pricing.paymentType === 'premium',
      original_amount: pricing.originalPriceNgn,
      discount_amount: pricing.discountAmountNgn,
      discount_code: pricing.appliedCode,
      discount_id: pricing.discountDocId,
      tuition_voucher_id: pricing.tuitionVoucherId,
      tuition_voucher_code: pricing.tuitionVoucherCode,
      total_amount: pricing.netPaidNgn,
      full_net_amount: pricing.fullCourseNetNgn,
      payment_plan: pricing.paymentPlan,
      installment_stage: pricing.installmentStage,
      installment_balance_ngn: pricing.installmentBalanceNgn,
      wallet_applied: pricing.walletApplied,
      wallet_deducted_done: false,
      amount: pricing.remainingNgn,
      amount_usd: pricing.remainingUsd,
      usd_rate: pricing.usdRate,
      method: 'bank_wallet',
      gateway: 'Bank Transfer + Wallet',
      reference,
      proof_url: cleanProof,
      payment_type: pricing.paymentType,
      status: 'pending_approval',
      created_at: admin.firestore.FieldValue.serverTimestamp(),
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });

    if (pricing.paymentType === 'enrolment') {
      const enrolRef = db.collection('enrolments').doc(`${uid}_${pricing.resolvedCourseId}`);
      const existingEnrol = await enrolRef.get();
      if (!existingEnrol.exists || existingEnrol.data()?.status !== 'active') {
        await enrolRef.set({
          user_id: uid,
          user_email: pricing.userData.email || request.auth.token?.email || '',
          course_id: pricing.resolvedCourseId,
          course_title: pricing.resolvedTitle,
          tier: pricing.resolvedTier,
          includes_foundation: pricing.includesFoundation,
          status: 'pending',
          progress_pct: 0,
          enrolled_at: admin.firestore.FieldValue.serverTimestamp(),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
    }

    return {
      success: true,
      mode: 'bank_wallet',
      paymentId: paymentRef.id,
      reference,
      walletApplied: pricing.walletApplied,
      remainingNgn: pricing.remainingNgn
    };
  }

  throw new HttpsError('invalid-argument', 'Unsupported wallet checkout mode.');
});

exports.initCryptoCheckout = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in to start crypto checkout.');
  }

  const secret = (process.env.SOFE_CHECKOUT_SHARED_SECRET || '').trim();
  if (!secret) {
    throw new HttpsError('failed-precondition', 'Crypto checkout secret (SOFE_CHECKOUT_SHARED_SECRET) is not configured on the backend.');
  }

  const uid = request.auth.uid;
  const { courseId, isPremium = false, discountCode = null, tuitionVoucherId = null, paymentPlan = 'full', returnOrigin = '', useWallet = false } = request.data || {};
  const db = admin.firestore();
  const crypto = require('crypto');

  const pricing = await resolveCheckoutPricingAndWallet(db, uid, {
    courseId,
    isPremium,
    discountCode,
    tuitionVoucherId,
    paymentPlan,
    useWallet: Boolean(useWallet)
  });

  if (pricing.remainingNgn <= 0) {
    throw new HttpsError('failed-precondition', 'Your wallet balance covers 100% of this purchase. Use Pay with Wallet instead.');
  }

  const reference = `SOFE_CRYPTO_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const paymentRef = db.collection('payments').doc();

  await paymentRef.set({
    user_id: uid,
    user_email: pricing.userData.email || request.auth.token?.email || '',
    student_name: `${pricing.userData.first_name || ''} ${pricing.userData.last_name || ''}`.trim() || pricing.userData.email || '',
    course_id: pricing.resolvedCourseId,
    course: pricing.resolvedTitle,
    course_title: pricing.resolvedTitle,
    is_premium: pricing.paymentType === 'premium',
    original_amount: pricing.originalPriceNgn,
    discount_amount: pricing.discountAmountNgn,
    discount_code: pricing.appliedCode,
    discount_id: pricing.discountDocId,
    tuition_voucher_id: pricing.tuitionVoucherId,
    tuition_voucher_code: pricing.tuitionVoucherCode,
    total_amount: pricing.netPaidNgn,
    full_net_amount: pricing.fullCourseNetNgn,
    payment_plan: pricing.paymentPlan,
    installment_stage: pricing.installmentStage,
    installment_balance_ngn: pricing.installmentBalanceNgn,
    wallet_applied: pricing.walletApplied,
    wallet_deducted_done: false,
    amount: pricing.remainingNgn,
    amount_usd: pricing.remainingUsd,
    usd_rate: pricing.usdRate,
    method: pricing.walletApplied > 0 ? 'crypto_wallet' : 'crypto',
    gateway: pricing.walletApplied > 0 ? 'Sofe Group Crypto + Wallet' : 'Sofe Group Crypto Checkout',
    reference,
    payment_type: pricing.paymentType,
    status: 'pending_confirmation',
    created_at: admin.firestore.FieldValue.serverTimestamp(),
    updated_at: admin.firestore.FieldValue.serverTimestamp()
  });

  if (pricing.paymentType === 'enrolment') {
    const enrolRef = db.collection('enrolments').doc(`${uid}_${pricing.resolvedCourseId}`);
    const existingEnrol = await enrolRef.get();
    if (!existingEnrol.exists || existingEnrol.data()?.status !== 'active') {
      await enrolRef.set({
        user_id: uid,
        user_email: pricing.userData.email || request.auth.token?.email || '',
        course_id: pricing.resolvedCourseId,
        course_title: pricing.resolvedTitle,
        tier: pricing.resolvedTier,
        includes_foundation: pricing.includesFoundation,
        status: 'pending',
        progress_pct: 0,
        enrolled_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    }
  }

  const safeOrigin = ALLOWED_RETURN_ORIGINS.has(returnOrigin) ? returnOrigin : 'https://node.sofegroup.com';
  const productQuery = pricing.paymentType === 'premium' ? 'tier=premium' : `course=${encodeURIComponent(pricing.resolvedCourseId)}`;
  const checkoutBaseUrl = (process.env.SOFE_CHECKOUT_URL || 'https://tech.sofegroup.com/checkout').trim();
  const callbackUrl = (process.env.SOFE_NODE_WEBHOOK_URL || 'https://europe-west1-sofe-node.cloudfunctions.net/sofeCheckoutWebhook').trim();

  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    app: 'sofe-node',
    app_name: 'Sofe Node',
    order_id: reference,
    payment_id: paymentRef.id,
    amount_usd: pricing.remainingUsd.toFixed(2),
    currency: 'USD',
    display_amount_ngn: pricing.remainingNgn,
    title: pricing.walletApplied > 0
      ? `${pricing.resolvedTitle} (Remaining after ₦${pricing.walletApplied.toLocaleString('en-NG')} Wallet)`
      : pricing.resolvedTitle,
    customer_email: pricing.userData.email || request.auth.token?.email || '',
    customer_name: `${pricing.userData.first_name || ''} ${pricing.userData.last_name || ''}`.trim() || 'Sofian Learner',
    callback_url: callbackUrl,
    return_url: `${safeOrigin}/payment-flow?${productQuery}&payment_id=${encodeURIComponent(paymentRef.id)}&crypto_order=${encodeURIComponent(reference)}&crypto_status=success`,
    cancel_url: `${safeOrigin}/payment-flow?${productQuery}&payment_id=${encodeURIComponent(paymentRef.id)}&crypto_order=${encodeURIComponent(reference)}&crypto_status=cancelled`,
    iat: nowSec,
    exp: nowSec + 3600
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payloadB64).digest('hex');
  const checkoutUrl = `${checkoutBaseUrl}?token=${encodeURIComponent(`${payloadB64}.${signature}`)}`;

  return {
    success: true,
    paymentId: paymentRef.id,
    reference,
    walletApplied: pricing.walletApplied,
    amountNgn: pricing.remainingNgn,
    amountUsd: pricing.remainingUsd,
    checkoutUrl
  };
});

exports.sofeCheckoutWebhook = onRequest({ region: 'europe-west1' }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const secret = (process.env.SOFE_CHECKOUT_SHARED_SECRET || '').trim();
  if (!secret) {
    console.error('[sofeCheckoutWebhook] SOFE_CHECKOUT_SHARED_SECRET is not set.');
    res.status(500).json({ ok: false, error: 'Server webhook secret missing' });
    return;
  }

  const crypto = require('crypto');
  const incomingSig = String(req.headers['x-sofe-signature'] || '').trim().toLowerCase();
  const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
  const expectedSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex').toLowerCase();

  if (!incomingSig || incomingSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(incomingSig, 'utf8'), Buffer.from(expectedSig, 'utf8'))) {
    console.warn('[sofeCheckoutWebhook] Invalid signature rejected.');
    res.status(403).json({ ok: false, error: 'Invalid signature' });
    return;
  }

  const data = typeof req.body === 'object' && req.body ? req.body : {};
  const {
    app,
    payment_id: paymentId,
    order_id: orderId,
    status,
    amount_usd: paidUsd,
    gateway_uuid: gatewayUuid = '',
    txid = '',
    payer_currency: cryptoCurrency = '',
    network = '',
    payment_amount: cryptoAmountPaid = ''
  } = data;

  if (app && app !== 'sofe-node') {
    res.status(400).json({ ok: false, error: 'Mismatched app target' });
    return;
  }

  const db = admin.firestore();
  let targetPayRef = null;
  if (paymentId) {
    const direct = await db.collection('payments').doc(String(paymentId)).get();
    if (direct.exists) targetPayRef = direct.ref;
  }
  if (!targetPayRef && orderId) {
    const q = await db.collection('payments').where('reference', '==', String(orderId)).limit(1).get();
    if (!q.empty) targetPayRef = q.docs[0].ref;
  }

  if (!targetPayRef) {
    res.status(404).json({ ok: false, error: 'Payment record not found' });
    return;
  }

  const cleanStatus = String(status || '').toLowerCase();

  const outcome = await db.runTransaction(async (tx) => {
    const paySnap = await tx.get(targetPayRef);
    if (!paySnap.exists) return { httpStatus: 404, body: { ok: false, error: 'Payment record not found' } };

    const payData = paySnap.data() || {};
    if (orderId && payData.reference && String(payData.reference) !== String(orderId)) {
      return { httpStatus: 400, body: { ok: false, error: 'Order reference mismatch' } };
    }
    if (payData.status === 'confirmed') {
      return { httpStatus: 200, body: { ok: true, alreadyConfirmed: true } };
    }

    if (cleanStatus === 'paid' || cleanStatus === 'paid_over') {
      const expectedUsd = Number(payData.amount_usd || 0);
      const parsedPaidUsd = paidUsd !== undefined && paidUsd !== null && paidUsd !== '' ? Number(paidUsd) : NaN;
      if (expectedUsd > 0 && (!Number.isFinite(parsedPaidUsd) || parsedPaidUsd < expectedUsd * 0.98)) {
        tx.update(paySnap.ref, {
          status: 'pending_approval',
          gateway_status: `underpaid_${cleanStatus}`,
          crypto_amount_paid: cryptoAmountPaid || paidUsd || '',
          gateway_uuid: gatewayUuid,
          gateway_txid: txid,
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
        return { httpStatus: 200, body: { ok: true, flagged: 'underpaid' } };
      }

      const walletNeed = Number(payData.wallet_applied || 0);
      let walletDeductedNow = Boolean(payData.wallet_deducted_done);
      if (walletNeed > 0 && !walletDeductedNow) {
        const pendingWd = await getPendingUserWithdrawalTotal(db, payData.user_id);
        const userRef = db.collection('users').doc(payData.user_id);
        const uSnap = await tx.get(userRef);
        const rawBal = uSnap.exists ? Number(uSnap.data().wallet_balance || 0) : 0;
        const availBal = Math.max(0, rawBal - pendingWd);
        if (availBal < walletNeed) {
          tx.update(paySnap.ref, {
            status: 'pending_approval',
            gateway_status: 'wallet_insufficient_on_settle',
            gateway_uuid: gatewayUuid,
            gateway_txid: txid,
            crypto_currency: cryptoCurrency,
            crypto_network: network,
            crypto_amount_paid: cryptoAmountPaid || '',
            updated_at: admin.firestore.FieldValue.serverTimestamp()
          });
          return { httpStatus: 200, body: { ok: true, flagged: 'wallet_insufficient_on_settle' } };
        }
        tx.update(userRef, {
          wallet_balance: rawBal - walletNeed,
          total_wallet_spent: admin.firestore.FieldValue.increment(walletNeed),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
        tx.set(db.collection('wallet_transactions').doc(), {
          user_id: payData.user_id,
          type: 'debit',
          category: 'course_purchase',
          title: `Wallet Payment: ${payData.course_title || payData.course || payData.course_id || 'Course'}`,
          amount_ngn: walletNeed,
          payment_id: paySnap.id,
          course_id: payData.course_id || '',
          created_at: admin.firestore.FieldValue.serverTimestamp()
        });
        walletDeductedNow = true;
      }

      tx.update(paySnap.ref, {
        status: 'confirmed',
        wallet_deducted_done: walletDeductedNow,
        gateway_provider: 'cryptomus',
        gateway_status: cleanStatus,
        gateway_uuid: gatewayUuid,
        gateway_txid: txid,
        crypto_currency: cryptoCurrency,
        crypto_network: network,
        crypto_amount_paid: cryptoAmountPaid || '',
        paid_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });

      if (payData.discount_id) {
        tx.update(db.collection('discount_codes').doc(payData.discount_id), {
          uses_count: admin.firestore.FieldValue.increment(1),
          updated_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
      if (payData.tuition_voucher_id) {
        const tvRef = db.collection('tuition_vouchers').doc(String(payData.tuition_voucher_id));
        const tvSnap = await tx.get(tvRef);
        if (tvSnap.exists && tvSnap.data()?.status === 'active') {
          tx.update(tvRef, {
            status: 'used',
            used_for_course_id: payData.course_id || '',
            used_payment_id: paySnap.id,
            used_at: admin.firestore.FieldValue.serverTimestamp(),
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      }

      return { httpStatus: 200, body: { ok: true, confirmed: true } };
    }

    if (cleanStatus === 'wrong_amount' || cleanStatus === 'wrong_amount_waiting') {
      tx.update(paySnap.ref, {
        status: 'pending_approval',
        gateway_status: cleanStatus,
        gateway_uuid: gatewayUuid,
        gateway_txid: txid,
        crypto_currency: cryptoCurrency,
        crypto_network: network,
        crypto_amount_paid: cryptoAmountPaid || '',
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });
      return { httpStatus: 200, body: { ok: true, flagged: cleanStatus } };
    }

    if (['cancel', 'fail', 'system_fail', 'expired'].includes(cleanStatus)) {
      tx.update(paySnap.ref, {
        status: 'failed',
        gateway_status: cleanStatus,
        gateway_uuid: gatewayUuid,
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });
      return { httpStatus: 200, body: { ok: true, updated: 'failed' } };
    }

    tx.update(paySnap.ref, {
      gateway_status: cleanStatus || 'processing',
      gateway_uuid: gatewayUuid,
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    });
    return { httpStatus: 200, body: { ok: true, acknowledged: cleanStatus || 'processing' } };
  });

  res.status(outcome.httpStatus).json(outcome.body);
});
