import BlogClient from '@/components/BlogClient';
import { getPublishedPosts, getHomepageMerchandising, getMonetizationConfig } from '@/lib/blogServer';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

const BLOG_TITLE = 'Sofe Node Blog: Africa Web3 & Tech Intelligence';
const BLOG_DESC =
  'Explore African tech startups, blockchain adoption, policy breakdowns, and verified Web3 jobs on the Sofe Node Blog.';

export const metadata = {
  title: { absolute: BLOG_TITLE },
  description: BLOG_DESC,
  alternates: { canonical: canonicalUrl('/blog') },
  openGraph: {
    title: BLOG_TITLE,
    description: BLOG_DESC,
    url: canonicalUrl('/blog'),
    siteName: 'Sofe Node Blog',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@SofeNode',
    title: BLOG_TITLE,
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
    '@type': ['Blog', 'CollectionPage'],
    name: BLOG_TITLE,
    url: canonicalUrl('/blog'),
    description: BLOG_DESC,
    about: ['Web3', 'Blockchain', 'African Technology', 'Fintech'],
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
