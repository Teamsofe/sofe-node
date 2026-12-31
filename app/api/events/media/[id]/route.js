import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(_request, { params }) {
  try {
    const id = String(params?.id || '').trim();
    if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid media ID.' }, { status: 400 });
    }

    const snap = await adminDb.collection('event_media').doc(id).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
    }

    const d = snap.data() || {};
    const mime = String(d.mime_type || 'image/jpeg');
    const b64 = String(d.data_base64 || '');
    if (!b64) {
      return NextResponse.json({ error: 'Empty image data.' }, { status: 404 });
    }

    const bytes = Buffer.from(b64, 'base64');
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(bytes.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[GET /api/events/media/[id]] Error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to load image.' }, { status: 500 });
  }
}
