import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser } from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 600 * 1024; // 600KB max decoded image (keeps Firestore docs fast & under 1MB limit)
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function POST(request) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Sign in required to upload event images.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const dataUrl = String(body.data_url || '').trim();
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return NextResponse.json(
        { success: false, error: 'Please upload a valid JPG, PNG, or WebP image.' },
        { status: 400 }
      );
    }

    const mimeType = match[1];
    const base64Data = match[2];
    if (!ALLOWED_MIME.has(mimeType)) {
      return NextResponse.json({ success: false, error: 'Unsupported image format.' }, { status: 400 });
    }

    const buf = Buffer.from(base64Data, 'base64');
    if (buf.length === 0 || buf.length > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Compressed image must be under 600KB. Please pick a smaller image.' },
        { status: 400 }
      );
    }

    const ref = adminDb.collection('event_media').doc();
    await ref.set({
      uid: actor.uid,
      mime_type: mimeType,
      data_base64: base64Data,
      size_bytes: buf.length,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      id: ref.id,
      url: `/api/events/media/${ref.id}`,
      size_bytes: buf.length,
    });
  } catch (err) {
    console.error('[POST /api/events/upload-cover] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Could not upload cover image.' }, { status: 500 });
  }
}
