import { NextResponse } from 'next/server';
import { CHALLENGE_QUESTION_POOLS, MODULE_NAMES } from '@/lib/challengeQuizServer';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const rawModule = String(searchParams.get('module') || 'mod-1').trim().toLowerCase();
  const pool = CHALLENGE_QUESTION_POOLS[rawModule] || CHALLENGE_QUESTION_POOLS.default;
  const moduleTitle = MODULE_NAMES[rawModule] || MODULE_NAMES.default;

  return NextResponse.json({
    ok: true,
    moduleId: rawModule,
    moduleTitle,
    questions: pool.map(({ id, text, options }) => ({ id, text, options })),
  });
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const rawModule = String(body.moduleId || 'mod-1').trim().toLowerCase();
  const pool = CHALLENGE_QUESTION_POOLS[rawModule] || CHALLENGE_QUESTION_POOLS.default;
  const answers = body.answers;

  let correctCount = 0;
  const results = pool.map((q, idx) => {
    const rawPick = Array.isArray(answers) ? answers[idx] : answers && typeof answers === 'object' ? answers[idx] ?? answers[String(idx)] : undefined;
    const selected = rawPick === undefined || rawPick === null || rawPick === '' ? -1 : Number(rawPick);
    const isCorrect = selected === q.correct;
    if (isCorrect) correctCount += 1;
    return {
      id: q.id,
      isCorrect,
      correct: q.correct,
      explanation: q.explanation,
    };
  });

  const total = pool.length;
  const scorePct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

  return NextResponse.json({
    ok: true,
    correctCount,
    total,
    scorePct,
    results,
  });
}
