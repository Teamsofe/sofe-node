import { getPublishedDirectoryEntries } from '@/lib/directoryServer';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';
import DirectoryClient from '@/components/DirectoryClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'African Web3 Directory | Startups, Rails, Grants & Regulators',
  description:
    'Search verified African Web3 exchanges, stablecoin payment switches, developer grant guilds, regulatory frameworks, and university builder hubs.',
  alternates: { canonical: canonicalUrl('/directory') },
};

export default async function DirectoryPage() {
  const entries = await getPublishedDirectoryEntries();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Sofe Node African Web3 Directory',
    url: canonicalUrl('/directory'),
    publisher: { '@type': 'Organization', name: 'Sofe Node', url: SITE_URL },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: entries.length,
      itemListElement: entries.slice(0, 20).map((e, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: e.name,
        url: canonicalUrl(`/directory/${encodeURIComponent(e.slug)}`),
      })),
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
      <DirectoryClient entries={entries} />
    </>
  );
}
