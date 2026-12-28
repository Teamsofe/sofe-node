import BlogClient from '@/components/BlogClient';
import { getPublishedPosts, getHomepageMerchandising, getMonetizationConfig } from '@/lib/blogServer';
import { canonicalUrl } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Blog & Web3 Research Insights',
  description:
    'Web3 journalism, African stablecoin analysis, beginner blockchain primers, and builder career guides from Sofe Node.',
  alternates: { canonical: canonicalUrl('/blog') },
};

export default async function BlogPage() {
  const [initialPosts, merchandising, monetization] = await Promise.all([
    getPublishedPosts(),
    getHomepageMerchandising(),
    getMonetizationConfig(),
  ]);

  return (
    <BlogClient
      initialPosts={initialPosts}
      merchandising={merchandising}
      monetization={monetization}
    />
  );
}
