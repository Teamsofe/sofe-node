import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDirectoryEntryBySlug } from '@/lib/directoryServer';
import { DIRECTORY_CATEGORIES } from '@/lib/sprint3Data';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const entry = await getDirectoryEntryBySlug(params?.slug);
  if (!entry) {
    return { title: 'Directory Profile Not Found', robots: { index: false, follow: false } };
  }
  return {
    title: `${entry.name} (${entry.region}) — African Web3 Directory`,
    description: entry.short_summary,
    alternates: { canonical: canonicalUrl(`/directory/${encodeURIComponent(entry.slug)}`) },
  };
}

export default async function DirectoryProfilePage({ params }) {
  const entry = await getDirectoryEntryBySlug(params?.slug);
  if (!entry) notFound();

  const catLabel = DIRECTORY_CATEGORIES.find((c) => c.id === entry.category)?.label || entry.category;
  const pageUrl = canonicalUrl(`/directory/${encodeURIComponent(entry.slug)}`);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: entry.name,
    url: entry.website || pageUrl,
    description: entry.short_summary,
    areaServed: entry.region,
    memberOf: { '@type': 'Organization', name: 'Sofe Node African Web3 Directory', url: SITE_URL },
  };

  return (
    <main style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '8.5rem 1.25rem 5rem' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: '1.25rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: 'var(--muted)' }}>Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/directory" style={{ color: 'var(--muted)' }}>African Web3 Directory</Link>
          <span aria-hidden="true">/</span>
          <span style={{ color: 'var(--white)', fontWeight: 600 }}>{entry.name}</span>
        </nav>

        <article style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 'clamp(1.5rem, 3vw, 2.3rem)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--blue)', background: 'var(--blue-dim)', padding: '0.28rem 0.72rem', borderRadius: 999 }}>
              {catLabel}
            </span>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--orange)' }}>
              {entry.region} &middot; {entry.stage}
            </span>
          </div>

          <h1 style={{ fontSize: 'clamp(1.7rem, 4vw, 2.4rem)', fontWeight: 800, color: 'var(--white)', lineHeight: 1.18, marginBottom: '0.85rem', textWrap: 'balance' }}>
            {entry.name}
          </h1>

          <p style={{ fontSize: '1.02rem', color: 'var(--white)', lineHeight: 1.72, marginBottom: '1.25rem', textWrap: 'pretty' }}>
            {entry.short_summary}
          </p>

          {entry.sofe_editorial_note && (
            <div style={{ padding: '1rem 1.15rem', borderRadius: 10, background: 'var(--deep)', borderLeft: '4px solid var(--orange)', marginBottom: '1.35rem' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--orange)', marginBottom: '0.3rem' }}>
                Sofe Node Research Note
              </div>
              <p style={{ fontSize: '0.88rem', color: 'var(--white)', lineHeight: 1.65, margin: 0 }}>
                {entry.sofe_editorial_note}
              </p>
            </div>
          )}

          {Array.isArray(entry.highlights) && entry.highlights.length > 0 && (
            <section style={{ marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.55rem' }}>
                Key Ecosystem Highlights
              </h2>
              <ul style={{ paddingLeft: '1.25rem', margin: 0, display: 'grid', gap: '0.4rem', color: 'var(--muted)', fontSize: '0.9rem' }}>
                {entry.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </section>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            {entry.website && (
              <a
                href={entry.website}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ fontSize: '0.84rem', padding: '0.65rem 1.2rem' }}
              >
                Visit Official Site &rarr;
              </a>
            )}
            {entry.related_blog_slug && (
              <Link href={`/blog/${encodeURIComponent(entry.related_blog_slug)}`} className="btn-outline" style={{ fontSize: '0.84rem', padding: '0.65rem 1.15rem' }}>
                Related Sofe Briefing
              </Link>
            )}
            <Link href="/directory" className="btn-outline" style={{ fontSize: '0.84rem', padding: '0.65rem 1.15rem' }}>
              &larr; All Directory Profiles
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
