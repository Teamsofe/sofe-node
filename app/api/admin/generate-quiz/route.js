import { NextResponse } from 'next/server';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';
import { generateQuizPoolForPost } from '@/lib/aiEditorialPipeline';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  try {
    const result = await generateQuizPoolForPost({
      slug: body.slug || '',
      title: body.title || '',
      contentHtml: body.contentHtml || '',
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const status = err?.status || 500;
    console.error('[api/admin/generate-quiz] error:', err?.message || err);
    return NextResponse.json(
      { error: err?.message || 'AI quiz generation failed.' },
      { status }
    );
  }
}
