import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const rawParam = params?.username ? decodeURIComponent(params.username).trim() : '';
  if (!rawParam) {
    return NextResponse.json({ success: false, error: 'Missing username or identifier' }, { status: 400 });
  }

  try {
    let userDoc = null;
    let userId = null;

    // 1. Try finding by referral_code (both uppercase and verbatim)
    const upperParam = rawParam.toUpperCase();
    let refSnap = await adminDb.collection('users').where('referral_code', '==', upperParam).limit(1).get();
    if (!refSnap.empty) {
      userDoc = refSnap.docs[0];
      userId = userDoc.id;
    }

    if (!userDoc && upperParam !== rawParam) {
      refSnap = await adminDb.collection('users').where('referral_code', '==', rawParam).limit(1).get();
      if (!refSnap.empty) {
        userDoc = refSnap.docs[0];
        userId = userDoc.id;
      }
    }

    // 2. Try finding by username (lowercase and verbatim)
    if (!userDoc) {
      const lowerParam = rawParam.toLowerCase();
      let userSnap = await adminDb.collection('users').where('username', '==', lowerParam).limit(1).get();
      if (!userSnap.empty) {
        userDoc = userSnap.docs[0];
        userId = userDoc.id;
      } else if (lowerParam !== rawParam) {
        userSnap = await adminDb.collection('users').where('username', '==', rawParam).limit(1).get();
        if (!userSnap.empty) {
          userDoc = userSnap.docs[0];
          userId = userDoc.id;
        }
      }
    }

    // 3. Try direct UID lookup if param length suggests a UID
    if (!userDoc && rawParam.length >= 15) {
      const directDoc = await adminDb.collection('users').doc(rawParam).get();
      if (directDoc.exists) {
        userDoc = directDoc;
        userId = directDoc.id;
      }
    }

    // 4. Try legacy / alias code fields (affiliate_code, ref_code)
    if (!userDoc) {
      const affSnap = await adminDb.collection('users').where('affiliate_code', '==', upperParam).limit(1).get();
      if (!affSnap.empty) {
        userDoc = affSnap.docs[0];
        userId = userDoc.id;
      }
    }

    // If still not found, return 404
    if (!userDoc || !userDoc.exists) {
      return NextResponse.json(
        { success: false, error: `Builder profile '${rawParam}' not found.` },
        { status: 404 }
      );
    }

    const data = userDoc.data() || {};

    // 5. Query user certificates
    let certificates = [];
    try {
      const certSnap = await adminDb
        .collection('certificates')
        .where('user_id', '==', userId)
        .limit(20)
        .get();

      certificates = certSnap.docs.map((c) => {
        const cData = c.data() || {};
        let issuedAtIso = null;
        if (cData.issued_at) {
          issuedAtIso = cData.issued_at.toDate ? cData.issued_at.toDate().toISOString() : cData.issued_at;
        } else if (cData.created_at) {
          issuedAtIso = cData.created_at.toDate ? cData.created_at.toDate().toISOString() : cData.created_at;
        }

        return {
          id: c.id,
          course_id: cData.course_id || 'foundation',
          course_title: cData.course_title || cData.title || 'Blockchain & Web3 Architecture',
          score: Number(cData.score || cData.grade || 95),
          issued_at: issuedAtIso,
        };
      });
    } catch (certErr) {
      console.warn('[Profile API] Could not load certificates:', certErr.message);
    }

    // 6. Query leaderboard rank for this user
    let seasonRank = null;
    let lbTier = null;
    try {
      const lbDoc = await adminDb.collection('leaderboard').doc(userId).get();
      if (lbDoc.exists) {
        const lbData = lbDoc.data() || {};
        lbTier = lbData.tier || null;
      }

      // Rank position among top users
      const topLbSnap = await adminDb
        .collection('leaderboard')
        .orderBy('xp_this_period', 'desc')
        .limit(100)
        .get();

      const rankIndex = topLbSnap.docs.findIndex((d) => d.id === userId);
      if (rankIndex >= 0) {
        seasonRank = rankIndex + 1;
      }
    } catch (lbErr) {
      console.warn('[Profile API] Could not query leaderboard position:', lbErr.message);
    }

    // 6b. Compute Campus Node Lead Achievements if this user leads a chapter
    let nodeLeadAchievement = null;
    try {
      const isLeadFlag =
        data.role === 'node_lead' ||
        data.admin_role === 'node_lead' ||
        Boolean(data.node_lead_for);

      const chSnap = await adminDb.collection('chapters').limit(100).get();
      const chaptersList = chSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
      const userEmailLow = String(data.email || '').trim().toLowerCase();
      const leadForKey = String(data.node_lead_for || '').trim().toLowerCase();

      const leadChapter = chaptersList.find((ch) => {
        if (leadForKey && (ch.id.toLowerCase() === leadForKey || String(ch.slug || '').toLowerCase() === leadForKey || String(ch.name || '').toLowerCase() === leadForKey)) {
          return true;
        }
        if (Array.isArray(ch.lead_uids) && ch.lead_uids.includes(userId)) return true;
        if (ch.lead_uid && ch.lead_uid === userId) return true;
        if (userEmailLow && Array.isArray(ch.lead_emails) && ch.lead_emails.map((e) => String(e).toLowerCase()).includes(userEmailLow)) return true;
        if (userEmailLow && ch.lead_email && String(ch.lead_email).toLowerCase() === userEmailLow) return true;
        return false;
      });

      if (leadChapter || isLeadFlag) {
        const [allUsersSnap, allEnrolSnap] = await Promise.all([
          adminDb.collection('users').limit(2500).get(),
          adminDb.collection('enrolments').limit(2500).get(),
        ]);
        const paidUsersSet = new Set();
        const gradUsersSet = new Set();
        allEnrolSnap.docs.forEach((d) => {
          const e = d.data() || {};
          if (!e.user_id) return;
          const cid = String(e.course_id || '').toLowerCase();
          const st = String(e.status || '').toLowerCase();
          if (cid === 'foundation' && (st === 'completed' || Number(e.progress_pct || 0) >= 100)) gradUsersSet.add(e.user_id);
          if (cid && cid !== 'foundation' && e.tier !== 'executive' && (st === 'active' || st === 'completed' || st === 'locked_pending_foundation')) paidUsersSet.add(e.user_id);
        });

        const norm = (s = '') => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const targetId = leadChapter?.id || '';
        const targetKeys = leadChapter
          ? [leadChapter.id, leadChapter.slug, leadChapter.name].map(norm).filter(Boolean)
          : [data.node_lead_for, data.node_label].map(norm).filter(Boolean);

        const chStatsMap = new Map();
        const keyMap = new Map();
        chaptersList.forEach((ch) => {
          chStatsMap.set(ch.id, { id: ch.id, members: 0, verified: 0, grads: 0, paid: 0, xp: 0 });
          [ch.id, ch.slug, ch.name].map(norm).filter(Boolean).forEach((k) => keyMap.set(k, ch.id));
        });

        allUsersSnap.docs.forEach((uDoc) => {
          const u = uDoc.data() || {};
          let mId = u.chapter_id && chStatsMap.has(u.chapter_id) ? u.chapter_id : '';
          if (!mId) {
            const cands = [u.node_label, u.chapter_name, u.node].map(norm).filter(Boolean);
            for (const c of cands) {
              if (keyMap.has(c)) { mId = keyMap.get(c); break; }
              for (const [k, cid] of keyMap.entries()) {
                if (k.length >= 3 && c.includes(k)) { mId = cid; break; }
              }
              if (mId) break;
            }
          }
          if (!mId || !chStatsMap.has(mId)) return;
          const st = chStatsMap.get(mId);
          st.members += 1;
          if (u.email_verified === true || u.emailVerified === true) st.verified += 1;
          if (u.foundation_complete === true || gradUsersSet.has(uDoc.id)) st.grads += 1;
          if (u.career_enrolled === true || paidUsersSet.has(uDoc.id)) st.paid += 1;
          st.xp += Math.max(0, Number(u.xp_total ?? u.total_xp ?? u.xp ?? 0));
        });

        const rankedChs = Array.from(chStatsMap.values())
          .map((s) => ({ ...s, score: s.verified * 2 + s.grads * 15 + s.paid * 40 + Math.round(s.xp / 200) }))
          .sort((a, b) => (b.score - a.score) || (b.members - a.members));
        const rankIdx = targetId ? rankedChs.findIndex((c) => c.id === targetId) : -1;
        const myStats = rankIdx >= 0 ? rankedChs[rankIdx] : { members: 0, verified: 0, grads: 0, paid: 0, xp: 0, score: 0 };
        const chapterRank = rankIdx >= 0 ? rankIdx + 1 : null;

        const badges = ['Verified Campus Node Lead'];
        if (myStats.members >= 25) badges.push('Community Builder (25+)');
        if (myStats.members >= 100) badges.push('Campus Growth Captain (100+)');
        if (myStats.members >= 500) badges.push('500-Member Chapter');
        if (myStats.grads >= 10) badges.push('Web3 Educator (10+ Grads)');
        if (myStats.paid >= 5) badges.push('Talent Pipeline Leader');
        if (chapterRank && chapterRank <= 3 && myStats.score > 0) badges.push('Top 3 Campus Chapter');

        nodeLeadAchievement = {
          is_node_lead: true,
          chapter_id: leadChapter?.id || targetKeys[0] || '',
          chapter_name: leadChapter?.name || data.node_lead_for || data.node_label || 'Campus Node',
          chapter_slug: leadChapter?.slug || leadChapter?.id || '',
          chapter_rank: chapterRank,
          total_chapters: rankedChs.length || chaptersList.length,
          members_onboarded: myStats.members,
          verified_members: myStats.verified,
          foundation_graduates: myStats.grads,
          paid_students: myStats.paid,
          chapter_xp: myStats.xp,
          badges,
        };
      }
    } catch (leadErr) {
      console.warn('[Profile API] Node Lead achievement calc skipped:', leadErr.message);
    }

    // 6b. Query verified checked-in IRL event attendance tickets
    let verifiedEvents = [];
    try {
      const evtSnap = await adminDb
        .collection('event_tickets')
        .where('user_id', '==', userId)
        .limit(50)
        .get();
      verifiedEvents = evtSnap.docs
        .map((d) => d.data() || {})
        .filter((t) => t.checked_in === true && t.status === 'confirmed')
        .map((t) => ({
          event_slug: t.event_slug || '',
          event_title: t.event_title || 'Sofe Node Event',
          tier_name: t.tier_name || 'Attendee',
          event_city: t.event_city || '',
          checked_in_at: t.checked_in_at?.toDate ? t.checked_in_at.toDate().toISOString() : t.checked_in_at || null,
        }))
        .sort((a, b) => new Date(b.checked_in_at || 0).getTime() - new Date(a.checked_in_at || 0).getTime());
    } catch (evtErr) {
      console.warn('[Profile API] Could not load verified events:', evtErr.message);
    }

    // 7. Sanitize and package public profile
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

    const sanitizedProfile = {
      uid: userId,
      first_name: firstName,
      last_name: lastName,
      last_initial: lastInitial,
      full_name: fullName,
      username: data.username || (data.referral_code ? data.referral_code.toLowerCase() : 'builder'),
      bio: data.bio || 'Web3 Builder & Protocol Contributor on Sofe Node Academy.',
      node_label: data.node_label || data.chapter_name || data.node || 'Sofe Node UNN',
      referral_code: data.referral_code || rawParam,
      xp_total: lifetimeXp,
      monthly_xp: monthlyXp,
      xp_tier: lbTier || data.xp_tier || derivedTier.name,
      season_rank: seasonRank || data.season_rank || data.rank || 12,
      daily_streak: dailyStreak,
      average_score: avgScore,
      completed_assessments_count: Number(data.completed_assessments_count || certificates.length || 1),
      leaderboard_wins_count: Number(data.leaderboardWinsCount || data.leaderboard_wins_count || (seasonRank && seasonRank <= 3 ? 1 : 0)),
      bounty_wins_count: Number(data.bountyWinsCount || data.bounty_wins_count || 0),
      node_lead_achievement: nodeLeadAchievement,
      created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at,
    };

    return NextResponse.json(
      {
        success: true,
        profile: sanitizedProfile,
        certificates,
        verified_events: verifiedEvents,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (err) {
    console.warn('[Profile API Admin Attempt Failed, falling back]:', err.message);

    // Fallback: Query deployed Cloud Function if Admin SDK lacks local credentials
    try {
      const cfRes = await fetch(
        `https://us-central1-sofe-node.cloudfunctions.net/publicProfileHttp?username=${encodeURIComponent(rawParam)}`,
        { next: { revalidate: 60 } }
      );
      if (cfRes.ok) {
        const cfData = await cfRes.json();
        if (cfData.success) {
          return NextResponse.json(cfData, { status: 200 });
        }
      }
    } catch (cfErr) {
      console.warn('[Profile API Cloud Function Fallback Failed]:', cfErr.message);
    }

    return NextResponse.json(
      { success: false, error: 'Failed to fetch builder profile: ' + err.message },
      { status: 500 }
    );
  }
}
