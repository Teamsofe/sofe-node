import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

function normKey(s = '') {
  return String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function buildChapterBadges(stats = {}) {
  const badges = ['Verified Campus Node Lead'];
  if ((stats.membersCount || 0) >= 25) badges.push('Community Builder (25+)');
  if ((stats.membersCount || 0) >= 100) badges.push('Campus Growth Captain (100+)');
  if ((stats.membersCount || 0) >= 500) badges.push('500-Member Chapter');
  if ((stats.foundationCertifiedCount || 0) >= 10) badges.push('Web3 Educator (10+ Grads)');
  if ((stats.paidStudentsCount || 0) >= 5) badges.push('Talent Pipeline Leader');
  if (stats.rank && stats.rank <= 3 && (stats.score || 0) > 0) badges.push('Top 3 Campus Chapter');
  return badges;
}

export async function GET() {
  try {
    const [chSnap, uSnap, eSnap] = await Promise.all([
      adminDb.collection('chapters').limit(100).get(),
      adminDb.collection('users').limit(2500).get(),
      adminDb.collection('enrolments').limit(2500).get(),
    ]);

    const chapters = chSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const users = uSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));

    // Track paid career-track enrolments and foundation completions per user
    const paidUsers = new Set();
    const foundationGradUsers = new Set();
    eSnap.docs.forEach((d) => {
      const e = d.data() || {};
      const uid = e.user_id || '';
      if (!uid) return;
      const cid = String(e.course_id || '').toLowerCase();
      const st = String(e.status || '').toLowerCase();
      if (cid === 'foundation' && (st === 'completed' || Number(e.progress_pct || 0) >= 100)) {
        foundationGradUsers.add(uid);
      }
      if (cid && cid !== 'foundation' && e.tier !== 'executive' && (st === 'active' || st === 'completed' || st === 'locked_pending_foundation')) {
        paidUsers.add(uid);
      }
    });

    const statsById = new Map();
    const keyToChapterId = new Map();
    for (const ch of chapters) {
      statsById.set(ch.id, {
        id: ch.id,
        name: ch.name || ch.slug || ch.id,
        slug: ch.slug || ch.id,
        university: ch.university || ch.location || '',
        status: ch.status || 'active',
        whatsapp_link: ch.whatsapp_link || '',
        membersCount: 0,
        verifiedCount: 0,
        foundationCertifiedCount: 0,
        paidStudentsCount: 0,
        totalXp: 0,
      });
      keyToChapterId.set(normKey(ch.id), ch.id);
      if (ch.slug) keyToChapterId.set(normKey(ch.slug), ch.id);
      if (ch.name) keyToChapterId.set(normKey(ch.name), ch.id);
    }

    for (const u of users) {
      let matchedId = '';
      if (u.chapter_id && statsById.has(u.chapter_id)) {
        matchedId = u.chapter_id;
      } else {
        const candidates = [u.node_label, u.chapter_name, u.node].map(normKey).filter(Boolean);
        for (const c of candidates) {
          if (keyToChapterId.has(c)) {
            matchedId = keyToChapterId.get(c);
            break;
          }
          // partial match (e.g. "sofe node futo" matches "futo")
          for (const [k, cid] of keyToChapterId.entries()) {
            if (k.length >= 3 && c.includes(k)) {
              matchedId = cid;
              break;
            }
          }
          if (matchedId) break;
        }
      }
      if (!matchedId || !statsById.has(matchedId)) continue;
      const st = statsById.get(matchedId);
      st.membersCount += 1;
      if (u.email_verified === true || u.emailVerified === true) st.verifiedCount += 1;
      if (u.foundation_complete === true || foundationGradUsers.has(u.id)) st.foundationCertifiedCount += 1;
      if (u.career_enrolled === true || paidUsers.has(u.id)) st.paidStudentsCount += 1;
      st.totalXp += Math.max(0, Number(u.xp_total ?? u.total_xp ?? u.xp ?? 0));
    }

    const ranked = Array.from(statsById.values())
      .map((s) => {
        const verifiedPct = s.membersCount > 0 ? Math.round((s.verifiedCount / s.membersCount) * 100) : 0;
        const score =
          s.verifiedCount * 2 +
          s.foundationCertifiedCount * 15 +
          s.paidStudentsCount * 40 +
          Math.round(s.totalXp / 200);
        return { ...s, verifiedPct, score };
      })
      .sort((a, b) => (b.score - a.score) || (b.membersCount - a.membersCount))
      .map((s, idx) => ({
        ...s,
        rank: idx + 1,
        badges: buildChapterBadges({ ...s, rank: idx + 1 }),
      }));

    return NextResponse.json(
      {
        ok: true,
        chapters: ranked,
        totalChapters: ranked.length,
        q1Targets: { chapters: 10, membersPerChapter: 500, paidPerChapter: 20, totalMembers: 5000, totalPaid: 200 },
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' },
      }
    );
  } catch (err) {
    console.error('[api/chapters/leaderboard] error:', err?.message || err);
    return NextResponse.json({ ok: false, error: err?.message || 'Failed to compute chapter leaderboard' }, { status: 500 });
  }
}
