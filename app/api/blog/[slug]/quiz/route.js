import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';
import { getQuizForArticle } from '@/lib/blogQuizServer';
import { slugifyPost } from '@/lib/editorialData';

export const dynamic = 'force-dynamic';

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function GET(req, { params }) {
  const user = await verifySignedInUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const slug = slugifyPost(decodeURIComponent(params?.slug || ''));
  if (!slug) {
    return NextResponse.json({ error: 'Article slug required' }, { status: 400 });
  }

  const blogRef = adminDb.collection('blog').doc(slug);
  const attemptRef = adminDb.collection('blog_quiz_attempts').doc(`${user.uid}_${slug}`);

  const [attemptSnap, poolSnap, blogSnap] = await Promise.all([
    attemptRef.get(),
    blogRef.collection('quizPool').orderBy('order', 'asc').get().catch(() => null),
    blogRef.get(),
  ]);

  const attempt = attemptSnap.exists ? attemptSnap.data() || {} : {};
  if (attempt.passed === true) {
    return NextResponse.json({
      ok: true,
      passed: true,
      score: attempt.bestScore || 3,
      total: 3,
      questions: [],
    });
  }

  // Load authoritative pool: prefer 9-question subcollection; fall back cleanly for starter/manual posts
  let pool = [];
  if (poolSnap && !poolSnap.empty) {
    pool = poolSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } else {
    const blogData = blogSnap.exists ? blogSnap.data() || {} : {};
    const fallbackQs = getQuizForArticle({ slug, ...blogData });
    pool = fallbackQs.map((q, idx) => ({
      id: `inline_${idx + 1}`,
      questionText: q.question,
      options: q.options,
      difficulty: 'medium',
    }));
  }

  const byId = new Map(pool.map((q) => [q.id, q]));
  let activeIds = Array.isArray(attempt.activeQuestionIds)
    ? attempt.activeQuestionIds.filter((id) => byId.has(id))
    : [];

  if (activeIds.length !== 3) {
    const seen = new Set(Array.isArray(attempt.seenQuestionIds) ? attempt.seenQuestionIds : []);
    const lastActive = new Set(Array.isArray(attempt.lastAttemptQuestionIds) ? attempt.lastAttemptQuestionIds : []);

    let unseen = pool.filter((q) => !seen.has(q.id));
    let nextSeenList = Array.from(seen);

    if (unseen.length < 3) {
      // Pool exhausted: reset seenQuestionIds while excluding immediate prior attempt so retry serves fresh questions
      unseen = pool.filter((q) => !lastActive.has(q.id));
      if (unseen.length < 3) unseen = pool;
      nextSeenList = [];
    }

    const picked = shuffleArray(unseen).slice(0, Math.min(3, pool.length));
    activeIds = picked.map((q) => q.id);
    const updatedSeen = Array.from(new Set([...nextSeenList, ...activeIds]));

    await attemptRef.set(
      {
        userId: user.uid,
        postId: slug,
        passed: false,
        bestScore: Number(attempt.bestScore || 0),
        attemptCount: Number(attempt.attemptCount || 0),
        activeQuestionIds: activeIds,
        seenQuestionIds: updatedSeen,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  // CRITICAL SECURITY: strip correctIndex & explanation before returning to reader
  const sanitizedQuestions = activeIds
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((q) => ({
      id: q.id,
      questionText: q.questionText,
      options: q.options,
      difficulty: q.difficulty || 'medium',
    }));

  return NextResponse.json({
    ok: true,
    passed: false,
    poolSize: pool.length,
    attemptCount: Number(attempt.attemptCount || 0),
    questions: sanitizedQuestions,
  });
}
