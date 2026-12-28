import { adminDb } from '@/lib/firebaseAdmin';
import { DIRECTORY_CATEGORIES, STARTER_DIRECTORY } from '@/lib/sprint3Data';

export function normalizeDirectoryDoc(id, data = {}) {
  const name = String(data.name || 'Unnamed Initiative').trim();
  const slug = String(data.slug || id || name)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');

  const validCat = DIRECTORY_CATEGORIES.some((c) => c.id === data.category)
    ? data.category
    : 'protocol_ecosystem';

  return {
    id,
    slug,
    name,
    category: validCat,
    region: String(data.region || 'Pan-African').trim(),
    stage: String(data.stage || 'Active Ecosystem').trim(),
    status: data.status || 'published',
    website: String(data.website || '').trim(),
    short_summary: String(data.short_summary || '').trim(),
    sofe_editorial_note: String(data.sofe_editorial_note || '').trim(),
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    related_blog_slug: String(data.related_blog_slug || '').trim(),
    related_course_id: String(data.related_course_id || 'foundation').trim(),
    updated_at: data.updated_at?.toDate ? data.updated_at.toDate().toISOString() : (data.updated_at || null),
  };
}

export async function getPublishedDirectoryEntries() {
  const bySlug = new Map();
  for (const item of STARTER_DIRECTORY) {
    bySlug.set(item.slug, normalizeDirectoryDoc(item.id, item));
  }

  try {
    const snap = await adminDb
      .collection('directory')
      .where('status', '==', 'published')
      .limit(120)
      .get();

    snap.docs.forEach((d) => {
      const norm = normalizeDirectoryDoc(d.id, d.data());
      if (norm.slug) bySlug.set(norm.slug, norm);
    });
  } catch (err) {
    console.warn('[directoryServer] Falling back to STARTER_DIRECTORY:', err?.message || err);
  }

  return Array.from(bySlug.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getDirectoryEntryBySlug(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return null;
  const all = await getPublishedDirectoryEntries();
  return all.find((item) => item.slug === clean || item.id === clean) || null;
}
