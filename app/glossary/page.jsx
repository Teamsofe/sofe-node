import GlossaryClient from '@/components/GlossaryClient';
import { getPublishedGlossaryTerms, getWordOfTheDay } from '@/lib/glossaryServer';
import { getMonetizationConfig } from '@/lib/blogServer';
import { canonicalUrl } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Web3 Glossary & Word of the Day',
  description:
    'Plain-English blockchain and crypto definitions tailored for African builders, learners, and analysts — plus daily optional XP terms.',
  alternates: { canonical: canonicalUrl('/glossary') },
};

export default async function GlossaryPage() {
  const [terms, todaysWord, monetization] = await Promise.all([
    getPublishedGlossaryTerms(),
    getWordOfTheDay(),
    getMonetizationConfig(),
  ]);

  return <GlossaryClient terms={terms} todaysWord={todaysWord} monetization={monetization} />;
}
