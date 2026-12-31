import { NextResponse } from 'next/server';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';
import { generateStrategistDraftAndQuiz } from '@/lib/aiEditorialPipeline';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  try {
    const result = await generateStrategistDraftAndQuiz({
      actorUid: actor.uid,
      selectedHeadline: body.selectedHeadline || body.title || '',
      sourceUrl: body.sourceUrl || '',
      sourceName: body.sourceName || '',
      existingSummary: body.existingSummary || '',
      slug: body.slug || '',
      category: body.category || '',
      regenerate: body.regenerate !== false,
      format: body.format || 'deep_dive',
      pillar: body.pillar || 'auto',
      scheduledAt: body.scheduledAt || null,
      dailyBriefDate: body.dailyBriefDate || '',
      dailyBriefSlot: body.dailyBriefSlot || null,
      autoSchedule: Boolean(body.autoSchedule),
      skipQuiz: Boolean(body.skipQuiz),
      skipResearch: body.skipResearch !== false,
      researchNotes: typeof body.researchNotes === 'string' ? body.researchNotes : '',
      researchUrls: Array.isArray(body.researchUrls) ? body.researchUrls : [],
      conditions: body.conditions || {},
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const status = err?.status || 500;
    console.error('[api/admin/generate-post] error:', err?.message || err);
    return NextResponse.json(
      {
        error: err?.message || 'AI post & quiz generation failed.',
        existingSlug: err?.existingSlug || undefined,
      },
      { status }
    );
  }
}
