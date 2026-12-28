import HomeClient from '@/components/HomeClient';
import { getPublishedPosts, getHomepageMerchandising, getMonetizationConfig } from '@/lib/blogServer';
import { resolveActiveHeroSlug } from '@/lib/editorialData';
import { canonicalUrl } from '@/lib/siteUrl';

export const revalidate = 300;

export const metadata = {
  title: "Sofe Node — Africa's Node for Web3 Growth",
  description:
    "Africa's distribution infrastructure for Web3. Market entry, active users and retention for protocols. Learn, earn, build reputation and get rewarded for talent.",
  alternates: { canonical: canonicalUrl('/') },
};

export default async function HomePage() {
  const [posts, merchandising, monetization] = await Promise.all([
    getPublishedPosts(),
    getHomepageMerchandising(),
    getMonetizationConfig(),
  ]);

  const activeHero = resolveActiveHeroSlug(merchandising, posts);
  const orderedSlugs = [
    activeHero,
    merchandising?.hero_post_slug,
    ...(Array.isArray(merchandising?.featured_slugs) ? merchandising.featured_slugs : []),
  ].filter(Boolean);

  const bySlug = new Map(posts.map((p) => [p.slug, p]));
  const picked = [];
  for (const slug of orderedSlugs) {
    if (bySlug.has(slug) && !picked.some((p) => p.slug === slug)) {
      picked.push(bySlug.get(slug));
    }
  }
  for (const p of posts) {
    if (picked.length >= 3) break;
    if (!picked.some((x) => x.slug === p.slug)) picked.push(p);
  }

  return (
    <HomeClient
      featuredPosts={picked.slice(0, 3)}
      monetization={monetization}
    />
  );
}
