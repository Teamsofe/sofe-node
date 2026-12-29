import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';
import { getQuizForArticle } from '@/lib/blogQuizServer';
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
  const [poolSnap, blogSnap] = await Promise.all([
    blogRef.collection('quizPool').orderBy('order', 'asc').get().catch(() => null),
    blogRef.get(),
  ]);

  // Load authoritative answer key strictly on the server
  const keyById = new Map();
  if (poolSnap && !poolSnap.empty) {
    poolSnap.docs.forEach((d) => {
      keyById.set(d.id, d.data());
    });
  } else {
    const blogData = blogSnap.exists ? blogSnap.data() || {} : {};
    getQuizForArticle({ slug, ...blogData }).forEach((q, idx) => {
      keyById.set(`inline_${idx + 1}`, {
        questionText: q.question || q.questionText,
        correctIndex: q.correctIndex,
        explanation: q.explanation || '',
      });
    });
  }

  const submittedMap = new Map(body.answers.map((a) => [a.questionId, a.selectedIndex]));

  // Guest preview grading (does not persist attempts, never exposes answer key on failure)
  if (!user) {
    const gradedIds = body.answers
      .map((a) => a.questionId)
      .filter((qId) => keyById.has(qId))
      .slice(0, 3);
    if (!gradedIds.length) {
      return NextResponse.json({ error: 'Quiz questions could not be matched. Please reload.' }, { status: 400 });
    }

    let score = 0;
    const rawExplanations = gradedIds.map((qId) => {
      const q = keyById.get(qId);
      const isCorrect = Number(submittedMap.get(qId)) === Number(q.correctIndex);
      if (isCorrect) score += 1;
      return {
        questionId: qId,
        isCorrect,
        rawExplanation: q.explanation || '',
      };
    });

    const total = gradedIds.length;
    const passed = score >= Math.min(2, total);
    const explanations = rawExplanations.map((item) => ({
      questionId: item.questionId,
      isCorrect: item.isCorrect,
      explanation: passed || item.isCorrect ? item.rawExplanation : '',
    }));

    return NextResponse.json({
      ok: true,
      score,
      total,
      passed,
      explanations,
    });
  }

  const attemptRef = adminDb.collection('blog_quiz_attempts').doc(`${user.uid}_${slug}`);
  const attemptSnap = await attemptRef.get();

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

  let score = 0;
  const rawExplanations = [];

  for (const qId of activeIds) {
    const q = keyById.get(qId);
    if (!q) continue;
    const chosen = submittedMap.get(qId);
    const isCorrect = Number(chosen) === Number(q.correctIndex);
    if (isCorrect) score += 1;
    rawExplanations.push({
      questionId: qId,
      isCorrect,
      rawExplanation: q.explanation || '',
    });
  }

  const total = activeIds.length;
  const passed = score >= Math.min(2, total); // Strictly 2/3 pass rule
  const prevBest = Number(attempt.bestScore || 0);

  // Never leak correctIndex; only reveal explanations for all questions once passed
  const explanations = rawExplanations.map((item) => ({
    questionId: item.questionId,
    isCorrect: item.isCorrect,
    explanation: passed || item.isCorrect ? item.rawExplanation : '',
  }));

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
