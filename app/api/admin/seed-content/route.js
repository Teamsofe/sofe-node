import { NextResponse } from 'next/server';
import { adminDb, getAdminAuth, FieldValue } from '@/lib/firebaseAdmin';
import { seedAllEditorialContent } from '@/lib/seedEditorialContent';

export const dynamic = 'force-dynamic';

const SEED_ROLES = new Set([
  'super_admin',
  'chief_operations',
  'managing_editor',
  'social_media_manager',
  'admin',
]);

export async function POST(req) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearer) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const decoded = await getAdminAuth().verifyIdToken(bearer);
    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    const u = userSnap.exists ? userSnap.data() || {} : {};
    if (!(u.role === 'admin' || SEED_ROLES.has(u.admin_role))) {
      return NextResponse.json({ error: 'Insufficient admin permissions' }, { status: 403 });
    }

    const summary = await seedAllEditorialContent({
      adminDb,
      FieldValue,
      actorUid: decoded.uid,
    });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    console.error('[api/admin/seed-content]', err?.message || err);
    return NextResponse.json({ error: 'Seed failed' }, { status: 500 });
  }
}
