import { SITE_URL } from '@/lib/siteUrl';

export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/blog',
          '/blog/rss.xml',
          '/glossary',
          '/directory',
          '/services',
          '/for-ecosystems',
          '/for-talents',
          '/media/',
          '/api/drive-image',
          '/academy',
          '/courses',
          '/bounties',
          '/cbie',
          '/bce',
          '/events',
          '/about',
          '/contact',
          '/privacy',
          '/terms',
          '/editorial-guidelines',
        ],
        disallow: [
          '/admin',
          '/admin/',
          '/admin-dashboard',
          '/admin-dashboard-v2',
          '/admin-dashboard-v2.html',
          '/dashboard',
          '/login',
          '/signup',
          '/payment',
          '/payment-flow',
          '/apply',
          '/cbie-application',
          '/course-view',
          '/api/',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
