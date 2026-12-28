import { adminDb } from './firebaseAdmin.js';
import { STARTER_GLOSSARY, selectTodaysWord } from './sprint2Data.js';
import { slugifyPost } from './editorialData.js';

export function normalizeGlossaryTerm(id, data = {}) {
  const word = data.word || 'Untitled Term';
  const slug = slugifyPost(data.slug || id || word) || id;
  return {
    id,
    slug,
    word,
    category: data.category || 'Web3 Basics',
    short_definition: data.short_definition || data.definition || '',
    deep_explanation: data.deep_explanation || '',
    african_example: data.african_example || data.practical_example || '',
    related_url: data.related_url || '/academy',
    scheduled_date: data.scheduled_date || '',
    status: data.status || 'published',
    updated_at: data.updated_at?.toDate ? data.updated_at.toDate().toISOString() : (data.updated_at || null),
  };
}

export async function getPublishedGlossaryTerms() {
  const map = new Map();
  for (const t of STARTER_GLOSSARY) {
    const norm = normalizeGlossaryTerm(t.id, t);
    map.set(norm.slug, norm);
  }
  try {
    const snap = await adminDb
      .collection('glossary')
      .where('status', '==', 'published')
      .limit(200)
      .get();
    snap.docs.forEach((docSnap) => {
      const norm = normalizeGlossaryTerm(docSnap.id, docSnap.data());
      map.set(norm.slug, norm);
    });
  } catch (err) {
    console.warn('[glossaryServer] fallback:', err?.message || err);
  }
  return Array.from(map.values()).sort((a, b) => a.word.localeCompare(b.word));
}

export async function getGlossaryTermBySlug(slug) {
  const clean = decodeURIComponent(String(slug || '')).trim().toLowerCase();
  if (!clean) return null;
  try {
    const byId = await adminDb.collection('glossary').doc(clean).get();
    if (byId.exists && byId.data()?.status === 'published') {
      return normalizeGlossaryTerm(byId.id, byId.data());
    }
    const q = await adminDb.collection('glossary').where('slug', '==', clean).where('status', '==', 'published').limit(1).get();
    if (!q.empty) return normalizeGlossaryTerm(q.docs[0].id, q.docs[0].data());
  } catch (_) {}
  const starter = STARTER_GLOSSARY.find((t) => t.slug === clean || t.id === clean);
  return starter ? normalizeGlossaryTerm(starter.id, starter) : null;
}

export async function getWordOfTheDay() {
  const all = await getPublishedGlossaryTerms();
  return selectTodaysWord(all);
}
