import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';
import { slugifyPost } from '@/lib/editorialData';

export const dynamic = 'force-dynamic';

const PoolQuestionUpdateSchema = z.object({
  id: z.string().min(1).max(40),
  questionText: z.string().min(5).max(300),
  options: z.array(z.string().min(1).max(200)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().max(350).optional().default(''),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
});

export async function GET(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const slug = slugifyPost(searchParams.get('slug') || '');
  if (!slug) return NextResponse.json({ error: 'slug query parameter required' }, { status: 400 });

  const snap = await adminDb.collection('blog').doc(slug).collection('quizPool').orderBy('order', 'asc').get().catch(() => null);
  const questions = snap
    ? snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];
  return NextResponse.json({ ok: true, slug, questions });
}

export async function PUT(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const slug = slugifyPost(body.slug || '');
  if (!slug) return NextResponse.json({ error: 'Valid slug is required' }, { status: 400 });

  let parsedQuestions = [];
  try {
    parsedQuestions = z.array(PoolQuestionUpdateSchema).min(1).max(12).parse(body.questions || []);
  } catch (err) {
    return NextResponse.json({ error: 'Invalid question schema: ' + (err?.message || '') }, { status: 400 });
  }

  const blogRef = adminDb.collection('blog').doc(slug);
  const batch = adminDb.batch();
  parsedQuestions.forEach((q, idx) => {
    batch.set(
      blogRef.collection('quizPool').doc(q.id || `q${idx + 1}`),
      {
        id: q.id || `q${idx + 1}`,
        questionText: q.questionText.trim(),
        options: q.options.map((o) => o.trim()),
        correctIndex: q.correctIndex,
        explanation: q.explanation.trim(),
        difficulty: q.difficulty,
        order: idx + 1,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: actor.uid,
      },
      { merge: true }
    );
  });

  batch.set(
    blogRef,
    {
      quiz_pool_count: parsedQuestions.length,
      quiz_questions: parsedQuestions.slice(0, 3).map((q) => ({
        question: q.questionText.trim(),
        options: q.options.map((o) => o.trim()),
        correctIndex: q.correctIndex,
        explanation: q.explanation.trim(),
      })),
      updated_at: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();
  return NextResponse.json({ ok: true, slug, count: parsedQuestions.length });
}
