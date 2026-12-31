import { adminDb } from './firebaseAdmin.js';
import { STARTER_POSTS, normalizePostDoc, DEFAULT_AUTHORS, isPostLiveNow } from './editorialData.js';

function toPlainValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === 'function') {
    try { return val.toDate().toISOString(); } catch { return null; }
  }
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(toPlainValue);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = toPlainValue(v);
    }
    return out;
  }
  return val;
}

export const DEFAULT_MONETIZATION = {
  global_enabled: false,
  adsense_client_id: '',
  templates: {
    homepage: false,
    blog_hub: true,
    blog_article: true,
    glossary: true,
    courses_rewarded: false,
  },
  slots: {
    homepage_banner: '',
    blog_hub_top: '',
    article_top: '',
    article_mid: '',
    article_bottom: '',
    gam_rewarded_unit: '',
  },
  sidebar_video_ad: {
    enabled: false,
    label: 'Sponsored',
    title: '',
    youtube_url: '',
    cta_text: '',
    cta_url: '',
  },
  ads_txt: '# Manage authorized sellers in Admin -> Settings -> Monetization\n',
};

export const DEFAULT_MERCHANDISING = {
  hero_post_slug: 'why-africa-poised-to-lead-web3',
  featured_slugs: [],
  trending_tags: ['Africa Web3', 'Stablecoins', 'Campus Nodes', 'Remote Careers'],
  takeover_banner: '',
};

export async function getPublishedPosts() {
  const map = new Map();
  for (const starter of STARTER_POSTS) {
    const norm = normalizePostDoc(starter.id, starter);
    map.set(norm.slug, norm);
  }

  try {
    const snap = await adminDb
      .collection('blog')
      .where('status', 'in', ['published', 'scheduled'])
      .limit(500)
      .get();

    snap.docs.forEach((docSnap) => {
      const norm = normalizePostDoc(docSnap.id, docSnap.data());
      if (isPostLiveNow(norm)) {
        map.set(norm.slug, norm);
      }
    });
  } catch (err) {
    console.warn('[blogServer] getPublishedPosts fallback:', err?.message || err);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
    return new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime();
  });
}

export async function getPostBySlug(slug) {
  const clean = decodeURIComponent(String(slug || '')).trim().toLowerCase();
  if (!clean) return null;

  try {
    const bySlug = await adminDb
      .collection('blog')
      .where('slug', '==', clean)
      .where('status', 'in', ['published', 'scheduled'])
      .limit(1)
      .get();
    if (!bySlug.empty) {
      const docSnap = bySlug.docs[0];
      const norm = normalizePostDoc(docSnap.id, docSnap.data());
      if (isPostLiveNow(norm)) return norm;
    }

    const byId = await adminDb.collection('blog').doc(clean).get();
    if (byId.exists) {
      const norm = normalizePostDoc(byId.id, byId.data());
      if (isPostLiveNow(norm)) return norm;
    }
  } catch (err) {
    console.warn('[blogServer] getPostBySlug fallback:', err?.message || err);
  }

  const starter = STARTER_POSTS.find((p) => p.slug === clean || p.id === clean);
  return starter ? normalizePostDoc(starter.id, starter) : null;
}

export async function getAuthorProfile(authorId, fallbackName, fallbackRole = '') {
  const key = String(authorId || 'sofe-research').toLowerCase();
  try {
    const snap = await adminDb.collection('authors').doc(key).get();
    if (snap.exists) {
      const data = toPlainValue({ id: snap.id, ...snap.data() });
      if (!fallbackName || String(data.name || '').trim().toLowerCase() === String(fallbackName).trim().toLowerCase()) {
        return data;
      }
    }
  } catch (_) {}
  if (
    DEFAULT_AUTHORS[key] &&
    (!fallbackName || DEFAULT_AUTHORS[key].name.toLowerCase() === String(fallbackName).trim().toLowerCase())
  ) {
    return DEFAULT_AUTHORS[key];
  }
  return {
    id: key,
    name: fallbackName || DEFAULT_AUTHORS['sofe-research'].name,
    role: fallbackRole || 'Contributor, Sofe Node',
    bio: DEFAULT_AUTHORS['sofe-research'].bio,
    x_handle: 'sofenode',
    disclosure: DEFAULT_AUTHORS['sofe-research'].disclosure,
  };
}

export async function getHomepageMerchandising() {
  try {
    const snap = await adminDb.collection('settings').doc('homepage_merchandising').get();
    if (snap.exists) return toPlainValue({ ...DEFAULT_MERCHANDISING, ...snap.data() });
  } catch (_) {}
  return DEFAULT_MERCHANDISING;
}

export async function getMonetizationConfig() {
  try {
    const snap = await adminDb.collection('settings').doc('monetization').get();
    if (snap.exists) {
      const d = toPlainValue(snap.data() || {});
      return {
        ...DEFAULT_MONETIZATION,
        ...d,
        templates: { ...DEFAULT_MONETIZATION.templates, ...(d.templates || {}) },
        slots: { ...DEFAULT_MONETIZATION.slots, ...(d.slots || {}) },
      };
    }
  } catch (_) {}
  return DEFAULT_MONETIZATION;
}
