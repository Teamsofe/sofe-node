import { DEFAULT_AUTHORS, STARTER_POSTS, normalizePostDoc } from './editorialData.js';
import { STARTER_ARTICLE_QUIZZES } from './blogQuizServer.js';
import { STARTER_GLOSSARY } from './sprint2Data.js';
import { STARTER_DIRECTORY } from './sprint3Data.js';

export async function seedAllEditorialContent({ adminDb, FieldValue, actorUid = 'system_seed' }) {
  const summary = {
    blog: { seeded: 0, skipped: 0 },
    glossary: { seeded: 0, skipped: 0 },
    directory: { seeded: 0, skipped: 0 },
    authors: { seeded: 0, skipped: 0 },
    settings: { seeded: 0, skipped: 0 },
  };

  // 1. Starter Blog Posts (with full HTML, SEO word counts, and Sprint 2 quizzes)
  for (const rawPost of STARTER_POSTS) {
    const norm = normalizePostDoc(rawPost.id, rawPost);
    const ref = adminDb.collection('blog').doc(norm.slug);
    const snap = await ref.get();
    if (snap.exists) {
      summary.blog.skipped += 1;
      continue;
    }
    const quizQuestions = STARTER_ARTICLE_QUIZZES[norm.slug] || [];
    await ref.set({
      title: norm.title,
      slug: norm.slug,
      format: norm.format,
      category: norm.category,
      tags: norm.tags,
      author: norm.author,
      author_id: norm.author_id,
      author_uid: actorUid,
      cover_image_url: norm.cover_image_url,
      cover_alt: norm.cover_alt,
      sofe_perspective: norm.sofe_perspective,
      excerpt: norm.excerpt,
      snippet: norm.snippet,
      seo_title: norm.seo_title,
      seo_description: norm.seo_description,
      is_featured: Boolean(norm.is_featured),
      is_sponsored: Boolean(norm.is_sponsored),
      sponsor_name: norm.sponsor_name || '',
      contentHtml: norm.contentHtml,
      corrections: norm.corrections || [],
      quiz_pool_count: quizQuestions.length,
      word_count: norm.word_count,
      read_time: norm.read_time,
      views: norm.views || 0,
      status: 'published',
      published_at: norm.published_at ? new Date(norm.published_at) : FieldValue.serverTimestamp(),
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
    if (quizQuestions.length > 0) {
      const qBatch = adminDb.batch();
      quizQuestions.forEach((q, idx) => {
        qBatch.set(ref.collection('quizPool').doc(`q${idx + 1}`), {
          id: `q${idx + 1}`,
          questionText: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation || '',
          difficulty: q.difficulty || 'medium',
          order: idx + 1,
          updated_at: FieldValue.serverTimestamp(),
        });
      });
      await qBatch.commit();
    }
    summary.blog.seeded += 1;
  }

  // 2. Starter Word of the Day & Glossary Terms
  for (const term of STARTER_GLOSSARY) {
    const ref = adminDb.collection('glossary').doc(term.slug);
    const snap = await ref.get();
    if (snap.exists) {
      summary.glossary.skipped += 1;
      continue;
    }
    await ref.set({
      word: term.word,
      slug: term.slug,
      category: term.category,
      short_definition: term.short_definition,
      deep_explanation: term.deep_explanation || '',
      african_example: term.african_example || '',
      related_url: term.related_url || '/academy',
      scheduled_date: term.scheduled_date || '',
      status: term.status || 'published',
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
    summary.glossary.seeded += 1;
  }

  // 3. Starter African Web3 Directory Listings
  for (const entry of STARTER_DIRECTORY) {
    const ref = adminDb.collection('directory').doc(entry.slug);
    const snap = await ref.get();
    if (snap.exists) {
      summary.directory.skipped += 1;
      continue;
    }
    await ref.set({
      name: entry.name,
      slug: entry.slug,
      category: entry.category,
      region: entry.region,
      stage: entry.stage,
      status: entry.status || 'published',
      website: entry.website || '',
      short_summary: entry.short_summary || '',
      sofe_editorial_note: entry.sofe_editorial_note || '',
      highlights: Array.isArray(entry.highlights) ? entry.highlights : [],
      related_blog_slug: entry.related_blog_slug || '',
      related_course_id: entry.related_course_id || 'foundation',
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actorUid,
    });
    summary.directory.seeded += 1;
  }

  // 4. Author Authority Profiles
  for (const [authorId, profile] of Object.entries(DEFAULT_AUTHORS)) {
    const ref = adminDb.collection('authors').doc(authorId);
    const snap = await ref.get();
    if (snap.exists) {
      summary.authors.skipped += 1;
      continue;
    }
    await ref.set({
      ...profile,
      updated_at: FieldValue.serverTimestamp(),
    });
    summary.authors.seeded += 1;
  }

  // 5. Merchandising & Monetization Defaults (if absent)
  const merchRef = adminDb.collection('settings').doc('homepage_merchandising');
  if (!(await merchRef.get()).exists) {
    await merchRef.set({
      hero_post_slug: 'why-africa-poised-to-lead-web3',
      featured_slugs: [
        'why-africa-poised-to-lead-web3',
        'blockchain-basics-first-timer',
        'how-to-land-remote-web3-job',
      ],
      trending_tags: ['Africa Web3', 'Stablecoins', 'Campus Nodes', 'Remote Careers'],
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actorUid,
    });
    summary.settings.seeded += 1;
  } else {
    summary.settings.skipped += 1;
  }

  const monRef = adminDb.collection('settings').doc('monetization');
  if (!(await monRef.get()).exists) {
    await monRef.set({
      global_enabled: false,
      adsense_client_id: '',
      house_spotlight_duration: 30,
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
        article_bottom: '',
        gam_rewarded_unit: '',
      },
      ads_txt: '',
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actorUid,
    });
    summary.settings.seeded += 1;
  } else {
    summary.settings.skipped += 1;
  }

  return summary;
}
