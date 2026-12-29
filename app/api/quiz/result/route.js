import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { getStudentWeakestTopics, recordLocalDevAttempt } from '@/lib/studentAnalytics';
import { decryptQuizKey } from '@/lib/quizToken';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const body = await req.json();
    const { student_id, quiz_token, answers, attempts } = body;

    if (!student_id) {
      return new Response(JSON.stringify({ error: 'Missing student_id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let resolvedAttempts = Array.isArray(attempts) ? attempts : [];
    let score = null;
    let graded = null;

    if (quiz_token && Array.isArray(answers)) {
      let decoded;
      try {
        decoded = decryptQuizKey(quiz_token);
      } catch (tokErr) {
        return new Response(JSON.stringify({ error: tokErr?.message || 'Invalid quiz token.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const keyQuestions = Array.isArray(decoded?.questions) ? decoded.questions : [];
      const selectedById = new Map(
        answers.map((a, idx) => [String(a?.id || `q${idx + 1}`), String(a?.selected ?? '')])
      );

      let correctCount = 0;
      graded = keyQuestions.map((q, idx) => {
        const qId = String(q.id || `q${idx + 1}`);
        const selected = selectedById.get(qId) || '';
        const isCorrect = selected === q.correct_answer;
        if (isCorrect) correctCount += 1;
        return {
          id: qId,
          selected,
          isCorrect,
          correct_answer: q.correct_answer,
          explanation: q.explanation || '',
          topic: q.topic || 'blockchain-fundamentals',
        };
      });

      const total = keyQuestions.length;
      score = {
        correct: correctCount,
        total,
        percentage: total > 0 ? Math.round((correctCount / total) * 100) : 0,
      };
      resolvedAttempts = graded.map((g) => ({
        topic: g.topic,
        correct: g.isCorrect,
      }));
    }

    // If attempts are provided or derived from graded quiz, record them
    if (resolvedAttempts.length > 0) {
      try {
        const batch = adminDb.batch();
        const colRef = adminDb.collection('quiz_attempts');

        for (const item of resolvedAttempts) {
          const topic = String(item.topic || 'blockchain-fundamentals')
            .toLowerCase()
            .replace(/[^a-z0-9\-]/g, '-');
          const correct = Boolean(item.correct);

          const docRef = colRef.doc();
          batch.set(docRef, {
            student_id: String(student_id),
            topic,
            correct,
            created_at: FieldValue.serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (firestoreErr) {
        console.warn('Firestore write notice (recording to dev fallback):', firestoreErr.message);
        recordLocalDevAttempt(student_id, resolvedAttempts);
      }
    }

    // Query student's attempts and compute top 3 weakest topics
    const updatedWeakestTopics = await getStudentWeakestTopics(student_id);

    return new Response(
      JSON.stringify({
        success: true,
        recorded_count: resolvedAttempts.length,
        ...(score ? { score } : {}),
        ...(graded ? { graded } : {}),
        weakest_topics: updatedWeakestTopics,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    console.error('API /api/quiz/result error:', err);
    return new Response(JSON.stringify({ error: err.message || 'Internal quiz result error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
