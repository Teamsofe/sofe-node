import { notFound } from 'next/navigation';
import {
  getPostBySlug,
  getPublishedPosts,
  getAuthorProfile,
  getMonetizationConfig,
  getHomepageMerchandising,
} from '@/lib/blogServer';
import { getSanitizedInitialBlogQuiz } from '@/lib/blogQuizServer';
import { adminDb } from '@/lib/firebaseAdmin';
import { resolveActiveHeroSlug } from '@/lib/editorialData';
import { sanitizeEditorialHtml } from '@/lib/sanitizeHtml';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';
import BlogArticleClient from '@/components/BlogArticleClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const post = await getPostBySlug(params?.slug);
  if (!post) {
    return {
      title: 'Article Not Found',
      robots: { index: false, follow: false },
    };
  }

  const url = canonicalUrl(`/blog/${encodeURIComponent(post.slug)}`);
  const shareImageUrl = post.cover_image_url
    ? (/^https?:\/\//i.test(post.cover_image_url) ? post.cover_image_url : canonicalUrl(post.cover_image_url))
    : `${SITE_URL}/images/Nodes/SofeLogoHome.png`;
  const isDriveCover = /\/media\/drive\//i.test(shareImageUrl);
  const ogImages = [
    {
      url: shareImageUrl,
      alt: post.cover_alt || post.title,
      ...(isDriveCover ? { width: 1600, height: 900 } : {}),
    },
  ];

  return {
    title: post.seo_title || post.title,
    description: post.seo_description || post.excerpt,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: 'Sofe Node Blog',
      url,
      title: post.seo_title || post.title,
      description: post.seo_description || post.excerpt,
      publishedTime: post.published_at,
      modifiedTime: post.updated_at || post.published_at,
      authors: [post.author],
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image',
      site: '@SofeNode',
      title: post.seo_title || post.title,
      description: post.seo_description || post.excerpt,
      images: [{ url: shareImageUrl, alt: post.cover_alt || post.title }],
    },
  };
}

export default async function BlogArticlePage({ params }) {
  const post = await getPostBySlug(params?.slug);
  if (!post) notFound();

  const [allPosts, authorProfile, monetization, merchandising, initialQuiz] = await Promise.all([
    getPublishedPosts(),
    getAuthorProfile(post.author_id, post.author, post.author_role),
    getMonetizationConfig(),
    getHomepageMerchandising(),
    getSanitizedInitialBlogQuiz(post, adminDb),
  ]);

  const heroSlug = resolveActiveHeroSlug(merchandising, allPosts);
  const isDailyFeatured = Boolean(post.slug === heroSlug || post.is_featured);
  const quizQuestions = initialQuiz.questions;
  const quizPoolCount = initialQuiz.poolSize;

  const sanitizedHtml = sanitizeEditorialHtml(post.contentHtml, {
    isSponsored: post.is_sponsored,
  });

  const relatedPosts = allPosts
    .filter((item) => item.slug !== post.slug)
    .slice(0, 4);

  const otherPosts = allPosts.filter((item) => item.slug !== post.slug);
  const heroFirst = otherPosts.filter((item) => item.slug === heroSlug);
  const otherFeatured = otherPosts.filter((item) => item.slug !== heroSlug && item.is_featured);
  const fallbackFeatured = otherPosts.filter((item) => item.slug !== heroSlug && !item.is_featured);
  const featuredPosts = [...heroFirst, ...otherFeatured, ...fallbackFeatured].slice(0, 4);

  const latestPosts = [...otherPosts]
    .sort((a, b) => new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime())
    .slice(0, 7);

  const articleUrl = canonicalUrl(`/blog/${encodeURIComponent(post.slug)}`);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': post.format === 'breaking_news' ? 'NewsArticle' : 'Article',
        headline: post.title,
        description: post.excerpt,
        datePublished: post.published_at,
        dateModified: post.updated_at || post.published_at,
        mainEntityOfPage: articleUrl,
        image: post.cover_image_url
          ? [/^https?:\/\//i.test(post.cover_image_url) ? post.cover_image_url : canonicalUrl(post.cover_image_url)]
          : undefined,
        author: {
          '@type': 'Person',
          name: post.author || authorProfile.name,
        },
        publisher: {
          '@type': 'Organization',
          name: 'Sofe Node',
          url: SITE_URL,
          logo: {
            '@type': 'ImageObject',
            url: `${SITE_URL}/images/Nodes/SofeLogoHome.png`,
          },
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: canonicalUrl('/blog') },
          { '@type': 'ListItem', position: 3, name: post.title, item: articleUrl },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <BlogArticleClient
        post={post}
        sanitizedHtml={sanitizedHtml}
        authorProfile={authorProfile}
        relatedPosts={relatedPosts}
        featuredPosts={featuredPosts}
        latestPosts={latestPosts}
        monetization={monetization}
        quizQuestions={quizQuestions}
        quizPoolCount={quizPoolCount}
        isDailyFeatured={isDailyFeatured}
      />
    </>
  );
}
