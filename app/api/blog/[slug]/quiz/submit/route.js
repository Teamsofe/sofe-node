import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';
import { getQuizForArticle } from '@/lib/sprint2Data';
import { slugifyPost } from '@/lib/editorialData';

export const dynamic = 'force-dynamic';

const SubmitSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(60),
        selectedIndex: z.number().int().min(0).max(3),
      })
    )
    .min(1)
    .max(5),
});

export async function POST(req, { params }) {
  const user = await verifySignedInUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const slug = slugifyPost(decodeURIComponent(params?.slug || ''));
  if (!slug) {
    return NextResponse.json({ error: 'Article slug required' }, { status: 400 });
  }

  let body;
  try {
    body = SubmitSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Please answer all 3 quiz questions.' }, { status: 400 });
  }

  const blogRef = adminDb.collection('blog').doc(slug);
  const attemptRef = adminDb.collection('blog_quiz_attempts').doc(`${user.uid}_${slug}`);

  const [attemptSnap, poolSnap, blogSnap] = await Promise.all([
    attemptRef.get(),
    blogRef.collection('quizPool').get().catch(() => null),
    blogRef.get(),
  ]);

  if (!attemptSnap.exists) {
    return NextResponse.json({ error: 'No active quiz attempt found. Refresh questions first.' }, { status: 400 });
  }
  const attempt = attemptSnap.data() || {};
  if (attempt.passed === true) {
    return NextResponse.json({
      ok: true,
      score: attempt.bestScore || 3,
      total: 3,
      passed: true,
      explanations: [],
    });
  }

  const activeIds = Array.isArray(attempt.activeQuestionIds) ? attempt.activeQuestionIds : [];
  if (!activeIds.length) {
    return NextResponse.json({ error: 'Quiz questions already graded. Load fresh questions to retry.' }, { status: 400 });
  }

  // Load authoritative answer key from server only
  const keyById = new Map();
  if (poolSnap && !poolSnap.empty) {
    poolSnap.docs.forEach((d) => {
      keyById.set(d.id, d.data());
    });
  } else {
    const blogData = blogSnap.exists ? blogSnap.data() || {} : {};
    getQuizForArticle({ slug, ...blogData }).forEach((q, idx) => {
      keyById.set(`inline_${idx + 1}`, {
        questionText: q.question,
        correctIndex: q.correctIndex,
        explanation: q.explanation || '',
      });
    });
  }

  const submittedMap = new Map(body.answers.map((a) => [a.questionId, a.selectedIndex]));
  let score = 0;
  const explanations = [];

  for (const qId of activeIds) {
    const q = keyById.get(qId);
    if (!q) continue;
    const chosen = submittedMap.get(qId);
    const isCorrect = Number(chosen) === Number(q.correctIndex);
    if (isCorrect) score += 1;
    explanations.push({
      questionId: qId,
      isCorrect,
      correctIndex: q.correctIndex,
      explanation: q.explanation || '',
    });
  }

  const total = activeIds.length;
  const passed = score >= Math.min(2, total); // Strictly 2/3 pass rule
  const prevBest = Number(attempt.bestScore || 0);

  await attemptRef.set(
    {
      userId: user.uid,
      postId: slug,
      passed,
      bestScore: Math.max(prevBest, score),
      attemptCount: FieldValue.increment(1),
      lastAttemptQuestionIds: activeIds,
      activeQuestionIds: [],
      lastAttemptAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return NextResponse.json({
    ok: true,
    score,
    total,
    passed,
    explanations,
  });
}
