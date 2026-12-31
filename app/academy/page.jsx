import AcademyClient from '@/components/AcademyClient';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

const ACADEMY_TITLE = 'Sofe Node Academy | Learn Web3, Earn Bounties & Get Hired';
const ACADEMY_DESC =
  'Bridge the gap between free crypto tutorials and paid Web3 jobs. Study practical blockchain courses, ship vetted bounties, and build proof of work.';

export const metadata = {
  title: { absolute: ACADEMY_TITLE },
  description: ACADEMY_DESC,
  alternates: { canonical: canonicalUrl('/academy') },
  openGraph: {
    title: ACADEMY_TITLE,
    description: ACADEMY_DESC,
    url: canonicalUrl('/academy'),
    siteName: 'Sofe Node Academy',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@SofeNode',
    title: ACADEMY_TITLE,
    description: ACADEMY_DESC,
  },
};

export default function AcademyPage() {
  const provider = {
    '@type': 'Organization',
    name: 'Sofe Node',
    sameAs: SITE_URL,
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Sofe Node Academy Courses & Certification Tracks',
    description: ACADEMY_DESC,
    url: canonicalUrl('/academy'),
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        item: {
          '@type': 'Course',
          name: 'Blockchain & Cryptocurrency Foundation',
          description: 'Practical foundational blockchain, wallet security, stablecoin rails, and Web3 literacy track built for African builders.',
          url: canonicalUrl('/course-detail?id=foundation'),
          provider,
        },
      },
      {
        '@type': 'ListItem',
        position: 2,
        item: {
          '@type': 'Course',
          name: 'Smart Contract Development Track',
          description: 'Build, test, and ship decentralized applications and Solidity smart contracts with verified proof of work.',
          url: canonicalUrl('/academy?track=development'),
          provider,
        },
      },
      {
        '@type': 'ListItem',
        position: 3,
        item: {
          '@type': 'Course',
          name: 'Web3 Data & Security Track',
          description: 'Master on-chain analytics, risk monitoring, smart contract security principles, and protocol research.',
          url: canonicalUrl('/academy?track=data-security'),
          provider,
        },
      },
      {
        '@type': 'ListItem',
        position: 4,
        item: {
          '@type': 'Course',
          name: 'AI & Web3 Automation Track',
          description: 'Combine AI agents, workflow automation, and decentralized tooling for global remote Web3 roles.',
          url: canonicalUrl('/academy?track=ai-automation'),
          provider,
        },
      },
      {
        '@type': 'ListItem',
        position: 5,
        item: {
          '@type': 'Course',
          name: 'CBIE Certification (Certified Blockchain Industry Expert)',
          description: 'Executive-grade blockchain certification designed for African founders, operators, and Web3 career leaders.',
          url: canonicalUrl('/cbie'),
          provider,
        },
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
      <AcademyClient />
    </>
  );
}
