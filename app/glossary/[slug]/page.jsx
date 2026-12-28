import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getGlossaryTermBySlug, getPublishedGlossaryTerms } from '@/lib/glossaryServer';
import { getMonetizationConfig } from '@/lib/blogServer';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';
import AdSlot from '@/components/AdSlot';
import NewsletterBox from '@/components/NewsletterBox';
import GlossaryDetailExtras from '@/components/GlossaryDetailExtras';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const term = await getGlossaryTermBySlug(params?.slug);
  if (!term) return { title: 'Term Not Found', robots: { index: false, follow: false } };

  const url = canonicalUrl(`/glossary/${encodeURIComponent(term.slug)}`);
  const ogImg = canonicalUrl('/images/Nodes/SofeLogoHome.png');
  return {
    title: `${term.word} — Web3 Glossary & Word of the Day`,
    description: term.short_definition,
    alternates: { canonical: url },
    openGraph: {
      title: `${term.word} — Sofe Node Web3 Word of the Day`,
      description: term.short_definition,
      url,
      type: 'article',
      images: [{ url: ogImg, width: 1080, height: 1080, alt: `${term.word} — Sofe Node` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${term.word} — Sofe Node Web3 Word of the Day`,
      description: term.short_definition,
      images: [ogImg],
    },
  };
}

export default async function GlossaryTermPage({ params }) {
  const term = await getGlossaryTermBySlug(params?.slug);
  if (!term) notFound();

  const [allTerms, monetization] = await Promise.all([
    getPublishedGlossaryTerms(),
    getMonetizationConfig(),
  ]);
  const others = allTerms.filter((t) => t.slug !== term.slug).slice(0, 4);
  const url = canonicalUrl(`/glossary/${encodeURIComponent(term.slug)}`);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DefinedTerm',
    name: term.word,
    description: term.short_definition,
    url,
    inDefinedTermSet: {
      '@type': 'DefinedTermSet',
      name: 'Sofe Node Web3 Glossary',
      url: canonicalUrl('/glossary'),
    },
    publisher: {
      '@type': 'Organization',
      name: 'Sofe Node',
      url: SITE_URL,
    },
  };

  const adsEnabled = Boolean(monetization?.global_enabled && monetization?.templates?.glossary);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '8rem 1.25rem 5rem' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <article style={{ maxWidth: 820, margin: '0 auto' }}>
        <nav style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '1.15rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: 'var(--blue)', fontWeight: 600, textDecoration: 'none' }}>Home</Link>
          <span>/</span>
          <Link href="/glossary" style={{ color: 'var(--blue)', fontWeight: 600, textDecoration: 'none' }}>Glossary</Link>
          <span>/</span>
          <span style={{ color: 'var(--white)', fontWeight: 600 }}>{term.word}</span>
        </nav>

        <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 'clamp(1.35rem, 3vw, 2.3rem)' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)' }}>
            {term.category}
          </span>
          <h1 style={{ fontSize: 'clamp(1.85rem, 4vw, 2.6rem)', fontWeight: 800, color: 'var(--white)', margin: '0.4rem 0 0.85rem', textWrap: 'balance' }}>
            {term.word}
          </h1>
          <p style={{ fontSize: '1.05rem', color: 'var(--white)', lineHeight: 1.7, marginBottom: '1.1rem', textWrap: 'pretty' }}>
            {term.short_definition}
          </p>
          {term.deep_explanation && (
            <p style={{ fontSize: '0.94rem', color: 'var(--muted)', lineHeight: 1.75, marginBottom: '1.25rem', textWrap: 'pretty' }}>
              {term.deep_explanation}
            </p>
          )}
          {term.african_example && (
            <div style={{ padding: '1rem 1.15rem', borderRadius: 10, background: 'var(--deep)', borderLeft: '4px solid var(--blue)', marginBottom: '1.4rem', fontSize: '0.9rem', lineHeight: 1.65 }}>
              <strong style={{ color: 'var(--orange)' }}>Real-World African Example:</strong> {term.african_example}
            </div>
          )}

          <GlossaryDetailExtras term={term} />
        </div>

        <AdSlot
          enabled={adsEnabled}
          clientId={monetization?.adsense_client_id}
          slotId={monetization?.slots?.article_bottom}
          minHeight={90}
        />

        {others.length > 0 && (
          <section style={{ marginTop: '2rem' }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.9rem' }}>
              More Terms in the Web3 Glossary
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
              {others.map((o) => (
                <Link
                  key={o.slug}
                  href={`/glossary/${encodeURIComponent(o.slug)}`}
                  style={{ textDecoration: 'none', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}
                >
                  <div style={{ fontSize: '0.66rem', color: 'var(--orange)', fontWeight: 700, textTransform: 'uppercase' }}>{o.category}</div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--white)', marginTop: '0.25rem' }}>{o.word}</div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <NewsletterBox source={`glossary:${term.slug}`} />
      </article>
    </div>
  );
}
