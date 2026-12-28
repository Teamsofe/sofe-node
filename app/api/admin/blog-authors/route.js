import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

const ROLE_LABELS = {
  managing_editor: 'Managing Editor',
  social_media_manager: 'Social Media Manager',
  writer: 'Writer / Contributor',
};

export async function GET(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const authors = [
    {
      id: 'sofe-research',
      name: 'Sofe Research',
      roleLabel: 'Editorial Desk',
      authorRole: 'Sofe Node Editorial & Intelligence Desk',
    },
  ];
  const seenNames = new Set(['sofe research']);

  try {
    const snap = await adminDb
      .collection('users')
      .where('admin_role', 'in', ['managing_editor', 'social_media_manager', 'writer'])
      .get();

    const delegated = snap.docs
      .map((d) => {
        const u = d.data() || {};
        const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
        const emailPrefix = u.email ? String(u.email).split('@')[0] : '';
        const name = fullName || emailPrefix || 'Editorial Contributor';
        const roleKey = String(u.admin_role || '').trim();
        const roleLabel = ROLE_LABELS[roleKey] || 'Contributor';
        return {
          id: `admin-${d.id}`,
          uid: d.id,
          name,
          roleKey,
          roleLabel,
          authorRole: `${roleLabel}, Sofe Node`,
        };
      })
      .sort((a, b) => {
        const order = { managing_editor: 1, social_media_manager: 2, writer: 3 };
        const diff = (order[a.roleKey] || 9) - (order[b.roleKey] || 9);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });

    for (const item of delegated) {
      const key = item.name.toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      authors.push(item);
    }
  } catch (err) {
    console.warn('[api/admin/blog-authors] query error:', err?.message || err);
  }

  return NextResponse.json({ ok: true, authors });
}
