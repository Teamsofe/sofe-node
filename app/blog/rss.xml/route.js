import { getPublishedPosts } from '@/lib/blogServer';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const posts = await getPublishedPosts();
  const blogUrl = canonicalUrl('/blog');
  const feedUrl = canonicalUrl('/blog/rss.xml');
  const buildDate = new Date().toUTCString();

  const itemsXml = posts
    .map((post) => {
      const link = canonicalUrl(`/blog/${encodeURIComponent(post.slug)}`);
      const pubDate = new Date(post.published_at || post.updated_at || Date.now()).toUTCString();
      const desc = escapeXml(post.seo_description || post.excerpt || '');
      const title = escapeXml(post.title || 'Sofe Node Brief');
      const category = escapeXml(post.category || 'web3');
      return `    <item>
      <title>${title}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${category}</category>
      <description>${desc}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Sofe Node Blog</title>
    <link>${escapeXml(blogUrl)}</link>
    <description>Web3 news, African stablecoin analysis, beginner blockchain primers, career playbooks, and official Sofe Node announcements.</description>
    <language>en</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <image>
      <url>${escapeXml(`${SITE_URL}/images/Nodes/SofeLogoHome.png`)}</url>
      <title>Sofe Node Blog</title>
      <link>${escapeXml(blogUrl)}</link>
    </image>
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=600',
    },
  });
}
