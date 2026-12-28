import BlogClient from '@/components/BlogClient';
import { getPublishedPosts, getHomepageMerchandising, getMonetizationConfig } from '@/lib/blogServer';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

const BLOG_DESC =
  'Sofe Node Blog — Web3 news, African stablecoin analysis, beginner blockchain primers, career playbooks, and official Sofe Node announcements.';

export const metadata = {
  title: { absolute: 'Sofe Node Blog' },
  description: BLOG_DESC,
  alternates: { canonical: canonicalUrl('/blog') },
  openGraph: {
    title: 'Sofe Node Blog',
    description: BLOG_DESC,
    url: canonicalUrl('/blog'),
    siteName: 'Sofe Node Blog',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@SofeNode',
    title: 'Sofe Node Blog',
    description: BLOG_DESC,
  },
};

export default async function BlogPage() {
  const [initialPosts, merchandising, monetization] = await Promise.all([
    getPublishedPosts(),
    getHomepageMerchandising(),
    getMonetizationConfig(),
  ]);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Sofe Node Blog',
    url: canonicalUrl('/blog'),
    description: BLOG_DESC,
    publisher: {
      '@type': 'Organization',
      name: 'Sofe Node',
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/images/Nodes/SofeLogoHome.png`,
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <BlogClient
        initialPosts={initialPosts}
        merchandising={merchandising}
        monetization={monetization}
      />
    </>
  );
}
