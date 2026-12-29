import { canonicalUrl } from '@/lib/siteUrl';
import { getPublishedPosts } from '@/lib/blogServer';
import { getPublishedGlossaryTerms } from '@/lib/glossaryServer';
import { getPublishedDirectoryEntries } from '@/lib/directoryServer';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const now = new Date();

  const staticRoutes = [
    { url: canonicalUrl('/'), lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: canonicalUrl('/blog'), lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: canonicalUrl('/glossary'), lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: canonicalUrl('/directory'), lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: canonicalUrl('/advertise'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalUrl('/academy'), lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: canonicalUrl('/courses'), lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: canonicalUrl('/bounties'), lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: canonicalUrl('/cbie'), lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: canonicalUrl('/bce'), lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: canonicalUrl('/events'), lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: canonicalUrl('/ecosystem'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalUrl('/services'), lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: canonicalUrl('/for-ecosystems'), lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: canonicalUrl('/for-talents'), lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: canonicalUrl('/services/talent'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalUrl('/services/partners'), lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalUrl('/about'), lastModified: now, changeFrequency: 'monthly', priority: 0.65 },
    { url: canonicalUrl('/contact'), lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: canonicalUrl('/privacy'), lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
    { url: canonicalUrl('/terms'), lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
    { url: canonicalUrl('/editorial-guidelines'), lastModified: now, changeFrequency: 'yearly', priority: 0.4 },
  ];

  let blogRoutes = [];
  try {
    const posts = await getPublishedPosts();
    blogRoutes = posts.map((post) => ({
      url: canonicalUrl(`/blog/${encodeURIComponent(post.slug)}`),
      lastModified: new Date(post.updated_at || post.published_at || now),
      changeFrequency: 'weekly',
      priority: post.is_featured ? 0.9 : 0.8,
    }));
  } catch (_) {}

  let glossaryRoutes = [];
  try {
    const terms = await getPublishedGlossaryTerms();
    glossaryRoutes = terms.map((term) => ({
      url: canonicalUrl(`/glossary/${encodeURIComponent(term.slug)}`),
      lastModified: new Date(term.updated_at || now),
      changeFrequency: 'monthly',
      priority: 0.72,
    }));
  } catch (_) {}

  let directoryRoutes = [];
  try {
    const entries = await getPublishedDirectoryEntries();
    directoryRoutes = entries.map((entry) => ({
      url: canonicalUrl(`/directory/${encodeURIComponent(entry.slug)}`),
      lastModified: new Date(entry.updated_at || now),
      changeFrequency: 'monthly',
      priority: 0.75,
    }));
  } catch (_) {}

  let dynamicCourseRoutes = [];
  let dynamicBountyRoutes = [];
  try {
    const [coursesSnap, bountiesSnap] = await Promise.all([
      adminDb.collection('courses').where('status', '==', 'published').limit(50).get(),
      adminDb.collection('bounties').where('status', 'in', ['open', 'active']).limit(50).get(),
    ]);

    dynamicCourseRoutes = coursesSnap.docs.map((d) => ({
      url: canonicalUrl(`/courses/${encodeURIComponent(d.data().slug || d.id)}`),
      lastModified: d.data().updated_at?.toDate ? d.data().updated_at.toDate() : now,
      changeFrequency: 'weekly',
      priority: 0.8,
    }));

    dynamicBountyRoutes = bountiesSnap.docs.map((d) => ({
      url: canonicalUrl(`/bounties/${encodeURIComponent(d.id)}`),
      lastModified: d.data().updated_at?.toDate ? d.data().updated_at.toDate() : now,
      changeFrequency: 'weekly',
      priority: 0.75,
    }));
  } catch (_) {}

  return [...staticRoutes, ...blogRoutes, ...glossaryRoutes, ...directoryRoutes, ...dynamicCourseRoutes, ...dynamicBountyRoutes];
}
